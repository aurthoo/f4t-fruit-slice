To: free4talk.help@gmail.com
Subject: Request to Publish an External App on Free4Talk

App Name: Fruit Slice
App Description: A two-player fruit-slicing co-op on one shared board, with per-player scores, shared lives, and a host-ready lobby.

GitHub Username: hasib-devs
GitHub Repository: f4t-fruit-slice
App Path: /

Contact Email: developer@example.com

Note (resubmission after the Multi-User Interaction rejection):

The app now supports two players on one shared board. The host is authoritative; both players must ready before the host starts; each fruit is scored for the player who sliced it; both players share three hearts; extra guests are read-only spectators. A seated guest leaving pauses the round, the host can end it, and a replacement is seated only in a new game.

Verification: a local three-iframe mock parent (host/guest/spectator) confirmed lobby gating, owner and guest score convergence, spectator read-only input, pause/end/reseat, and revision flow. Real Free4Talk developer mode with two human profiles was not available in this environment, so that specific check was not run. pnpm lint, pnpm build, and pnpm test (43 tests) pass. This is a static GitHub Pages build with no app server, accounts, or personal-data collection.

Version: 1.2.0