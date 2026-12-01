#!/usr/bin/env python3
"""Render knotdoku-level v1 files as PNG images.

Usage:
    python3 scripts/render_level.py level.kdoku level.png
    python3 scripts/render_level.py levels/ previews/

Input may be a single .kdoku file or a directory containing .kdoku files.
Only the Python standard library is required.
"""

from __future__ import annotations

import colorsys
import math
import struct
import sys
import zlib
from dataclasses import dataclass
from pathlib import Path

MAX_SIZE = 36
CELL_SIZE = 72
MARGIN = 36
BACKGROUND = (244, 239, 229)
BOARD_BORDER = (37, 37, 37)
GRID_LINE = (190, 182, 169)
PIN_RED = (193, 18, 31)
PIN_DARK = (127, 29, 29)
PIN_HIGHLIGHT = (255, 253, 248)

PRESET_COLORS = [
    (158, 202, 225),
    (246, 189, 96),
    (144, 190, 109),
    (205, 180, 219),
    (244, 162, 97),
    (233, 196, 106),
    (42, 157, 143),
    (231, 111, 81),
    (168, 218, 220),
    (189, 224, 254),
    (241, 192, 232),
    (202, 255, 191),
    (255, 214, 165),
    (181, 228, 140),
    (208, 191, 255),
    (255, 198, 255),
]


class RenderError(Exception):
    pass


@dataclass
class RenderLevel:
    size: int
    colors: list[list[int]]
    pins: set[tuple[int, int]]
    level_id: str


def parse_level(text: str) -> RenderLevel:
    lines: list[str] = []
    for raw in text.splitlines():
        stripped = raw.split("#", 1)[0].strip()
        if stripped:
            lines.append(stripped)

    if not lines:
        raise RenderError("empty level file")

    header: dict[str, str] = {}
    index = 0
    while index < len(lines) and lines[index] != "colors":
        line = lines[index]
        if line == "pins":
            raise RenderError("'pins' cannot appear before 'colors'")
        parts = line.split(None, 1)
        key = parts[0]
        value = parts[1].strip() if len(parts) > 1 else ""
        if key not in {"format", "version", "id", "size", "regions"}:
            raise RenderError(f"unknown header key {key!r}")
        if key in header:
            raise RenderError(f"duplicate header key {key!r}")
        header[key] = value
        index += 1

    if header.get("format") != "knotdoku-level":
        raise RenderError("format must be 'knotdoku-level'")
    if header.get("version") != "1":
        raise RenderError("version must be 1")
    try:
        size = int(header.get("size", ""))
    except ValueError as exc:
        raise RenderError("size must be an integer") from exc
    if not 1 <= size <= MAX_SIZE:
        raise RenderError(f"size must be 1..{MAX_SIZE}")

    if index >= len(lines) or lines[index] != "colors":
        raise RenderError("missing 'colors' section")
    index += 1

    color_rows: list[str] = []
    for row in range(size):
        if index >= len(lines):
            raise RenderError(f"expected {size} color rows, found {row}")
        compact = lines[index].replace(" ", "").replace("\t", "")
        if len(compact) != size:
            raise RenderError(f"color row {row} has {len(compact)} cells; expected {size}")
        color_rows.append(compact)
        index += 1

    mapping: dict[str, int] = {}
    colors: list[list[int]] = []
    for row in color_rows:
        result: list[int] = []
        for raw_character in row:
            character = raw_character.upper()
            if not character.isalnum():
                raise RenderError(f"invalid color character {raw_character!r}")
            color_id = mapping.setdefault(character, len(mapping))
            result.append(color_id)
        colors.append(result)

    if len(mapping) != size:
        raise RenderError(f"expected {size} distinct colors, found {len(mapping)}")

    pins: set[tuple[int, int]] = set()
    if index < len(lines):
        if lines[index] != "pins":
            raise RenderError(f"unexpected content {lines[index]!r}")
        index += 1
        for row in range(size):
            if index >= len(lines):
                raise RenderError(f"expected {size} pin rows, found {row}")
            compact = lines[index].replace(" ", "").replace("\t", "")
            if len(compact) != size:
                raise RenderError(f"pin row {row} has {len(compact)} cells; expected {size}")
            for column, character in enumerate(compact):
                if character == "*":
                    pins.add((row, column))
                elif character != ".":
                    raise RenderError(f"invalid pin character {character!r}")
            index += 1

    if index < len(lines):
        raise RenderError(f"unexpected content {lines[index]!r}")

    return RenderLevel(size, colors, pins, header.get("id", ""))


def color_for(index: int) -> tuple[int, int, int]:
    if index < len(PRESET_COLORS):
        return PRESET_COLORS[index]
    hue = (index * 0.61803398875) % 1.0
    r, g, b = colorsys.hls_to_rgb(hue, 0.74, 0.55)
    return (round(r * 255), round(g * 255), round(b * 255))


def fill_rect(
    pixels: bytearray,
    width: int,
    height: int,
    x: int,
    y: int,
    rect_width: int,
    rect_height: int,
    color: tuple[int, int, int],
) -> None:
    x1 = max(0, x)
    y1 = max(0, y)
    x2 = min(width, x + rect_width)
    y2 = min(height, y + rect_height)
    if x1 >= x2 or y1 >= y2:
        return
    row = bytes(color) * (x2 - x1)
    for yy in range(y1, y2):
        start = (yy * width + x1) * 3
        pixels[start : start + len(row)] = row


def draw_border(
    pixels: bytearray,
    width: int,
    height: int,
    x: int,
    y: int,
    rect_width: int,
    rect_height: int,
    color: tuple[int, int, int],
    thickness: int,
) -> None:
    fill_rect(pixels, width, height, x, y, rect_width, thickness, color)
    fill_rect(pixels, width, height, x, y + rect_height - thickness, rect_width, thickness, color)
    fill_rect(pixels, width, height, x, y, thickness, rect_height, color)
    fill_rect(pixels, width, height, x + rect_width - thickness, y, thickness, rect_height, color)


def fill_circle(
    pixels: bytearray,
    width: int,
    height: int,
    center_x: int,
    center_y: int,
    radius: int,
    color: tuple[int, int, int],
) -> None:
    radius = max(1, radius)
    for offset_y in range(-radius, radius + 1):
        span = int(math.sqrt(max(0, radius * radius - offset_y * offset_y)))
        fill_rect(
            pixels,
            width,
            height,
            center_x - span,
            center_y + offset_y,
            span * 2 + 1,
            1,
            color,
        )


def draw_pin(
    pixels: bytearray,
    width: int,
    height: int,
    center_x: int,
    center_y: int,
    cell: int,
) -> None:
    radius = max(5, round(cell * 0.24))
    stem_width = max(2, round(cell * 0.055))
    stem_top = center_y + round(radius * 0.7)
    stem_height = max(3, round(radius * 1.15))
    fill_rect(
        pixels,
        width,
        height,
        center_x - stem_width // 2,
        stem_top,
        stem_width,
        stem_height,
        PIN_DARK,
    )
    fill_circle(pixels, width, height, center_x, center_y, radius + 2, PIN_HIGHLIGHT)
    fill_circle(pixels, width, height, center_x, center_y, radius, PIN_RED)
    fill_circle(
        pixels,
        width,
        height,
        center_x,
        center_y,
        max(2, round(radius * 0.3)),
        PIN_HIGHLIGHT,
    )


def chunk(name: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + name
        + data
        + struct.pack(">I", zlib.crc32(name + data) & 0xFFFFFFFF)
    )


def write_png(path: Path, width: int, height: int, pixels: bytearray) -> None:
    stride = width * 3
    raw = bytearray()
    for row in range(height):
        raw.append(0)
        raw.extend(pixels[row * stride : (row + 1) * stride])
    data = zlib.compress(bytes(raw), 9)
    with path.open("wb") as handle:
        handle.write(b"\x89PNG\r\n\x1a\n")
        handle.write(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)))
        handle.write(chunk(b"IDAT", data))
        handle.write(chunk(b"IEND", b""))


def render_level(level: RenderLevel, output_path: Path) -> None:
    size = level.size
    board_size = size * CELL_SIZE
    width = board_size + MARGIN * 2
    height = board_size + MARGIN * 2 + 24
    pixels = bytearray(BACKGROUND * (width * height))

    board_x = MARGIN
    board_y = MARGIN

    for row in range(size):
        for column in range(size):
            fill_rect(
                pixels,
                width,
                height,
                board_x + column * CELL_SIZE,
                board_y + row * CELL_SIZE,
                CELL_SIZE,
                CELL_SIZE,
                color_for(level.colors[row][column]),
            )

    for index in range(1, size):
        position = board_x + index * CELL_SIZE
        fill_rect(pixels, width, height, position, board_y, 1, board_size, GRID_LINE)
        fill_rect(pixels, width, height, board_x, board_y + index * CELL_SIZE, board_size, 1, GRID_LINE)

    for row in range(size):
        for column in range(size):
            color = level.colors[row][column]
            if row > 0 and level.colors[row - 1][column] != color:
                fill_rect(
                    pixels,
                    width,
                    height,
                    board_x + column * CELL_SIZE,
                    board_y + row * CELL_SIZE,
                    CELL_SIZE,
                    2,
                    BOARD_BORDER,
                )
            if column > 0 and level.colors[row][column - 1] != color:
                fill_rect(
                    pixels,
                    width,
                    height,
                    board_x + column * CELL_SIZE,
                    board_y + row * CELL_SIZE,
                    2,
                    CELL_SIZE,
                    BOARD_BORDER,
                )

    draw_border(
        pixels,
        width,
        height,
        board_x,
        board_y,
        board_size,
        board_size,
        BOARD_BORDER,
        3,
    )

    for row, column in level.pins:
        draw_pin(
            pixels,
            width,
            height,
            board_x + column * CELL_SIZE + CELL_SIZE // 2,
            board_y + row * CELL_SIZE + CELL_SIZE // 2,
            CELL_SIZE,
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    write_png(output_path, width, height, pixels)


def output_file_for(input_file: Path, output: Path) -> Path:
    if output.exists() and output.is_dir():
        return output / f"{input_file.stem}.png"
    if output.suffix.lower() not in {".png", ""}:
        raise RenderError("output file must have a .png extension")
    return output if output.suffix.lower() == ".png" else output.with_suffix(".png")


def render_input(input_path: Path, output_path: Path) -> tuple[list[Path], list[str]]:
    if input_path.is_file():
        output = output_file_for(input_path, output_path)
        try:
            level = parse_level(input_path.read_text(encoding="utf-8"))
        except (OSError, ValueError, RenderError) as error:
            raise RenderError(f"{input_path}: {error}") from error
        render_level(level, output)
        return [output], []

    if input_path.is_dir():
        if output_path.exists() and output_path.is_file():
            raise RenderError("output must be a directory when input is a directory")
        if output_path.suffix.lower() == ".png":
            raise RenderError("output must be a directory when input is a directory")
        output_path.mkdir(parents=True, exist_ok=True)
        files = sorted(input_path.glob("*.kdoku"))
        if not files:
            raise RenderError(f"no .kdoku files found in {input_path}")
        rendered: list[Path] = []
        failures: list[str] = []
        for file in files:
            try:
                level = parse_level(file.read_text(encoding="utf-8"))
                destination = output_path / f"{file.stem}.png"
                render_level(level, destination)
                rendered.append(destination)
            except (OSError, ValueError, RenderError) as error:
                failures.append(f"{file}: {error}")
        return rendered, failures

    raise RenderError(f"input not found: {input_path}")


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(
            "usage: python3 scripts/render_level.py <level.kdoku|level-folder> <output.png|output-folder>",
            file=sys.stderr,
        )
        return 2
    input_path = Path(argv[1])
    output_path = Path(argv[2])
    try:
        rendered, failures = render_input(input_path, output_path)
    except (OSError, RenderError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    for path in rendered:
        print(path)
    for failure in failures:
        print(f"error: {failure}", file=sys.stderr)
    if failures:
        print(f"{len(failures)} level(s) failed; {len(rendered)} rendered.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
