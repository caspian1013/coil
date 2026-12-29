import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import type {
  FatiaoFileStore,
  FatiaoListResult,
  FatiaoReadResult,
  FatiaoWriteResult,
} from "@t3tools/shared/fatiaoStorage";
import * as Effect from "effect/Effect";

import * as WorkspaceEntries from "./WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "./WorkspaceFileSystem.ts";

const makeFatiaoWorkspaceFileStoreImpl = Effect.fn("FatiaoWorkspaceFileStore.make")(function* (
  cwd: string,
) {
  const files = yield* WorkspaceFileSystem.WorkspaceFileSystem;
  const entries = yield* WorkspaceEntries.WorkspaceEntries;
  const services = yield* Effect.context<never>();
  const runPromise = Effect.runPromiseWith(services);

  const store: FatiaoFileStore = {
    listEntries: async (directoryPath): Promise<FatiaoListResult> =>
      runPromise(
        entries.list({ cwd, directoryPath }).pipe(
          Effect.map((result) => ({
            status: "ok" as const,
            entries: result.entries.map((entry) => ({
              path: entry.path,
              kind: entry.kind,
            })),
            truncated: result.truncated,
          })),
          Effect.catchTags({
            WorkspaceRootNotExistsError: () => Effect.succeed({ status: "root_missing" as const }),
            WorkspaceEntriesReadDirectoryError: (error) =>
              Effect.succeed({
                status: "error" as const,
                code: error.pathMissing ? "directory_missing" : "directory_list_failed",
                message: error.message,
              }),
            WorkspaceRootCreateFailedError: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
            WorkspaceRootStatFailedError: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
            WorkspaceRootNotDirectoryError: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
            WorkspaceSearchIndexCreateFailed: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
            WorkspaceSearchIndexScanTimedOut: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
            WorkspaceSearchIndexSearchFailed: (error) =>
              Effect.succeed({ status: "error" as const, message: error.message }),
          }),
        ),
      ),
    readFile: async (relativePath, options): Promise<FatiaoReadResult> =>
      runPromise(
        files
          .readFile({
            cwd,
            relativePath,
            ...(options?.allowMissing === true ? { allowMissing: true } : {}),
          })
          .pipe(
            Effect.map((result) =>
              result.exists === false
                ? { status: "missing" as const }
                : {
                    status: "ok" as const,
                    contents: result.contents,
                    revision: fileContentRevision(result.contents),
                    truncated: result.truncated,
                    ...(result.readOnly === true ? { readOnly: true } : {}),
                  },
            ),
            Effect.catchTags({
              WorkspaceBinaryFileError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "binary_file",
                  message: error.message,
                }),
              WorkspaceFileSystemOperationError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "operation_failed",
                  message: error.message,
                }),
              WorkspaceFilePathEscapeError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "workspace_path_outside_root",
                  message: error.message,
                }),
              WorkspacePathNotFileError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "path_not_file",
                  message: error.message,
                }),
              WorkspacePathOutsideRootError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "workspace_path_outside_root",
                  message: error.message,
                }),
            }),
          ),
      ),
    writeFile: async (relativePath, contents, options): Promise<FatiaoWriteResult> =>
      runPromise(
        files
          .writeFile({
            cwd,
            relativePath,
            contents,
            ...(options?.ifRevisions === undefined
              ? {}
              : { ifRevisions: [...options.ifRevisions] }),
          })
          .pipe(
            Effect.as({ status: "ok" as const }),
            Effect.catchTags({
              WorkspaceFileChangedError: (error) =>
                Effect.succeed({
                  status: "conflict" as const,
                  message: error.message,
                }),
              WorkspaceFileSystemOperationError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "operation_failed",
                  message: error.message,
                }),
              WorkspaceFilePathEscapeError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "workspace_path_outside_root",
                  message: error.message,
                }),
              WorkspacePathNotFileError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "path_not_file",
                  message: error.message,
                }),
              WorkspacePathOutsideRootError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "workspace_path_outside_root",
                  message: error.message,
                }),
              UnknownWorkspaceError: (error) =>
                Effect.succeed({
                  status: "error" as const,
                  code: "unknown_workspace",
                  message: error.message,
                }),
            }),
          ),
      ),
  };
  return store;
});

export const makeFatiaoWorkspaceFileStore = (
  cwd: string,
): Effect.Effect<
  FatiaoFileStore,
  never,
  WorkspaceFileSystem.WorkspaceFileSystem | WorkspaceEntries.WorkspaceEntries
> => makeFatiaoWorkspaceFileStoreImpl(cwd);
