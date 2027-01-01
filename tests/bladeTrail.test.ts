import { describe, expect, it } from "vitest";
import { expireBladePoints, type TimedPoint } from "../src/utils/bladeTrail";

interface TestPoint extends TimedPoint {
  x?: number;
}

describe("expireBladePoints", () => {
  it("removes expired points in one pass and preserves the order of live points", () => {
    const points: TestPoint[] = [
      { t: 100, x: 1 },
      { t: 250, x: 2 },
      { t: 400, x: 3 },
      { t: 450, x: 4 },
    ];

    expireBladePoints(points, 500, 300);

    expect(points).toEqual([
      { t: 250, x: 2 },
      { t: 400, x: 3 },
      { t: 450, x: 4 },
    ]);
  });

  it("keeps points at the lifetime boundary and removes all points after it", () => {
    const points: TestPoint[] = [{ t: 200 }, { t: 199 }];

    expireBladePoints(points, 500, 300);
    expect(points).toEqual([{ t: 200 }]);

    expireBladePoints(points, 501, 300);
    expect(points).toEqual([]);
  });
});
