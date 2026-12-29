import {
  awaitAtomResult,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import type {
  FatiaoFileStore,
  FatiaoListResult,
  FatiaoReadResult,
  FatiaoWriteResult,
} from "@t3tools/shared/fatiaoStorage";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";

function errorProperty(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    return (error as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function errorString(error: unknown, key: string): string | undefined {
  const value = errorProperty(error, key);
  return typeof value === "string" ? value : undefined;
}

function errorMessage(error: unknown, fallback: string): string {
  const message = errorString(error, "message");
  if (message !== undefined && message.trim().length > 0) return message;
  return error instanceof Error ? error.message : fallback;
}

function errorCode(error: unknown): string | undefined {
  return (
    errorString(error, "failure") ??
    errorString(error, "_tag") ??
    (error instanceof Error ? error.name : undefined)
  );
}

function mapQueryFailure(
  exit: Exit.Exit<unknown, unknown>,
  fallback: string,
): { readonly code?: string | undefined; readonly message: string } {
  if (Exit.isFailure(exit)) {
    const cause = Cause.squash(exit.cause);
    return { message: errorMessage(cause, fallback), code: errorCode(cause) };
  }
  return { message: fallback };
}

export function createFatiaoFileStore(input: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}): {
  readonly store: FatiaoFileStore;
  readonly setRefreshListCache: (refresh: boolean) => void;
} {
  const { environmentId, cwd } = input;
  const listQueries = new Map<string, ReturnType<typeof projectEnvironment.listEntries>>();
  let refreshListCache = false;

  const listAtomFor = (directoryPath: string) => {
    let atom = listQueries.get(directoryPath);
    if (atom === undefined) {
      atom = projectEnvironment.listEntries({
        environmentId,
        input: { cwd, directoryPath },
      });
      listQueries.set(directoryPath, atom);
    }
    return atom;
  };

  return {
    setRefreshListCache: (refresh) => {
      refreshListCache = refresh;
    },
    store: {
      listEntries: async (directoryPath): Promise<FatiaoListResult> => {
        const exit = await Effect.runPromiseExit(
          awaitAtomResult(appAtomRegistry, listAtomFor(directoryPath), {
            refresh: refreshListCache,
          }),
        );
        if (Exit.isFailure(exit)) {
          const mapped = mapQueryFailure(exit, "Could not read the Fatiao data folder.");
          if (mapped.code === "workspace_root_not_found") {
            return { status: "root_missing" };
          }
          return {
            status: "error",
            ...(mapped.code === undefined ? {} : { code: mapped.code }),
            message: mapped.message,
          };
        }
        const result = exit.value;
        return {
          status: "ok",
          entries: result.entries.map((entry) => ({ path: entry.path, kind: entry.kind })),
          truncated: result.truncated,
        };
      },
      readFile: async (relativePath, options): Promise<FatiaoReadResult> => {
        const atom = projectEnvironment.readFile({
          environmentId,
          input: {
            cwd,
            relativePath,
            ...(options?.allowMissing === true ? { allowMissing: true } : {}),
          },
        });
        // A write can follow a cached missing-file result, including the first metadata read.
        const exit = await Effect.runPromiseExit(
          awaitAtomResult(appAtomRegistry, atom, { refresh: true }),
        );
        if (Exit.isFailure(exit)) {
          const mapped = mapQueryFailure(exit, `Could not read ${relativePath}.`);
          return {
            status: "error",
            ...(mapped.code === undefined ? {} : { code: mapped.code }),
            message: mapped.message,
          };
        }
        const result = exit.value;
        if (result.exists === false) return { status: "missing" };
        return {
          status: "ok",
          contents: result.contents,
          revision: fileContentRevision(result.contents),
          truncated: result.truncated,
          ...(result.readOnly === true ? { readOnly: true } : {}),
        };
      },
      writeFile: async (relativePath, contents, options): Promise<FatiaoWriteResult> => {
        const result = await runAtomCommand(
          appAtomRegistry,
          projectEnvironment.writeFile,
          {
            environmentId,
            input: {
              cwd,
              relativePath,
              contents,
              ...(options?.ifRevisions !== undefined
                ? { ifRevisions: [...options.ifRevisions] }
                : {}),
            },
          },
          { reportFailure: false, reportDefect: false },
        );
        if (result._tag === "Success") return { status: "ok" };
        const error = squashAtomCommandFailure(result);
        const message = errorMessage(error, `Could not write ${relativePath}.`);
        const failure = errorString(error, "failure");
        if (failure === "changed_on_disk" || /changed on disk/i.test(message)) {
          return { status: "conflict", message };
        }
        const code = errorCode(error);
        return {
          status: "error",
          ...(code === undefined ? {} : { code }),
          message,
        };
      },
    },
  };
}
