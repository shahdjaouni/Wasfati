"""Rasterize the inverted سُفرة mark: cream field, green tray, cream plates."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets"

CREAM = (244, 245, 240, 255)
GREEN = (47, 93, 58, 255)
SAFFRON = (232, 179, 92, 255)
DOT = (140, 58, 42, 255)
INK = (0, 0, 0, 255)


def ellipse(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, fill: tuple[int, int, int, int]) -> None:
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill)


def punch(img: Image.Image, cx: float, cy: float, r: float) -> None:
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    keep = ImageChops.invert(mask)
    bands = img.split()
    bands[3].paste(ImageChops.multiply(bands[3], keep))
    img.putalpha(bands[3])


def plates(cx: float, cy: float, radius: float) -> list[tuple[float, float, float, bool]]:
    orbit = radius * 0.40
    small = radius * 0.15
    center = radius * 0.18
    marks = [(cx, cy, center, True)]
    for angle in (-90, 30, 150):
        rad = math.radians(angle)
        marks.append((cx + orbit * math.cos(rad), cy + orbit * math.sin(rad), small, False))
    return marks


def draw_color(img: Image.Image, cx: float, cy: float, radius: float) -> None:
    draw = ImageDraw.Draw(img)
    ellipse(draw, cx, cy, radius, GREEN)
    ring = radius * 0.80
    dot_r = max(2.0, radius * 0.022)
    for step in range(32):
        angle = math.radians(step * (360 / 32) - 90)
        ellipse(draw, cx + ring * math.cos(angle), cy + ring * math.sin(angle), dot_r, CREAM)
    for px, py, pr, center in plates(cx, cy, radius):
        ellipse(draw, px, py, pr * 1.16, SAFFRON)
        ellipse(draw, px, py, pr, CREAM)
        if center:
            ellipse(draw, px, py, pr * 0.28, DOT)
        else:
            ellipse(draw, px, py, pr * 0.26, SAFFRON)


def draw_mono(img: Image.Image, cx: float, cy: float, radius: float) -> None:
    draw = ImageDraw.Draw(img)
    ellipse(draw, cx, cy, radius, INK)
    ring = radius * 0.80
    dot_r = max(2.0, radius * 0.022)
    for step in range(32):
        angle = math.radians(step * (360 / 32) - 90)
        punch(img, cx + ring * math.cos(angle), cy + ring * math.sin(angle), dot_r)
    center = None
    for px, py, pr, is_center in plates(cx, cy, radius):
        punch(img, px, py, pr)
        if is_center:
            center = (px, py, pr)
    if center:
        ellipse(ImageDraw.Draw(img), center[0], center[1], center[2] * 0.28, INK)


def save(img: Image.Image, name: str) -> None:
    img.save(OUT / name, "PNG")


def main() -> None:
    icon = Image.new("RGBA", (1024, 1024), CREAM)
    draw_color(icon, 512, 512, 390)
    save(icon, "icon.png")

    adaptive = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    draw_color(adaptive, 512, 512, 340)
    save(adaptive, "adaptive-icon.png")

    mono = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    draw_mono(mono, 512, 512, 340)
    save(mono, "monochrome-icon.png")

    splash = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    draw_color(splash, 512, 512, 360)
    save(splash, "splash-icon.png")

    save(icon.resize((64, 64), Image.Resampling.LANCZOS), "favicon.png")


if __name__ == "__main__":
    main()
