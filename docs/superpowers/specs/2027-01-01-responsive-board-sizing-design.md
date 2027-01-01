# Responsive Game Board Sizing Design

## Intent

Make the game board larger in Free4Talk's embedded app area by using more of the available viewport height and width, as shown in the supplied mobile screenshot.

## Goals and non-goals

- Increase the responsive board's displayed size while keeping its 3:4 aspect ratio.
- Preserve the existing 480×640 logical game coordinates, multiplayer snapshots, and pointer mapping.
- Keep the recent cached canvas rendering and 2× backing-scale cap.
- Do not change gameplay, overlays, protocol, or game art.
- Do not redesign the lobby or other UI elements.

## Approaches

- **Selected: reduce the viewport reserve in the CSS sizing rule.** Keep the board's current width and height constraints, but lower the 190 px reserve to 96 px. The reserve covers page padding and footer with breathing room, and the same formula scales width from the 3:4 ratio. This enlarges the board on embedded viewports without changing simulation or render complexity.
- **Alternative: change the logical game world to match each viewport.** This would affect physics, collision geometry, and host/guest coordinate agreement, so it is too broad for a layout sizing issue.
- **Alternative: use transforms to scale beyond the current CSS width limit.** This adds no useful board detail because the game and canvas are already capped at 480×640, and it can blur at larger display sizes.

## Constraints

- Preserve `W = 480`, `H = 640`, and the exact 3:4 ratio.
- Keep both `vh` fallback and `svh` sizing paths.
- Keep the current lower width floor for very short viewports.
- Let the available width remain a limiting factor when the embedded panel is narrow.

## Verification

- Update the responsive-layout regression test to require the 96 px viewport reserve in both fallback and `svh` declarations.
- Run `pnpm test`, `pnpm lint`, and `pnpm build`.
- Inspect the board in the supplied Free4Talk mobile context when available; the screenshot indicates the relevant narrow, embedded viewport.
