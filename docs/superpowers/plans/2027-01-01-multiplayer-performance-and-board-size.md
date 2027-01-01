# Multiplayer Performance and Board Size

Date: 2027-01-01

## Goal

Make two-player Fruit Slice feel smooth on room networking and enlarge the actual board. The earlier 2027-01-01 smoothing plan kept everything on TCP at ~20 Hz and preserved 480x640; that is superseded for transport and board size by this revision. Guest interpolation and canvas caching remain.

## Baseline evidence

The supplied console logs showed the owner rendering at 120 fps with ~0.06 ms average frame work, while the owner published only ~8.5 snapshots/s and received ~16.4 sweeps/s. Rendering was therefore not the bottleneck: the guest's view was limited by the low, TCP-ordered snapshot cadence and by replacing the render world on every arrival. The fix is transport cadence plus bounded guest-side interpolation, not more CPU work in the draw loop.

## Chosen design

- Owner: one monotonic revision per snapshot across transports. Live motion snapshots go out over UDP at ~60 Hz. A sparse TCP snapshot every ~200 ms is the fallback when UDP is unavailable. A TCP snapshot is sent immediately when a sweep changes scores, lives, phase, or ends the round; lobby/start/pause/over states also use TCP.
- Guest: valid snapshots enter a bounded 12-entry ring with receive timestamps. Rendering samples 32 ms behind the newest snapshot and interpolates only matching moving entities; a membership or phase change falls back to the newest authoritative world. The buffer never feeds collision or the authoritative `worldRef`.
- Board: logical canvas 600x800 (1.25x the old 480x640 linear size). Fruit radii, spawn range, velocities, gravity, half/spark ejection, miss thresholds, shake, and float drift scale by the same factor so traversal time and relative difficulty stay close to the old board. The CSS wrap caps at 600 px with the same 3:4 ratio.
- Rendering: keep the DPR cap of 2, cached background, and cached fruit/bomb sprites. The sprite layers grow to 192x192 so the larger fruit radii fit without clipping.

## Verification

Local two-iframe harness (`harness.html`) with a TCP/UDP relay:

| Scenario | Guest snapshots/s | Owner fps | Guest fps | Scores |
| --- | --- | --- | --- | --- |
| Normal | ~58 received (53 UDP + 5 TCP) | 60.3 | 60.5 | converge |
| 20% UDP loss + 40 ms delay/jitter + 30 ms TCP jitter | ~32 received | 60.2 | 60.5 | converge |
| 100% UDP loss + 20 ms TCP delay/jitter | ~5 (TCP fallback) | 60.1 | 60.5 | converge |

No invalid snapshots; only a few stale revisions under loss. The guest ring stays bounded at 12. A desktop iframe check shows the canvas at 600x800 CSS pixels with a 600x800 backing store at DPR 1, and no horizontal overflow at 390 px.

`pnpm lint`, `pnpm build`, and `pnpm test` (56 tests: 7 node:test + 49 Vitest) pass. Real Free4Talk developer mode with two human profiles remains a manual release check; this environment has no room/app credentials.

## Non-goals

- No guest-side simulation, speculative collision, or change to owner authority.
- No claim of real-room network quality beyond the local relay model.
- No new runtime dependencies.