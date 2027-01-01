# Multiplayer Smoothing and Rendering Design

## Intent

Reduce visible motion gaps and improve frame consistency for both players in Fruit Slice. Keep the game owner-authoritative and keep the existing Free4Talk TCP message protocol.

## Goals and non-goals

- Smooth guest rendering between host snapshots without letting guests simulate or mutate authoritative game state.
- Give the guest immediate blade-trail feedback while host-confirmed slices, scoring, and lives remain authoritative.
- Reduce repeated canvas work by caching static background drawing and reusable vector fruit/bomb artwork.
- Keep local owner simulation and collision behavior unchanged.
- Do not change TCP transport, snapshot authority, game rules, dependencies, or persistent data.
- Do not claim real network improvement without checking two Free4Talk dev-mode profiles.

## Approaches

- **Selected: guest render interpolation with small bounded extrapolation.** Keep the current snapshot cadence and protocol. Retain recent snapshots and render an interpolated visual world on guests; when a new snapshot is briefly late, extrapolate moving objects for a bounded interval. Keep snapshots and the owner world authoritative. This reduces visible 20 Hz stepping without raising traffic.
- **Alternative: increase full snapshot cadence.** Simpler guest drawing, but increases full-world cloning, serialization, and traffic and still exposes network jitter.
- **Alternative: change real-time input transport.** Could reduce sweep latency, but conflicts with the app's binding TCP integration rule and is out of scope.

## Constraints

- Owner remains authoritative for simulation, hit detection, scoring, lives, and results.
- Guests and spectators do not run `update()` or mutate authoritative snapshots.
- Keep the 480x640 game coordinate system and current vector art.
- Keep high-DPI rendering sharp while bounding unnecessary backing-buffer work.
- Verify pure interpolation logic with deterministic tests, and run the documented two-profile Free4Talk dev-mode check when available.

## Implementation calls

- Interpolation operates on a guest-only render copy and matches moving entities by stable array position/order within the adjacent snapshots; a structural mismatch uses the newest snapshot directly.
- Extrapolation is time bounded and uses item velocities from the newest snapshot; visual positions never feed collision or scoring logic.
- Cache the static background and reusable fruit/bomb artwork as offscreen canvas layers, with invalidation on backing-scale changes.
- Keep dynamic particles, halves, floating text, blade trail, and shake in the live frame draw.
- Use the existing canvas vector drawing as the source for cached artwork; no raster assets or dependencies are added.

## Verification

- Add deterministic tests for interpolation endpoints, entity-set changes, and bounded extrapolation.
- Run `pnpm test`, `pnpm lint`, and `pnpm build`.
- Run the documented real dev-mode check with two browser profiles if that environment is available; otherwise report that limitation and do not claim network validation.
