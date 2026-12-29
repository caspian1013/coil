import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { FatiaoCard, FatiaoProjectRef } from "@t3tools/shared/fatiaoStorage";

import { PROJECT_ICON_COLORS } from "../../projectIconColors";
import { deriveProjectIdentity } from "../../projectIdentity";
import type { FatiaoConfig } from "./storePersistence";

export const FATIAO_UNASSIGNED_PROJECT_KEY = "unassigned";

export interface FatiaoProjectOption {
  readonly key: string;
  readonly isUnassigned: boolean;
  readonly label: string;
  readonly colorClassName: string;
  readonly project: EnvironmentProject | null;
  readonly ref: FatiaoProjectRef | null;
}

export function fatiaoTargetKey(target: {
  readonly environmentId: string;
  readonly projectId: string;
}): string {
  return JSON.stringify([target.environmentId, target.projectId]);
}

export function parseFatiaoTargetKey(
  key: string,
): { readonly environmentId: EnvironmentId; readonly projectId: ProjectId } | null {
  if (key === FATIAO_UNASSIGNED_PROJECT_KEY) return null;
  try {
    const parsed: unknown = JSON.parse(key);
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") {
      return null;
    }
    return {
      environmentId: parsed[0] as EnvironmentId,
      projectId: parsed[1] as ProjectId,
    };
  } catch {
    return null;
  }
}

export function fatiaoCardOwnership(
  card: Pick<FatiaoCard, "project" | "target" | "pendingDispatch">,
): FatiaoProjectRef | null {
  if (card.project !== undefined) return card.project;
  const fallback = card.pendingDispatch?.target ?? card.target;
  if (fallback === null || fallback === undefined) return null;
  return {
    environmentId: fallback.environmentId,
    projectId: fallback.projectId,
    ...(fallback.projectTitle === undefined ? {} : { projectTitle: fallback.projectTitle }),
  };
}

export function fatiaoProjectColorClass(title: string, project: EnvironmentProject | null): string {
  const identity = deriveProjectIdentity(title);
  const iconColor =
    project?.projectIcon !== null &&
    project?.projectIcon !== undefined &&
    project.projectIcon.kind !== "emoji"
      ? project.projectIcon.color
      : identity.color;
  const color = PROJECT_ICON_COLORS.find((entry) => entry.value === iconColor);
  return color?.className ?? "text-muted-foreground";
}

export function fatiaoProjectOption(project: EnvironmentProject): FatiaoProjectOption {
  return {
    key: fatiaoTargetKey({ environmentId: project.environmentId, projectId: project.id }),
    isUnassigned: false,
    label: project.title,
    colorClassName: fatiaoProjectColorClass(project.title, project),
    project,
    ref: {
      environmentId: project.environmentId,
      projectId: project.id,
      projectTitle: project.title,
    },
  };
}

export function fatiaoUnassignedProjectOption(): FatiaoProjectOption {
  return {
    key: FATIAO_UNASSIGNED_PROJECT_KEY,
    isUnassigned: true,
    label: "",
    colorClassName: "text-muted-foreground/60",
    project: null,
    ref: null,
  };
}

function isDataProject(project: EnvironmentProject, config: FatiaoConfig | null): boolean {
  return (
    config !== null &&
    project.environmentId === config.environmentId &&
    project.id === config.projectId
  );
}

export function buildFatiaoProjectOptions(input: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly cards?: ReadonlyArray<FatiaoCard>;
  readonly config: FatiaoConfig | null;
  readonly includeReferenced?: boolean;
  readonly includeUnassigned?: boolean;
}): ReadonlyArray<FatiaoProjectOption> {
  const { projects, cards, config } = input;
  const optionsByKey = new Map<string, FatiaoProjectOption>();
  for (const project of projects) {
    if (
      project.archivedAt !== null ||
      project.isScratch === true ||
      isDataProject(project, config)
    ) {
      continue;
    }
    const option = fatiaoProjectOption(project);
    optionsByKey.set(option.key, option);
  }
  if (input.includeReferenced === true && cards !== undefined) {
    for (const card of cards) {
      if (card.deletedAt !== null) continue;
      const target = fatiaoCardOwnership(card);
      if (target === null) continue;
      const key = fatiaoTargetKey(target);
      if (optionsByKey.has(key)) continue;
      const project =
        projects.find(
          (candidate) =>
            candidate.environmentId === target.environmentId && candidate.id === target.projectId,
        ) ?? null;
      const label = project?.title ?? target.projectTitle ?? String(target.projectId);
      optionsByKey.set(key, {
        key,
        isUnassigned: false,
        label,
        colorClassName: fatiaoProjectColorClass(label, project),
        project,
        ref: {
          environmentId: target.environmentId,
          projectId: target.projectId,
          ...(project === null && target.projectTitle === undefined ? {} : { projectTitle: label }),
        },
      });
    }
  }
  const sorted = [...optionsByKey.values()].sort((left, right) =>
    left.label.localeCompare(right.label),
  );
  return input.includeUnassigned === true ? [fatiaoUnassignedProjectOption(), ...sorted] : sorted;
}
