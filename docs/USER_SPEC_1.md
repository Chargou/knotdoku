# knotdoku (archived original notes)

> Archived original design notes (2026-11-27), superseded by `SPEC.md`,
> `RULES.md`, and the current implementation. Kept for history; early terms
> such as “mine” and the original tier numbering differ from the final design.

---

## Rules

The game takes place on an X by X grid, with cells of X colors

On each column, there must be exactly one (mine? name/theme TBD)

Same for each row and color

Two {mine}s can not touch (orth & diag)

---

## Philosophy

We must follow the Simon Tatham philosophy:

- No luck: problems/levels must be solvable with exactly one solution, with a limit on how important backtracking is (in non-max difficulties, all levels should be solvable with "methods"/rules)
  
- No visual/gameplay bloat: the game, and the game only. no confetti everywhere, no paid hints, no daily leaderboards, etc
  
- On randomly/procedurally/TBD generated levels, the user should set a desired grid size and difficulty (eventually other gen options), and get exactly that (ie 7x7 medium must be 7x7, with at least a medium difficulty trick/method, and no hard method required)
  
- some QOL options (not in M1, that's polishing state)
  
- Eventually colorblind option
  

## Goals

- M1 - Working player with predefined grids
  
- M2 - Solver
  
- M3 - Grid generation
  
- Platforms: 
  - best case scenario: one codebase deploys to any pc and phone
  - acceptable: web app (not ideal as game should preferrably be playable offline) (if you know of a way to have it be a webapp and downloadable for offline on phones that's great though)
  - worst case: downloadable apk & [webapp or downloadable (STANDALONE, no compiling cpp or providing 50 libraries) to windows & linux]
  

### M1: Basic player

- Determine a file standard for storing a level
  
- Game playable on select levels we'll import (eventually not even level selector and we choose level at launch via arguments or placing a certain level file in a certain folder)
  
- no need to worry about crossplatform, pc only, though language TBD
  

### M2: The solver

- various rules/methods/tricks are on a numbered scale. The solver does at much as it can in a certain difficulty (a number on that scale) and goes to the next difficulty on the scale if it can't find anything to do ot back to 0 when it does something (eventually we might prune the work it has to do in lower diffs depending on what it did on a diff?)
  
- D0: trivial.
  - a color/col/row has only one available (unmarked) cell: flag it
  - a color/col/row has a flagged cell: mark all other cells
  - a cell has a neighboring flagged cell: mark it
  
- D1: easy
  - a color's unmarked cell are all aligned (all in one col/row, I'll refer to "Column or Row" as line from now on): mark cells of a different color in that line (since wherever that color's [mine] is, the other colors' cells in that line will be blocked by that [mine] by the line rule)
  - a color's unmarked cell are the only unmarked in a line: mark all of that color's cell that are not in that line (because a line must have a [mine] and a color too must have exactly one)
  
- D2: common patterns (A = Any, U = Unmarked, X = Marked, F = Flag) (Any ~= Wall|Unmarked, since if it was flag the unmarked cells in the pattern would be marked in a previous rule)
  If {pattern} is ALL off a color's unmarked cells, you can apply it
  P1:
  AUA
  AUA
  ->
  XUX
  XUX
  {Other patterns to be encoded and stored somewhere}
  
- D3: Advanced 
  - If you take X colors and all their unmarked cells are in exactly X lines (Row XOR column in this case): mark the unmarked cells of other colors in those X lines (multi line version of D1.1)
  - If you take X lines (row XOR column again) and there are exactly X colors with unmarked cells in those lines: mark all unmarked cells of these colors that are not in those lines (multi line version of D1.2)
  PS: it could be argued that D3.1 and D3.2 are difficulty 2 when applied to 2 lines, and difficulty 3 only when applied to 3+ lines as the 2line version is pretty visible to the trained eye)
  
- D4: Almost backtrack territory
  - If placing a flag and applying ONLY D0 marking rules leads to a paradox (a color/line has no unmarked/flagged cells anymore), then mark that cell
  
- D5: on the edgiest edge of backtrack territory
  - If placing a flag and applying ONLY marking rules leads to a paradox then mark that cell
  
- D6.X Bactracking X flags
  - If placing a flag and applying marking rules and at most X flags afterwards leads to a paradox then mark that cell
  

### M3: gridgen

Note: You need a solver to make valid grids (or at least make them solvable at a certain difficulty)

I don't know yet what's the best way to do it, but here are some options

Continuous colors: colors must be a single orthogonally connected blob? defaults to true
