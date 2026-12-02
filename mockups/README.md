# UI mockups

Static visual references, not wired into the app.

## Game screen

Open [`game-screen.html`](game-screen.html) directly in a browser. No server or
build step is needed.

This is the main play screen adapted from the Simon Tatham Puzzles shell:

- dark theme with a phone-sized frame;
- top bar with back, title, level subtitle, game options (checkerboard),
  size options (resize icon) and how-to-play (`?`);
- centered region-coloured board with pins, crosses and a selected cell;
- bottom toolbar with a persistent pin/cross switch above undo/redo, temporary
  pin/up/cross shortcuts, hint/undo/redo, and a D-pad (up on the top row,
  left/down/right below).

The board is a real 11×11 D7 level
(`analysis/generated-hard/d7/11x11/parallel-7-n11-pool-path-varied-s9-w0.kdoku`),
labelled **Expert** under the friendly difficulty scale.

The pin/cross buttons beside the up arrow are placeholders: the switch above
undo/redo is the intended permanent control for the default action used by
arrow mode, tapping and swiping. `Show solution` stays in the menus, and the
auto-apply option (recommended: D0 only) is not on this screen yet.

Everything is static: buttons are visual only, cells do not respond, and there
is no game state. The next step is the menu/new-game/config shell, then wiring
the board interactions.
