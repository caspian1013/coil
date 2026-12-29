export const FATIAO_RANK_STEP = 1024;
const MIN_RANK_GAP = 0.000_001;

export interface Rankable {
  readonly id: string;
  readonly rank: number;
  readonly createdAt: string;
}

export function sortByRank<T extends Rankable>(cards: ReadonlyArray<T>): ReadonlyArray<T> {
  return [...cards].sort(
    (left, right) =>
      left.rank - right.rank ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
}

export function topRankForLane<T extends Rankable>(cards: ReadonlyArray<T>): number {
  if (cards.length === 0) return FATIAO_RANK_STEP;
  return Math.min(...cards.map((card) => card.rank)) - FATIAO_RANK_STEP;
}

/** Returns null when the neighbors are too close and the lane should be rebalanced. */
export function rankBetween(previous: number | null, next: number | null): number | null {
  if (previous === null && next === null) return FATIAO_RANK_STEP;
  if (previous === null && next !== null) return next - FATIAO_RANK_STEP;
  if (previous !== null && next === null) return previous + FATIAO_RANK_STEP;
  if (previous === null || next === null) return null;
  const gap = next - previous;
  if (gap <= MIN_RANK_GAP) return null;
  return previous + gap / 2;
}

export function rebalanceRanks(orderedIds: ReadonlyArray<string>): ReadonlyMap<string, number> {
  return new Map(orderedIds.map((id, index) => [id, (index + 1) * FATIAO_RANK_STEP] as const));
}

export function moveRankedId(
  orderedIds: ReadonlyArray<string>,
  id: string,
  beforeId: string | null,
): ReadonlyArray<string> {
  const without = orderedIds.filter((candidate) => candidate !== id);
  if (beforeId === null) return [...without, id];
  const index = without.indexOf(beforeId);
  if (index === -1) return [...without, id];
  return [...without.slice(0, index), id, ...without.slice(index)];
}
