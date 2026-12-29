export type SpringView = "board" | "mine" | "done";

export function parseSpringView(value: unknown): SpringView {
  return value === "mine" || value === "done" ? value : "board";
}

export function springSearchFromUrl(search: Record<string, unknown>): {
  readonly view: SpringView;
} {
  return { view: parseSpringView(search.view) };
}
