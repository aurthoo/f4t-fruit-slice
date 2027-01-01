import { useCallback, useEffect, type ReactNode } from "react";
import FruitSlice from "./FruitSlice";
import { useMultiplayerGame } from "../hooks/useMultiplayerGame";
import { startBlockReason } from "../utils/multiplayer";
import { useGameStore } from "../store/gameStore";
import { useFree4TalkStore } from "../store/free4talkStore";

interface GameRoomProps {
  sendTcp: (to: string | string[], data: unknown) => void;
  sendUdp: (to: string | string[], data: unknown) => void;
}

export default function GameRoom({ sendTcp, sendUdp }: GameRoomProps) {
  const me = useFree4TalkStore((state) => state.me);
  const remote = useFree4TalkStore((state) => state.participantList);
  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const setBest = useGameStore((state) => state.setBest);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const game = useMultiplayerGame({ sendTcp, sendUdp, me, remote });
  const myId = me?.id ?? null;
  const isOwner = me?.role === "OWNER";
  const myPlayer = game.players.find((player) => player.id === myId);
  const myReady = myPlayer?.ready ?? false;
  const host = game.players.find((player) => player.seat === 1);

  const nameFor = useCallback(
    (id: string) => {
      if (id === myId) return "You";
      if (id === host?.id) return "Host";
      return "Opponent";
    },
    [host?.id, myId],
  );

  useEffect(() => {
    const myScore = game.scores.find((entry) => entry.id === myId)?.score ?? 0;
    if (myScore > best) setBest(myScore);
  }, [game.scores, myId, best, setBest]);

  const startHint = game.canStart
    ? "Both ready — press START."
    : startBlockReason(game.players, game.seat, isOwner);

  const roster = (
    <div className="roster">
      {game.players.map((player) => (
        <div className="roster-row" key={player.id}>
          <span className={`seat-tag seat-${player.seat}`}>
            {player.seat === 0 ? "SPEC" : `S${player.seat}`}
          </span>
          <span className="roster-name">
            {player.id === myId
              ? "You"
              : player.role === "OWNER"
                ? "Host"
                : "Opponent"}
          </span>
          {player.id === myId && <span className="you-badge">YOU</span>}
          <span className={`ready-tag ${player.ready ? "is-ready" : ""}`}>
            {!player.present ? "Left" : player.ready ? "Ready" : "Waiting"}
          </span>
        </div>
      ))}
    </div>
  );

  let overlay: ReactNode = null;

  if (game.conflict) {
    overlay = (
      <div className="overlay" id="conflict-overlay">
        <div className="icon-big">⚠️</div>
        <div className="title">
          <span>SESSION CONFLICT</span>
        </div>
        <div className="tip">
          This room has more than one host. Reload the app to rejoin.
        </div>
      </div>
    );
  } else if (game.phase === "lobby") {
    overlay = (
      <div className="overlay" id="lobby-overlay">
        <div className="icon-big">🔪</div>
        <div className="title">
          <span>FRUIT SLICE</span>
          <span className="sub">2 PLAYERS · ONE BOARD</span>
        </div>
        <div className="tip">
          Swipe across the fruit on the shared board. Both players share three
          hearts; each fruit is worth a point to the player who slices it. Avoid
          the bombs.
        </div>
        {roster}
        {game.role === "spectator" ? (
          <div className="best">Spectator — waiting for a game to start.</div>
        ) : (
          <div className="btn-row">
            {isOwner && game.canStart && (
              <button
                id="btn-start"
                className="btn-ghost"
                type="button"
                onClick={(event) => {
                  event.currentTarget.blur();
                  game.start();
                }}
              >
                START
              </button>
            )}
            <button
              id="btn-ready"
              className={myReady ? "btn-primary is-ready" : "btn-primary"}
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                game.toggleReady();
              }}
            >
              {myReady ? "UNREADY" : "READY"}
            </button>
          </div>
        )}
        <div className="best">
          {game.role === "spectator"
            ? "Waiting for a game to start."
            : isOwner
              ? startHint
              : "Waiting for the host to start."}
        </div>
      </div>
    );
  } else if (game.phase === "paused") {
    overlay = (
      <div className="overlay" id="paused-overlay">
        <div className="icon-big">🚪</div>
        <div className="title">
          <span>
            {game.reason === "host-left" ? "HOST LEFT" : "OPPONENT LEFT"}
          </span>
        </div>
        <div className="tip">
          The round is paused. The host can end it and return to the lobby.
        </div>
        {isOwner && (
          <div className="btn-row">
            <button
              id="btn-end-round"
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                game.endRound();
              }}
            >
              END ROUND
            </button>
          </div>
        )}
      </div>
    );
  } else if (game.phase === "over" && game.result) {
    const result = game.result;
    overlay = (
      <div className="overlay" id="over-overlay">
        <div className="medal">{result.medal}</div>
        <div className="over-title">GAME OVER</div>
        <div className="over-reason">The team ran out of hearts.</div>
        <div className="result-scores">
          {result.scores.map((entry) => (
            <div className="result-score" key={entry.id}>
              <span>{nameFor(entry.id)}</span>
              <b>{entry.score}</b>
            </div>
          ))}
        </div>
        <div className="winner-line">
          {result.winnerId ? `${nameFor(result.winnerId)} WINS` : "DRAW"}
        </div>
        <div className="btn-row">
          {isOwner && (
            <>
              <button
                id="btn-rematch"
                className="btn-primary"
                type="button"
                onClick={(event) => {
                  event.currentTarget.blur();
                  game.rematch();
                }}
              >
                REMATCH
              </button>
              <button
                id="btn-lobby"
                className="btn-ghost"
                type="button"
                onClick={(event) => {
                  event.currentTarget.blur();
                  game.endRound();
                }}
              >
                LOBBY
              </button>
            </>
          )}
          {!isOwner && (
            <div className="best">Waiting for the host to start a rematch.</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <FruitSlice
      worldRef={game.worldRef}
      renderWorldRef={game.renderWorldRef}
      role={game.role}
      canSlice={game.canSlice}
      onSweep={game.sendSweep}
      onFrame={game.onFrame}
      onResult={game.onResult}
      scores={game.scores}
      lives={game.lives}
      best={best}
      myId={myId}
      muted={muted}
      onToggleMute={toggleMuted}
      overlay={overlay}
    />
  );
}
