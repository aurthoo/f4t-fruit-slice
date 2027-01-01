import { describe, expect, it } from "vitest";
import { createWorld, type FruitSliceWorld } from "../src/utils/fruitSlice";
import { interpolateWorld } from "../src/utils/snapshotInterpolation";

function worldWithItem(x: number): FruitSliceWorld {
  const world = createWorld();
  world.phase = "playing";
  world.items = [
    {
      x,
      y: 100,
      vx: 2,
      vy: 4,
      r: 20,
      bomb: false,
      kind: 1,
      rot: 0.2,
      vr: 0.1,
    },
  ];
  world.sparks = [{ x, y: 40, vx: 1, vy: 0, life: 0.8 }];
  return world;
}

describe("interpolateWorld", () => {
  it("interpolates matching item and effect positions without mutating snapshots", () => {
    const previous = worldWithItem(10);
    const current = worldWithItem(30);

    const rendered = interpolateWorld(previous, current, 0.5);

    expect(rendered.items[0].x).toBe(20);
    expect(rendered.items[0].rot).toBeCloseTo(0.2);
    expect(rendered.sparks[0].x).toBe(20);
    expect(previous.items[0].x).toBe(10);
    expect(current.items[0].x).toBe(30);
    expect(rendered).not.toBe(current);
  });

  it("uses the previous and current positions at interpolation endpoints", () => {
    const previous = worldWithItem(10);
    const current = worldWithItem(30);

    expect(interpolateWorld(previous, current, 0).items[0].x).toBe(10);
    expect(interpolateWorld(previous, current, 1).items[0].x).toBe(30);
  });

  it("uses the current snapshot when entity membership changes", () => {
    const previous = worldWithItem(10);
    const current = worldWithItem(30);
    current.items.push({ ...current.items[0], x: 70 });

    const rendered = interpolateWorld(previous, current, 0.5);

    expect(rendered.items.map((item) => item.x)).toEqual([30, 70]);
  });

  it("extrapolates moving objects by no more than three frames", () => {
    const current = worldWithItem(30);

    const rendered = interpolateWorld(current, current, 1, 20);

    expect(rendered.items[0].x).toBe(36);
    expect(rendered.items[0].y).toBe(112);
    expect(rendered.items[0].rot).toBeCloseTo(0.5);
    expect(rendered.sparks[0].x).toBe(33);
  });

  it("clamps alpha and keeps all source records immutable", () => {
    const previous = worldWithItem(10);
    const current = worldWithItem(30);
    const beforePrevious = structuredClone(previous);
    const beforeCurrent = structuredClone(current);

    const rendered = interpolateWorld(previous, current, 2);

    expect(rendered.items[0].x).toBe(30);
    expect(previous).toEqual(beforePrevious);
    expect(current).toEqual(beforeCurrent);
  });
});
