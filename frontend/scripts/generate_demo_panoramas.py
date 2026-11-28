"""Generates clearly labelled DEMO 360-degree panoramas (equirectangular) and cover images.

    python scripts/generate_demo_panoramas.py      (from the frontend directory; needs numpy + pillow)

Each image is a simple ray-cast 3D room (walls, floor, window, furniture boxes) with
"DEMO PANORAMA - not a real hotel" painted on it. They are placeholders, not real hotel photos.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "public" / "panoramas"
OUT.mkdir(parents=True, exist_ok=True)

THEMES = {
    "standard": {"size": (4.2, 2.8, 5.0), "wall": (222, 208, 186), "accent": (176, 120, 84), "floor": "wood",
                 "boxes": [((-1.6, 0.0, 0.2), (0.2, 0.55, 2.3), (245, 245, 240)), ((-1.65, 0.0, 2.3), (0.25, 1.2, 2.45), (120, 80, 55)),
                           ((1.4, 0.0, -1.8), (2.05, 0.75, -0.9), (140, 100, 70))]},
    "deluxe": {"size": (5.2, 3.0, 6.0), "wall": (190, 214, 210), "accent": (40, 110, 120), "floor": "wood",
               "boxes": [((-1.2, 0.0, 0.6), (1.0, 0.6, 2.9), (250, 250, 248)), ((-1.25, 0.0, 2.9), (1.05, 1.4, 3.0), (60, 70, 80)),
                         ((1.6, 0.0, -2.2), (2.5, 0.85, -1.4), (90, 120, 140))]},
    "suite": {"size": (7.0, 3.2, 8.0), "wall": (236, 220, 196), "accent": (150, 90, 60), "floor": "wood",
              "boxes": [((-2.8, 0.0, 1.0), (-0.6, 0.6, 3.9), (252, 250, 245)), ((-2.85, 0.0, 3.9), (-0.55, 1.5, 4.0), (110, 60, 45)),
                        ((1.2, 0.0, -2.5), (3.3, 0.8, -1.6), (150, 130, 110)), ((1.6, 0.0, -0.8), (2.8, 0.45, 0.2), (90, 60, 40))]},
    "family": {"size": (5.6, 2.8, 6.0), "wall": (214, 226, 196), "accent": (110, 150, 80), "floor": "wood",
               "boxes": [((-2.6, 0.0, 0.4), (-1.2, 0.55, 2.8), (245, 245, 238)), ((-0.6, 0.0, 0.4), (0.8, 0.55, 2.8), (245, 245, 238)),
                         ((-2.7, 0.0, 2.8), (0.9, 1.1, 2.95), (120, 90, 60))]},
    "lobby": {"size": (14.0, 5.0, 16.0), "wall": (232, 226, 214), "accent": (170, 140, 90), "floor": "marble",
              "boxes": [((-2.5, 0.0, 5.0), (2.5, 1.1, 6.0), (120, 85, 55)), ((-5.0, 0.0, -5.0), (-4.4, 5.0, -4.4), (210, 200, 185)),
                        ((4.4, 0.0, -5.0), (5.0, 5.0, -4.4), (210, 200, 185)), ((-4.0, 0.0, -1.0), (-1.5, 0.45, 0.6), (70, 90, 110)),
                        ((1.5, 0.0, -1.0), (4.0, 0.45, 0.6), (70, 90, 110))]},
}


def render(theme, dirs):
    """Ray-cast camera rays `dirs` (N x 3) through a box room; returns N x 3 colours."""
    w, h, d = theme["size"]
    cam = np.array([0.0, 1.6, 0.0])
    with np.errstate(divide="ignore", invalid="ignore"):
        tx = np.where(dirs[:, 0] > 0, (w / 2 - cam[0]) / dirs[:, 0], (-w / 2 - cam[0]) / dirs[:, 0])
        ty = np.where(dirs[:, 1] > 0, (h - cam[1]) / dirs[:, 1], (0 - cam[1]) / dirs[:, 1])
        tz = np.where(dirs[:, 2] > 0, (d / 2 - cam[2]) / dirs[:, 2], (-d / 2 - cam[2]) / dirs[:, 2])
    t = np.stack([tx, ty, tz], 1)
    t[~np.isfinite(t) | (t <= 0)] = np.inf
    axis = np.argmin(t, 1)
    tmin = t[np.arange(len(t)), axis]
    p = cam + dirs * tmin[:, None]
    col = np.zeros((len(dirs), 3))
    wall = np.array(theme["wall"], float)

    floor = (axis == 1) & (dirs[:, 1] < 0)
    ceil = (axis == 1) & (dirs[:, 1] > 0)
    walls = axis != 1
    if theme["floor"] == "wood":
        plank = (np.floor(p[:, 0] / 0.18) % 2)
        col[floor] = (np.array([150, 105, 70]) + plank[floor, None] * 18 + (np.sin(p[floor, 2] * 7) * 6)[:, None])
    else:
        chk = (np.floor(p[:, 0]) + np.floor(p[:, 2])) % 2
        col[floor] = np.array([235, 232, 226]) - chk[floor, None] * 40
    col[ceil] = [246, 246, 242]
    shade = np.where(axis == 0, 0.92, 1.0)
    col[walls] = wall * shade[walls, None]
    # Accent wall band and skirting.
    band = walls & (p[:, 1] > h * 0.82) & (p[:, 1] < h * 0.86)
    col[band] = theme["accent"]
    col[walls & (p[:, 1] < 0.12)] = np.array(theme["accent"]) * 0.7
    # Window on the front wall (z = +d/2) and door on the back wall.
    front = (axis == 2) & (dirs[:, 2] > 0)
    win = front & (np.abs(p[:, 0]) < w * 0.3) & (p[:, 1] > 0.9) & (p[:, 1] < h * 0.78)
    sky = np.clip((p[:, 1] - 0.9) / (h * 0.78 - 0.9), 0, 1)
    col[win] = np.stack([150 + 60 * sky[win], 190 + 40 * sky[win], 235 + 0 * sky[win]], 1)
    mullion = win & ((np.abs(p[:, 0]) < 0.04) | (np.abs(p[:, 1] - (0.9 + h * 0.78) / 2) < 0.03))
    col[mullion] = [250, 250, 250]
    back = (axis == 2) & (dirs[:, 2] < 0)
    door = back & (np.abs(p[:, 0] - w * 0.25) < 0.45) & (p[:, 1] < 2.1)
    col[door] = np.array(theme["accent"]) * 0.85
    # Rug.
    rug = floor & (np.abs(p[:, 0]) < w * 0.22) & (np.abs(p[:, 2] + d * 0.1) < d * 0.18)
    col[rug] = np.array(theme["accent"]) * 0.6 + 60

    # Furniture boxes (slab ray-box intersection), drawn if closer than the wall hit.
    for lo, hi, colour in theme["boxes"]:
        lo, hi = np.array(lo, float), np.array(hi, float)
        with np.errstate(divide="ignore", invalid="ignore"):
            t1, t2 = (lo - cam) / dirs, (hi - cam) / dirs
        tn = np.nanmax(np.minimum(t1, t2), 1)
        tf = np.nanmin(np.maximum(t1, t2), 1)
        hit = (tn < tf) & (tn > 0) & (tn < tmin)
        if not hit.any():
            continue
        q = cam + dirs[hit] * tn[hit, None]
        top = np.abs(q[:, 1] - hi[1]) < 1e-3
        side = 0.78 + 0.12 * (np.abs(q[:, 0] - lo[0]) < 1e-3)
        c = np.array(colour, float)[None, :] * np.where(top, 1.0, side)[:, None]
        col[hit] = c
        tmin = np.where(hit, tn, tmin)
    # Distance fog for depth cues.
    fog = np.clip(tmin / (max(w, d) * 1.2), 0, 0.35)[:, None]
    return np.clip(col * (1 - fog) + 255 * fog * 0.6, 0, 255)


def label(img, text, positions):
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=max(18, img.width // 60))
    except TypeError:
        font = ImageFont.load_default()
    for x, y in positions:
        box = draw.textbbox((x, y), text, font=font)
        draw.rectangle((box[0] - 10, box[1] - 6, box[2] + 10, box[3] + 6), fill=(20, 20, 20))
        draw.text((x, y), text, fill=(255, 220, 80), font=font)


def equirect(theme, width=2048):
    height = width // 2
    lon = (np.arange(width) + 0.5) / width * 2 * np.pi - np.pi
    lat = np.pi / 2 - (np.arange(height) + 0.5) / height * np.pi
    lon, lat = np.meshgrid(lon, lat)
    dirs = np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)], -1).reshape(-1, 3)
    img = Image.fromarray(render(theme, dirs).reshape(height, width, 3).astype(np.uint8))
    label(img, "DEMO PANORAMA - not a real hotel", [(int(width * 0.36), int(height * 0.40)), (int(width * 0.86), int(height * 0.40)), (int(width * 0.08), int(height * 0.40))])
    return img


def perspective(theme, yaw, width=1200, height=700, fov=80):
    f = (width / 2) / np.tan(np.radians(fov) / 2)
    xs, ys = np.meshgrid(np.arange(width) - width / 2, height / 2 - np.arange(height))
    dirs = np.stack([xs, ys - 40, np.full_like(xs, f, dtype=float)], -1).reshape(-1, 3).astype(float)
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    c, s = np.cos(yaw), np.sin(yaw)
    dirs = dirs @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    img = Image.fromarray(render(theme, dirs).reshape(height, width, 3).astype(np.uint8))
    label(img, "DEMO IMAGE", [(24, 24)])
    return img


def main():
    for name, theme in THEMES.items():
        equirect(theme).save(OUT / f"demo-{name}.jpg", quality=85)
        print(f"wrote demo-{name}.jpg")
    names = list(THEMES)
    for i in range(1, 9):
        theme = THEMES[names[i % len(names)]]
        perspective(theme, yaw=0.4 * i).save(OUT / f"demo-cover-{i}.jpg", quality=82)
    print("wrote demo-cover-1..8.jpg")


if __name__ == "__main__":
    main()
