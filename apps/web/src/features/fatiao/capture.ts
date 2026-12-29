import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { FatiaoSourceRef } from "@t3tools/shared/fatiaoStorage";
import { getMessages, msg } from "gt-react";

import { toastManager } from "../../components/ui/toast";
import { stackedThreadToast } from "../../components/ui/toastHelpers";
import { randomUUID } from "../../lib/utils";
import { citationTitle } from "./prompt";
import { useFatiaoStore } from "./store";

export async function captureAssistantCitationToFatiao(citation: AssistantCitation): Promise<void> {
  const ref: FatiaoSourceRef = {
    id: randomUUID(),
    citation,
    environmentId: citation.environmentId,
    threadId: citation.threadId,
    capturedAt: new Date().toISOString(),
  };
  const m = await getMessages();
  let state = useFatiaoStore.getState();
  if (state.configStatus !== "ready" && state.storageMode === "local") {
    await state.load({ refreshListCache: true });
    state = useFatiaoStore.getState();
  }
  if (state.configStatus !== "ready") {
    state.addPendingCapture(ref);
    const localMode = state.storageMode === "local";
    toastManager.add(
      stackedThreadToast({
        type: "warning",
        title: localMode ? m(msg("本机存储尚未就绪")) : m(msg("请先选择 Coil 数据目录")),
        description: localMode
          ? (state.configError ?? m(msg("摘录已暂存；本机存储就绪后可在 Coil 页保存。")))
          : m(msg("摘录已暂存；完成数据目录设置后可在 Coil 页保存。")),
      }),
    );
    return;
  }
  const result = await state.savePendingCapture(ref);
  if (result.ok && result.createdId !== undefined) {
    const createdId = result.createdId;
    let toastId: ReturnType<typeof toastManager.add> | undefined;
    toastId = toastManager.add(
      stackedThreadToast({
        type: "success",
        title: m(msg("已记下")),
        description: citationTitle(citation),
        timeout: 10_000,
        actionProps: {
          children: m(msg("撤销")),
          onClick: () => {
            void useFatiaoStore
              .getState()
              .deleteCard(createdId)
              .then((deleted) => {
                if (!deleted.ok) {
                  toastManager.add(
                    stackedThreadToast({
                      type: "error",
                      title: m(msg("撤销失败")),
                      description: deleted.message,
                    }),
                  );
                  return;
                }
                if (toastId !== undefined) toastManager.close(toastId);
              });
          },
        },
      }),
    );
    return;
  }
  useFatiaoStore.getState().addPendingCapture(ref);
  toastManager.add(
    stackedThreadToast({
      type: "warning",
      title: m(msg("未能保存，摘录已保留")),
      description: result.message,
    }),
  );
}
