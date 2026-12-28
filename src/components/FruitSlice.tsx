import { useCallback, useEffect, useRef, useState } from "react";
import {
  H,
  KINDS,
  MAX_LIVES,
  W,
  bladeSweep,
  createWorld,
  startGame,
  update,
  type FruitSliceEvent,
  type FruitSliceWorld,
  type GameResult,
} from "../utils/fruitSlice";
import { useGameStore } from "../store/gameStore";

type Phase = "ready" | "playing" | "over";

interface Hud {
  score: number;
  lives: number;
}

interface BladePoint {
  x: number;
  y: number;
  t: number;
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
  const flicker = 0.6 + Math.random() * 0.4;
  ctx.fillStyle = `rgba(255,190,60,${flicker.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(r * 0.35, -r * 1.92, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFruitSlice(
  ctx: CanvasRenderingContext2D,
  world: FruitSliceWorld,
  blade: BladePoint[],
): void {
  ctx.save();

  if (world.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * world.shake,
      (Math.random() - 0.5) * world.shake,
    );
  }

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#241a30");
  bg.addColorStop(1, "#171221");
  ctx.fillStyle = bg;
  ctx.fillRect(-40, -40, W + 80, H + 80);

  const glow = ctx.createRadialGradient(
    W / 2,
    H * 0.55,
    20,
    W / 2,
    H * 0.55,
    W * 0.8,
  );
  glow.addColorStop(0, "rgba(255,255,255,.07)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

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
    if (item.bomb) drawBomb(ctx, item.x, item.y, item.r);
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

export default function FruitSlice() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<FruitSliceWorld | null>(null);
  const bladeRef = useRef<BladePoint[]>([]);
  const holdingRef = useRef(false);
  const mutedRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);

  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const setBest = useGameStore((state) => state.setBest);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const [phase, setPhase] = useState<Phase>("ready");
  const [hud, setHud] = useState<Hud>({ score: 0, lives: MAX_LIVES });
  const [final, setFinal] = useState<GameResult | null>(null);
  const [copied, setCopied] = useState(false);

  if (worldRef.current === null) {
    worldRef.current = createWorld(best);
  }

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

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

  const syncHud = useCallback((world: FruitSliceWorld) => {
    setHud((previous) =>
      previous.score === world.score && previous.lives === world.lives
        ? previous
        : { score: world.score, lives: world.lives },
    );
  }, []);

  const handleResult = useCallback(
    (result: GameResult) => {
      if (result.isRecord) setBest(result.best);
      setFinal(result);
      setPhase("over");
      setCopied(false);
    },
    [setBest],
  );

  const playEvents = useCallback(
    (
      events: FruitSliceEvent[],
      result: GameResult | null,
    ) => {
      for (const event of events) playEvent(event);
      if (result) handleResult(result);
    },
    [playEvent, handleResult],
  );

  const beginGame = useCallback(() => {
    const world = createWorld(best);
    startGame(world);
    worldRef.current = world;
    bladeRef.current = [];
    holdingRef.current = false;
    setFinal(null);
    setCopied(false);
    setHud({ score: 0, lives: MAX_LIVES });
    setPhase("playing");
  }, [best]);

  const sweep = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      const world = worldRef.current;
      if (!world || world.phase !== "playing") return;
      const { events, result } = bladeSweep(world, x1, y1, x2, y2);
      playEvents(events, result);
      syncHud(world);
    },
    [playEvents, syncHud],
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
    const world = worldRef.current;
    if (!world) return;

    if (world.phase === "ready") {
      beginGame();
      return;
    }
    if (world.phase !== "playing") return;

    holdingRef.current = true;
    const point = pointFromEvent(event);
    if (!point) return;

    const blade = bladeRef.current;
    blade.push(point);
    if (blade.length > 1) {
      const previous = blade[blade.length - 2];
      sweep(previous.x, previous.y, point.x, point.y);
    }

    try {
      canvasRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a enhancement; the game still works without it.
    }
  };

  const handlePointerMove = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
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
      sweep(previous.x, previous.y, point.x, point.y);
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

  const shareScore = useCallback(async () => {
    const world = worldRef.current;
    if (!world) return;

    const text = `Fruit Slice — ${world.score} points\n${window.location.href}`;

    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };

    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // Clipboard unavailable; leave the score on screen.
      }
      document.body.removeChild(area);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done();
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key !== " " && key !== "enter") return;
      event.preventDefault();

      const world = worldRef.current;
      if (!world) return;
      if (world.phase === "ready" || world.phase === "over") beginGame();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [beginGame]);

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

    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;

      const world = worldRef.current;
      if (!world) return;

      const now = performance.now();
      while (
        bladeRef.current.length > 0 &&
        now - bladeRef.current[0].t > 300
      ) {
        bladeRef.current.shift();
      }

      if (world.phase === "playing") {
        const { events, result } = update(world, dt);
        playEvents(events, result);
        syncHud(world);
        if (result) handleResult(result);
      }

      drawFruitSlice(ctx, world, bladeRef.current);
    };

    raf = requestAnimationFrame(loop);
    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [playEvents, syncHud, handleResult]);

  const lives = Array.from(
    { length: MAX_LIVES },
    (_, index) => (index < hud.lives ? "❤" : "·"),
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

      <div className="hud">
        <div className="hud-item">
          <small>FRUIT</small>
          <span id="hud-score">{hud.score}</span>
        </div>
        <div className="hud-item">
          <small>BEST</small>
          <span id="hud-best">{best}</span>
        </div>
      </div>

      <div className="hud hud-lives">
        <div className="hud-item hud-lives" id="hud-lives">
          {lives}
        </div>
      </div>

      <button
        id="mute-btn"
        type="button"
        title="Toggle sound"
        onClick={(event) => {
          event.currentTarget.blur();
          toggleMuted();
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>

      {phase === "ready" && (
        <div className="overlay" id="start-overlay">
          <div className="icon-big">🔪</div>
          <div className="title">
            <span>FRUIT SLICE</span>
            <span className="sub">SWIPE · SLICE · COMBO</span>
          </div>
          <div className="tip">
            Swipe across the fruit to slice it. Miss one and you lose a heart.
            <br />
            Slice a <b>bomb</b> and you lose a heart too.
            <br />
            Mobile: drag with your finger. Desktop: just move the mouse.
          </div>
          <div className="best" id="start-best">
            {best > 0 ? `Best: ${best}` : "First time!"}
          </div>
          <div className="btn-row">
            <button
              id="btn-start"
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                beginGame();
              }}
            >
              START
            </button>
          </div>
        </div>
      )}

      {phase === "over" && final && (
        <div className="overlay" id="over-overlay">
          <div className="medal" id="medal">
            {final.medal}
          </div>
          <div className="over-title">GAME OVER</div>
          <div className="over-reason" id="over-reason">
            {final.reason === "bomb"
              ? "You sliced a bomb!"
              : "You let a fruit fall."}
          </div>
          <div className="score-final" id="final-score">
            {final.score}
          </div>
          {final.isRecord && (
            <div className="new-record" id="new-record">
              🏆 NEW RECORD!
            </div>
          )}
          <div className="best" id="over-best">
            Best: {final.best}
          </div>
          <div className="btn-row">
            <button
              id="btn-retry"
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                beginGame();
              }}
            >
              PLAY AGAIN
            </button>
            <button
              id="btn-share"
              className="btn-ghost"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                void shareScore();
              }}
            >
              {copied ? "Copied!" : "SHARE SCORE"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}