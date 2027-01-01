# Responsive Game Board Sizing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enlarge the rendered game board in Free4Talk's embedded viewport while preserving its 3:4 ratio and current game coordinate system.

**Architecture:** Adjust only the responsive `.wrap` width rule and its regression test. The CSS derives board width from available viewport height and width; canvas coordinate mapping, simulation, snapshots, and cached rendering remain unchanged.

**Tech Stack:** CSS, Node `node:test`, existing pnpm scripts.

**Spec:** `docs/superpowers/specs/2027-01-01-responsive-board-sizing-design.md`

## Global Constraints

- Preserve `W = 480`, `H = 640`, and the exact 3:4 ratio.
- Keep both `vh` fallback and `svh` sizing paths.
- Keep the current lower width floor for very short viewports.
- Let available width remain a limiting factor when the embedded panel is narrow.

## Review Focus

- Short viewport height: preserve the 200 px minimum board width (Task 1 test).
- Narrow embedded panel: preserve `100%` as a width cap (Task 1 test).
- Logical canvas dimensions: do not change `W` or `H` (Task 1 test).
- CSS fallback: preserve `vh` and `svh` rules with the same 96 px reserve (Task 1 test).

---

### Task 1: Use more available board space

**Files:**
- Modify: `src/App.css`
- Test: `tests/responsive-layout.test.mjs`

**Interfaces:**
- Consumes: current `.wrap` width constraints and logical canvas ratio.
- Produces: a `.wrap` width rule using `max(200px, calc((viewport-height - 96px) * 0.75))`, capped by `480px` and the available width.

- [x] **Step 1: Update the regression test first** to require 96 px in both `svh` and `vh` formulas while continuing to require the 0.75 ratio, 200 px floor, 480 px ceiling, and `100%` width cap.
- [x] **Step 2: Run `pnpm exec node --test tests/responsive-layout.test.mjs`** and confirm it fails because the current CSS still reserves 190 px.
- [x] **Step 3: Change the `.wrap` fallback and `svh` width formulas in `src/App.css`** from a 190 px reserve to 96 px; leave all other layout declarations unchanged.
- [x] **Step 4: Run the focused test and confirm it passes.**
- [x] **Step 5: Run `pnpm test`, `pnpm lint`, and `pnpm build`.**
- [ ] **Step 6: If the Free4Talk mobile session is available, verify the board grows without clipping the footer or controls; otherwise record that visual verification remains pending.** **No live Free4Talk session was available; expected board sizing is derived from the supplied screenshot dimensions.**
