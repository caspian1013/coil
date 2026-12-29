import { describe, expect, it } from "vite-plus/test";

import { parseSpringView, springSearchFromUrl } from "./springSearch";

describe("Spring view search", () => {
  it("maps legacy board and done views onto tasks and ended", () => {
    expect(parseSpringView("mine")).toBe("mine");
    expect(parseSpringView("ended")).toBe("ended");
    expect(parseSpringView("done")).toBe("ended");
    expect(parseSpringView("tasks")).toBe("tasks");
    expect(parseSpringView("board")).toBe("tasks");
    expect(parseSpringView(undefined)).toBe("tasks");
    expect(springSearchFromUrl({ view: "done" })).toEqual({ view: "ended" });
    expect(springSearchFromUrl({})).toEqual({ view: "tasks" });
  });
});
