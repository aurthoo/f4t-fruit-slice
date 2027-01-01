# Multiplayer Smoothing and Rendering Implementation Plan

> Superseded for transport and board size by `2027-01-01-multiplayer-performance-and-board-size.md`. Guest interpolation and canvas caching from this plan remain in place; the 20 Hz TCP-only cadence and 480x640 constraint no longer apply.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Smooth guest-visible game motion and reduce repeated canvas rendering cost without changing owner authority or the TCP protocol.

**Architecture:** Keep received snapshots as authoritative data and derive a separate guest-only render world between recent snapshots. Optimize the presentational canvas with cached background and reusable vector sprites while retaining live drawing for moving effects.

**Tech Stack:** React 19, TypeScript, Canvas 2D, Vitest, existing Node test runner.

**Spec:** `docs/superpowers/specs/2027-01-01-multiplayer-smoothing-design.md`

## Global Constraints

- Owner remains authoritative for simulation, hit detection, scoring, lives, and results.
- Guests and spectators do not run `update()` or mutate authoritative snapshots.
- Keep the 480x640 game coordinate system and current vector art.
- Do not change TCP transport, game rules, dependencies, or persistent data.
- Validate real network behavior only with the documented two-profile Free4Talk dev-mode check.

## Review Focus

- Snapshot object membership changes during a slice: fall back to newest snapshot without interpolating mismatched entities (Task 1 test).
- Delayed or out-of-order snapshots: retain monotonic snapshot acceptance and clamp extrapolation duration (Task 1 tests).
- Guest render world accidentally becoming the collision world: keep it out of `worldRef` and prove source snapshots remain unchanged (Task 1 test).
- Device pixel ratio changes: rebuild cached layers and preserve the existing logical canvas size (Task 2 test or deterministic cache invalidation check).
- Empty or high-effect frames: cached layers must still redraw correctly without leaving stale dynamic pixels (Task 2 visual/manual check).

---

### Task 1: Smooth guest snapshots

**Files:**
- Create: `src/utils/snapshotInterpolation.ts`
- Modify: `src/hooks/useMultiplayerGame.ts`
- Modify: `src/components/GameRoom.tsx`
- Test: `tests/snapshotInterpolation.test.ts`

**Interfaces:**
- Consumes: `SessionSnapshot` and `FruitSliceWorld` from existing modules.
- Produces: `interpolateWorld(previous: FruitSliceWorld, current: FruitSliceWorld, alpha: number, extrapolateFrames = 0): FruitSliceWorld`, returning a new render-only world. `alpha` is clamped to `[0, 1]`; extrapolation is clamped to 3 simulation frames (about 50 ms at 60 fps).

- [x] **Step 1: Write deterministic interpolation tests** for item and effect positions/rotations between matching snapshots, alpha endpoints, membership mismatch fallback, bounded extrapolation, and input immutability.
- [x] **Step 2: Run `pnpm exec vitest run tests/snapshotInterpolation.test.ts`** and confirm the tests fail because the module does not yet exist.
- [x] **Step 3: Implement `interpolateWorld`** as a pure utility that clones the current world, interpolates matching moving records, falls back to current on incompatible entity sets, and applies bounded velocity extrapolation only to render positions.
- [x] **Step 4: Add adjacent-snapshot timing refs in `useMultiplayerGame`** and expose a guest-only `renderWorldRef` without replacing the authoritative `worldRef`; update it from the canvas frame loop using a 50 ms interpolation delay.
- [x] **Step 5: Thread `renderWorldRef` through `GameRoom` into `FruitSlice`** and render guests from it while continuing to process owner updates and pointer sweeps against the authoritative world.
- [x] **Step 6: Run the interpolation tests and existing multiplayer/game tests** and confirm they pass.

### Task 2: Reduce canvas redraw work

**Files:**
- Modify: `src/components/FruitSlice.tsx`

**Interfaces:**
- Consumes: existing canvas dimensions, `KINDS`, drawing helpers, and render world.
- Produces: component-local cached background and fruit/bomb sprite canvases, recreated when the effective backing scale changes.

- [x] **Step 1: Record the available baseline** — local browser opened the game, but it remained at “Spectator — waiting for a game to start,” so there was no owner frame/object population to measure.
- [x] **Step 2: Cache the static background layer** and composite it each frame; rebuild it only when canvas backing scale changes.
- [x] **Step 3: Cache fruit and bomb vector artwork** at logical sprite resolution and draw those sprites with the existing position, rotation, and scale transforms; keep halves, sparks, floaters, shake, and blade trail dynamic.
- [x] **Step 4: Avoid shifting arrays in the frame loop** by expiring points in one in-place compaction pass while preserving the 300 ms trail lifetime.
- [ ] **Step 5: Compare frame duration and backing dimensions against the baseline** at the same DPR and similar object counts; retain the change only if it does not regress frame time or visual quality. **Blocked on a playable owner session.**
- [x] **Step 6: Run `pnpm lint` and `pnpm build`; run `pnpm test` for the full suite.**

### Task 3: Integration verification

**Files:**
- No additional files required unless the documented harness becomes available.

- [ ] **Step 1: Run the documented two-profile Free4Talk dev-mode check** for host/guest movement, slice feedback, score convergence, and spectator rendering. **Unavailable in this local session.**
- [x] **Step 2: Record whether the check was real dev-mode verified or unavailable**; do not substitute a mock claim because no local mock harness is present in this repository.
