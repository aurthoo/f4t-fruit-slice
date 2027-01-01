import { describe, expect, it } from "vitest";
import { getCanvasScale } from "../src/utils/canvasScale";

describe("getCanvasScale", () => {
  it("keeps native DPR up to the two-times backing scale", () => {
    expect(getCanvasScale(1)).toBe(1);
    expect(getCanvasScale(1.5)).toBe(1.5);
    expect(getCanvasScale(2)).toBe(2);
  });

  it("caps high-DPI backing buffers at two times and defaults invalid values to one", () => {
    expect(getCanvasScale(3)).toBe(2);
    expect(getCanvasScale(0)).toBe(1);
    expect(getCanvasScale(Number.NaN)).toBe(1);
  });
});
