import { describe, expect, test } from "vitest";
import { createWorld, startGame } from "../src/utils/fruitSlice";
import {
  buildLatchedPlayers,
  canStart,
  resolveGuestProvisional,
  resolveSeats,
  startBlockReason,
  validateSnapshot,
  type SessionSnapshot,
} from "../src/utils/multiplayer";

const OWNER = { id: "p1", role: "OWNER" as const };
const GUEST = { id: "p2", role: "GUEST" as const };
const OTHER_GUEST = { id: "p3", role: "GUEST" as const };

function validSnapshot(): SessionSnapshot {
  const world = createWorld();
  startGame(world, ["p1", "p2"]);
  return {
    epoch: 1,
    revision: 1,
    phase: "playing",
    reason: "none",
    players: [
      { id: "p1", role: "OWNER", seat: 1, ready: true, present: true },
      { id: "p2", role: "GUEST", seat: 2, ready: true, present: true },
    ],
    world,
  };
}

describe("resolveSeats", () => {
  test("the owner takes seat 1 and the first guest takes seat 2", () => {
    const resolved = resolveSeats(OWNER, [GUEST]);

    expect(resolved.conflict).toBe(false);
    expect(resolved.mySeat).toBe(1);
    expect(resolved.ownerId).toBe("p1");
    expect(resolved.guestId).toBe("p2");
    expect(
      resolved.players.map((player) => [player.seat, player.id]),
    ).toEqual([
      [1, "p1"],
      [2, "p2"],
    ]);
  });

  test("a later guest is a spectator, not seat 2", () => {
    const resolved = resolveSeats(GUEST, [OWNER, OTHER_GUEST]);

    expect(resolved.mySeat).toBe(0);
    expect(resolved.guestId).toBe("p3");
    expect(resolved.players.find((player) => player.id === "p2")?.seat).toBe(0);
  });

  test("two owners are a session conflict", () => {
    const resolved = resolveSeats(OWNER, [GUEST, { id: "p9", role: "OWNER" }]);

    expect(resolved.conflict).toBe(true);
    expect(resolved.mySeat).toBe(0);
  });

  test("a guest optimistically takes seat 2 before the owner's snapshot", () => {
    const resolved = resolveGuestProvisional(GUEST, [OWNER]);

    expect(resolved.mySeat).toBe(2);
    expect(resolved.ownerId).toBe("p1");
    expect(resolved.players).toEqual([
      { id: "p1", role: "OWNER", seat: 1, ready: false, present: true },
      { id: "p2", role: "GUEST", seat: 2, ready: false, present: true },
    ]);
  });
});

describe("buildLatchedPlayers", () => {
  test("keeps the seated guest and demotes a later guest to a spectator", () => {
    const players = buildLatchedPlayers(OWNER, [OWNER, GUEST, OTHER_GUEST], "p2", [
      { id: "p1", role: "OWNER", seat: 1, ready: true, present: true },
      { id: "p2", role: "GUEST", seat: 2, ready: true, present: true },
    ]);

    expect(players.map((player) => [player.seat, player.id, player.present])).toEqual([
      [1, "p1", true],
      [2, "p2", true],
      [0, "p3", true],
    ]);
  });

  test("keeps the seat empty when the seated guest leaves, without reseating a newcomer", () => {
    const players = buildLatchedPlayers(OWNER, [OWNER, OTHER_GUEST], "p2", [
      { id: "p1", role: "OWNER", seat: 1, ready: true, present: true },
      { id: "p2", role: "GUEST", seat: 2, ready: true, present: true },
    ]);

    expect(players.find((player) => player.id === "p2")?.present).toBe(false);
    expect(players.find((player) => player.seat === 2)?.id).toBe("p2");
    expect(players.find((player) => player.id === "p3")?.seat).toBe(0);
  });
});

describe("canStart", () => {
  const players = [
    { id: "p1", role: "OWNER" as const, seat: 1 as const, ready: true, present: true },
    { id: "p2", role: "GUEST" as const, seat: 2 as const, ready: true, present: true },
  ];

  test("both seated players must be ready", () => {
    expect(canStart(players)).toBe(true);
    expect(
      canStart(players.map((player) =>
        player.id === "p2" ? { ...player, ready: false } : player,
      )),
    ).toBe(false);
  });

  test("an open seat blocks the start", () => {
    expect(canStart(players.slice(0, 1))).toBe(false);
  });
});

describe("startBlockReason", () => {
  const host = { id: "p1", role: "OWNER" as const, seat: 1 as const, ready: true, present: true };
  const guest = { id: "p2", role: "GUEST" as const, seat: 2 as const, ready: false, present: true };

  test("names the blocked readiness for each role", () => {
    expect(startBlockReason([host, guest], 1, true)).toBe(
      "Waiting for opponent to ready",
    );
    expect(
      startBlockReason([{ ...host, ready: false }, guest], 1, true),
    ).toBe("Waiting for host to ready");
    expect(startBlockReason([host, guest], 2, false)).toBe(
      "Press READY to start",
    );
    expect(
      startBlockReason([host, { ...guest, ready: true }], 2, false),
    ).toBe("Waiting for host to start");
  });

  test("returns Start for the host when both are ready", () => {
    expect(
      startBlockReason([host, { ...guest, ready: true }], 1, true),
    ).toBe("Start");
  });
});

test("spectators do not block the start", () => {
  const players = [
    { id: "p1", role: "OWNER" as const, seat: 1 as const, ready: true, present: true },
    { id: "p2", role: "GUEST" as const, seat: 2 as const, ready: true, present: true },
    { id: "p3", role: "GUEST" as const, seat: 0 as const, ready: false, present: true },
  ];

  expect(canStart(players)).toBe(true);
});

describe("validateSnapshot", () => {
  test("accepts a well-formed playing snapshot", () => {
    expect(validateSnapshot(validSnapshot())).toBe(true);
  });

  test("rejects a shared life out of range", () => {
    const snapshot = validSnapshot();
    expect(
      validateSnapshot({ ...snapshot, world: { ...snapshot.world, lives: 99 } }),
    ).toBe(false);
  });

  test("accepts an over snapshot with zero shared lives", () => {
    const snapshot = validSnapshot();
    expect(
      validateSnapshot({
        ...snapshot,
        phase: "over",
        world: {
          ...snapshot.world,
          phase: "over",
          lives: 0,
          deadReason: "miss",
          winnerId: null,
        },
      }),
    ).toBe(true);
  });

  test("rejects duplicate player ids", () => {
    const snapshot = validSnapshot();
    expect(
      validateSnapshot({
        ...snapshot,
        players: [...snapshot.players, snapshot.players[0]],
      }),
    ).toBe(false);
  });

  test("rejects a playing snapshot whose world is not playing", () => {
    const snapshot = validSnapshot();
    expect(
      validateSnapshot({
        ...snapshot,
        world: { ...snapshot.world, phase: "ready" },
      }),
    ).toBe(false);
  });

  test("rejects a missing present flag", () => {
    const snapshot = validSnapshot();
    const players = snapshot.players.map((player) => ({
      id: player.id,
      role: player.role,
      seat: player.seat,
      ready: player.ready,
    }));
    expect(validateSnapshot({ ...snapshot, players })).toBe(false);
  });

  test("rejects a lobby snapshot whose world is still playing", () => {
    const snapshot = validSnapshot();
    expect(
      validateSnapshot({
        ...snapshot,
        phase: "lobby",
        world: { ...snapshot.world, phase: "playing" },
      }),
    ).toBe(false);
  });

  test("rejects a snapshot with a non-finite fruit position", () => {
    const snapshot = validSnapshot();
    const world = {
      ...snapshot.world,
      items: [
        {
          x: Number.NaN,
          y: 100,
          vx: 0,
          vy: 0,
          r: 24,
          bomb: false,
          kind: 0,
          rot: 0,
          vr: 0,
        },
      ],
    };
    expect(validateSnapshot({ ...snapshot, world })).toBe(false);
  });
});