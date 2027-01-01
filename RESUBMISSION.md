To: free4talk.help@gmail.com
Subject: Request to Publish an External App on Free4Talk

App Name: Fruit Slice
App Description: A two-player fruit-slicing co-op on one shared board, with per-player scores, shared lives, and a host-ready lobby.

GitHub Username: hasib-devs
GitHub Repository: f4t-fruit-slice
App Path: /

Contact Email: [replace with current contact email]

Note (resubmission after the Multi-User Interaction rejection):

The app provides a shared real-time game for two participants in the same room. Both participants press READY, then the host starts the round. The host and guest can each slice fruit on the same board. Guest sweeps are sent to the host; the host applies the hit and publishes the updated shared board and scores to both participants. Each slice is credited to its player, both share three hearts, and additional guests are read-only spectators. If the seated guest leaves, the round pauses until the host ends it and starts a new round.

Suggested review steps: open the app as the host and in a second profile in the same room; press READY in both profiles; have the host start; then slice fruit from each profile and confirm the same board, per-player scores, and shared hearts update on both screens. A third profile can confirm the spectator is read-only.

Verification: the local two-iframe mock parent with a TCP/UDP relay confirmed normal, lossy, and UDP-off runs — 60 fps on both clients, ~58 snapshots/s normal (53 UDP + 5 TCP), ~32/s received under 20% UDP loss plus 40 ms delay/jitter, and ~5/s TCP-only fallback, with owner/guest score convergence and no invalid snapshots. The owner now streams live motion over UDP with a bounded 12-snapshot guest render buffer at a 32 ms delay, and the board is 600x800 with scaled fruit/physics. Real Free4Talk developer mode with two human profiles has not been run for this revision. `pnpm lint` and `pnpm build` pass; `pnpm test` passes 56 tests (7 `node:test` + 49 Vitest). This is a static GitHub Pages build with no app server, accounts, or personal-data collection.

Version: 1.3.0
