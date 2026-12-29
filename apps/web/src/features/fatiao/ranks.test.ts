import { describe, expect, it } from "vite-plus/test";

import { moveRankedId, rankBetween, rebalanceRanks, sortByRank, topRankForLane } from "./ranks";

const cards = [
  { id: "b", rank: 2048, createdAt: "2026-12-29T04:00:01.000Z" },
  { id: "a", rank: 1024, createdAt: "2026-12-29T04:00:00.000Z" },
  { id: "c", rank: 2048, createdAt: "2026-12-29T04:00:00.000Z" },
];

describe("Fatiao ranks", () => {
  it("sorts by rank, then creation time and id", () => {
    expect(sortByRank(cards).map((card) => card.id)).toEqual(["a", "c", "b"]);
  });

  it("places a new card at the top of a lane", () => {
    expect(topRankForLane([])).toBe(1024);
    expect(topRankForLane(cards)).toBe(0);
  });

  it("finds a rank between neighbors and asks for rebalance when they are too close", () => {
    expect(rankBetween(null, null)).toBe(1024);
    expect(rankBetween(null, 1024)).toBe(0);
    expect(rankBetween(1024, null)).toBe(2048);
    expect(rankBetween(1024, 2048)).toBe(1536);
    expect(rankBetween(1, 1.000_000_1)).toBeNull();
    expect(rankBetween(2048, 1024)).toBeNull();
  });

  it("rebalances a lane and moves an id before another", () => {
    expect([...rebalanceRanks(["a", "b", "c"]).entries()]).toEqual([
      ["a", 1024],
      ["b", 2048],
      ["c", 3072],
    ]);
    expect(moveRankedId(["a", "b", "c"], "c", "b")).toEqual(["a", "c", "b"]);
    expect(moveRankedId(["a", "b", "c"], "c", null)).toEqual(["a", "b", "c"]);
  });
});
