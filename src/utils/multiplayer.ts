import type {
  FruitHalf,
  FruitItem,
  FruitSliceWorld,
  FloatText,
  Spark,
} from "./fruitSlice";

export type Seat = 0 | 1 | 2;
export type SessionPhase = "lobby" | "playing" | "over" | "paused";
export type SessionReason = "none" | "opponent-left" | "host-left";

export interface SeatPlayer {
  id: string;
  role: "OWNER" | "GUEST";
  seat: Seat;
  ready: boolean;
  present: boolean;
}

export interface SessionSnapshot {
  epoch: number;
  revision: number;
  phase: SessionPhase;
  reason: SessionReason;
  players: SeatPlayer[];
  world: FruitSliceWorld;
}

export type ClientMessage =
  | { type: "READY" }
  | { type: "UNREADY" }
  | { type: "SWEEP"; x1: number; y1: number; x2: number; y2: number }
  | { type: "RESYNC" };

export type ServerMessage =
  | { type: "STATE"; snapshot: SessionSnapshot }
  | { type: "ERROR"; reason: string };

export interface ResolvedSeats {
  players: SeatPlayer[];
  mySeat: Seat;
  ownerId: string | null;
  guestId: string | null;
  conflict: boolean;
}

export function resolveSeats(
  me: { id: string; role: "OWNER" | "GUEST" } | null,
  remote: { id: string; role: "OWNER" | "GUEST" }[],
): ResolvedSeats {
  if (!me) {
    return {
      players: [],
      mySeat: 0,
      ownerId: null,
      guestId: null,
      conflict: false,
    };
  }

  const seen = new Set<string>();
  const uniqueRemote = remote.filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });

  const owners = uniqueRemote.filter((entry) => entry.role === "OWNER");
  const guests = uniqueRemote.filter((entry) => entry.role === "GUEST");

  const conflict =
    owners.length > 1 ||
    (me.role === "OWNER" && owners.some((entry) => entry.id !== me.id));

  const ownerId = conflict
    ? null
    : me.role === "OWNER"
      ? me.id
      : (owners[0]?.id ?? null);

  const guestId = guests[0]?.id ?? null;
  const players: SeatPlayer[] = [];

  if (ownerId) {
    players.push({ id: ownerId, role: "OWNER", seat: 1, ready: false, present: true });
  }
  if (guestId && guestId !== ownerId) {
    players.push({ id: guestId, role: "GUEST", seat: 2, ready: false, present: true });
  }
  for (const entry of uniqueRemote) {
    if (players.some((player) => player.id === entry.id)) continue;
    players.push({ ...entry, seat: 0, ready: false, present: true });
  }
  if (!players.some((player) => player.id === me.id)) {
    players.push({ ...me, seat: 0, ready: false, present: true });
  }

  const mySeat = players.find((player) => player.id === me.id)?.seat ?? 0;

  return {
    players,
    mySeat,
    ownerId,
    guestId: guestId && guestId !== ownerId ? guestId : null,
    conflict,
  };
}

export function resolveGuestProvisional(
  me: { id: string; role: "OWNER" | "GUEST" },
  remote: { id: string; role: "OWNER" | "GUEST" }[],
): ResolvedSeats {
  // Before the owner's first snapshot a guest cannot know whether it was the
  // first guest, so it optimistically takes seat 2. The snapshot corrects it.
  const owner = remote.find((entry) => entry.role === "OWNER") ?? null;
  const players: SeatPlayer[] = [];
  if (owner) {
    players.push({ id: owner.id, role: "OWNER", seat: 1, ready: false, present: true });
  }
  players.push({ id: me.id, role: "GUEST", seat: 2, ready: false, present: true });
  for (const entry of remote) {
    if (entry.role !== "GUEST" || entry.id === me.id) continue;
    players.push({ ...entry, seat: 0, ready: false, present: true });
  }
  return {
    players,
    mySeat: 2,
    ownerId: owner?.id ?? null,
    guestId: me.id,
    conflict: false,
  };
}

export function buildLatchedPlayers(
  me: { id: string; role: "OWNER" | "GUEST" },
  remote: { id: string; role: "OWNER" | "GUEST" }[],
  seatedGuestId: string | null,
  previousPlayers: SeatPlayer[],
): SeatPlayer[] {
  const owner =
    me.role === "OWNER"
      ? me
      : remote.find((entry) => entry.role === "OWNER") ?? null;
  if (!owner) return [];

  const remoteById = new Map(remote.map((entry) => [entry.id, entry]));
  const previousById = new Map(previousPlayers.map((player) => [player.id, player]));
  const players: SeatPlayer[] = [
    {
      id: owner.id,
      role: "OWNER",
      seat: 1,
      ready: previousById.get(owner.id)?.ready ?? false,
      present: true,
    },
  ];

  if (seatedGuestId) {
    players.push({
      id: seatedGuestId,
      role: "GUEST",
      seat: 2,
      ready: previousById.get(seatedGuestId)?.ready ?? false,
      present: seatedGuestId === me.id || remoteById.has(seatedGuestId),
    });
  }

  for (const entry of remote) {
    if (players.some((player) => player.id === entry.id)) continue;
    players.push({
      ...entry,
      seat: 0,
      ready: previousById.get(entry.id)?.ready ?? false,
      present: true,
    });
  }

  if (!players.some((player) => player.id === me.id)) {
    players.push({ ...me, seat: 0, ready: false, present: true });
  }

  return players;
}

export function canStart(players: SeatPlayer[]): boolean {
  const host = players.find((player) => player.seat === 1);
  const guest = players.find((player) => player.seat === 2);
  return Boolean(host && guest && host.ready && guest.ready);
}

export function startBlockReason(
  players: SeatPlayer[],
  mySeat: Seat,
  isOwner: boolean,
): string {
  if (mySeat === 0) return "Spectator";
  const me = players.find((player) => player.seat === mySeat);
  const host = players.find((player) => player.seat === 1);
  const guest = players.find((player) => player.seat === 2);
  if (!host) return "Waiting for host";
  if (!guest) return "Waiting for opponent";
  if (!host.ready) return "Waiting for host to ready";
  if (!guest.ready) {
    return isOwner ? "Waiting for opponent to ready" : "Press READY to start";
  }
  if (!me?.ready) {
    return isOwner ? "Waiting for opponent to ready" : "Press READY to start";
  }
  return isOwner ? "Start" : "Waiting for host to start";
}

export function isNewerSnapshot(
  candidate: SessionSnapshot,
  current: SessionSnapshot | null,
): boolean {
  if (!current) return true;
  return (
    candidate.epoch > current.epoch ||
    (candidate.epoch === current.epoch &&
      candidate.revision > current.revision)
  );
}

const PHASES = new Set(["lobby", "playing", "over", "paused"]);
const REASONS = new Set(["none", "opponent-left", "host-left"]);
const WORLD_PHASES = new Set(["ready", "playing", "over"]);
const SEATS = new Set<number>([0, 1, 2]);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidPlayer(value: unknown): value is { id: string; score: number } {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    entry.id.length > 0 &&
    isFiniteNumber(entry.score) &&
    entry.score >= 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidFruit(value: unknown): value is FruitItem {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.vx) &&
    isFiniteNumber(value.vy) &&
    isFiniteNumber(value.r) &&
    value.r > 0 &&
    isFiniteNumber(value.rot) &&
    isFiniteNumber(value.vr) &&
    typeof value.bomb === "boolean" &&
    Number.isInteger(value.kind) &&
    (value.kind as number) >= 0
  );
}

function isValidHalf(value: unknown): value is FruitHalf {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.vx) &&
    isFiniteNumber(value.vy) &&
    isFiniteNumber(value.r) &&
    value.r > 0 &&
    isFiniteNumber(value.rot) &&
    isFiniteNumber(value.vr) &&
    isFiniteNumber(value.life)
  );
}

function isValidSpark(value: unknown): value is Spark {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.vx) &&
    isFiniteNumber(value.vy) &&
    isFiniteNumber(value.life)
  );
}

function isValidFloat(value: unknown): value is FloatText {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.life) &&
    typeof value.txt === "string" &&
    typeof value.c === "string"
  );
}

function isValidWorld(value: unknown): value is FruitSliceWorld {
  if (!isRecord(value)) return false;

  if (typeof value.phase !== "string" || !WORLD_PHASES.has(value.phase)) {
    return false;
  }
  if (!Array.isArray(value.players) || !value.players.every(isValidPlayer)) {
    return false;
  }
  if (!isFiniteNumber(value.lives)) return false;
  if (value.phase === "over") {
    if (value.lives < 0) return false;
  } else if (value.lives < 1 || value.lives > 3) {
    return false;
  }
  if (
    !Array.isArray(value.items) ||
    !value.items.every(isValidFruit)
  ) {
    return false;
  }
  if (!Array.isArray(value.halves) || !value.halves.every(isValidHalf)) {
    return false;
  }
  if (!Array.isArray(value.sparks) || !value.sparks.every(isValidSpark)) {
    return false;
  }
  if (!Array.isArray(value.floats) || !value.floats.every(isValidFloat)) {
    return false;
  }
  if (
    value.deadReason !== null &&
    value.deadReason !== "bomb" &&
    value.deadReason !== "miss"
  ) {
    return false;
  }
  if (value.winnerId !== null && typeof value.winnerId !== "string") return false;
  if (value.comboOwner !== null && typeof value.comboOwner !== "string") return false;
  if (!isFiniteNumber(value.shake) || !isFiniteNumber(value.comboT)) return false;
  if (
    !isFiniteNumber(value.slicedInSwipe) ||
    !isFiniteNumber(value.spawnT) ||
    !isFiniteNumber(value.waveN)
  ) {
    return false;
  }

  return true;
}

export function validateSnapshot(value: unknown): value is SessionSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const snapshot = value as Record<string, unknown>;

  if (
    !isFiniteNumber(snapshot.epoch) ||
    !isFiniteNumber(snapshot.revision) ||
    snapshot.epoch < 0 ||
    snapshot.revision < 0
  ) {
    return false;
  }
  if (
    typeof snapshot.phase !== "string" ||
    !PHASES.has(snapshot.phase)
  ) {
    return false;
  }
  if (
    typeof snapshot.reason !== "string" ||
    !REASONS.has(snapshot.reason)
  ) {
    return false;
  }
  if (!Array.isArray(snapshot.players)) return false;
  if (!snapshot.players.every((entry) => {
    if (typeof entry !== "object" || entry === null) return false;
    const player = entry as Record<string, unknown>;
    return (
      typeof player.id === "string" &&
      player.id.length > 0 &&
      (player.role === "OWNER" || player.role === "GUEST") &&
      typeof player.seat === "number" &&
      SEATS.has(player.seat) &&
      typeof player.ready === "boolean" &&
      typeof player.present === "boolean"
    );
  })) {
    return false;
  }
  if (new Set(snapshot.players.map((entry) => (entry as SeatPlayer).id)).size !== snapshot.players.length) {
    return false;
  }
  if (!isValidWorld(snapshot.world)) return false;

  if (snapshot.phase === "over" && snapshot.world.phase !== "over") return false;
  if (snapshot.phase === "playing" && snapshot.world.phase !== "playing") return false;
  if (snapshot.phase === "lobby" && snapshot.world.phase !== "ready") return false;

  return true;
}