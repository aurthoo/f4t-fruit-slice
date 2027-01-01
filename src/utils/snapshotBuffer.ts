import type { FruitSliceWorld } from "./fruitSlice";
import { interpolateWorld } from "./snapshotInterpolation";

export interface WorldSnapshot {
  world: FruitSliceWorld;
  receivedAt: number;
}

export const MAX_SNAPSHOTS = 12;
export const RENDER_DELAY_MS = 32;

export function cloneWorld(world: FruitSliceWorld): FruitSliceWorld {
  return {
    ...world,
    players: world.players.map((player) => ({ ...player })),
    items: world.items.map((item) => ({ ...item })),
    halves: world.halves.map((half) => ({ ...half })),
    sparks: world.sparks.map((spark) => ({ ...spark })),
    floats: world.floats.map((floater) => ({ ...floater })),
  };
}

export function pushWorldSnapshot(
  buffer: WorldSnapshot[],
  world: FruitSliceWorld,
  receivedAt: number,
): void {
  buffer.push({ world: cloneWorld(world), receivedAt });
  if (buffer.length > MAX_SNAPSHOTS) {
    buffer.splice(0, buffer.length - MAX_SNAPSHOTS);
  }
}

/**
 * Render a bounded time behind the newest accepted snapshot. Returns a render
 * copy; never mutates the buffer or the authoritative latest world.
 */
export function sampleWorldSnapshots(
  buffer: WorldSnapshot[],
  now: number,
): FruitSliceWorld | null {
  const newest = buffer[buffer.length - 1];
  if (!newest) return null;

  const targetTime = now - RENDER_DELAY_MS;
  let before: WorldSnapshot | undefined;
  let after: WorldSnapshot | undefined;

  for (const snapshot of buffer) {
    if (snapshot.receivedAt <= targetTime) before = snapshot;
    if (snapshot.receivedAt >= targetTime) {
      after = snapshot;
      break;
    }
  }

  if (!before) return cloneWorld(buffer[0].world);
  if (!after) return cloneWorld(newest.world);
  if (before === after) return cloneWorld(after.world);

  const duration = after.receivedAt - before.receivedAt;
  if (duration <= 0) return cloneWorld(after.world);

  const alpha = (targetTime - before.receivedAt) / duration;
  return interpolateWorld(before.world, after.world, alpha, 0);
}