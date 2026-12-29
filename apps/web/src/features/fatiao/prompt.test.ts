import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { FatiaoCard, FatiaoSourceRef } from "@t3tools/shared/fatiaoStorage";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { describe, expect, it } from "vite-plus/test";

import { buildDefaultDispatchPrompt, buildReturnPrompt, citationTitle } from "./prompt";

const environmentId = EnvironmentId.make("env-1");
const threadId = ThreadId.make("thread-1");
const citation: AssistantCitation = {
  version: 1,
  environmentId,
  threadId,
  messageId: MessageId.make("message-1"),
  text: "旧响应缺少 resultUrl 时，界面隐藏链接。",
  start: 0,
  end: 24,
  prefix: "",
  suffix: "",
};

const sourceRef: FatiaoSourceRef = {
  id: "ref-1",
  citation,
  environmentId,
  threadId,
  capturedAt: "2026-12-29T04:00:00.000Z",
};

const card: Pick<FatiaoCard, "title" | "body" | "acceptance" | "sourceRefs"> = {
  title: "确认接口字段",
  body: "整理字段与缺省值。",
  acceptance: "给出字段说明和旧响应的处理方式",
  sourceRefs: [sourceRef],
};

describe("Fatiao prompt", () => {
  it("builds a default prompt with goal, intent instruction and thread link", () => {
    const prompt = buildDefaultDispatchPrompt({
      card,
      intent: "research",
      selectedSourceRefIds: [],
    });
    expect(prompt).toContain("确认接口字段");
    expect(prompt).toContain("整理字段与缺省值。");
    expect(prompt).toContain("验收目标：给出字段说明和旧响应的处理方式");
    expect(prompt).toContain("可复核的依据");
    expect(prompt).toContain(formatThreadLink({ environmentId, threadId }));
    expect(prompt).not.toContain(serializeAssistantCitation(citation));
  });

  it("includes only selected citation quotes", () => {
    const prompt = buildDefaultDispatchPrompt({
      card,
      intent: "plan",
      selectedSourceRefIds: ["ref-1"],
    });
    expect(prompt).toContain(serializeAssistantCitation(citation));
    expect(prompt).toContain("方案");
    expect(prompt).not.toContain("请先调查或复现问题");
  });

  it("keeps return notes verbatim and truncates long citation titles", () => {
    expect(buildReturnPrompt("  请用旧版数据重跑并附输出  ")).toBe("请用旧版数据重跑并附输出");
    const long = citationTitle({ text: `${"长".repeat(130)}\n第二行` });
    expect(long).toHaveLength(121);
    expect(long.endsWith("…")).toBe(true);
  });

  it("includes the adopted plan summary and round when implementing", () => {
    const adoptedPlan = {
      attemptId: "attempt-2",
      round: 2,
      threadId,
      runId: null,
      summary: "先按项目聚合查询，再补一个按周汇总的接口。",
      at: "2026-12-29T06:00:00.000Z",
    };
    const prompt = buildDefaultDispatchPrompt({
      card: { ...card, adoptedPlan },
      intent: "implement",
      selectedSourceRefIds: [],
    });
    expect(prompt).toContain("已采纳方案（第 2 轮，采纳于 2026-12-29T06:00:00.000Z）：");
    expect(prompt).toContain("先按项目聚合查询，再补一个按周汇总的接口。");

    const explicit = buildDefaultDispatchPrompt({
      card,
      intent: "implement",
      selectedSourceRefIds: [],
      adoptedPlan,
    });
    expect(explicit).toContain("已采纳方案（第 2 轮");
  });

  it("does not add an adopted plan section for non-implement intents", () => {
    const adoptedPlan = {
      attemptId: "attempt-2",
      round: 2,
      threadId,
      runId: null,
      summary: "先按项目聚合查询，再补一个按周汇总的接口。",
      at: "2026-12-29T06:00:00.000Z",
    };
    const research = buildDefaultDispatchPrompt({
      card: { ...card, adoptedPlan },
      intent: "research",
      selectedSourceRefIds: [],
    });
    expect(research).not.toContain("已采纳方案");
  });
});
