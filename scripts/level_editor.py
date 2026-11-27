#!/usr/bin/env python3
"""Small Tkinter editor for knotdoku-level v1 files.

Usage:
    python3 scripts/level_editor.py

No third-party dependencies are required. Tkinter must be available.
"""

from __future__ import annotations

import colorsys
import os
import shutil
import subprocess
import sys
import tempfile
import tkinter as tk
from dataclasses import dataclass
from pathlib import Path
from tkinter import filedialog, messagebox
from typing import Iterable

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
MAX_SIZE = len(LETTERS)
MIN_SIZE = 5
BASE_DIR = Path(__file__).resolve().parent.parent
LEVELS_DIR = BASE_DIR / "levels"
CANVAS_SIZE = 640
BG = "#f4efe5"
INK = "#1c1c1c"
MUTED = "#5b564d"
STRONG = "#252525"

PRESET_COLORS = [
    "#9ecae1",
    "#f6bd60",
    "#90be6d",
    "#cdb4db",
    "#f4a261",
    "#e9c46a",
    "#2a9d8f",
    "#e76f51",
    "#a8dadc",
    "#bde0fe",
    "#f1c0e8",
    "#caffbf",
    "#ffd6a5",
    "#b5e48c",
    "#d0bfff",
    "#ffc6ff",
]


@dataclass
class LevelDoc:
    size: int
    colors: list[list[int]]
    pins: set[tuple[int, int]]
    level_id: str
    regions: str
    has_pins: bool


@dataclass
class Snapshot:
    colors: tuple[tuple[int, ...], ...]
    pins: frozenset[tuple[int, int]]


def color_hex(index: int) -> str:
    if index < len(PRESET_COLORS):
        return PRESET_COLORS[index]
    hue = (index * 0.61803398875) % 1.0
    r, g, b = colorsys.hls_to_rgb(hue, 0.74, 0.55)
    return f"#{round(r * 255):02x}{round(g * 255):02x}{round(b * 255):02x}"


def empty_colors(size: int) -> list[list[int]]:
    return [[0 for _ in range(size)] for _ in range(size)]


def parse_level(text: str) -> LevelDoc:
    raw_lines = text.splitlines()
    lines: list[str] = []
    for raw in raw_lines:
        stripped = raw.split("#", 1)[0].strip()
        if stripped:
            lines.append(stripped)

    if not lines:
        raise ValueError("empty level file")

    header: dict[str, str] = {}
    index = 0
    while index < len(lines) and lines[index] != "colors":
        line = lines[index]
        if line == "pins":
            raise ValueError("'pins' cannot appear before 'colors'")
        parts = line.split(None, 1)
        key = parts[0]
        value = parts[1].strip() if len(parts) > 1 else ""
        if key not in {"format", "version", "id", "size", "regions"}:
            raise ValueError(f"unknown header key {key!r}")
        if key in header:
            raise ValueError(f"duplicate header key {key!r}")
        header[key] = value
        index += 1

    if header.get("format") != "knotdoku-level":
        raise ValueError("format must be 'knotdoku-level'")
    if header.get("version") != "1":
        raise ValueError("version must be 1")
    try:
        size = int(header.get("size", ""))
    except ValueError as exc:
        raise ValueError("size must be an integer") from exc
    if not MIN_SIZE <= size <= MAX_SIZE:
        raise ValueError(f"editor supports sizes {MIN_SIZE}..{MAX_SIZE}")

    regions = header.get("regions", "connected4")
    if regions not in {"connected4", "any"}:
        raise ValueError("regions must be 'connected4' or 'any'")
    level_id = header.get("id", "")

    if index >= len(lines) or lines[index] != "colors":
        raise ValueError("missing 'colors' section")
    index += 1

    color_rows: list[str] = []
    for row in range(size):
        if index >= len(lines):
            raise ValueError(f"expected {size} color rows, found {row}")
        compact = lines[index].replace(" ", "").replace("\t", "")
        if len(compact) != size:
            raise ValueError(f"color row {row} has {len(compact)} cells; expected {size}")
        color_rows.append(compact)
        index += 1

    mapping: dict[str, int] = {}
    colors: list[list[int]] = []
    for row in color_rows:
        result: list[int] = []
        for raw_character in row:
            character = raw_character.upper()
            if not character.isalnum():
                raise ValueError(f"invalid color character {raw_character!r}")
            color_id = mapping.setdefault(character, len(mapping))
            result.append(color_id)
        colors.append(result)

    if len(mapping) != size:
        raise ValueError(f"expected {size} distinct colors, found {len(mapping)}")

    pins: set[tuple[int, int]] = set()
    has_pins = False
    if index < len(lines):
        if lines[index] != "pins":
            raise ValueError(f"unexpected content {lines[index]!r}")
        has_pins = True
        index += 1
        for row in range(size):
            if index >= len(lines):
                raise ValueError(f"expected {size} pin rows, found {row}")
            compact = lines[index].replace(" ", "").replace("\t", "")
            if len(compact) != size:
                raise ValueError(f"pin row {row} has {len(compact)} cells; expected {size}")
            for column, character in enumerate(compact):
                if character not in ".*":
                    raise ValueError(f"invalid pin character {character!r}")
                if character == "*":
                    pins.add((row, column))
            index += 1

    if index < len(lines):
        raise ValueError(f"unexpected content {lines[index]!r}")

    return LevelDoc(size, colors, pins, level_id, regions, has_pins)


def format_level(
    size: int,
    colors: list[list[int]],
    pins: set[tuple[int, int]],
    level_id: str,
    regions: str,
    include_pins: bool,
) -> str:
    if not MIN_SIZE <= size <= MAX_SIZE:
        raise ValueError(f"size must be {MIN_SIZE}..{MAX_SIZE}")

    lines = ["# knotdoku level", "format knotdoku-level", "version 1"]
    if level_id.strip():
        lines.append(f"id {level_id.strip()}")
    lines.extend([f"size {size}", f"regions {regions}", "", "colors"])
    for row in colors:
        lines.append("".join(LETTERS[color] for color in row))

    if include_pins:
        lines.extend(["", "pins"])
        for row in range(size):
            lines.append("".join("*" if (row, column) in pins else "." for column in range(size)))

    return "\n".join(lines) + "\n"


def validate_basic(
    size: int,
    colors: list[list[int]],
    pins: Iterable[tuple[int, int]],
    regions: str,
    include_pins: bool,
) -> list[str]:
    errors: list[str] = []
    pin_set = set(pins)

    if len(colors) != size or any(len(row) != size for row in colors):
        errors.append(f"color grid must be {size}x{size}")
        return errors

    counts = [0] * size
    for row in colors:
        for color in row:
            if not 0 <= color < size:
                errors.append(f"invalid color id {color}")
                return errors
            counts[color] += 1
    for color, count in enumerate(counts):
        if count == 0:
            errors.append(f"color {LETTERS[color]} is unused")

    for row, column in pin_set:
        if not (0 <= row < size and 0 <= column < size):
            errors.append(f"pin ({row}, {column}) is out of bounds")

    if include_pins:
        if len(pin_set) != size:
            errors.append(f"need exactly {size} pins; found {len(pin_set)}")

        row_counts = [0] * size
        column_counts = [0] * size
        color_counts = [0] * size
        for row, column in pin_set:
            if 0 <= row < size and 0 <= column < size:
                row_counts[row] += 1
                column_counts[column] += 1
                color_counts[colors[row][column]] += 1
        for index in range(size):
            if row_counts[index] != 1:
                errors.append(f"row {index + 1} has {row_counts[index]} pins")
            if column_counts[index] != 1:
                errors.append(f"column {index + 1} has {column_counts[index]} pins")
            if color_counts[index] != 1:
                errors.append(f"color {LETTERS[index]} has {color_counts[index]} pins")

        pin_list = list(pin_set)
        for left in range(len(pin_list)):
            for right in range(left + 1, len(pin_list)):
                r1, c1 = pin_list[left]
                r2, c2 = pin_list[right]
                if abs(r1 - r2) <= 1 and abs(c1 - c2) <= 1:
                    errors.append(f"pins at ({r1 + 1},{c1 + 1}) and ({r2 + 1},{c2 + 1}) touch")

    if regions == "connected4":
        for color in range(size):
            cells = [
                (row, column)
                for row in range(size)
                for column in range(size)
                if colors[row][column] == color
            ]
            if not cells:
                continue
            seen = {cells[0]}
            stack = [cells[0]]
            while stack:
                row, column = stack.pop()
                for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    neighbour = (row + dr, column + dc)
                    if neighbour in seen:
                        continue
                    nr, nc = neighbour
                    if 0 <= nr < size and 0 <= nc < size and colors[nr][nc] == color:
                        seen.add(neighbour)
                        stack.append(neighbour)
            if len(seen) != len(cells):
                errors.append(f"color {LETTERS[color]} is not 4-connected")

    return errors


def open_external(path: Path) -> None:
    if sys.platform.startswith("win"):
        os.startfile(str(path))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


class LevelEditor(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title("Knotdoku Level Editor")
        self.geometry("1040x820")
        self.minsize(860, 720)
        self.configure(bg=BG)

        self.size = 10
        self.colors = empty_colors(self.size)
        self.pins: set[tuple[int, int]] = set()
        self.active_color = 0
        self.cursor_row = 0
        self.cursor_column = 0
        self.current_path: Path | None = None
        self.dirty = False
        self.undo_stack: list[Snapshot] = []
        self.redo_stack: list[Snapshot] = []
        self._last_paint: tuple[int, int] | None = None
        self._space_held = False
        self._space_stroke_started = False
        self._space_release_job: str | None = None

        self.size_var = tk.StringVar(value=str(self.size))
        self.id_var = tk.StringVar(value="")
        self.regions_var = tk.StringVar(value="connected4")
        self.include_pins_var = tk.BooleanVar(value=True)
        self.mode_var = tk.StringVar(value="color")
        self.status_var = tk.StringVar(value="Ready.")

        self._build_ui()
        self._build_palette()
        self._bind_keys()
        self._draw()
        self.after_idle(self.canvas.focus_set)
        self.protocol("WM_DELETE_WINDOW", self._on_close)

    def _build_ui(self) -> None:
        toolbar = tk.Frame(self, bg=BG)
        toolbar.pack(side=tk.TOP, fill=tk.X, padx=10, pady=(10, 4))
        for text, command in (
            ("New", self._new_level),
            ("Open…", self._open_level),
            ("Save", self._save_level),
            ("Save As…", self._save_level_as),
            ("Validate (V)", self._validate),
            ("Uniqueness (U)", self._check_uniqueness),
            ("Open reference image…", self._open_reference),
        ):
            tk.Button(toolbar, text=text, command=command).pack(side=tk.LEFT, padx=(0, 6))

        settings = tk.Frame(self, bg=BG)
        settings.pack(side=tk.TOP, fill=tk.X, padx=10, pady=4)

        tk.Label(settings, text="Size", bg=BG).pack(side=tk.LEFT)
        tk.Spinbox(
            settings,
            from_=MIN_SIZE,
            to=MAX_SIZE,
            width=4,
            textvariable=self.size_var,
        ).pack(side=tk.LEFT, padx=(4, 14))

        tk.Label(settings, text="ID", bg=BG).pack(side=tk.LEFT)
        tk.Entry(settings, width=18, textvariable=self.id_var).pack(side=tk.LEFT, padx=(4, 14))

        tk.Label(settings, text="Regions", bg=BG).pack(side=tk.LEFT)
        tk.OptionMenu(settings, self.regions_var, "connected4", "any").pack(
            side=tk.LEFT, padx=(4, 14)
        )

        tk.Checkbutton(
            settings,
            text="Include pins (solution)",
            variable=self.include_pins_var,
            bg=BG,
            activebackground=BG,
        ).pack(side=tk.LEFT)

        body = tk.Frame(self, bg=BG)
        body.pack(side=tk.TOP, fill=tk.BOTH, expand=True, padx=10, pady=4)

        self.canvas = tk.Canvas(
            body,
            width=CANVAS_SIZE,
            height=CANVAS_SIZE,
            bg=BG,
            highlightthickness=1,
            highlightbackground="#c7beae",
            takefocus=1,
        )
        self.canvas.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        self.canvas.bind("<Button-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._on_release)
        self.canvas.bind("<Button-3>", self._on_right)
        self.canvas.bind("<Configure>", lambda _event: self._draw())

        sidebar = tk.Frame(body, bg=BG, width=250)
        sidebar.pack(side=tk.RIGHT, fill=tk.Y, padx=(12, 0))
        sidebar.pack_propagate(False)

        tk.Label(sidebar, text="Mode", bg=BG, anchor="w").pack(fill=tk.X)
        tk.Radiobutton(
            sidebar,
            text="Color (C)",
            value="color",
            variable=self.mode_var,
            bg=BG,
            activebackground=BG,
            command=lambda: self._set_mode("color"),
        ).pack(anchor="w")
        tk.Radiobutton(
            sidebar,
            text="Pins (P)",
            value="pin",
            variable=self.mode_var,
            bg=BG,
            activebackground=BG,
            command=lambda: self._set_mode("pin"),
        ).pack(anchor="w")

        tk.Label(sidebar, text="Palette", bg=BG, anchor="w").pack(fill=tk.X, pady=(12, 4))
        self.palette_frame = tk.Frame(sidebar, bg=BG)
        self.palette_frame.pack(fill=tk.X)

        actions = tk.Frame(sidebar, bg=BG)
        actions.pack(fill=tk.X, pady=(12, 0))
        tk.Button(actions, text="Clear pins", command=self._clear_pins).pack(fill=tk.X)
        tk.Button(actions, text="Undo (Ctrl+Z)", command=self._undo).pack(fill=tk.X, pady=(6, 0))
        tk.Button(actions, text="Redo (Ctrl+Y)", command=self._redo).pack(fill=tk.X, pady=(6, 0))

        help_text = (
            "Left click paints the active color or toggles a pin.\n"
            "Drag to paint regions. Right-click picks a color or removes a pin.\n"
            "Arrows move the cursor. Space paints; hold Space while moving to paint a stroke. "
            "Enter toggles a pin. Tab cycles the active color.\n"
            "P / C switch modes. V validates basic structure. U runs the uniqueness oracle.\n"
            "Ctrl+S saves. Ctrl+O opens.\n"
            "Pins are a solution grid; uncheck 'Include pins' to export only colors."
        )
        tk.Label(
            sidebar,
            text=help_text,
            bg=BG,
            fg=MUTED,
            justify=tk.LEFT,
            wraplength=230,
            anchor="nw",
        ).pack(fill=tk.X, pady=(16, 0))

        tk.Label(
            self,
            textvariable=self.status_var,
            bg=BG,
            fg=MUTED,
            anchor="w",
        ).pack(side=tk.BOTTOM, fill=tk.X, padx=10, pady=(0, 8))

    def _build_palette(self) -> None:
        for child in self.palette_frame.winfo_children():
            child.destroy()
        self.palette_buttons: list[tk.Button] = []
        for color in range(self.size):
            button = tk.Button(
                self.palette_frame,
                text=LETTERS[color],
                width=4,
                height=2,
                bg=color_hex(color),
                activebackground=color_hex(color),
                command=lambda index=color: self._select_color(index),
            )
            button.grid(row=color // 5, column=color % 5, padx=2, pady=2, sticky="nsew")
            self.palette_buttons.append(button)
        for column in range(5):
            self.palette_frame.grid_columnconfigure(column, weight=1)

    def _bind_keys(self) -> None:
        self.bind_all("<Control-s>", lambda _event: self._save_level())
        self.bind_all("<Control-o>", lambda _event: self._open_level())
        self.bind_all("<Control-n>", lambda _event: self._new_level())
        self.bind_all("<Control-z>", lambda _event: self._undo())
        self.bind_all("<Control-y>", lambda _event: self._redo())
        self.canvas.bind("<KeyPress-p>", lambda _event: self._set_mode("pin"))
        self.canvas.bind("<KeyPress-P>", lambda _event: self._set_mode("pin"))
        self.canvas.bind("<KeyPress-c>", lambda _event: self._set_mode("color"))
        self.canvas.bind("<KeyPress-C>", lambda _event: self._set_mode("color"))
        self.canvas.bind("<KeyPress-v>", self._on_validate_key)
        self.canvas.bind("<KeyPress-V>", self._on_validate_key)
        self.canvas.bind("<KeyPress-u>", self._on_uniqueness_key)
        self.canvas.bind("<KeyPress-U>", self._on_uniqueness_key)
        self.bind("<KeyPress-v>", self._on_global_validate)
        self.bind("<KeyPress-V>", self._on_global_validate)
        self.bind("<KeyPress-u>", self._on_global_uniqueness)
        self.bind("<KeyPress-U>", self._on_global_uniqueness)
        self.canvas.bind("<Left>", lambda _event: self._on_arrow(0, -1))
        self.canvas.bind("<Right>", lambda _event: self._on_arrow(0, 1))
        self.canvas.bind("<Up>", lambda _event: self._on_arrow(-1, 0))
        self.canvas.bind("<Down>", lambda _event: self._on_arrow(1, 0))
        self.canvas.bind("<KeyPress-space>", self._on_space_press)
        self.canvas.bind("<KeyRelease-space>", self._on_space_release)
        self.canvas.bind("<Return>", self._on_enter)
        self.canvas.bind("<KP_Enter>", self._on_enter)
        self.canvas.bind("<Tab>", lambda _event: self._on_tab(1))
        self.canvas.bind("<Shift-Tab>", lambda _event: self._on_tab(-1))
        self.canvas.bind("<ISO_Left_Tab>", lambda _event: self._on_tab(-1))
        self.canvas.bind("<FocusOut>", self._on_focus_out)

    def _on_arrow(self, row_delta: int, column_delta: int) -> str:
        self.cursor_row = max(0, min(self.size - 1, self.cursor_row + row_delta))
        self.cursor_column = max(0, min(self.size - 1, self.cursor_column + column_delta))
        if self._space_held:
            self._paint_cursor_from_space()
        self._draw()
        return "break"

    def _paint_cursor_from_space(self) -> bool:
        row, column = self.cursor_row, self.cursor_column
        if self.colors[row][column] == self.active_color:
            return False
        if not self._space_stroke_started:
            self._push_undo()
            self._space_stroke_started = True
        self.colors[row][column] = self.active_color
        self.mode_var.set("color")
        self._mark_dirty()
        return True

    def _on_space_press(self, _event: tk.Event) -> str:
        if self._space_release_job is not None:
            self.after_cancel(self._space_release_job)
            self._space_release_job = None
        self._space_held = True
        self.mode_var.set("color")
        self._paint_cursor_from_space()
        self._draw()
        return "break"

    def _on_space_release(self, _event: tk.Event) -> str:
        if self._space_release_job is not None:
            self.after_cancel(self._space_release_job)
        # X11 auto-repeat can emit transient release events while a key is held.
        self._space_release_job = self.after(50, self._end_space_hold)
        return "break"

    def _end_space_hold(self) -> None:
        self._space_release_job = None
        self._space_held = False
        self._space_stroke_started = False
        if self.winfo_exists():
            self._draw()

    def _on_focus_out(self, _event: tk.Event) -> None:
        if self._space_release_job is not None:
            self.after_cancel(self._space_release_job)
            self._space_release_job = None
        self._space_held = False
        self._space_stroke_started = False
        if self.winfo_exists():
            self._draw()

    def _on_enter(self, _event: tk.Event) -> str:
        row, column = self.cursor_row, self.cursor_column
        self._push_undo()
        if (row, column) in self.pins:
            self.pins.remove((row, column))
        else:
            self.pins.add((row, column))
        self.mode_var.set("pin")
        self._mark_dirty()
        self._draw()
        return "break"

    def _on_tab(self, step: int) -> str:
        self.active_color = (self.active_color + step) % self.size
        self.mode_var.set("color")
        self._draw()
        return "break"

    def _on_validate_key(self, _event: tk.Event) -> str:
        self._validate()
        return "break"

    def _on_uniqueness_key(self, _event: tk.Event) -> str:
        self._check_uniqueness()
        return "break"

    def _typing_target(self) -> bool:
        focus = self.focus_get()
        return isinstance(focus, (tk.Entry, tk.Spinbox, tk.Text))

    def _on_global_validate(self, _event: tk.Event) -> str | None:
        if self._typing_target():
            return None
        self._validate()
        return "break"

    def _on_global_uniqueness(self, _event: tk.Event) -> str | None:
        if self._typing_target():
            return None
        self._check_uniqueness()
        return "break"

    def _event_cell(self, event: tk.Event) -> tuple[int, int] | None:
        width = self.canvas.winfo_width()
        height = self.canvas.winfo_height()
        if width <= 1 or height <= 1:
            return None
        cell_size = min(width, height) / self.size
        column = int(self.canvas.canvasx(event.x) / cell_size)
        row = int(self.canvas.canvasy(event.y) / cell_size)
        if 0 <= row < self.size and 0 <= column < self.size:
            return row, column
        return None

    def _on_press(self, event: tk.Event) -> None:
        self.canvas.focus_set()
        cell = self._event_cell(event)
        if cell is None:
            return
        row, column = cell
        self.cursor_row, self.cursor_column = row, column
        self._push_undo()
        self._last_paint = cell
        if self.mode_var.get() == "pin":
            if (row, column) in self.pins:
                self.pins.remove((row, column))
            else:
                self.pins.add((row, column))
        else:
            self.colors[row][column] = self.active_color
        self._mark_dirty()
        self._draw()

    def _on_drag(self, event: tk.Event) -> None:
        if self.mode_var.get() != "color":
            return
        cell = self._event_cell(event)
        if cell is None or cell == self._last_paint:
            return
        row, column = cell
        self.cursor_row, self.cursor_column = row, column
        self.colors[row][column] = self.active_color
        self._last_paint = cell
        self._mark_dirty()
        self._draw()

    def _on_release(self, _event: tk.Event) -> None:
        self._last_paint = None

    def _on_right(self, event: tk.Event) -> None:
        cell = self._event_cell(event)
        if cell is None:
            return
        row, column = cell
        self.cursor_row, self.cursor_column = row, column
        if self.mode_var.get() == "pin":
            self._push_undo()
            self.pins.discard((row, column))
            self._mark_dirty()
            self._draw()
        else:
            self._select_color(self.colors[row][column])

    def _select_color(self, index: int) -> None:
        if 0 <= index < self.size:
            self.active_color = index
            self.mode_var.set("color")
            self.canvas.focus_set()
            self.status_var.set(f"Active color: {LETTERS[index]}")
            self._draw()

    def _set_mode(self, mode: str) -> None:
        self.mode_var.set(mode)
        self.canvas.focus_set()
        self._draw()

    def _snapshot(self) -> Snapshot:
        return Snapshot(
            tuple(tuple(row) for row in self.colors),
            frozenset(self.pins),
        )

    def _push_undo(self) -> None:
        self.undo_stack.append(self._snapshot())
        if len(self.undo_stack) > 100:
            self.undo_stack.pop(0)
        self.redo_stack.clear()

    def _undo(self) -> None:
        if not self.undo_stack:
            return
        self.redo_stack.append(self._snapshot())
        snapshot = self.undo_stack.pop()
        self._restore(snapshot)
        self._mark_dirty()
        self._draw()
        self.status_var.set("Undo.")

    def _redo(self) -> None:
        if not self.redo_stack:
            return
        self.undo_stack.append(self._snapshot())
        snapshot = self.redo_stack.pop()
        self._restore(snapshot)
        self._mark_dirty()
        self._draw()
        self.status_var.set("Redo.")

    def _restore(self, snapshot: Snapshot) -> None:
        self.colors = [list(row) for row in snapshot.colors]
        self.pins = set(snapshot.pins)
        if self.active_color >= self.size:
            self.active_color = 0
        self.cursor_row = min(self.cursor_row, self.size - 1)
        self.cursor_column = min(self.cursor_column, self.size - 1)

    def _mark_dirty(self) -> None:
        self.dirty = True
        self._update_title()

    def _update_title(self) -> None:
        name = self.current_path.name if self.current_path is not None else "untitled"
        marker = " *" if self.dirty else ""
        self.title(f"Knotdoku Level Editor — {name}{marker}")

    def _draw(self) -> None:
        self.canvas.delete("all")
        width = self.canvas.winfo_width()
        height = self.canvas.winfo_height()
        if width <= 1 or height <= 1:
            width = CANVAS_SIZE
            height = CANVAS_SIZE
        cell = min(width, height) / self.size
        board_width = cell * self.size
        board_height = cell * self.size

        for row in range(self.size):
            for column in range(self.size):
                x1 = column * cell
                y1 = row * cell
                self.canvas.create_rectangle(
                    x1,
                    y1,
                    x1 + cell,
                    y1 + cell,
                    fill=color_hex(self.colors[row][column]),
                    outline="",
                )

        for index in range(1, self.size):
            position = index * cell
            self.canvas.create_line(position, 0, position, board_height, fill="#b9b0a0")
            self.canvas.create_line(0, position, board_width, position, fill="#b9b0a0")

        for row in range(self.size):
            for column in range(self.size):
                color = self.colors[row][column]
                if row > 0 and self.colors[row - 1][column] != color:
                    y = row * cell
                    self.canvas.create_line(
                        column * cell,
                        y,
                        (column + 1) * cell,
                        y,
                        fill=STRONG,
                        width=2,
                    )
                if column > 0 and self.colors[row][column - 1] != color:
                    x = column * cell
                    self.canvas.create_line(
                        x,
                        row * cell,
                        x,
                        (row + 1) * cell,
                        fill=STRONG,
                        width=2,
                    )

        self.canvas.create_rectangle(
            1,
            1,
            board_width - 1,
            board_height - 1,
            outline=STRONG,
            width=3,
        )

        for row, column in self.pins:
            cx = column * cell + cell / 2
            cy = row * cell + cell / 2
            radius = cell * 0.25
            self.canvas.create_line(
                cx,
                cy + radius * 0.7,
                cx,
                cy + radius * 1.5,
                fill="#7f1d1d",
                width=max(1, round(cell * 0.06)),
            )
            self.canvas.create_oval(
                cx - radius,
                cy - radius,
                cx + radius,
                cy + radius,
                fill="#c1121f",
                outline="#fffdf8",
                width=max(1, round(cell * 0.035)),
            )
            self.canvas.create_oval(
                cx - radius * 0.3,
                cy - radius * 0.3,
                cx + radius * 0.3,
                cy + radius * 0.3,
                fill="#fffdf8",
                outline="",
            )

        if 0 <= self.cursor_row < self.size and 0 <= self.cursor_column < self.size:
            x1 = self.cursor_column * cell
            y1 = self.cursor_row * cell
            self.canvas.create_rectangle(
                x1 + 2,
                y1 + 2,
                x1 + cell - 2,
                y1 + cell - 2,
                outline="#0b5fff",
                width=3,
            )

        counts = [0] * self.size
        for row in self.colors:
            for color in row:
                counts[color] += 1
        for index, button in enumerate(self.palette_buttons):
            button.configure(
                text=f"{LETTERS[index]}\n{counts[index]}",
                relief=tk.SUNKEN if index == self.active_color else tk.RAISED,
            )

        mode = "Pins" if self.mode_var.get() == "pin" else "Color"
        painting = " · painting" if self._space_held else ""
        self.status_var.set(
            f"Mode: {mode} · Active: {LETTERS[self.active_color]} · "
            f"R{self.cursor_row + 1} C{self.cursor_column + 1} · "
            f"{self.size}×{self.size} · {len(self.pins)} pin(s){painting}"
        )
        self._update_title()

    def _confirm_discard(self) -> bool:
        if not self.dirty:
            return True
        return messagebox.askyesno(
            "Discard changes?",
            "The current level has unsaved changes. Discard them?",
        )

    def _new_level(self) -> None:
        if not self._confirm_discard():
            return
        try:
            size = int(self.size_var.get())
        except ValueError:
            messagebox.showerror("Invalid size", f"Size must be {MIN_SIZE}..{MAX_SIZE}.")
            return
        if not MIN_SIZE <= size <= MAX_SIZE:
            messagebox.showerror("Invalid size", f"Size must be {MIN_SIZE}..{MAX_SIZE}.")
            return

        self.size = size
        self.colors = empty_colors(size)
        self.pins = set()
        self.active_color = 0
        self.cursor_row = 0
        self.cursor_column = 0
        self.current_path = None
        self.id_var.set("")
        self.regions_var.set("connected4")
        self.include_pins_var.set(True)
        self.undo_stack.clear()
        self.redo_stack.clear()
        self.dirty = False
        self._build_palette()
        self._draw()
        self.canvas.focus_set()
        self.status_var.set(f"New {size}×{size} level.")

    def _apply_doc(self, doc: LevelDoc, path: Path) -> None:
        self.size = doc.size
        self.colors = [list(row) for row in doc.colors]
        self.pins = set(doc.pins)
        self.active_color = 0
        self.cursor_row = 0
        self.cursor_column = 0
        self.current_path = path
        self.size_var.set(str(doc.size))
        self.id_var.set(doc.level_id)
        self.regions_var.set(doc.regions)
        self.include_pins_var.set(doc.has_pins)
        self.undo_stack.clear()
        self.redo_stack.clear()
        self.dirty = False
        self._build_palette()
        self._draw()
        self.canvas.focus_set()
        self.status_var.set(f"Loaded {path.name}.")

    def _open_level(self) -> None:
        if not self._confirm_discard():
            return
        filename = filedialog.askopenfilename(
            title="Open Knotdoku level",
            initialdir=str(LEVELS_DIR),
            filetypes=[("Knotdoku level", "*.kdoku"), ("Text", "*.txt"), ("All files", "*")],
        )
        if not filename:
            return
        path = Path(filename)
        try:
            doc = parse_level(path.read_text(encoding="utf-8"))
            self._apply_doc(doc, path)
        except (OSError, ValueError) as error:
            messagebox.showerror("Open failed", str(error))

    def _write_level(self, path: Path, include_pins: bool) -> bool:
        errors = validate_basic(
            self.size,
            self.colors,
            self.pins,
            self.regions_var.get(),
            include_pins,
        )
        if errors:
            detail = "\n".join(f"• {error}" for error in errors[:12])
            if len(errors) > 12:
                detail += f"\n… and {len(errors) - 12} more."
            proceed = messagebox.askyesno(
                "Basic validation failed",
                f"{detail}\n\nSave anyway?",
            )
            if not proceed:
                return False

        text = format_level(
            self.size,
            self.colors,
            self.pins,
            self.id_var.get(),
            self.regions_var.get(),
            include_pins,
        )
        try:
            path.write_text(text, encoding="utf-8")
        except OSError as error:
            messagebox.showerror("Save failed", str(error))
            return False

        self.current_path = path
        self.dirty = False
        self._update_title()
        self.status_var.set(f"Saved {path.name}.")
        return True

    def _save_level(self) -> None:
        if self.include_pins_var.get() and not self.pins:
            messagebox.showwarning(
                "No pins",
                "No pins are placed. Uncheck 'Include pins' to save colors only, "
                "or place the solution pins first.",
            )
            return
        include_pins = self.include_pins_var.get()
        if self.current_path is None:
            self._save_level_as()
            return
        self._write_level(self.current_path, include_pins)

    def _save_level_as(self) -> None:
        if self.include_pins_var.get() and not self.pins:
            messagebox.showwarning(
                "No pins",
                "No pins are placed. Uncheck 'Include pins' to save colors only, "
                "or place the solution pins first.",
            )
            return

        default_name = self.id_var.get().strip() or f"level-{self.size}"
        filename = filedialog.asksaveasfilename(
            title="Save Knotdoku level",
            initialdir=str(LEVELS_DIR),
            initialfile=f"{default_name}.kdoku",
            defaultextension=".kdoku",
            filetypes=[("Knotdoku level", "*.kdoku"), ("Text", "*.txt"), ("All files", "*")],
        )
        if not filename:
            return
        path = Path(filename)
        if path.suffix == "":
            path = path.with_suffix(".kdoku")
        self._write_level(path, self.include_pins_var.get())

    def _validate(self) -> None:
        include_pins = self.include_pins_var.get()
        errors = validate_basic(
            self.size,
            self.colors,
            self.pins,
            self.regions_var.get(),
            include_pins,
        )
        if errors:
            messagebox.showwarning(
                "Basic validation failed",
                "\n".join(f"• {error}" for error in errors[:20]),
            )
            return
        note = ""
        if not include_pins:
            note = "\nPins are currently excluded from export."
        if self.pins and not include_pins:
            note += "\nPins exist but will not be written."
        messagebox.showinfo(
            "Basic validation passed",
            "Colors and pin-grid structure look valid."
            + note
            + "\n\nUniqueness is not checked here. Press U or click 'Uniqueness (U)'.",
        )

    def _run_uniqueness_oracle(self) -> tuple[int, str]:
        errors = validate_basic(
            self.size,
            self.colors,
            set(),
            self.regions_var.get(),
            False,
        )
        if errors:
            raise ValueError(
                "Basic validation failed:\n" + "\n".join(f"• {error}" for error in errors[:20])
            )

        text = format_level(
            self.size,
            self.colors,
            set(),
            self.id_var.get(),
            self.regions_var.get(),
            False,
        )
        npm = shutil.which("npm")
        if npm is None:
            raise RuntimeError("npm was not found on PATH; the uniqueness oracle needs the project toolchain.")

        temp_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                "w", suffix=".kdoku", delete=False, encoding="utf-8"
            ) as handle:
                handle.write(text)
                temp_path = Path(handle.name)
            result = subprocess.run(
                [npm, "run", "validate:level", "--", str(temp_path)],
                cwd=str(BASE_DIR),
                capture_output=True,
                text=True,
                timeout=120,
                check=False,
            )
            output = "\n".join(
                part for part in (result.stdout.strip(), result.stderr.strip()) if part
            )
            return result.returncode, output
        finally:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)

    def _check_uniqueness(self) -> None:
        self.status_var.set("Running uniqueness oracle…")
        self.update_idletasks()
        try:
            returncode, output = self._run_uniqueness_oracle()
        except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as error:
            self.status_var.set("Uniqueness check failed.")
            messagebox.showerror("Uniqueness check failed", str(error))
            return

        if returncode == 0:
            self.status_var.set("Uniqueness: unique.")
        else:
            self.status_var.set("Uniqueness: check failed (see output).")
        self._show_text_dialog("Uniqueness oracle (colors only)", output or "(no output)")

    def _show_text_dialog(self, title: str, content: str) -> None:
        window = tk.Toplevel(self)
        window.title(title)
        window.geometry("760x420")
        window.transient(self)
        frame = tk.Frame(window, bg=BG)
        frame.pack(fill=tk.BOTH, expand=True, padx=8, pady=8)
        text = tk.Text(frame, wrap=tk.WORD, padx=8, pady=8)
        scrollbar = tk.Scrollbar(frame, command=text.yview)
        text.configure(yscrollcommand=scrollbar.set)
        text.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)
        text.insert("1.0", content)
        text.configure(state=tk.DISABLED)
        close = tk.Button(window, text="Close", command=window.destroy)
        close.pack(pady=(0, 8))
        window.grab_set()

    def _clear_pins(self) -> None:
        if not self.pins:
            return
        self._push_undo()
        self.pins.clear()
        self._mark_dirty()
        self._draw()

    def _open_reference(self) -> None:
        filename = filedialog.askopenfilename(
            title="Open reference image",
            initialdir=str(BASE_DIR / "data" / "lvl_img_meow"),
            filetypes=[
                ("Images", "*.png *.jpg *.jpeg *.gif"),
                ("All files", "*"),
            ],
        )
        if not filename:
            return
        try:
            open_external(Path(filename))
            self.status_var.set(f"Opened reference: {Path(filename).name}")
        except OSError as error:
            messagebox.showerror("Could not open image", str(error))

    def _on_close(self) -> None:
        if self._confirm_discard():
            self.destroy()


def main() -> None:
    LEVELS_DIR.mkdir(parents=True, exist_ok=True)
    app = LevelEditor()
    app.mainloop()


if __name__ == "__main__":
    main()
