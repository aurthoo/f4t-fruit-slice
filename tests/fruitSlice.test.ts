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

const HOST = "host";
const GUEST = "guest";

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

function startTwoPlayers(world: FruitSliceWorld): void {
  startGame(world, [HOST, GUEST]);
}

function score(world: FruitSliceWorld, id: string): number {
  return world.players.find((player) => player.id === id)?.score ?? 0;
}

describe("fruit slice setup", () => {
  test("creates a ready world with three lives and no players or fruit", () => {
    const world = createWorld();

    expect(world.phase).toBe("ready");
    expect(world.players).toHaveLength(0);
    expect(world.lives).toBe(3);
    expect(world.items).toHaveLength(0);
  });

  test("startGame resets the world and registers both players", () => {
    const world = createWorld();
    world.players.push({ id: HOST, score: 42 });
    world.lives = 1;
    addFruit(world);

    startGame(world, [HOST, GUEST]);

    expect(world.phase).toBe("playing");
    expect(world.players).toEqual([
      { id: HOST, score: 0 },
      { id: GUEST, score: 0 },
    ]);
    expect(world.lives).toBe(3);
    expect(world.items).toHaveLength(0);
  });
});

describe("fruit slicing", () => {
  test("a blade slice removes a fruit, scores one point for the slicer, and splits it", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world);

    const { events, result } = bladeSweep(
      world,
      200,
      320,
      280,
      320,
      HOST,
    );

    expect(result).toBeNull();
    expect(score(world, HOST)).toBe(1);
    expect(score(world, GUEST)).toBe(0);
    expect(world.items).toHaveLength(0);
    expect(world.halves).toHaveLength(2);
    expect(events.some((event) => event.type === "slice")).toBe(true);
  });

  test("a guest cannot score with the host's blade id and vice versa", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world);

    const { events } = bladeSweep(world, 200, 320, 280, 320, "spectator");

    expect(events).toHaveLength(0);
    expect(world.items).toHaveLength(1);
    expect(score(world, HOST)).toBe(0);
    expect(score(world, GUEST)).toBe(0);
  });

  test("a blade slice on a bomb costs a shared life and creates sparks", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { bomb: true });

    const { events, result } = bladeSweep(
      world,
      200,
      320,
      280,
      320,
      GUEST,
    );

    expect(result).toBeNull();
    expect(world.lives).toBe(2);
    expect(score(world, HOST)).toBe(0);
    expect(score(world, GUEST)).toBe(0);
    expect(world.items).toHaveLength(0);
    expect(world.halves).toHaveLength(0);
    expect(world.sparks).toHaveLength(22);
    expect(events.some((event) => event.type === "boom")).toBe(true);
  });
});

describe("misses and game over", () => {
  test("a fruit that falls off screen costs a shared life and stays playing", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { y: H + 200, vy: 100 });

    const { events, result } = update(world, 1);

    expect(result).toBeNull();
    expect(world.lives).toBe(2);
    expect(world.items).toHaveLength(0);
    expect(events.some((event) => event.type === "miss")).toBe(true);
  });

  test("losing the last life ends the game with a miss result and a winner", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.players[0].score = 10;
    world.players[1].score = 5;
    world.lives = 1;
    addFruit(world, { y: H + 200, vy: 100 });

    const { result } = update(world, 1);

    expect(result).not.toBeNull();
    expect(result?.reason).toBe("miss");
    expect(result?.winnerId).toBe(HOST);
    expect(result?.medal).toBe("🥉");
    expect(result?.scores).toEqual([
      { id: HOST, score: 10 },
      { id: GUEST, score: 5 },
    ]);
    expect(world.phase).toBe("over");
  });

  test("a bomb that takes the last life ends the game with a bomb result", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320, HOST);

    expect(result?.reason).toBe("bomb");
    expect(world.phase).toBe("over");
  });
});

describe("spawning", () => {
  test("the first wave spawns fruit below the canvas", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.spawnT = 1;

    const { result } = update(world, 1);

    expect(result).toBeNull();
    expect(world.waveN).toBe(1);
    expect(world.items.length).toBeGreaterThan(0);
    expect(world.items.every((item) => item.y > H)).toBe(true);
  });
});

describe("combos", () => {
  test("three fruits in one swipe award a combo bonus only to the slicer", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { x: 180, y: 320 });
    addFruit(world, { x: 240, y: 320 });
    addFruit(world, { x: 300, y: 320 });

    const first = bladeSweep(world, 150, 320, 330, 320, HOST);

    expect(first.result).toBeNull();
    expect(score(world, HOST)).toBe(3);
    expect(score(world, GUEST)).toBe(0);
    expect(world.slicedInSwipe).toBe(3);

    const second = update(world, COMBO_WINDOW + 1);

    expect(second.result).toBeNull();
    expect(score(world, HOST)).toBe(6);
    expect(score(world, GUEST)).toBe(0);
    expect(second.events.some((event) => event.type === "combo")).toBe(true);
  });

  test("a combo is tracked per player", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { x: 180, y: 320 });
    addFruit(world, { x: 240, y: 320 });
    addFruit(world, { x: 300, y: 320 });

    bladeSweep(world, 150, 320, 330, 320, GUEST);

    expect(score(world, GUEST)).toBe(3);
    expect(score(world, HOST)).toBe(0);

    update(world, COMBO_WINDOW + 1);

    expect(score(world, GUEST)).toBe(6);
    expect(score(world, HOST)).toBe(0);
  });

  test("a slice by the other player resets the combo window", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { x: 180, y: 320 });
    addFruit(world, { x: 240, y: 320 });
    addFruit(world, { x: 300, y: 320 });
    addFruit(world, { x: 240, y: 420 });

    bladeSweep(world, 150, 320, 330, 320, HOST);
    bladeSweep(world, 220, 420, 260, 420, GUEST);

    update(world, COMBO_WINDOW + 1);

    expect(score(world, HOST)).toBe(3);
    expect(score(world, GUEST)).toBe(1);
  });

  test("fewer than three slices do not award a combo", () => {
    const world = createWorld();
    startTwoPlayers(world);
    addFruit(world, { x: 220, y: 320 });
    addFruit(world, { x: 260, y: 320 });

    bladeSweep(world, 200, 320, 280, 320, HOST);
    update(world, COMBO_WINDOW + 1);

    expect(score(world, HOST)).toBe(2);
  });
});

describe("game over results", () => {
  test("the higher score wins with a crown medal", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.players[0].score = 150;
    world.players[1].score = 20;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320, GUEST);

    expect(result?.winnerId).toBe(HOST);
    expect(result?.medal).toBe("👑");
    expect(result?.scores).toEqual([
      { id: HOST, score: 150 },
      { id: GUEST, score: 20 },
    ]);
  });

  test("a low score gets a bronze medal", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.players[0].score = 20;
    world.players[1].score = 5;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320, GUEST);

    expect(result?.winnerId).toBe(HOST);
    expect(result?.medal).toBe("🥉");
  });

  test("30 or more points gets a gold medal", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.players[0].score = 40;
    world.players[1].score = 10;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320, GUEST);

    expect(result?.winnerId).toBe(HOST);
    expect(result?.medal).toBe("🥇");
  });

  test("a tie is a draw with no winner", () => {
    const world = createWorld();
    startTwoPlayers(world);
    world.players[0].score = 30;
    world.players[1].score = 30;
    world.lives = 1;
    addFruit(world, { bomb: true });

    const { result } = bladeSweep(world, 200, 320, 280, 320, GUEST);

    expect(result?.winnerId).toBeNull();
    expect(result?.medal).toBe("🤝");
  });
});