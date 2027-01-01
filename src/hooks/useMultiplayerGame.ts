import { useCallback, useEffect, useRef, useState } from "react";
import {
  bladeSweep,
  createWorld,
  getResult,
  startGame,
  type FruitSliceWorld,
  type GameResult,
} from "../utils/fruitSlice";
import {
  buildLatchedPlayers,
  canStart,
  resolveGuestProvisional,
  resolveSeats,
  validateSnapshot,
  type ClientMessage,
  type Seat,
  type SeatPlayer,
  type SessionPhase,
  type SessionReason,
  type SessionSnapshot,
} from "../utils/multiplayer";
import {
  pushWorldSnapshot,
  sampleWorldSnapshots,
  type WorldSnapshot,
} from "../utils/snapshotBuffer";
import type { Free4TalkParticipant } from "../store/free4talkStore";

type Role = "owner" | "guest" | "spectator";
const PERF_DEBUG_ENABLED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("perfDebug");

const LIVE_SNAPSHOT_INTERVAL_MS = 16;
const TCP_FALLBACK_INTERVAL_MS = 200;

interface View {
  role: Role;
  seat: Seat;
  players: SeatPlayer[];
  phase: SessionPhase;
  reason: SessionReason;
  result: GameResult | null;
  conflict: boolean;
}

interface Options {
  sendTcp: (to: string | string[], data: unknown) => void;
  sendUdp: (to: string | string[], data: unknown) => void;
  me: Free4TalkParticipant | null;
  remote: Free4TalkParticipant[];
}

const EMPTY_VIEW: View = {
  role: "spectator",
  seat: 0,
  players: [],
  phase: "lobby",
  reason: "none",
  result: null,
  conflict: false,
};

function cloneWorld(world: FruitSliceWorld): FruitSliceWorld {
  return JSON.parse(JSON.stringify(world)) as FruitSliceWorld;
}

function worldMetaKey(world: FruitSliceWorld, epoch: number): string {
  return `${epoch}|${world.players
    .map((entry) => `${entry.id}:${entry.score}`)
    .join(";")}|${world.lives}|${world.phase}`;
}

function viewKey(view: View): string {
  return [
    view.role,
    view.seat,
    view.phase,
    view.reason,
    view.players
      .map((player) => `${player.id}:${player.seat}:${player.ready}:${player.present}`)
      .join(";"),
    view.result
      ? `${view.result.winnerId}:${view.result.scores
          .map((entry) => `${entry.id}:${entry.score}`)
          .join(";")}`
      : "",
  ].join("|");
}

function isNewer(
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

export function useMultiplayerGame(options: Options) {
  const { sendTcp, sendUdp: sendUdpMessage, me, remote } = options;
  const perfDebug = PERF_DEBUG_ENABLED;
  const netPerfRef = useRef({
    windowStart: 0,
    sweepsSent: 0,
    sweepsReceived: 0,
    snapshotsSent: 0,
    snapshotsReceived: 0,
    udpSent: 0,
    tcpSent: 0,
    totalSweepsSent: 0,
    totalSweepsReceived: 0,
    totalSnapshotsSent: 0,
    totalSnapshotsReceived: 0,
    totalUdpSent: 0,
    totalTcpSent: 0,
    invalidSnapshots: 0,
    staleSnapshots: 0,
    snapshotBuildMs: 0,
    sendCalls: 0,
    sendCallMs: 0,
    sweepApplyMs: 0,
    snapshotGapMs: 0,
    snapshotGaps: 0,
    lastSnapshotAt: 0,
  });

  const worldRef = useRef<FruitSliceWorld | null>(null);
  if (worldRef.current === null) worldRef.current = createWorld();
  const renderWorldRef = useRef<FruitSliceWorld | null>(null);
  const viewRef = useRef<View>(EMPTY_VIEW);
  const snapshotRef = useRef<SessionSnapshot | null>(null);
  const hasSnapshotRef = useRef(false);
  const snapshotBufferRef = useRef<WorldSnapshot[]>([]);
  const lastMetaKeyRef = useRef<string | null>(null);
  const lastLivePublishRef = useRef(0);
  const lastTcpFallbackRef = useRef(0);
  const epochRef = useRef(0);
  const revisionRef = useRef(0);
  const phaseRef = useRef<SessionPhase>("lobby");
  const reasonRef = useRef<SessionReason>("none");
  const playersRef = useRef<SeatPlayer[]>([]);
  const seatedGuestRef = useRef<string | null>(null);
  const resyncTimerRef = useRef<number | null>(null);
  const [view, setView] = useState<View>(EMPTY_VIEW);
  const [scores, setScores] = useState<{ id: string; score: number }[]>([]);
  const [lives, setLives] = useState(3);

  const commit = useCallback((next: View | ((previous: View) => View)) => {
    const resolved =
      typeof next === "function" ? next(viewRef.current) : next;
    if (viewKey(resolved) === viewKey(viewRef.current)) return;
    viewRef.current = resolved;
    setView(resolved);
  }, []);

  const syncMeta = useCallback(
    (world: FruitSliceWorld | null, epoch = epochRef.current) => {
      if (!world) return;
      const key = worldMetaKey(world, epoch);
      if (key === lastMetaKeyRef.current) return;
      lastMetaKeyRef.current = key;
      setScores(
        world.players.map((entry) => ({ id: entry.id, score: entry.score })),
      );
      setLives(world.lives);
    },
    [],
  );

  const send = useCallback(
    (to: string | string[], data: unknown) => {
      const startedAt = perfDebug ? performance.now() : 0;
      try {
        sendTcp(to, data);
      } catch {
        // Networking is best-effort; the next state message resyncs.
      } finally {
        if (perfDebug) {
          const stats = netPerfRef.current;
          stats.sendCalls++;
          stats.sendCallMs += performance.now() - startedAt;
        }
      }
    },
    [sendTcp, perfDebug],
  );

  const sendUdp = useCallback(
    (to: string | string[], data: unknown) => {
      try {
        sendUdpMessage(to, data);
      } catch {
        // Best-effort transport; the next TCP keyframe or snapshot resyncs.
      }
    },
    [sendUdpMessage],
  );

  const publish = useCallback(
    (transport: "TCP" | "UDP" = "TCP") => {
      if (viewRef.current.role !== "owner") return;
      const ownerId = playersRef.current.find((player) => player.seat === 1)?.id;
      const recipientIds = playersRef.current
        .filter((player) => player.id !== ownerId)
        .map((player) => player.id);
      if (ownerId === null || recipientIds.length === 0) return;

      syncMeta(worldRef.current);

      revisionRef.current += 1;
      const buildStartedAt = perfDebug ? performance.now() : 0;
      const snapshot: SessionSnapshot = {
        epoch: epochRef.current,
        revision: revisionRef.current,
        phase: phaseRef.current,
        reason: reasonRef.current,
        players: playersRef.current.map((player) => ({ ...player })),
        world: cloneWorld(worldRef.current ?? createWorld()),
      };
      if (perfDebug) {
        const stats = netPerfRef.current;
        stats.snapshotsSent++;
        stats.totalSnapshotsSent++;
        if (transport === "UDP") {
          stats.udpSent++;
          stats.totalUdpSent++;
        } else {
          stats.tcpSent++;
          stats.totalTcpSent++;
        }
        stats.snapshotBuildMs += performance.now() - buildStartedAt;
      }
      if (transport === "UDP") {
        sendUdp(recipientIds, { type: "STATE", snapshot });
      } else {
        send(recipientIds, { type: "STATE", snapshot });
      }
    },
    [send, sendUdp, syncMeta, perfDebug],
  );

  const finish = useCallback(
    (result: GameResult) => {
      if (viewRef.current.role !== "owner") return;
      phaseRef.current = "over";
      reasonRef.current = "none";
      commit({
        ...viewRef.current,
        phase: "over",
        result,
      });
      syncMeta(worldRef.current);
      publish();
    },
    [commit, publish, syncMeta],
  );

  const applyOwnerMessage = useCallback(
    (from: string, message: ClientMessage) => {
      if (viewRef.current.role !== "owner") return;
      const players = playersRef.current;
      const sender = players.find((player) => player.id === from);
      const guestId = players.find((player) => player.seat === 2)?.id ?? null;

      if (message.type === "READY" || message.type === "UNREADY") {
        if (!sender || (sender.seat !== 1 && sender.seat !== 2)) return;
        const nextReady = message.type === "READY";
        playersRef.current = players.map((player) =>
          player.id === from ? { ...player, ready: nextReady } : player,
        );
        commit({ ...viewRef.current, players: playersRef.current });
        publish();
        return;
      }

      if (message.type === "SWEEP") {
        if (phaseRef.current !== "playing") return;
        if (!guestId || from !== guestId) return;
        const world = worldRef.current;
        if (!world || world.phase !== "playing") return;

        const sweepStartedAt = perfDebug ? performance.now() : 0;
        const { events, result } = bladeSweep(
          world,
          message.x1,
          message.y1,
          message.x2,
          message.y2,
          from,
        );
        if (perfDebug) {
          const stats = netPerfRef.current;
          stats.sweepsReceived++;
          stats.totalSweepsReceived++;
          stats.sweepApplyMs += performance.now() - sweepStartedAt;
        }
        if (result) {
          finish(result);
        } else if (events.length > 0) {
          // A discrete world change goes over TCP immediately; the 60 Hz
          // UDP stream carries the in-flight motion between these updates.
          publish("TCP");
        }
        return;
      }

      if (message.type === "RESYNC") {
        if (!sender) return;
        revisionRef.current += 1;
        const snapshot: SessionSnapshot = {
          epoch: epochRef.current,
          revision: revisionRef.current,
          phase: phaseRef.current,
          reason: reasonRef.current,
          players: playersRef.current.map((player) => ({ ...player })),
          world: cloneWorld(worldRef.current ?? createWorld()),
        };
        if (perfDebug) {
          const stats = netPerfRef.current;
          stats.snapshotsSent++;
        }
        send(from, { type: "STATE", snapshot });
      }
    },
    [commit, finish, publish, send, perfDebug],
  );

  const applySnapshot = useCallback(
    (snapshot: SessionSnapshot) => {
      if (viewRef.current.role === "owner") return;
      if (!validateSnapshot(snapshot)) {
        if (perfDebug) netPerfRef.current.invalidSnapshots++;
        if (resyncTimerRef.current === null) {
          resyncTimerRef.current = window.setTimeout(() => {
            resyncTimerRef.current = null;
            const ownerId = viewRef.current.players.find((p) => p.seat === 1)?.id;
            if (ownerId) {
              send(ownerId, { type: "RESYNC" } satisfies ClientMessage);
            }
          }, 250);
        }
        return;
      }
      if (!isNewer(snapshot, snapshotRef.current)) {
        if (perfDebug) netPerfRef.current.staleSnapshots++;
        return;
      }

      snapshotRef.current = snapshot;
      const receivedAt = performance.now();
      if (perfDebug) {
        const stats = netPerfRef.current;
        if (stats.lastSnapshotAt > 0) {
          stats.snapshotGapMs += receivedAt - stats.lastSnapshotAt;
          stats.snapshotGaps++;
        }
        stats.lastSnapshotAt = receivedAt;
        stats.snapshotsReceived++;
        stats.totalSnapshotsReceived++;
      }
      if (snapshot.phase !== "playing" || snapshot.world.phase !== "playing") {
        snapshotBufferRef.current = [];
      } else {
        pushWorldSnapshot(snapshotBufferRef.current, snapshot.world, receivedAt);
      }
      hasSnapshotRef.current = true;
      epochRef.current = snapshot.epoch;
      revisionRef.current = snapshot.revision;
      phaseRef.current = snapshot.phase;
      reasonRef.current = snapshot.reason;
      playersRef.current = snapshot.players;
      worldRef.current = snapshot.world;
      syncMeta(snapshot.world);
      const myEntry = snapshot.players.find((player) => player.id === me?.id);
      commit({
        role:
          myEntry?.seat === 1
            ? "owner"
            : myEntry?.seat === 2
              ? "guest"
              : "spectator",
        seat: myEntry?.seat ?? 0,
        players: snapshot.players,
        phase: snapshot.phase,
        reason: snapshot.reason,
        result:
          snapshot.phase === "over" ? getResult(snapshot.world) : null,
        conflict: false,
      });
    },
    [send, syncMeta, commit, me?.id, perfDebug],
  );

  const handleMessage = useCallback(
    (from: string, data: unknown) => {
      if (!data || typeof data !== "object") return;
      const message = data as
        | ClientMessage
        | { type: "STATE"; snapshot: SessionSnapshot };

      if (message.type === "STATE") {
        if (viewRef.current.role === "owner") return;
        applySnapshot(message.snapshot);
        return;
      }
      if (viewRef.current.role !== "owner") return;
      applyOwnerMessage(from, message as ClientMessage);
    },
    [applyOwnerMessage, applySnapshot],
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ from: string; data: unknown }>)
        .detail;
      if (detail?.from && detail?.data !== undefined) {
        handleMessage(detail.from, detail.data);
      }
    };
    window.addEventListener("free4talk:message", handler);
    return () => window.removeEventListener("free4talk:message", handler);
  }, [handleMessage]);

  // Perf/e2e hook: live transport counters, no behavior change.
  useEffect(() => {
    if (!perfDebug) return;
    const target = window as Window & { __fruitPerf?: Record<string, unknown> };
    target.__fruitPerf = {
      ...(target.__fruitPerf ?? {}),
      get network() {
        const stats = netPerfRef.current;
        return {
          ...stats,
          bufferDepth: snapshotBufferRef.current.length,
          phase: phaseRef.current,
          epoch: epochRef.current,
        };
      },
    };
  }, [perfDebug]);

  // Roster/seat resolution. Readiness is preserved by participant id.
  useEffect(() => {
    if (!me) {
      commit(EMPTY_VIEW);
      return;
    }

    let resolved = resolveSeats(me, remote);

    if (me.role === "GUEST" && !hasSnapshotRef.current) {
      resolved = resolveGuestProvisional(me, remote);
    } else if (me.role === "GUEST" && snapshotRef.current) {
      const seatById = new Map(
        snapshotRef.current.players.map((player) => [player.id, player.seat]),
      );
      resolved = {
        ...resolved,
        players: resolved.players.map((player) => ({
          ...player,
          seat: seatById.get(player.id) ?? player.seat,
        })),
        mySeat: seatById.get(me.id) ?? resolved.mySeat,
      };
    }

    if (resolved.conflict) {
      commit({ ...EMPTY_VIEW, conflict: true });
      return;
    }

    const previous = viewRef.current;
    const priorReady = new Map(
      previous.players.map((player) => [player.id, player.ready]),
    );
    const midGame =
      previous.phase === "playing" ||
      previous.phase === "over" ||
      previous.phase === "paused";
    const seatedGuestId = seatedGuestRef.current;
    const sourcePlayers =
      me.role === "OWNER" && seatedGuestId && midGame
        ? buildLatchedPlayers(me, remote, seatedGuestId, previous.players)
        : resolved.players;
    const players = sourcePlayers.map((player) => ({
      ...player,
      ready: priorReady.get(player.id) ?? false,
    }));

    let phase = previous.phase;
    let reason = previous.reason;

    if (
      (resolved.mySeat === 1 || resolved.mySeat === 2) &&
      (phase === "playing" || phase === "over")
    ) {
      const hostPresent = players.some(
        (player) => player.seat === 1 && player.present,
      );
      const guestPresent = players.some(
        (player) => player.seat === 2 && player.present,
      );
      if (!hostPresent && resolved.mySeat !== 1) {
        phase = "paused";
        reason = "host-left";
      } else if (!guestPresent && resolved.mySeat === 1) {
        phase = "paused";
        reason = "opponent-left";
      }
    }

    if (phase === "lobby" && previous.phase !== "lobby") {
      reason = "none";
    }

    playersRef.current = players;

    if (phase === "lobby") {
      setScores(players.map((player) => ({ id: player.id, score: 0 })));
      setLives(3);
    }

    const nextRole: Role =
      resolved.mySeat === 1
        ? "owner"
        : resolved.mySeat === 2
          ? "guest"
          : "spectator";

    commit({
      role: nextRole,
      seat: resolved.mySeat,
      players,
      phase,
      reason,
      result:
        phase === "over" ? previous.result : null,
      conflict: false,
    });

    if (nextRole === "owner") publish();
  }, [me, remote, commit, setScores, setLives, publish]);

  const toggleReady = useCallback(() => {
    if (viewRef.current.conflict || viewRef.current.seat === 0) return;
    const meId = me?.id;
    if (!meId) return;
    const current = playersRef.current.find((player) => player.id === meId);
    if (!current) return;

    const nextReady = !current.ready;
    playersRef.current = playersRef.current.map((player) =>
      player.id === meId ? { ...player, ready: nextReady } : player,
    );
    commit({ ...viewRef.current, players: playersRef.current });

    if (viewRef.current.role === "owner") {
      publish();
    } else {
      const ownerId = playersRef.current.find((player) => player.seat === 1)?.id;
      if (ownerId) {
        send(ownerId, {
          type: nextReady ? "READY" : "UNREADY",
        } satisfies ClientMessage);
      }
    }
  }, [me?.id, commit, publish, send]);

  const beginRound = useCallback(() => {
    if (viewRef.current.role !== "owner") return;
    const host = playersRef.current.find((player) => player.seat === 1);
    const guest = playersRef.current.find((player) => player.seat === 2);
    if (!host || !guest || !guest.present) return;
    if (!host.ready || !guest.ready) return;

    seatedGuestRef.current = guest.id;
    const world = createWorld();
    startGame(world, [host.id, guest.id]);
    epochRef.current += 1;
    worldRef.current = world;
    phaseRef.current = "playing";
    reasonRef.current = "none";
    lastMetaKeyRef.current = null;
    snapshotBufferRef.current = [];
    commit({
      ...viewRef.current,
      phase: "playing",
      reason: "none",
      result: null,
    });
    syncMeta(world);
    publish();
  }, [commit, publish, syncMeta]);

  const start = useCallback(() => {
    beginRound();
  }, [beginRound]);

  const rematch = useCallback(() => {
    if (viewRef.current.phase !== "over") return;
    beginRound();
  }, [beginRound]);

  const endRound = useCallback(() => {
    if (viewRef.current.role !== "owner") return;
    seatedGuestRef.current = null;
    const resolved = me
      ? resolveSeats(me, remote)
      : {
          players: [],
          mySeat: 0,
          ownerId: null,
          guestId: null,
          conflict: false,
        };
    phaseRef.current = "lobby";
    reasonRef.current = "none";
    lastMetaKeyRef.current = null;
    snapshotBufferRef.current = [];
    playersRef.current = resolved.players.map((player) => ({
      ...player,
      ready: false,
    }));
    worldRef.current = createWorld();
    commit({
      ...viewRef.current,
      phase: "lobby",
      reason: "none",
      result: null,
      players: playersRef.current,
    });
    syncMeta(worldRef.current);
    publish();
  }, [commit, publish, syncMeta, me, remote]);

  const sendSweep = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      if (viewRef.current.conflict) return;
      if (viewRef.current.role === "owner") {
        const world = worldRef.current;
        if (!world || world.phase !== "playing") return;
        const host = playersRef.current.find((player) => player.seat === 1);
        if (!host) return;

        const { events, result } = bladeSweep(
          world,
          x1,
          y1,
          x2,
          y2,
          host.id,
        );
        if (result) finish(result);
        else if (events.length > 0) publish("TCP");
        return;
      }

      if (viewRef.current.role !== "guest") return;
      if (phaseRef.current !== "playing") return;
      const ownerId = playersRef.current.find((player) => player.seat === 1)?.id;
      if (!ownerId) return;
      if (perfDebug) netPerfRef.current.sweepsSent++;
      if (perfDebug) netPerfRef.current.totalSweepsSent++;
      send(ownerId, {
        type: "SWEEP",
        x1,
        y1,
        x2,
        y2,
      } satisfies ClientMessage);
    },
    [finish, publish, send, perfDebug],
  );

  const onFrame = useCallback(
    (time: number) => {
      if (perfDebug) {
        const stats = netPerfRef.current;
        if (stats.windowStart === 0) stats.windowStart = time;
        const elapsedMs = time - stats.windowStart;
        if (elapsedMs >= 2000) {
          const seconds = elapsedMs / 1000;
          console.info("[FRUIT-PERF:NETWORK]", {
            role: viewRef.current.role,
            sweepsSentPerSecond: Number((stats.sweepsSent / seconds).toFixed(1)),
            sweepsReceivedPerSecond: Number(
              (stats.sweepsReceived / seconds).toFixed(1),
            ),
            snapshotsSentPerSecond: Number(
              (stats.snapshotsSent / seconds).toFixed(1),
            ),
            snapshotsReceivedPerSecond: Number(
              (stats.snapshotsReceived / seconds).toFixed(1),
            ),
            udpSentPerSecond: Number((stats.udpSent / seconds).toFixed(1)),
            tcpFallbackSentPerSecond: Number((stats.tcpSent / seconds).toFixed(1)),
            snapshotBufferDepth: snapshotBufferRef.current.length,
            averageSnapshotGapMs: stats.snapshotGaps
              ? Number((stats.snapshotGapMs / stats.snapshotGaps).toFixed(1))
              : 0,
            averageSnapshotBuildMs: stats.snapshotsSent
              ? Number((stats.snapshotBuildMs / stats.snapshotsSent).toFixed(2))
              : 0,
            approximateSnapshotPayloadChars:
              viewRef.current.role === "owner"
                ? JSON.stringify({
                    epoch: epochRef.current,
                    revision: revisionRef.current,
                    phase: phaseRef.current,
                    reason: reasonRef.current,
                    players: playersRef.current,
                    world: worldRef.current,
                  }).length
                : null,
            averageSweepApplyMs: stats.sweepsReceived
              ? Number((stats.sweepApplyMs / stats.sweepsReceived).toFixed(3))
              : 0,
            averageSendCallMs: stats.sendCalls
              ? Number((stats.sendCallMs / stats.sendCalls).toFixed(3))
              : 0,
            invalidSnapshots: stats.invalidSnapshots,
            staleSnapshots: stats.staleSnapshots,
          });
          stats.windowStart = time;
          stats.sweepsSent = 0;
          stats.sweepsReceived = 0;
          stats.snapshotsSent = 0;
          stats.snapshotsReceived = 0;
          stats.udpSent = 0;
          stats.tcpSent = 0;
          stats.invalidSnapshots = 0;
          stats.staleSnapshots = 0;
          stats.snapshotBuildMs = 0;
          stats.sendCalls = 0;
          stats.sendCallMs = 0;
          stats.sweepApplyMs = 0;
          stats.snapshotGapMs = 0;
          stats.snapshotGaps = 0;
        }
      }
      if (viewRef.current.role === "owner") {
        if (phaseRef.current !== "playing") return;
        const now = performance.now();
        if (now - lastLivePublishRef.current >= LIVE_SNAPSHOT_INTERVAL_MS) {
          lastLivePublishRef.current = now;
          publish("UDP");
        }
        if (now - lastTcpFallbackRef.current >= TCP_FALLBACK_INTERVAL_MS) {
          lastTcpFallbackRef.current = now;
          publish("TCP");
        }
        return;
      }
      const sampled = sampleWorldSnapshots(snapshotBufferRef.current, time);
      renderWorldRef.current = sampled ?? snapshotRef.current?.world ?? null;
    },
    [publish, perfDebug],
  );

  const onResult = useCallback(
    (result: GameResult) => {
      finish(result);
    },
    [finish],
  );

  return {
    ...view,
    worldRef,
    renderWorldRef,
    scores,
    lives,
    canSlice:
      !view.conflict &&
      (view.role === "owner" || view.role === "guest") &&
      view.phase === "playing",
    canStart: view.role === "owner" && canStart(view.players),
    canRematch: view.role === "owner" && view.phase === "over",
    canEndRound: view.role === "owner" && view.phase === "paused",
    toggleReady,
    start,
    rematch,
    endRound,
    sendSweep,
    onFrame,
    onResult,
  };
}
