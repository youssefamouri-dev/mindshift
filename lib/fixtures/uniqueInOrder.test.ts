import { describe, it, expect } from "vitest";
import { uniqueInOrder } from "./uniqueInOrder";

describe("uniqueInOrder", () => {
  it("returns empty for empty input", () => {
    expect(uniqueInOrder([])).toEqual([]);
  });

  it("returns distinct IDs in first-seen order", () => {
    expect(uniqueInOrder(["b", "a", "b", "c", "a"])).toEqual(["b", "a", "c"]);
  });

  it("treats IDs as case-sensitive", () => {
    expect(uniqueInOrder(["A", "a", "A"])).toEqual(["A", "a"]);
  });

  it("leaves the input array unchanged — same length", () => {
    const input = ["b", "a", "b", "c", "a"];
    uniqueInOrder(input);
    expect(input).toHaveLength(5);
  });

  it("leaves the input array unchanged — same order", () => {
    const input = ["b", "a", "b", "c", "a"];
    uniqueInOrder(input);
    expect(input).toEqual(["b", "a", "b", "c", "a"]);
  });
});
