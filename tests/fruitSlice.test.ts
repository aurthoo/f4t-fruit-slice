import { describe, expect, test } from "vitest";
import {
  COMBO_WINDOW,
  H,
  bladeSweep,
  createWorld,
  startGame,
  update,
  type FruitItem,
  type FruitSliceWorld,
} from "../src/utils/fruitSlice";

function addFruit(world: FruitSliceWorld, overrides: Partial<FruitItem> = {}): FruitItem {
  const item: FruitItem = {
    x: 240,
    y: 320,
    vx: 0,
    vy: 0,
    r: 24,
    bomb: false,
    kind: 0,
    rot: 0,
    vr: 0,
    ...overrides,
  };
  world.items.push(item);
  return item;
}

describe("fruit slice setup", () => {
  test("creates a ready world with three lives and no fruit", () => {
    const world = createWorld(120);

    expect(world.phase).toBe("ready");
    expect(world.score).toBe(0);
    expect(world.lives).toBe(3);
    expect(world.best).toBe(120);
    expect(world.items).toHaveLength(0);
  });

  test("startGame resets the world and begins play", () => {
    const world = createWorld(0);
    world.score = 42;
    world.lives = 1;
    addFruit(world);

    startGame(world);

    expect(world.phase).toBe("playing");
    expect(world.score).toBe(0);
    expect(world.lives).toBe(3);
    expect(world.items).toHaveLength(0);
  });
});

describe("fruit slicing", () => {
  test("a blade slice removes a fruit, scores one point, and splits it in two", () => {
    const world = createWorld(0);
    startGame(world);
    addFruit(world);

    const { events, result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result).toBeNull();
    expect(world.score).toBe(1);
    expect(world.items).toHaveLength(0);
    expect(world.halves).toHaveLength(2);
    expect(events.some((event) => event.type === "slice")).toBe(true);
  });

  test("a blade slice on a bomb costs a life and creates sparks", () => {
    const world = createWorld(0);
    startGame(world);
    addFruit(world, { bomb: true });

    const { events, result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result).toBeNull();
    expect(world.lives).toBe(2);
    expect(world.items).toHaveLength(0);
    expect(world.halves).toHaveLength(0);
    expect(world.sparks).toHaveLength(22);
    expect(events.some((event) => event.type === "boom")).toBe(true);
  });
});

describe("misses and game over", () => {
  test("a fruit that falls off screen costs a life and stays playing", () => {
    const world = createWorld(0);
    startGame(world);
    addFruit(world, { y: H + 10, vy: 100 });

    const { events, result } = update(world, 1);

    expect(result).toBeNull();
    expect(world.lives).toBe(2);
    expect(world.items).toHaveLength(0);
    expect(events.some((event) => event.type === "miss")).toBe(true);
  });

  test("losing the last life ends the game with a miss result", () => {
    const world = createWorld(50);
    startGame(world);
    world.lives = 1;
    addFruit(world, { y: H + 10, vy: 100 });

    const { result } = update(world, 1);

    expect(result).not.toBeNull();
    expect(result?.reason).toBe("miss");
    expect(result?.score).toBe(0);
    expect(result?.best).toBe(50);
    expect(result?.isRecord).toBe(false);
    expect(result?.medal).toBe("🥉");
    expect(world.phase).toBe("over");
  });

  test("a bomb that takes the last life ends the game with a bomb result", () => {
    const world = createWorld(0);
    startGame(world);
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result?.reason).toBe("bomb");
    expect(world.phase).toBe("over");
  });
});

describe("spawning", () => {
  test("the first wave spawns fruit below the canvas", () => {
    const world = createWorld(0);
    startGame(world);
    world.spawnT = 1;

    const { result } = update(world, 1);

    expect(result).toBeNull();
    expect(world.waveN).toBe(1);
    expect(world.items.length).toBeGreaterThan(0);
    expect(world.items.every((item) => item.y > H)).toBe(true);
  });
});

describe("combos", () => {
  test("three fruits in one swipe award a combo bonus when the window closes", () => {
    const world = createWorld(0);
    startGame(world);
    addFruit(world, { x: 180, y: 320 });
    addFruit(world, { x: 240, y: 320 });
    addFruit(world, { x: 300, y: 320 });

    const first = bladeSweep(world, 150, 320, 330, 320);

    expect(first.result).toBeNull();
    expect(world.score).toBe(3);
    expect(world.slicedInSwipe).toBe(3);

    const second = update(world, COMBO_WINDOW + 1);

    expect(second.result).toBeNull();
    expect(world.score).toBe(6);
    expect(second.events.some((event) => event.type === "combo")).toBe(true);
  });

  test("fewer than three slices do not award a combo", () => {
    const world = createWorld(0);
    startGame(world);
    addFruit(world, { x: 220, y: 320 });
    addFruit(world, { x: 260, y: 320 });

    bladeSweep(world, 200, 320, 280, 320);
    const result = update(world, COMBO_WINDOW + 1);

    expect(result.result).toBeNull();
    expect(world.score).toBe(2);
  });
});

describe("game over results", () => {
  test("a new best gets the crown and updates the stored best", () => {
    const world = createWorld(100);
    startGame(world);
    world.score = 150;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result?.isRecord).toBe(true);
    expect(result?.best).toBe(150);
    expect(result?.medal).toBe("👑");
    expect(world.best).toBe(150);
  });

  test("a non-record below 30 points gets a bronze medal", () => {
    const world = createWorld(100);
    startGame(world);
    world.score = 20;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result?.isRecord).toBe(false);
    expect(result?.medal).toBe("🥉");
  });

  test("a non-record of 30 points or more gets a gold medal", () => {
    const world = createWorld(100);
    startGame(world);
    world.score = 40;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320);

    expect(result?.isRecord).toBe(false);
    expect(result?.medal).toBe("🥇");
  });
});