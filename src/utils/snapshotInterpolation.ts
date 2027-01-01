import type {
  FruitHalf,
  FruitItem,
  FruitSliceWorld,
  FloatText,
} from "./fruitSlice";

const MAX_EXTRAPOLATION_FRAMES = 3;

function cloneWorld(world: FruitSliceWorld): FruitSliceWorld {
  return {
    ...world,
    players: world.players.map((player) => ({ ...player })),
    items: world.items.map((item) => ({ ...item })),
    halves: world.halves.map((half) => ({ ...half })),
    sparks: world.sparks.map((spark) => ({ ...spark })),
    floats: world.floats.map((floater) => ({ ...floater })),
  };
}

function sameMembership<T>(
  previous: T[],
  current: T[],
  sameEntity: (a: T, b: T) => boolean,
): boolean {
  return (
    previous.length === current.length &&
    previous.every((entity, index) => sameEntity(entity, current[index]))
  );
}

function interpolateScalar(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

function interpolateEntity<T extends { x: number; y: number }>(
  previous: T,
  current: T,
  alpha: number,
  extrapolateFrames: number,
): T {
  const rendered = {
    ...current,
    x: interpolateScalar(previous.x, current.x, alpha),
    y: interpolateScalar(previous.y, current.y, alpha),
  } as T;
  const previousValues = previous as Record<string, unknown>;
  const currentValues = current as Record<string, unknown>;
  const renderedValues = rendered as Record<string, unknown>;

  for (const key of ["rot", "r", "life"]) {
    const a = previousValues[key];
    const b = currentValues[key];
    if (typeof a === "number" && typeof b === "number") {
      renderedValues[key] = interpolateScalar(a, b, alpha);
    }
  }

  if (extrapolateFrames > 0) {
    const velocityX = currentValues.vx;
    const velocityY = currentValues.vy;
    if (typeof velocityX === "number" && typeof velocityY === "number") {
      rendered.x = current.x + velocityX * extrapolateFrames;
      rendered.y = current.y + velocityY * extrapolateFrames;
    }
    const currentRotation = currentValues.rot;
    const angularVelocity = currentValues.vr;
    if (
      typeof currentRotation === "number" &&
      typeof angularVelocity === "number"
    ) {
      renderedValues.rot = currentRotation + angularVelocity * extrapolateFrames;
    }
  }

  return rendered;
}

function sameItem(a: FruitItem, b: FruitItem): boolean {
  return a.bomb === b.bomb && a.kind === b.kind;
}

function sameHalf(a: FruitHalf, b: FruitHalf): boolean {
  return a.kind === b.kind;
}

function sameFloat(a: FloatText, b: FloatText): boolean {
  return a.txt === b.txt && a.c === b.c;
}

function compatibleWorlds(
  previous: FruitSliceWorld,
  current: FruitSliceWorld,
): boolean {
  return (
    sameMembership(previous.items, current.items, sameItem) &&
    sameMembership(previous.halves, current.halves, sameHalf) &&
    sameMembership(previous.sparks, current.sparks, () => true) &&
    sameMembership(previous.floats, current.floats, sameFloat)
  );
}

/** Create a render-only world between snapshots, with bounded velocity extrapolation. */
export function interpolateWorld(
  previous: FruitSliceWorld,
  current: FruitSliceWorld,
  alpha: number,
  extrapolateFrames = 0,
): FruitSliceWorld {
  const normalizedAlpha = Math.max(0, Math.min(1, alpha));
  const boundedExtrapolation = Math.max(
    0,
    Math.min(MAX_EXTRAPOLATION_FRAMES, extrapolateFrames),
  );
  const rendered = cloneWorld(current);

  if (!compatibleWorlds(previous, current)) return rendered;

  rendered.items = current.items.map((item, index) =>
    interpolateEntity(previous.items[index], item, normalizedAlpha, boundedExtrapolation),
  );
  rendered.halves = current.halves.map((half, index) =>
    interpolateEntity(previous.halves[index], half, normalizedAlpha, boundedExtrapolation),
  );
  rendered.sparks = current.sparks.map((spark, index) =>
    interpolateEntity(previous.sparks[index], spark, normalizedAlpha, boundedExtrapolation),
  );
  rendered.floats = current.floats.map((floater, index) =>
    interpolateEntity(previous.floats[index], floater, normalizedAlpha, boundedExtrapolation),
  );

  return rendered;
}
