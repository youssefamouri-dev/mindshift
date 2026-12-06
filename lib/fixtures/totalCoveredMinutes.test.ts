import { describe, it, expect } from "vitest";
import { totalCoveredMinutes } from "./totalCoveredMinutes";

describe("totalCoveredMinutes", () => {
  it("returns 0 for empty input", () => {
    expect(totalCoveredMinutes([])).toBe(0);
  });

  it("handles disjoint intervals", () => {
    expect(totalCoveredMinutes([[8, 10], [1, 4]])).toBe(5);
  });

  it("handles overlapping intervals", () => {
    expect(totalCoveredMinutes([[4, 8], [1, 5]])).toBe(7);
  });

  it("handles nested and duplicated intervals", () => {
    expect(totalCoveredMinutes([[3, 4], [1, 8], [1, 8]])).toBe(7);
  });

  it("handles touching intervals", () => {
    expect(totalCoveredMinutes([[3, 5], [1, 3]])).toBe(4);
  });

  it("handles zero-length intervals", () => {
    expect(totalCoveredMinutes([[2, 2], [5, 5]])).toBe(0);
  });

  it("handles negative endpoints", () => {
    expect(totalCoveredMinutes([[-5, -1], [-3, 2], [4, 5]])).toBe(8);
  });

  it("leaves the outer input array in original order", () => {
    const input: Array<readonly [number, number]> = [[8, 10], [1, 4]];
    totalCoveredMinutes(input);
    expect(input[0]).toEqual([8, 10]);
    expect(input[1]).toEqual([1, 4]);
  });

  it("leaves each pair's endpoints unchanged", () => {
    const pair: readonly [number, number] = [8, 10];
    const input = [pair];
    totalCoveredMinutes(input);
    expect(input[0][0]).toBe(8);
    expect(input[0][1]).toBe(10);
  });
});
