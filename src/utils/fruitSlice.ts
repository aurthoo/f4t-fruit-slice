export const W = 600;
export const H = 800;
const SCALE = 1.25;
export const GRAVITY = 0.32 * SCALE;
export const MAX_LIVES = 3;
export const COMBO_WINDOW = 26;
export const COMBO_MIN = 3;

export interface FruitKindColors {
  skin: string;
  flesh: string;
  seed: string;
}

export const KINDS: readonly FruitKindColors[] = [
  { skin: "#3f9b3a", flesh: "#f2545b", seed: "#2c1a16" },
  { skin: "#f0932b", flesh: "#ffc46b", seed: "#c96a12" },
  { skin: "#d94a4a", flesh: "#ffe9c7", seed: "#7a3b2e" },
  { skin: "#e8d34a", flesh: "#fff3a8", seed: "#b9a11e" },
  { skin: "#8e5cd9", flesh: "#d9c2f5", seed: "#4d2e7a" },
  { skin: "#4ec9b0", flesh: "#d6fff5", seed: "#20786a" },
];

export type FruitKind = number;

export interface FruitItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  bomb: boolean;
  kind: FruitKind;
  rot: number;
  vr: number;
}

export interface FruitHalf {
  x: number;
  y: number;
  r: number;
  kind: FruitKind;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface FloatText {
  x: number;
  y: number;
  life: number;
  txt: string;
  c: string;
}

export type DeadReason = "bomb" | "miss";
export type GamePhase = "ready" | "playing" | "over";

export interface PlayerScore {
  id: string;
  score: number;
}

export interface GameResult {
  scores: { id: string; score: number }[];
  winnerId: string | null;
  reason: DeadReason;
  medal: string;
}

export type FruitSliceEvent =
  | { type: "slice"; kind: FruitKind }
  | { type: "combo"; count: number }
  | { type: "miss" }
  | { type: "boom" }
  | { type: "gameover"; result: GameResult };

export interface StepResult {
  events: FruitSliceEvent[];
  result: GameResult | null;
}

export interface FruitSliceWorld {
  phase: GamePhase;
  players: PlayerScore[];
  lives: number;
  items: FruitItem[];
  halves: FruitHalf[];
  sparks: Spark[];
  floats: FloatText[];
  deadReason: DeadReason | null;
  winnerId: string | null;
  comboOwner: string | null;
  shake: number;
  comboT: number;
  slicedInSwipe: number;
  spawnT: number;
  waveN: number;
}

export function createWorld(): FruitSliceWorld {
  return {
    phase: "ready",
    players: [],
    items: [],
    halves: [],
    sparks: [],
    floats: [],
    lives: MAX_LIVES,
    deadReason: null,
    winnerId: null,
    comboOwner: null,
    shake: 0,
    comboT: 0,
    slicedInSwipe: 0,
    spawnT: 40,
    waveN: 0,
  };
}

export function startGame(world: FruitSliceWorld, playerIds: string[]): void {
  world.phase = "playing";
  world.players = playerIds.map((id) => ({ id, score: 0 }));
  world.items = [];
  world.halves = [];
  world.sparks = [];
  world.floats = [];
  world.lives = MAX_LIVES;
  world.deadReason = null;
  world.winnerId = null;
  world.comboOwner = null;
  world.shake = 0;
  world.comboT = 0;
  world.slicedInSwipe = 0;
  world.spawnT = 40;
  world.waveN = 0;
}

function segmentHitsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? ((cx - x1) * dx + (cy - y1) * dy) / lengthSquared
    : 0;
  const clampedT = Math.max(0, Math.min(1, t));
  const px = x1 + dx * clampedT;
  const py = y1 + dy * clampedT;
  const dxToCenter = cx - px;
  const dyToCenter = cy - py;
  return dxToCenter * dxToCenter + dyToCenter * dyToCenter <= r * r;
}

function cutFruit(world: FruitSliceWorld, item: FruitItem, nx: number, ny: number): void {
  const px = -ny;
  const py = nx;

  for (const side of [-1, 1]) {
    world.halves.push({
      x: item.x,
      y: item.y,
      r: item.r,
      kind: item.kind,
      vx: item.vx * 0.6 + px * side * 2.3 * SCALE,
      vy: item.vy * 0.5 - 1.4 * SCALE + py * side * 2.3 * SCALE,
      rot: Math.atan2(py * side, px * side),
      vr: side * 0.05,
      life: 1,
    });
  }

  world.floats.push({
    x: item.x,
    y: item.y,
    life: 1,
    txt: "+1",
    c: "#fff6e3",
  });
}

function explodeBomb(world: FruitSliceWorld, x: number, y: number): void {
  for (let i = 0; i < 22; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (1.5 + Math.random() * 5) * SCALE;
    world.sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1,
      life: 1,
    });
  }
}

function finishWorld(world: FruitSliceWorld, reason: DeadReason): GameResult {
  world.phase = "over";
  world.deadReason = reason;
  world.winnerId = buildResult(world).winnerId;
  world.comboOwner = null;
  world.slicedInSwipe = 0;

  return buildResult(world);
}

function addScore(world: FruitSliceWorld, playerId: string, amount: number): void {
  const player = world.players.find((entry) => entry.id === playerId);
  if (player) player.score += amount;
}

function medalForScores(
  scores: { id: string; score: number }[],
  winnerId: string | null,
): string {
  if (!winnerId) return "🤝";
  const winner = scores.find((entry) => entry.id === winnerId);
  if (!winner) return "🤝";
  if (winner.score >= 50) return "👑";
  if (winner.score >= 30) return "🥇";
  return "🥉";
}

export function buildResult(world: FruitSliceWorld): GameResult {
  const scores = world.players.map((entry) => ({
    id: entry.id,
    score: entry.score,
  }));
  const top = Math.max(0, ...scores.map((entry) => entry.score));
  const winners = top > 0 ? scores.filter((entry) => entry.score === top) : [];
  const winnerId = winners.length === 1 ? winners[0].id : null;

  return {
    scores,
    winnerId,
    reason: world.deadReason ?? "miss",
    medal: medalForScores(scores, winnerId),
  };
}

export function getResult(world: FruitSliceWorld): GameResult {
  return buildResult(world);
}

export function bladeSweep(
  world: FruitSliceWorld,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  slicerId: string,
): StepResult {
  if (world.phase !== "playing") return { events: [], result: null };
  if (!world.players.some((entry) => entry.id === slicerId)) {
    return { events: [], result: null };
  }

  const events: FruitSliceEvent[] = [];
  let nx = x2 - x1;
  let ny = y2 - y1;
  const length = Math.hypot(nx, ny) || 1;
  nx /= length;
  ny /= length;

  for (let i = world.items.length - 1; i >= 0; i--) {
    const item = world.items[i];
    if (!segmentHitsCircle(x1, y1, x2, y2, item.x, item.y, item.r)) continue;

    world.items.splice(i, 1);

    if (item.bomb) {
      explodeBomb(world, item.x, item.y);
      world.lives -= 1;
      world.shake = 20 * SCALE;
      world.comboOwner = null;
      world.slicedInSwipe = 0;
      events.push({ type: "boom" });

      if (world.lives <= 0) {
        const result = finishWorld(world, "bomb");
        events.push({ type: "gameover", result });
        return { events, result };
      }
    } else {
      cutFruit(world, item, nx, ny);
      addScore(world, slicerId, 1);
      if (world.comboOwner === slicerId) {
        world.slicedInSwipe += 1;
      } else {
        world.comboOwner = slicerId;
        world.slicedInSwipe = 1;
      }
      world.comboT = COMBO_WINDOW;
      events.push({ type: "slice", kind: item.kind });
    }
  }

  return { events, result: null };
}

function totalScore(world: FruitSliceWorld): number {
  return world.players.reduce((sum, entry) => sum + entry.score, 0);
}

function difficulty(world: FruitSliceWorld): number {
  return Math.min(1, totalScore(world) / 55);
}

function spawnOne(world: FruitSliceWorld, forceFruit: boolean): void {
  const diff = difficulty(world);
  const bomb = !forceFruit && Math.random() < diff * 0.24;
  const r = bomb ? 25 * SCALE : 23 * SCALE + Math.random() * 8 * SCALE;
  const x = 74 * SCALE + Math.random() * (W - 148 * SCALE);
  const vy = -(16.5 * SCALE + Math.random() * 3.6 * SCALE);
  const vx =
    (W / 2 - x) * 0.0075 * SCALE +
    (Math.random() - 0.5) * 1.7 * SCALE;

  world.items.push({
    x,
    y: H + 48 * SCALE,
    vx,
    vy,
    r,
    bomb,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 0.1,
    kind: (Math.random() * KINDS.length) | 0,
  });
}

function spawnWave(world: FruitSliceWorld): void {
  world.waveN += 1;
  const diff = difficulty(world);
  let count = 1 + Math.floor(Math.random() * (1 + diff * 2.6));
  if (world.waveN % 5 === 0) count += 1;

  for (let i = 0; i < count; i++) {
    spawnOne(world, world.waveN < 2);
  }

  world.spawnT = Math.round(
    (78 - diff * 44) * (0.85 + Math.random() * 0.4),
  );
}

export function update(
  world: FruitSliceWorld,
  dt: number,
): StepResult {
  const events: FruitSliceEvent[] = [];

  if (world.phase !== "playing") return { events, result: null };

  if (world.spawnT > 0) {
    world.spawnT -= dt;
    if (world.spawnT <= 0) spawnWave(world);
  }

  for (let i = world.items.length - 1; i >= 0; i--) {
    const item = world.items[i];
    item.vy += GRAVITY * dt;
    item.x += item.vx * dt;
    item.y += item.vy * dt;
    item.rot += item.vr * dt;

    if (item.y - item.r > H + 70 * SCALE && item.vy > 0) {
      world.items.splice(i, 1);
      if (item.bomb) continue;

      world.lives -= 1;
      events.push({ type: "miss" });

      if (world.lives <= 0) {
        const result = finishWorld(world, "miss");
        events.push({ type: "gameover", result });
        return { events, result };
      }
    }
  }

  for (let i = world.halves.length - 1; i >= 0; i--) {
    const half = world.halves[i];
    half.vy += GRAVITY * dt;
    half.x += half.vx * dt;
    half.y += half.vy * dt;
    half.rot += half.vr * dt;
    half.life -= dt * 0.012;

    if (half.life <= 0 || half.y - half.r > H + 80 * SCALE) {
      world.halves.splice(i, 1);
    }
  }

  for (let i = world.sparks.length - 1; i >= 0; i--) {
    const spark = world.sparks[i];
    spark.vy += GRAVITY * 0.6 * dt;
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.life -= dt * 0.03;

    if (spark.life <= 0) world.sparks.splice(i, 1);
  }

  for (let i = world.floats.length - 1; i >= 0; i--) {
    const floater = world.floats[i];
    floater.y -= 1.1 * SCALE * dt;
    floater.life -= dt * 0.028;

    if (floater.life <= 0) world.floats.splice(i, 1);
  }

  if (world.comboT > 0) {
    world.comboT -= dt;
    if (world.comboT <= 0) {
      if (world.comboOwner && world.slicedInSwipe >= COMBO_MIN) {
        addScore(world, world.comboOwner, world.slicedInSwipe);
        world.floats.push({
          x: W / 2,
          y: H * 0.42,
          life: 1,
          txt: `COMBO x${world.slicedInSwipe}`,
          c: "#ffd76e",
        });
        events.push({ type: "combo", count: world.slicedInSwipe });
      }
      world.comboOwner = null;
      world.slicedInSwipe = 0;
    }
  }

  if (world.shake > 0) {
    world.shake *= 0.86;
    if (world.shake < 0.6) world.shake = 0;
  }

  return { events, result: null };
}