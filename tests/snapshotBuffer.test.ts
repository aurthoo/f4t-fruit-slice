import { describe, expect, it } from "vitest";
import { createWorld, type FruitSliceWorld } from "../src/utils/fruitSlice";
import {
  MAX_SNAPSHOTS,
  pushWorldSnapshot,
  sampleWorldSnapshots,
} from "../src/utils/snapshotBuffer";

function worldWithItemX(x: number): FruitSliceWorld {
  const world = createWorld();
  world.phase = "playing";
  world.items = [
    {
      x,
      y: 100,
      vx: 0,
      vy: 0,
      r: 20,
      bomb: false,
      kind: 1,
      rot: 0,
      vr: 0,
    },
  ];
  return world;
}

describe("snapshotBuffer", () => {
  it("keeps a bounded ring buffer", () => {
    const buffer = [];
    for (let index = 0; index < 30; index += 1) {
      pushWorldSnapshot(buffer, worldWithItemX(index), index);
    }

    expect(buffer).toHaveLength(MAX_SNAPSHOTS);
    expect(buffer[0].receivedAt).toBe(30 - MAX_SNAPSHOTS);
    expect(buffer.at(-1)?.receivedAt).toBe(29);
  });

  it("renders a fixed delay behind the newest snapshot", () => {
    const buffer = [];
    pushWorldSnapshot(buffer, worldWithItemX(0), 0);
    pushWorldSnapshot(buffer, worldWithItemX(100), 100);

    const rendered = sampleWorldSnapshots(buffer, 60);

    // Render delay is 32 ms, so the sample target is 28 ms into the 100 ms gap.
    expect(rendered?.items[0].x).toBeCloseTo(28);
  });

  it("falls back to a single snapshot without mutating it", () => {
    const buffer = [];
    const world = worldWithItemX(42);
    pushWorldSnapshot(buffer, world, 10);

    const rendered = sampleWorldSnapshots(buffer, 1000);

    expect(rendered).not.toBe(world);
    expect(rendered?.items[0].x).toBe(42);
    expect(world.items[0].x).toBe(42);
  });

  it("does not interpolate across a discrete membership change", () => {
    const buffer = [];
    pushWorldSnapshot(buffer, worldWithItemX(0), 0);
    const replaced = worldWithItemX(100);
    replaced.items = [
      ...replaced.items,
      {
        ...replaced.items[0],
        x: 200,
        kind: 2,
      },
    ];
    pushWorldSnapshot(buffer, replaced, 100);

    const rendered = sampleWorldSnapshots(buffer, 60);

    // The item list membership changed, so the latest authoritative world wins.
    expect(rendered?.items.map((item) => item.x)).toEqual([100, 200]);
  });
});