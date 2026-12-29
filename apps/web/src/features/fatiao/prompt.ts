import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import type {
  FatiaoAdoptedPlan,
  FatiaoCard,
  FatiaoIntent,
  FatiaoSourceRef,
} from "@t3tools/shared/fatiaoStorage";

import { INTENT_INSTRUCTIONS } from "./constants";

export function buildDefaultDispatchPrompt(input: {
  readonly card: Pick<FatiaoCard, "title" | "body" | "acceptance" | "sourceRefs"> & {
    readonly adoptedPlan?: FatiaoAdoptedPlan | null | undefined;
  };
  readonly intent: FatiaoIntent;
  readonly selectedSourceRefIds: ReadonlyArray<string>;
  readonly adoptedPlan?: FatiaoAdoptedPlan | null | undefined;
}): string {
  const { card, intent, selectedSourceRefIds } = input;
  const sections: string[] = [];
  const title = card.title.trim();
  if (title) sections.push(title);
  const body = card.body.trim();
  if (body && body !== title) sections.push(body);
  const acceptance = card.acceptance.trim();
  if (acceptance) sections.push(`验收目标：${acceptance}`);

  const adoptedPlan = input.adoptedPlan ?? card.adoptedPlan ?? null;
  if (intent === "implement" && adoptedPlan !== null) {
    const summary = adoptedPlan.summary.trim();
    if (summary.length > 0) {
      sections.push(
        `已采纳方案（第 ${adoptedPlan.round} 轮，采纳于 ${adoptedPlan.at}）：\n\n${summary}`,
      );
    }
  }

  sections.push(INTENT_INSTRUCTIONS[intent]);

  const selectedIds = new Set(selectedSourceRefIds);
  const selectedRefs = card.sourceRefs.filter((ref) => selectedIds.has(ref.id));
  for (const ref of selectedRefs) {
    sections.push(serializeAssistantCitation(ref.citation));
  }
  const sourceThreads = new Map<string, FatiaoSourceRef>();
  for (const ref of card.sourceRefs) {
    const key = `${ref.environmentId}\u0000${ref.threadId}`;
    if (!sourceThreads.has(key)) sourceThreads.set(key, ref);
  }
  if (sourceThreads.size > 0) {
    sections.push(
      [...sourceThreads.values()]
        .map(
          (ref) =>
            `原线程：${formatThreadLink(
              { environmentId: ref.environmentId, threadId: ref.threadId },
              ref.threadTitle,
            )}`,
        )
        .join("\n"),
    );
  }
  return sections.join("\n\n").trim();
}

export function buildReturnPrompt(note: string): string {
  return note.trim();
}

export function citationTitle(citation: { readonly text: string }): string {
  const firstLine =
    citation.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? citation.text.trim();
  return firstLine.length > 120 ? `${firstLine.slice(0, 120)}…` : firstLine;
}
