import {
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import {
  H,
  KINDS,
  W,
  update,
  type FruitSliceEvent,
  type FruitSliceWorld,
  type GameResult,
} from "../utils/fruitSlice";
import { expireBladePoints } from "../utils/bladeTrail";
import { getCanvasScale } from "../utils/canvasScale";

interface BladePoint {
  x: number;
  y: number;
  t: number;
}

const PERF_DEBUG_ENABLED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("perfDebug");

interface ScoreEntry {
  id: string;
  score: number;
}

interface FruitSliceProps {
  worldRef: RefObject<FruitSliceWorld | null>;
  renderWorldRef: RefObject<FruitSliceWorld | null>;
  role: "owner" | "guest" | "spectator";
  canSlice: boolean;
  onSweep: (x1: number, y1: number, x2: number, y2: number) => void;
  onFrame: (time: number) => void;
  onResult: (result: GameResult) => void;
  scores: ScoreEntry[];
  lives: number;
  best: number;
  myId: string | null;
  muted: boolean;
  onToggleMute: () => void;
  overlay?: ReactNode;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function drawFruitBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  kind: number,
  rot: number,
  half: boolean,
): void {
  const fruit = KINDS[kind];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  if (half) {
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = fruit.flesh;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.strokeStyle = fruit.skin;
    ctx.lineWidth = r * 0.22;
    ctx.stroke();
    ctx.fillStyle = fruit.seed;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(
        r * 0.32,
        -r * 0.34 + i * r * 0.34,
        r * 0.07,
        r * 0.12,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fruit.skin;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.32, r * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.fill();
    ctx.strokeStyle = "#6b4a22";
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.16, -r * 1.35);
    ctx.stroke();
    ctx.fillStyle = "#63b653";
    ctx.beginPath();
    ctx.ellipse(
      r * 0.42,
      -r * 1.18,
      r * 0.3,
      r * 0.16,
      -0.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
}

function drawBomb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  includeFlame = true,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = "#22222a";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.3, -r * 0.32, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,.26)";
  ctx.fill();
  ctx.strokeStyle = "#8a6a3a";
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(r * 0.1, -r * 0.95);
  ctx.quadraticCurveTo(r * 0.7, -r * 1.5, r * 0.35, -r * 1.85);
  ctx.stroke();
  if (includeFlame) {
    const flicker = 0.75 + Math.sin(performance.now() / 45 + x) * 0.15;
    ctx.fillStyle = `rgba(255,190,60,${flicker.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(r * 0.35, -r * 1.92, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

interface RenderCache {
  scale: number;
  background: HTMLCanvasElement;
  fruitSprites: HTMLCanvasElement[];
  bombSprite: HTMLCanvasElement;
}

function createLayer(width: number, height: number, scale: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx };
}

function createRenderCache(scale: number): RenderCache | null {
  const background = createLayer(W + 80, H + 80, scale);
  const spriteSize = 128;
  const bombLayer = createLayer(spriteSize, spriteSize, scale);
  if (!background || !bombLayer) return null;

  const bgCtx = background.ctx;
  const bg = bgCtx.createLinearGradient(0, 40, 0, H + 40);
  bg.addColorStop(0, "#241a30");
  bg.addColorStop(1, "#171221");
  bgCtx.fillStyle = bg;
  bgCtx.fillRect(0, 0, W + 80, H + 80);

  const glow = bgCtx.createRadialGradient(
    W / 2 + 40,
    H * 0.55 + 40,
    20,
    W / 2 + 40,
    H * 0.55 + 40,
    W * 0.8,
  );
  glow.addColorStop(0, "rgba(255,255,255,.07)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  bgCtx.fillStyle = glow;
  bgCtx.fillRect(0, 0, W + 80, H + 80);

  const fruitSprites = KINDS.map((_, kind) => {
    const layer = createLayer(spriteSize, spriteSize, scale);
    if (!layer) return null;
    drawFruitBody(layer.ctx, 64, 64, 32, kind, 0, false);
    return layer.canvas;
  });
  if (fruitSprites.some((sprite) => sprite === null)) return null;

  drawBomb(bombLayer.ctx, 64, 64, 32, false);
  return {
    scale,
    background: background.canvas,
    fruitSprites: fruitSprites as HTMLCanvasElement[],
    bombSprite: bombLayer.canvas,
  };
}

function drawBombFlame(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const flicker = 0.75 + Math.sin(performance.now() / 45 + x) * 0.15;
  ctx.fillStyle = `rgba(255,190,60,${flicker.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(x + r * 0.35, y - r * 1.92, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawFruitSlice(
  ctx: CanvasRenderingContext2D,
  world: FruitSliceWorld,
  blade: BladePoint[],
  cache: RenderCache | null,
): void {
  ctx.save();

  if (world.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * world.shake,
      (Math.random() - 0.5) * world.shake,
    );
  }

  if (cache) ctx.drawImage(cache.background, -40, -40, W + 80, H + 80);
  else ctx.fillRect(0, 0, W, H);

  for (const spark of world.sparks) {
    ctx.globalAlpha = Math.max(0, spark.life);
    ctx.fillStyle = spark.life > 0.6 ? "#ffe08a" : "#ff8a3c";
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, 3 + 3 * spark.life, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const half of world.halves) {
    ctx.globalAlpha = clamp01(half.life);
    drawFruitBody(ctx, half.x, half.y, half.r, half.kind, half.rot, true);
  }
  ctx.globalAlpha = 1;

  for (const item of world.items) {
    if (item.bomb && cache) {
      ctx.drawImage(
        cache.bombSprite,
        item.x - item.r * 2,
        item.y - item.r * 2,
        item.r * 4,
        item.r * 4,
      );
      drawBombFlame(ctx, item.x, item.y, item.r);
    } else if (!item.bomb && cache) {
      const sprite = cache.fruitSprites[item.kind];
      if (sprite) {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);
        ctx.drawImage(sprite, -item.r * 2, -item.r * 2, item.r * 4, item.r * 4);
        ctx.restore();
      } else {
        drawFruitBody(ctx, item.x, item.y, item.r, item.kind, item.rot, false);
      }
    } else if (item.bomb) drawBomb(ctx, item.x, item.y, item.r);
    else drawFruitBody(ctx, item.x, item.y, item.r, item.kind, item.rot, false);
  }

  if (blade.length > 1) {
    const now = performance.now();
    for (let i = 1; i < blade.length; i++) {
      const previous = blade[i - 1];
      const current = blade[i];
      const age = (now - current.t) / 300;
      const alpha = Math.max(0, 1 - age) * 0.9;
      if (alpha <= 0) continue;
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.lineWidth = 1 + (1 - age) * 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(previous.x, previous.y);
      ctx.lineTo(current.x, current.y);
      ctx.stroke();
    }
  }

  for (const floater of world.floats) {
    ctx.globalAlpha = clamp01(floater.life);
    ctx.fillStyle = floater.c;
    ctx.font = `800 ${floater.txt.length > 3 ? 24 : 20}px -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(floater.txt, floater.x, floater.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "start";

  ctx.restore();
}

export default function FruitSlice({
  worldRef,
  renderWorldRef,
  role,
  canSlice,
  onSweep,
  onFrame,
  onResult,
  scores,
  lives,
  best,
  myId,
  muted,
  onToggleMute,
  overlay,
}: FruitSliceProps) {
  const perfDebug = PERF_DEBUG_ENABLED;
  const renderPerfRef = useRef({
    windowStart: 0,
    frames: 0,
    intervalTotalMs: 0,
    workTotalMs: 0,
    updateTotalMs: 0,
    drawTotalMs: 0,
    intervals: [] as number[],
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bladeRef = useRef<BladePoint[]>([]);
  const holdingRef = useRef(false);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);
  const roleRef = useRef(role);
  const canSliceRef = useRef(canSlice);
  const onSweepRef = useRef(onSweep);
  const onFrameRef = useRef(onFrame);
  const onResultRef = useRef(onResult);
  const prevMyScoreRef = useRef(0);
  const prevLivesRef = useRef(lives);
  const initializedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    roleRef.current = role;
    canSliceRef.current = canSlice;
    onSweepRef.current = onSweep;
    onFrameRef.current = onFrame;
    onResultRef.current = onResult;
  }, [role, canSlice, onSweep, onFrame, onResult]);

  const beep = useCallback(
    (
      frequency: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      if (mutedRef.current) return;
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;

        audioRef.current ??= new AudioCtor();
        const audio = audioRef.current;
        if (audio.state === "suspended") void audio.resume();

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(volume, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + duration,
        );
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
      } catch {
        // Audio is optional; play continues without it.
      }
    },
    [],
  );

  // Guests hear the result of their own slices from the authoritative snapshot.
  useEffect(() => {
    if (role !== "guest") return;
    const myScore = scores.find((entry) => entry.id === myId)?.score ?? 0;

    if (!initializedRef.current) {
      prevMyScoreRef.current = myScore;
      prevLivesRef.current = lives;
      initializedRef.current = true;
      return;
    }

    if (myScore > prevMyScoreRef.current) {
      const gained = Math.min(myScore - prevMyScoreRef.current, 5);
      beep(620 + gained * 90, 0.06, "triangle", 0.07);
    }
    if (lives < prevLivesRef.current) {
      beep(90, 0.35, "sawtooth", 0.14);
    }

    prevMyScoreRef.current = myScore;
    prevLivesRef.current = lives;
  }, [scores, lives, role, myId, beep]);

  const playEvent = useCallback(
    (event: FruitSliceEvent) => {
      switch (event.type) {
        case "slice":
          beep(620 + (event.kind % 6) * 90, 0.07, "triangle", 0.08);
          break;
        case "combo":
          beep(880, 0.09, "triangle", 0.09);
          window.setTimeout(() => beep(1320, 0.11, "triangle", 0.08), 80);
          break;
        case "miss":
          beep(200, 0.16, "sine", 0.09);
          break;
        case "boom":
          beep(90, 0.4, "sawtooth", 0.16);
          window.setTimeout(() => beep(60, 0.4, "sawtooth", 0.12), 90);
          break;
        case "gameover":
          break;
      }
    },
    [beep],
  );

  const playEvents = useCallback(
    (events: FruitSliceEvent[]) => {
      for (const event of events) playEvent(event);
    },
    [playEvent],
  );

  const pointFromEvent = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ): BladePoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * W,
      y: ((event.clientY - rect.top) / rect.height) * H,
      t: performance.now(),
    };
  };

  const handlePointerDown = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!canSliceRef.current) return;
    const world = worldRef.current;
    if (!world || world.phase !== "playing") return;

    holdingRef.current = true;
    const point = pointFromEvent(event);
    if (!point) return;
    bladeRef.current.push(point);
    try {
      canvasRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; the game still works without it.
    }
  };

  const handlePointerMove = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    if (!canSliceRef.current) return;
    const world = worldRef.current;
    if (!world || world.phase !== "playing") return;

    const active = holdingRef.current || event.pointerType === "mouse";
    if (!active) return;

    const point = pointFromEvent(event);
    if (!point) return;

    const blade = bladeRef.current;
    const previous = blade.length ? blade[blade.length - 1] : null;

    if (previous) {
      const dx = point.x - previous.x;
      const dy = point.y - previous.y;
      if (dx * dx + dy * dy > 160 * 160) {
        blade.length = 0;
        blade.push(point);
        return;
      }
      onSweepRef.current(previous.x, previous.y, point.x, point.y);
    }

    blade.push(point);
    if (blade.length > 46) blade.shift();
  };

  const endHold = useCallback(() => {
    holdingRef.current = false;
  }, []);

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    endHold();
    try {
      canvasRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // The pointer may already have been released.
    }
  };

  const handlePointerCancel = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    endHold();
    try {
      canvasRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // The pointer may already have been released.
    }
  };

  const handlePointerLeave = () => {
    if (!holdingRef.current) bladeRef.current = [];
  };

  useEffect(() => {
    const endAnyPointer = () => endHold();
    window.addEventListener("pointerup", endAnyPointer);
    window.addEventListener("pointercancel", endAnyPointer);
    return () => {
      window.removeEventListener("pointerup", endAnyPointer);
      window.removeEventListener("pointercancel", endAnyPointer);
    };
  }, [endHold]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const canvasScale = () => getCanvasScale(window.devicePixelRatio);
    const fit = () => {
      const dpr = canvasScale();
      const width = Math.round(W * dpr);
      const height = Math.round(H * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return dpr;
    };
    let scale = fit();
    let renderCache = createRenderCache(scale);
    const resize = () => {
      const nextScale = fit();
      if (nextScale !== scale) {
        scale = nextScale;
        renderCache = createRenderCache(scale);
      }
    };
    window.addEventListener("resize", resize);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      const frameWorkStartedAt = perfDebug ? performance.now() : 0;
      if (canvasScale() !== scale) resize();
      const dt = Math.min((time - last) / 16.666, 2.5);
      const frameIntervalMs = time - last;
      last = time;

      const world = worldRef.current;
      if (!world) return;

      const now = performance.now();
      expireBladePoints(bladeRef.current, now);

      let updateMs = 0;
      if (roleRef.current === "owner" && world.phase === "playing") {
        const updateStartedAt = perfDebug ? performance.now() : 0;
        const { events, result } = update(world, dt);
        playEvents(events);
        if (result) onResultRef.current(result);
        if (perfDebug) updateMs = performance.now() - updateStartedAt;
      }

      onFrameRef.current(time);
      const renderWorld =
        roleRef.current === "owner"
          ? world
          : renderWorldRef.current ?? world;
      const drawStartedAt = perfDebug ? performance.now() : 0;
      drawFruitSlice(ctx, renderWorld, bladeRef.current, renderCache);
      if (perfDebug) {
        const stats = renderPerfRef.current;
        if (stats.windowStart === 0) stats.windowStart = time;
        stats.frames++;
        stats.intervalTotalMs += frameIntervalMs;
        stats.workTotalMs += performance.now() - frameWorkStartedAt;
        stats.updateTotalMs += updateMs;
        stats.drawTotalMs += performance.now() - drawStartedAt;
        stats.intervals.push(frameIntervalMs);

        const elapsedMs = time - stats.windowStart;
        if (elapsedMs >= 2000) {
          const sortedIntervals = [...stats.intervals].sort((a, b) => a - b);
          const p95Index = Math.min(
            sortedIntervals.length - 1,
            Math.floor(sortedIntervals.length * 0.95),
          );
          console.info("[FRUIT-PERF:RENDER]", {
            role: roleRef.current,
            fps: Number(((stats.frames * 1000) / elapsedMs).toFixed(1)),
            averageFrameIntervalMs: stats.frames
              ? Number((stats.intervalTotalMs / stats.frames).toFixed(2))
              : 0,
            p95FrameIntervalMs: sortedIntervals.length
              ? Number(sortedIntervals[p95Index].toFixed(2))
              : 0,
            averageWorkMs: stats.frames
              ? Number((stats.workTotalMs / stats.frames).toFixed(2))
              : 0,
            averageUpdateMs: stats.frames
              ? Number((stats.updateTotalMs / stats.frames).toFixed(3))
              : 0,
            averageDrawMs: stats.frames
              ? Number((stats.drawTotalMs / stats.frames).toFixed(2))
              : 0,
            dpr: window.devicePixelRatio,
            canvasBackingSize: `${canvas.width}x${canvas.height}`,
            items: renderWorld.items.length,
            halves: renderWorld.halves.length,
            sparks: renderWorld.sparks.length,
            floaters: renderWorld.floats.length,
          });
          stats.windowStart = time;
          stats.frames = 0;
          stats.intervalTotalMs = 0;
          stats.workTotalMs = 0;
          stats.updateTotalMs = 0;
          stats.drawTotalMs = 0;
          stats.intervals = [];
        }
      }
    };

    raf = requestAnimationFrame(loop);
    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [perfDebug, playEvents, renderWorldRef, worldRef]);

  const livesText = Array.from(
    { length: lives },
    (_, index) => (index < lives ? "❤" : "·"),
  ).join("");

  return (
    <div className="wrap">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
      />

      <div className="hud hud-scores">
        {scores.map((entry) => (
          <div className="hud-item" key={entry.id}>
            <small>{entry.id === myId ? "YOU" : "OPP"}</small>
            <span>{entry.score}</span>
          </div>
        ))}
        <div className="hud-item">
          <small>BEST</small>
          <span>{best}</span>
        </div>
      </div>

      <div className="hud hud-lives">
        <div className="hud-item hud-lives">{livesText}</div>
      </div>

      <button
        id="mute-btn"
        type="button"
        title="Toggle sound"
        onClick={(event) => {
          event.currentTarget.blur();
          onToggleMute();
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>

      {overlay}
    </div>
  );
}
