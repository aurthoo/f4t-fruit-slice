# Fruit Slice - Free4Talk External App

**Fruit Slice** is a React-based fruit slicing game built as an External App for [Free4Talk](https://free4talk.com). Swipe across fruit to slice it, chain combos, and keep clear of bombs. It runs inside an iframe within Free4Talk rooms, communicating through the Free4Talk Integration Protocol.

## Overview

Fruit Slice is a fast swipe-to-slice game. Drag or move your cursor across fruits as they fall from the top; slice three or more in one combo for a bonus, and avoid the bombs. You have three hearts, and the round ends when all are lost.

- **Swipe slicing** with mouse movement or touch dragging
- **Combo bonuses** for three or more fruits sliced in one swipe
- **Bombs** that cost a heart and shake the screen
- **Three lives** with a game-over overlay, medal, reason, and best score
- **Best score persistence** and a new-record badge
- **Sound toggle** and automatic muting when the room is minimized
- **Share score** via the clipboard
- **Responsive canvas** for desktop and mobile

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
│   ├── components/FruitSlice.tsx # Fruit Slice canvas, input, loop, HUD, audio
│   ├── store/free4talkStore.ts # Free4Talk participant and room state
│   ├── store/gameStore.ts     # Zustand store (best score, mute state)
│   └── utils/fruitSlice.ts    # Pure game constants, types, and logic
├── public/
│   ├── free4talk.js          # Free4Talk API library
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── fruitSlice.test.ts    # Pure logic tests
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

The pure game logic lives in `src/utils/fruitSlice.ts`; `FruitSlice.tsx` owns only the canvas, rAF loop, input, HUD, overlays, and audio. This keeps the rules testable with `pnpm test`.

The game store uses the persist key `fruit-slice-store`. The previous `breakout-store` entry is no longer read; its saved best score and mute state are orphaned because they belong to the previous game.

### Testing Locally

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Open App Store and Add New App
3. Load your app at `http://localhost:5173/`
4. Verify:
   - `free4talk:ready` event received
   - `free4talk:me` event received with participant ID
   - `free4talk:participant-list` updated correctly
   - `free4talk:display-mode` handled (audio mutes when minimized)
   - START starts play; swipe/drag slices fruit and raises the score
   - Three or more slices in one swipe add the combo bonus
   - Missing a fruit or slicing a bomb costs a heart; the third loss shows the game-over overlay
   - PLAY AGAIN resets; best and mute persist across reload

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
App Description: A React-based fruit slicing game where you swipe to slice fruit, chain combos, and avoid bombs.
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