export type SpringView = "tasks" | "mine" | "ended";

export function parseSpringView(value: unknown): SpringView {
  if (value === "mine") return "mine";
  if (value === "ended" || value === "done") return "ended";
  return "tasks";
}

export function springSearchFromUrl(search: Record<string, unknown>): {
  readonly view: SpringView;
} {
  return { view: parseSpringView(search.view) };
}
