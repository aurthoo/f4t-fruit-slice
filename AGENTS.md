# Fruit Slice - Agents Documentation

React + TypeScript + Vite fruit-slicing game running as a Free4Talk External App. Two players share one board: both blades slice the same falling fruit, each point goes to the player who sliced it, and both share three hearts. The host (OWNER) is authoritative; guests send sweeps and receive snapshots; extra guests are app-level spectators.

## Development Commands

| Command        | Description                                      |
| -------------- | ------------------------------------------------ |
| `pnpm dev`     | Dev server at http://localhost:5173               |
| `pnpm build`   | Production build (`tsc -b && vite build`)         |
| `pnpm preview` | Preview the production build                     |
| `pnpm lint`    | ESLint                                           |
| `pnpm test`    | Node test runner (stores/layout) + Vitest (logic) |

Current version: 1.2.0. Build output is in `dist/` (gitignored).

## Code Style

- TypeScript strict; `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`.
- Functional components/hooks; `useRef` for DOM/mutable session values; `useEffect` for side effects.
- Pure game/session modules must not import React, DOM, audio, or the Free4Talk client.
- Import extensions are allowed (`allowImportingTsExtensions`); use `global.d.ts` for globals.

## Architecture

### Pure game logic: `src/utils/fruitSlice.ts`

No DOM/audio/React. Canvas is 600x800; the play area, paddle/ball sizes, fruit kinds, and row colors are constants.

- Types: `GamePhase` (`ready` | `playing` | `over`), `DeadReason` (`bomb` | `miss`), `PlayerScore { id, score }`, `GameResult { scores, winnerId, reason, medal }`, `FruitSliceWorld`.
- World: `players` (per-player scores), shared `lives` (1-3, 0 only when over), items/halves/sparks/floats, `deadReason`, `winnerId`, `comboOwner`, `slicedInSwipe`, `comboT`, `shake`, `spawnT`, `waveN`.
- `createWorld()`, `startGame(world, playerIds)` resets scores/lives/items and assigns the player list.
- `bladeSweep(world, x1, y1, x2, y2, slicerId)` applies a blade segment, awards the slice to `slicerId`, keeps per-owner combos, and returns `{ events, result }`. A bomb decrements the shared life and clears the combo; the round ends at 0 lives.
- `update(world, dt)` spawns/integrates physics, handles misses, pays out expired combos to `comboOwner`, and decays shake. `dt` is 60fps frames capped at 2.5.
- `finishWorld` sets phase `over`, `deadReason`, and `winnerId` (null on a tie or no score). `buildResult`/`getResult` derive scores, winner, reason, and medal (👑 >=50, 🥇 >=30, 🥉 else, 🤝 tie/no-score).
- Difficulty uses the combined score. A round is co-op on one board; there is no second game mode.

### Guest render smoothing: `src/utils/snapshotBuffer.ts`

- Bounded 12-snapshot ring with receive timestamps; `sampleWorldSnapshots(buffer, now)` renders 32 ms behind the newest snapshot and interpolates matching entities with `interpolateWorld`, falling back to the newest authoritative world on membership/phase changes. The buffer is render-only and never feeds `worldRef` or collision.

### Session protocol: `src/utils/multiplayer.ts`

- Types: `Seat` (0 spectator, 1 owner, 2 guest), `SeatPlayer { id, role, seat, ready, present }`, `SessionSnapshot { epoch, revision, phase, reason, players, world }`, `ClientMessage` (`READY`/`UNREADY`/`SWEEP`/`RESYNC`), `ServerMessage` (`STATE`/`ERROR`).
- `resolveSeats(me, remote)`: synthesize the local participant from `ME` (never wait for self in `PARTICIPANT_LIST`); seat 1 = owner, seat 2 = first guest, everyone else seat 0. Assumes exactly one OWNER; conflict if multiple.
- `buildLatchedPlayers(...)`: mid-game, keep the seated guest in seat 2; a newcomer becomes seat 0, and a departed seated guest stays seat 2 with `present: false` (paused, no reseat).
- `canStart`, `startBlockReason`, `isNewerSnapshot`, and `validateSnapshot` (shape/ranges; a snapshot with `phase: over` may have 0 lives, while playing/ready requires 1-3).
- The owner allocates one monotonic `revision` per snapshot across transports. Live motion uses UDP at ~60 Hz; a sparse TCP fallback at ~5 Hz and an immediate TCP snapshot on discrete slice/miss/boom/game-over changes share that revision sequence. Guests accept only newer epochs/revisions and request `RESYNC` on invalid snapshots.

### Session hook: `src/hooks/useMultiplayerGame.ts`

Owner-authoritative. Owns the world ref, epoch/revision/phase/reason/players, and scores/lives.

- Owner: applies guest `SWEEP` only when the sender is seat 2 and the round is playing; publishes UDP live snapshots at ~60 Hz, a TCP fallback at ~5 Hz, and a TCP snapshot immediately when a sweep changes scores/lives/phase or the round ends. Handles `READY`/`UNREADY`/`RESYNC`.
- Guest/spectator: never mutates the authoritative world; buffers valid snapshots in a bounded 12-entry ring and renders a 32 ms-delayed interpolated copy; sends `SWEEP` to the owner when seated and playing; requests resync on invalid/stale data.
- Seat latch: `seatedGuestRef` is set when a round starts and cleared on `endRound`. Mid-game roster changes keep the seat and pause (`OPPONENT LEFT`) when the seated guest leaves; a replacement is seated only after the host ends the round and a new game starts.
- `beginRound`/`rematch` start a fresh world with both seated ids; `endRound` returns to the lobby, clears the latch, and reseats the first guest for a new game.
- Publishes on every state change and at the fixed UDP/TCP cadence; keeps the rAF loop in the component, not the hook, to avoid loop restarts.

### UI: `src/components/GameRoom.tsx` and `FruitSlice.tsx`

- `GameRoom.tsx` owns the session view, roster/ready/start/rematch/end-round controls, lobby/paused/over overlays, HUD scores/shared lives, and the result panel. It reads `useMultiplayerGame` and the Free4Talk/game stores.
- `FruitSlice.tsx` is presentational: canvas, DPR scaling, rAF loop, pointer input (only when `canSlice`), blade trail, audio events, and the HUD/mute button. It receives `worldRef`, `role`, `canSlice`, `onSweep`, `onFrame`, `onResult`, scores/lives, and render props. The owner loops/steps; guests/spectators draw the snapshot.
- `App.tsx` owns the Free4Talk client ref, `ME`/`PARTICIPANT_LIST`/`DISPLAY_MODE`/`READY` listeners, mute-on-minimize, and passes stable `sendTcp`/`sendUdp` callbacks to `GameRoom`.

### Stores

- `src/store/gameStore.ts`: persist key `fruit-slice-store`; `best` (local player's best points) and `muted`. The old `breakout-store`/`antjump-store` entries are orphaned and not read.
- `src/store/free4talkStore.ts`: in-memory `me`, `participantList` (remote only), `displayMode`, `isReady`, `myBestScore`. The Free4Talk client is cached in `App.tsx` with a ref.

## Free4Talk Integration Rules (binding)

- Static GitHub Pages app only; no app server/database/login/shared-state service. State moves only through messages; `localStorage`/IndexedDB must not be authority.
- Send `READY` once after listeners are attached; process repeated/out-of-order `ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`. Never gate readiness/start on self appearing in `PARTICIPANT_LIST`; synthesize self from `ME`.
- TCP for game/control messages; `to` is one id or ids joined by `|`. Trust the envelope `from`, never a sender id in the payload. The platform knows only `OWNER`/`GUEST`; extra guests are app-level spectators. Assume exactly one OWNER; no ownership election/takeover. A same-id return can reclaim a seat; a new id never inherits a seat mid-game. A new participant never fills an empty seat mid-game; pause and require a new game for a replacement.
- Messages used here: guest→host `{ type: "SWEEP", x1, y1, x2, y2 }`, `{ type: "READY" }`, `{ type: "UNREADY" }`, `{ type: "RESYNC" }`; host→all `{ type: "STATE", snapshot }` and `{ type: "ERROR", reason }`.
- `MINIMIZED` must be silent; the app does not auto-unmute on return to `NORMAL`.

## Testing

- `pnpm test`: 7 `node:test` tests (stores/layout) + 49 Vitest tests (fruit scoring/lives/combos/results, seats/latch/validation/start gating, snapshot interpolation, snapshot buffer/render delay, canvas scale, blade trail) = 56 passing.
- `pnpm lint` and `pnpm build` must be clean before claiming a change.
- Mock harness: `harness.html` runs two real app iframes behind a relay that can add TCP/UDP delay, jitter, and UDP loss. It measures both clients' frame rates, UDP/TCP snapshot rates, guest buffer depth, stale/invalid snapshots, and score convergence. Local results: normal ~58 snapshots/s (53 UDP + 5 TCP) with 60 fps on both clients and converging scores; 20% UDP loss plus 40 ms delay/jitter ~32/s received at 60 fps with convergence; 100% UDP loss falls back to ~5 TCP/s at 60 fps with convergence. It does not replace real Free4Talk developer mode with a second human profile; label such runs mock-verified and state the limit.
- Real-dev-mode check: two browser profiles in one Free4Talk room (`?app-store-dev=true`), host/guest ready/start, both slices on one board, third participant read-only, host leave -> pause/end, reload/resync.

## Publishing

- Keep the repo public and GitHub Pages enabled; do not rename/move the app path; keep `index.html` and 48x48 `public/icon.png`.
- v1.2.0 description: a two-player fruit-slicing co-op on one shared board, with per-player scores, shared lives, host-ready lobby, and read-only spectators.
- Email `free4talk.help@gmail.com` with the standard subject and fields; note the multiplayer fix and that verification was mock-verified unless real dev mode was run. Keep the contact email current.

## License

MIT.
