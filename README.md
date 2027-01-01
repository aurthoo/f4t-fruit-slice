# Fruit Slice - Free4Talk External App

**Fruit Slice** is a two-player fruit-slicing game built as an External App for [Free4Talk](https://free4talk.com). Both players share one board: swipe across falling fruit to slice it, chain combos, and keep clear of bombs. Each fruit scores for the player who sliced it, both players share three hearts, and the host starts the round once both are ready. It runs inside an iframe within Free4Talk rooms, communicating through the Free4Talk Integration Protocol.

## Overview

Fruit Slice is a fast swipe-to-slice game for two players on one shared board. Drag or move your cursor across fruit as they fall from the top; slice three or more in one combo for a bonus, and avoid the bombs. Both players share three hearts, and the round ends when all are lost. Each fruit awards one point to the player whose blade sliced it; the highest score wins, with a tie drawn. The host (OWNER) runs the authoritative session and starts when both seated players are ready; other guests are read-only spectators.

- **Swipe slicing** with mouse movement or touch dragging
- **Combo bonuses** for three or more fruits sliced in one swipe
- **Bombs** that cost a shared heart and shake the screen
- **Shared three lives**; any bomb or missed fruit costs the same heart, and zero ends the round
- **Per-player scores and winner**; each fruit points to the slicer, the highest score wins, and a tie draws
- **Host-ready lobby**; the host starts only when both seated players are ready
- **Read-only spectators**; extra guests can watch but cannot slice
- **Seat latch and pause**; a seated guest leaving pauses the round for the host to end, and a replacement requires a new game
- **Sound toggle** and automatic muting when the room is minimized
- **Local best/mute persistence** and a responsive canvas for desktop and mobile
- **Smooth multiplayer**: the owner streams UDP snapshots at ~60 Hz with a 5 Hz TCP fallback and immediate TCP snapshots on scored/changed state; guests interpolate a bounded 12-snapshot buffer at a 32 ms render delay
- **Larger board**: 600x800 logical canvas (25% larger linear dimensions, with fruit sizes and physics scaled to match), still responsive to phone widths

The app follows the [Free4Talk External App Integration Protocol](https://github.com/daoquangphuong/app-store), communicating with Free4Talk via `window.postMessage` and syncing participant state through the Free4Talk store.

## Development

### Prerequisites

- Node.js 18+ and pnpm
- Free4Talk account with Developer Mode enabled
- The app runs inside an iframe within Free4Talk rooms

### Local Development

```bash
# Start development server
pnpm dev

# Build for production
pnpm build

# Lint code
pnpm lint

# Run unit tests
pnpm test

# Preview production build
pnpm preview
```

### Project Structure

```
f4t-fruit-slice/
├── src/
│   ├── App.tsx               # Root component with Free4Talk integration
│   ├── App.css               # Layout, canvas, HUD, overlays
│   ├── main.tsx              # React root rendering
│   ├── components/FruitSlice.tsx # Canvas, input, loop, HUD, audio (presentational)
│   ├── components/GameRoom.tsx   # Lobby/playing/over UI, roster, result panel
│   ├── hooks/useMultiplayerGame.ts # Owner-authoritative session, snapshots, relay
│   ├── store/free4talkStore.ts # Free4Talk participant and room state
│   ├── store/gameStore.ts     # Zustand store (best score, mute state)
│   └── utils/
│       ├── fruitSlice.ts            # Pure game constants, types, physics, scoring
│       ├── multiplayer.ts           # Seats, snapshots, validation, latch/start rules
│       ├── snapshotInterpolation.ts # Guest render interpolation
│       ├── snapshotBuffer.ts        # Bounded 12-snapshot ring / 32 ms sampling
│       ├── bladeTrail.ts            # Blade trail expiry
│       └── canvasScale.ts           # DPR cap helper
├── public/
│   ├── free4talk.js          # Free4Talk API library
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── harness.html              # Two-iframe network/perf harness (dev)
├── tests/
│   ├── fruitSlice.test.ts             # Pure logic tests
│   ├── multiplayer.test.ts            # Seats/validation/start rules
│   ├── snapshotInterpolation.test.ts  # Interpolation behavior
│   ├── snapshotBuffer.test.ts         # Ring buffer/render delay
│   ├── bladeTrail.test.ts             # Blade trail expiry
│   ├── canvasScale.test.ts            # DPR cap
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
├── vite.config.ts            # Vite configuration
├── eslint.config.js          # ESLint configuration
├── tsconfig.json             # TypeScript config
├── tsconfig.app.json         # App TypeScript config
├── tsconfig.node.json        # Node TypeScript config
└── package.json              # Dependencies
```

### Free4Talk Integration

The app integrates with Free4Talk using the official protocol:

1. **Initialization**: `window.Free4Talk()` is called in `App.tsx` to initialize the Free4Talk context
2. **Ready state**: `free4Talk.sendReady()` sends the initialization complete signal
3. **Participant info**: Receives `ME`, `PARTICIPANT_LIST`, and `DISPLAY_MODE` events
4. **Message handling**: Sends and receives TCP/UDP messages between participants
5. **Participant state**: Receives participant info through the Free4Talk events; the host renders profiles
6. **Display mode handling**: Mutes audio when the display mode is `MINIMIZED`

Key event listeners in `App.tsx`:

- `free4talk:me` - Current participant info `{ id, role }`
- `free4talk:participant-list` - Array of participant objects
- `free4talk:display-mode` - `'NORMAL'` or `'MINIMIZED'`
- `free4talk:ready` - Initialization complete
- `free4talk:message` - Message from another participant

The pure game logic lives in `src/utils/fruitSlice.ts`; the owner-authoritative session lives in `src/hooks/useMultiplayerGame.ts` and `src/utils/multiplayer.ts`; `GameRoom.tsx` owns the lobby/playing/over UI and result panel; `FruitSlice.tsx` is presentational (canvas, input, loop, HUD, audio). This keeps the rules testable with `pnpm test`.

### Two-player session

- The host is the only OWNER; seat 1 is the host, seat 2 is the first guest, and any later guest is a read-only spectator.
- The round starts only when both seats are filled and both are ready. A guest leaving mid-game pauses the round (`OPPONENT LEFT`) and keeps the seat; the host can end it. A replacement is seated only after the host ends the round and a new game starts.
- The host owns the authoritative world and allocates one monotonic revision per snapshot across transports. Live motion is sent over UDP at ~60 Hz, with a 5 Hz TCP fallback and an immediate TCP snapshot whenever a sweep changes scores/lives/phase or the round ends. Guests buffer snapshots in a bounded 12-entry ring and render a 32 ms-delayed interpolated copy; older revisions are ignored and invalid snapshots trigger `RESYNC`.
- Snapshots carry `epoch`/`revision`; older ones are ignored, invalid ones trigger a resync, and game-over snapshots may show zero shared lives.
- Verification is mock-verified with `harness.html` (two real app iframes plus a TCP/UDP relay with optional delay, jitter, and UDP loss): normal ~58 snapshots/s and 60 fps on both clients with converging scores; 20% UDP loss plus 40 ms delay/jitter ~32/s received at 60 fps with convergence; 100% UDP loss falls back to ~5 TCP/s at 60 fps with convergence. Real Free4Talk developer mode with a second human profile was not available in this environment; that specific check remains for the reviewer.

The game store uses the persist key `fruit-slice-store`. The previous `breakout-store` entry is no longer read; its saved best score and mute state are orphaned because they belong to the previous game.

### Testing Locally

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Open App Store and Add New App
3. Load your app at `http://localhost:5173/`
4. Verify with two browser profiles (host and guest) plus a third spectator tab:
   - `free4talk:ready` event received; `free4talk:me` supplies the local identity
   - Lobby shows both seats and READY/START gating; START stays disabled until both are ready
   - Both players slice the same board; each fruit raises the slicer's score, and both clients converge
   - A third participant is read-only and cannot slice
   - A bomb or missed fruit costs a shared heart; the third loss shows the game-over overlay with both scores, winner/draw, and medal
   - The seated guest leaving shows OPPONENT LEFT and END ROUND; ending returns to the lobby and reseats the newcomer only for a new game
   - PLAY AGAIN/rematch starts a fresh round; mute persists and auto-mutes when minimized
   - No console errors

### Acceptance Criteria

1. Two browser profiles in one Free4Talk room can join a lobby; the host can start only when both seats are filled and both are ready.
2. Both players slice the same board; each fruit is scored for the slicer, and both clients converge on the same scores and shared lives.
3. A third participant is read-only and cannot slice or change the board.
4. If the seated guest leaves, the host sees OPPONENT LEFT and END ROUND; the seat is not reassigned until the host ends the round and a new game starts.
5. `pnpm lint`, `pnpm build`, and `pnpm test` pass; the pure module covers scoring, shared lives, combos, and results.

### Verification Status

- Mock-verified: `harness.html` with two real app iframes and a TCP/UDP relay confirmed normal, lossy, and UDP-off runs: 60 fps on both clients, ~58 snapshots/s normal (53 UDP + 5 TCP), ~32/s received under 20% UDP loss plus 40 ms delay/jitter, and ~5/s TCP-only fallback, with owner/guest score convergence in each case and no invalid snapshots.
- Not run: real Free4Talk developer mode with two human profiles; that environment was not available here. Repeat that check before treating the resubmission as fully verified.
- Gates: `pnpm lint` 0 errors/0 warnings; `pnpm build` OK; `pnpm test` 56/56 (7 node:test + 49 Vitest).

## Publishing Requirements

#### Required Files

- `index.html` - Main application entry point
- `icon.png` - 48×48 pixel PNG icon (must exist in `public/`)

#### Hosting

- Public GitHub repository with GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

#### Publishing Request

Send email to: `free4talk.help@gmail.com`

```
Subject: Request to Publish an External App on Free4Talk

App Name: Fruit Slice
App Description: A two-player fruit-slicing co-op on one shared board, with per-player scores, shared lives, and a host-ready lobby.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

#### Content Policy

- ✅ Free and non-commercial apps
- No advertisements or monetization
- No personal information collection
- Follow the Integration Protocol
- No prohibited authentication systems
- No negative performance impact on Free4Talk

#### Important Notes

- Keep GitHub repository public
- Do not rename/move app directory after publication
- Do not remove `index.html` or `icon.png`
- Contact Free4Talk if changing repository or app path

## Available Scripts

| Script         | Description                                       |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Start development server at http://localhost:5173 |
| `pnpm build`   | Build production bundle                           |
| `pnpm lint`    | Run ESLint                                        |
| `pnpm test`    | Run unit tests                                    |
| `pnpm preview` | Preview production build                          |

## License

MIT License - feel free to use this code for your own Free4Talk External App.
