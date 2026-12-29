import {
  isAtomCommandOutcomeUnknown,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2GetThreadProjectionInput,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";

import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../rpc/atomRegistry";

export const fatiaoEnvironment = {
  getThreadProjection: createEnvironmentRpcCommand(connectionAtomRuntime, {
    label: "web-fatiao:get-thread-projection",
    tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
  }),
  getThreadTitles: createEnvironmentRpcCommand(connectionAtomRuntime, {
    label: "web-fatiao:get-thread-titles",
    tag: ORCHESTRATION_V2_WS_METHODS.getThreadTitles,
  }),
};

function errorProperty(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    return (error as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

export function fatiaoErrorMessage(error: unknown, fallback: string): string {
  const message = errorProperty(error, "message");
  if (typeof message === "string" && message.trim().length > 0) return message;
  return error instanceof Error ? error.message : fallback;
}

export function fatiaoErrorCode(error: unknown): string | undefined {
  const failure = errorProperty(error, "failure");
  if (typeof failure === "string") return failure;
  const tag = errorProperty(error, "_tag");
  if (typeof tag === "string") return tag;
  const code = errorProperty(error, "code");
  if (typeof code === "string") return code;
  return error instanceof Error ? error.name : undefined;
}

export type FatiaoRpcResult<T> =
  | { readonly status: "ok"; readonly value: T }
  | {
      readonly status: "error";
      readonly message: string;
      readonly code: string | undefined;
      readonly outcomeUnknown: boolean;
    };

export async function readFatiaoThreadTitles(
  environmentId: EnvironmentId,
  threadIds: ReadonlyArray<ThreadId>,
): Promise<FatiaoRpcResult<Readonly<Record<ThreadId, string>>>> {
  const result = await runAtomCommand(
    appAtomRegistry,
    fatiaoEnvironment.getThreadTitles,
    { environmentId, input: { threadIds: [...threadIds] } },
    { reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Success") return { status: "ok", value: result.value };
  const error = squashAtomCommandFailure(result);
  return {
    status: "error",
    message: fatiaoErrorMessage(error, "Could not read the thread."),
    code: fatiaoErrorCode(error),
    outcomeUnknown: isAtomCommandOutcomeUnknown(result),
  };
}

export async function readFatiaoThreadProjection(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  fields?: NonNullable<OrchestrationV2GetThreadProjectionInput["fields"]>,
): Promise<FatiaoRpcResult<OrchestrationV2ThreadProjection>> {
  const result = await runAtomCommand(
    appAtomRegistry,
    fatiaoEnvironment.getThreadProjection,
    {
      environmentId,
      input: {
        threadId,
        acceptPrunedOffWindowMessages: true,
        ...(fields === undefined ? {} : { fields: [...fields] }),
      },
    },
    { reportFailure: false, reportDefect: false },
  );
  if (result._tag === "Success") return { status: "ok", value: result.value };
  const error = squashAtomCommandFailure(result);
  return {
    status: "error",
    message: fatiaoErrorMessage(error, "Could not read the thread."),
    code: fatiaoErrorCode(error),
    outcomeUnknown: isAtomCommandOutcomeUnknown(result),
  };
}
