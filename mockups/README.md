# UI mockups

Static visual references, not wired into the app.

## Game screen

Open [`game-screen.html`](game-screen.html) directly in a browser. No server or
build step is needed.

This is the main play screen adapted from the Simon Tatham Puzzles shell:

- dark theme with a phone-sized frame;
- top bar with back, title, level subtitle, validate, fullscreen and help;
- centered region-coloured board with pins, crosses and a selected cell;
- bottom toolbar with pin/cross/hint modes, undo/redo and a D-pad.

The board is a real 11×11 D7 level
(`analysis/generated-hard/d7/11x11/parallel-7-n11-pool-path-varied-s9-w0.kdoku`),
labelled **Expert** under the friendly difficulty scale.

Everything is static: buttons are visual only, cells do not respond, and there
is no game state. The next step is the menu/new-game/config shell, then wiring
the board interactions.
