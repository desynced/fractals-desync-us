#!/usr/bin/env python3
"""Build Open Graph cards for fractals.desync.us in the desync.us terminal style.

Reads real 1440x900 thumbnails from site/fractals/<slug>/thumb.png and writes:
  site/og/<slug>.png   1200x630 entry card
  site/og/index.png    1200x630 directory card covering every registered entry

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
OG = os.path.join(SITE, "og")

GREEN = (0, 255, 0)
GREEN_DIM = (0, 180, 60)
GREEN_SOFT = (0, 145, 0)
CHROME = (17, 17, 17)
BLACK = (0, 0, 0)
WHITEISH = (210, 255, 210)

ENTRIES = [
    {
        "index": "01",
        "slug": "twin-spiral-kleinian-column",
        "title": "Twin-Spiral Kleinian Column",
        "short": "Twin-Spiral",
        "blurb": "Julia seahorse spirals with Kleinian-inspired procedural stipple",
        "family": "Kleinian / Julia",
        "tags": "webgl2 / kleinian / julia spiral / interactive",
    },
    {
        "index": "02",
        "slug": "henon-atanh-bifolium-totem",
        "title": "Henon-Atanh Bifolium Totem",
        "short": "Henon-Atanh",
        "blurb": "Continuous atanh + z^2 iteration under a Henon warp",
        "family": "Henon / Atanh / Orbit trap",
        "tags": "webgl2 / henon / atanh / bifolium trap / interactive",
    },
    {
        "index": "03",
        "slug": "mandelbox-cathedral",
        "title": "3D Mandelbox Cathedral",
        "short": "Mandelbox",
        "blurb": "Raymarched AmazingBox architecture with volumetric light shafts",
        "family": "3D Raymarching / Mandelbox",
        "tags": "webgl2 / 3d / mandelbox / volumetric / interactive",
    },
    {
        "index": "04",
        "slug": "quaternion-julia-4d",
        "title": "4D Quaternion Julia Sculpture",
        "short": "Quaternion Julia",
        "blurb": "3D slice of a 4D quaternion Julia set in chrome and glass",
        "family": "4D Raymarching / Quaternion Julia",
        "tags": "webgl2 / 4d / quaternion / subsurface / interactive",
    },
    {
        "index": "05",
        "slug": "apollonian-crystal-tunnel",
        "title": "Apollonian Crystal Tunnel",
        "short": "Apollonian",
        "blurb": "Inside-the-world sphere-inversion tunnel with dispersion and bloom",
        "family": "3D Raymarching / Apollonian / Optics",
        "tags": "webgl2 / 3d / apollonian / dispersion / bloom / dof",
    },
    {
        "index": "06",
        "slug": "hyperbolic-modular-honeycomb",
        "title": "Hyperbolic H3 Modular Honeycomb",
        "short": "H3 Honeycomb",
        "blurb": "Picard PSL(2,Z[i]) geodesic labyrinth in upper half-space H^3",
        "family": "Hyperbolic H3 / Modular Group",
        "tags": "webgl2 / 3d / hyperbolic / modular / picard / interactive",
    },
    {
        "index": "07",
        "slug": "lwe-lattice-horizon",
        "title": "LWE Lattice Horizon",
        "short": "LWE Lattice",
        "blurb": "Learning With Errors lattice with Primal / Dual Fourier crossfade",
        "family": "3D Post-Quantum / LWE Lattice",
        "tags": "webgl2 / 3d / post-quantum / lwe / lattice / fourier",
    },
    {
        "index": "08",
        "slug": "delay-differential-silk-attractor",
        "title": "Delay-Differential Silk Attractor",
        "short": "Silk Attractor",
        "blurb": "GPU Takens delay embeddings with HDR log-density silk filaments",
        "family": "Chaotic Flow / Delay Embedding",
        "tags": "webgl2 / gpu splat / dde / takens / hdr / interactive",
    },
    {
        "index": "09",
        "slug": "supersingular-isogeny-expander",
        "title": "Supersingular Isogeny Expander",
        "short": "Isogeny Expander",
        "blurb": "Supersingular 2-isogeny Ramanujan graph with Dirac walk diffusion",
        "family": "Post-Quantum / Isogeny Expander",
        "tags": "webgl2 / 3d / post-quantum / isogeny / ramanujan",
    },
    {
        "index": "10",
        "slug": "fricke-vogt-quasicrystal-cavity",
        "title": "Fricke-Vogt / KKT Quasicrystal Cavity",
        "short": "Fricke-Vogt",
        "blurb": "Invariant cubic with Fibonacci trace-map Cantor bands",
        "family": "Algebraic Surface / KKT Trace Map",
        "tags": "webgl2 / 3d / fricke-vogt / kkt / quasicrystal",
    },
    {
        "index": "11",
        "slug": "hqc-syndrome-decoding",
        "title": "HQC / Quasi-Cyclic Syndrome Decoding",
        "short": "HQC Syndrome",
        "blurb": "Quasi-cyclic Tanner ring with live min-sum BP and bit-flip decoding",
        "family": "Post-Quantum / QC Syndrome Decoding",
        "tags": "webgl2 / 3d / post-quantum / hqc / ldpc",
    },
    {
        "index": "12",
        "slug": "fri-polynomial-folding",
        "title": "ZK-STARK / FRI Polynomial Folding",
        "short": "FRI Folding",
        "blurb": "Exact FRI folding cascade from a roots-of-unity codeword to a constant apex",
        "family": "ZK-STARK / FRI Folding",
        "tags": "webgl2 / 3d / fri / stark / reed-solomon",
    },
    {
        "index": "13",
        "slug": "genus2-richelot-humbert",
        "title": "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
        "short": "Richelot Humbert",
        "blurb": "Superspecial Richelot lattice piercing a translucent Humbert H_1 membrane",
        "family": "Post-Quantum / Genus-2 Richelot",
        "tags": "webgl2 / 3d / richelot / humbert / post-quantum",
    },
    {
        "index": "14",
        "slug": "multivariate-quadric-trapdoor",
        "title": "Multivariate Quadratic Trapdoor (UOV / MAYO)",
        "short": "UOV MAYO",
        "blurb": "Quadric slice with a hidden isotropic Oil plane and secret twist T",
        "family": "Post-Quantum / UOV MAYO Trapdoor",
        "tags": "webgl2 / 3d / uov / mayo / quadric / post-quantum",
    },
    {
        "index": "15",
        "slug": "slh-dsa-hypertree",
        "title": "SLH-DSA / SPHINCS+ Hypertree",
        "short": "SLH-DSA Hypertree",
        "blurb": "Stateless Merkle/XMSS hypertree with WOTS+ chains and FORS reuse",
        "family": "Post-Quantum / Hash-Based Signatures",
        "tags": "webgl2 / 3d / post-quantum / slh-dsa / fips-205 / interactive",
    },
    {
        "index": "16",
        "slug": "falcon-fndsa-lattice",
        "title": "Falcon / FN-DSA Lattice Trapdoor",
        "short": "Falcon FN-DSA",
        "blurb": "NTRU lattice trapdoor with spherical Gaussian rings vs skewed basis",
        "family": "Post-Quantum / NTRU Lattice Trapdoor",
        "tags": "webgl2 / 3d / post-quantum / falcon / fips-206 / ntru / interactive",
    },
    {
        "index": "17",
        "slug": "fhe-noise-budget-cliff",
        "title": "FHE Noise-Budget Cliff",
        "short": "FHE Noise Cliff",
        "blurb": "Homomorphic multiplicative depth, Q/(2t) decoding-limit cliff, and bootstrapping",
        "family": "Post-Quantum / Homomorphic Encryption",
        "tags": "webgl2 / 3d / post-quantum / fhe / bfv / ckks / interactive",
    },
    {
        "index": "18",
        "slug": "tropical-padic-tree",
        "title": "Tropical Polytope and p-adic Tree",
        "short": "Tropical & p-adic",
        "blurb": "Max-plus tropical ReLU ridges with (p+1)-valent p-adic Bruhat-Tits tree",
        "family": "Tropical Geometry / p-adic Ultrametric",
        "tags": "webgl2 / 3d / tropical / padic / bruhat-tits / relu / interactive",
    },
]


def font(size, bold=False):
    candidates = [
        "/usr/share/fonts/truetype/macos/JetBrainsMono-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf" if bold else
        "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
    ]
    if bold:
        candidates.insert(0, "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf")
    for path in candidates:
        if os.path.isfile(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def thumb_path(slug):
    png = os.path.join(SITE, "fractals", slug, "thumb.png")
    webp = os.path.join(SITE, "fractals", slug, "thumb.webp")
    if os.path.isfile(png):
        return png
    if os.path.isfile(webp):
        return webp
    raise FileNotFoundError("missing thumbnail for " + slug)


def wrap_text(draw, text, fnt, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = w if not cur else cur + " " + w
        if draw.textlength(trial, font=fnt) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_frame(draw, box, width=2):
    x0, y0, x1, y1 = box
    for i in range(width):
        draw.rectangle([x0 + i, y0 + i, x1 - i, y1 - i], outline=GREEN)


def make_entry_card(entry):
    im = Image.new("RGB", (1200, 630), BLACK)
    draw = ImageDraw.Draw(im)
    draw_frame(draw, (14, 14, 1185, 615), 2)
    draw.rectangle([16, 16, 1183, 70], fill=CHROME)
    draw.line([(16, 70), (1183, 70)], fill=GREEN, width=1)

    title_font = font(22, bold=True)
    header = "fractals.desync.us // " + entry["slug"]
    tw = draw.textlength(header, font=title_font)
    draw.text(((1200 - tw) / 2, 34), header, font=title_font, fill=GREEN)
    draw.ellipse([36, 38, 46, 48], outline=GREEN)
    draw.ellipse([52, 38, 62, 48], outline=GREEN)
    draw.ellipse([68, 38, 78, 48], outline=GREEN)

    thumb = Image.open(thumb_path(entry["slug"])).convert("RGB")
    thumb = thumb.resize((690, 431), Image.Resampling.LANCZOS)
    im.paste(thumb, (39, 95))
    draw.rectangle([39, 95, 728, 525], outline=GREEN)

    idx_font = font(20, bold=True)
    draw.rectangle([758, 140, 812, 176], outline=GREEN)
    draw.text((768, 146), entry["index"], font=idx_font, fill=GREEN)

    name_font = font(28, bold=True)
    y = 200
    for line in wrap_text(draw, entry["title"], name_font, 400):
        draw.text((758, y), line, font=name_font, fill=GREEN)
        y += 34

    blurb_font = font(16)
    y += 8
    for line in wrap_text(draw, entry["blurb"], blurb_font, 400):
        draw.text((758, y), line, font=blurb_font, fill=GREEN_DIM)
        y += 22

    y += 10
    draw.line([(758, y), (1160, y)], fill=GREEN_SOFT, width=1)
    y += 14
    meta_font = font(15)
    draw.text((758, y), entry["family"], font=meta_font, fill=GREEN_SOFT)
    y += 22
    for line in wrap_text(draw, entry["tags"], meta_font, 400):
        draw.text((758, y), line, font=meta_font, fill=GREEN_SOFT)
        y += 20

    foot = font(18, bold=True)
    small = font(14)
    draw.text((758, 540), "fractals.desync.us", font=foot, fill=GREEN)
    draw.text((758, 564), "by Joseph Ball", font=small, fill=GREEN_SOFT)

    out = os.path.join(OG, entry["slug"] + ".png")
    im.save(out, "PNG")
    return out


def index_row_counts(n):
    """Balanced rows covering all n entries (at most 6 per row)."""
    if n <= 0:
        raise SystemExit("no entries for the directory card")
    rows = max(1, -(-n // 6))
    base, extra = divmod(n, rows)
    return [base + (1 if r < extra else 0) for r in range(rows)]


def registry_slugs():
    src = "import { fractals } from './site/fractals/registry.js'; console.log(JSON.stringify(fractals.map(f => f.slug)));"
    out = subprocess.check_output(["node", "--input-type=module", "-e", src], cwd=ROOT, text=True)
    return json.loads(out)


def check_registry_coverage():
    want = registry_slugs()
    have = [e["slug"] for e in ENTRIES]
    if want != have:
        gone = ", ".join(s for s in want if s not in have)
        raise SystemExit("make_og.py ENTRIES out of sync with site/fractals/registry.js: " + (gone or "order or extra mismatch"))


def make_index_card(entries):
    im = Image.new("RGB", (1200, 630), BLACK)
    draw = ImageDraw.Draw(im)
    draw_frame(draw, (1, 1, 1198, 628), 2)

    title_font = font(28, bold=True)
    sub_font = font(16)
    draw.text((36, 28), "fractals.desync.us", font=title_font, fill=GREEN)
    n = len(entries)
    sub = "> index of interactive fractals by Joseph Ball  /  %02d indexed" % n
    draw.text((36, 68), sub, font=sub_font, fill=GREEN_DIM)
    draw.line([(36, 96), (1164, 96)], fill=GREEN, width=1)

    gap = 12
    left, right = 36, 1164
    top, bot = 112, 608
    label_h = 20
    row_gap = 12
    row_counts = index_row_counts(n)
    rows = len(row_counts)

    def row_boxes(count, y0, y1):
        usable = right - left
        cw = (usable - gap * (count - 1)) // count
        total = cw * count + gap * (count - 1)
        x = left + max(0, (usable - total) // 2)
        boxes = []
        for _ in range(count):
            boxes.append((x, y0, x + cw, y1))
            x += cw + gap
        return boxes

    row_h = (bot - top - row_gap * (rows - 1)) // rows
    boxes = []
    for r, count in enumerate(row_counts):
        y0 = top + r * (row_h + row_gap)
        boxes.extend(row_boxes(count, y0, y0 + row_h))

    lab_font = font(12 if max(row_counts) <= 5 else 11, bold=True)
    if len(boxes) != n:
        raise SystemExit("directory card layout covers %d of %d entries" % (len(boxes), n))
    for entry, box in zip(entries, boxes):
        x0, y0, x1, y1 = box
        thumb = Image.open(thumb_path(entry["slug"])).convert("RGB")
        tw, th = x1 - x0, (y1 - y0) - label_h
        thumb = thumb.resize((tw, th), Image.Resampling.LANCZOS)
        im.paste(thumb, (x0, y0))
        draw.rectangle([x0, y0, x1, y0 + th], outline=GREEN)
        label = entry["index"] + " / " + entry["short"]
        max_w = tw - 6
        while label and draw.textlength(label, font=lab_font) > max_w:
            label = label[:-1]
        draw.text((x0 + 3, y0 + th + 3), label, font=lab_font, fill=GREEN)

    out = os.path.join(OG, "index.png")
    im.save(out, "PNG")
    return out


def main():
    parser = argparse.ArgumentParser(description="Build fractals.desync.us OG cards")
    parser.add_argument("--only", help="slug to rebuild, or 'index'")
    parser.add_argument("--all-entries", action="store_true", help="rebuild every entry card")
    args = parser.parse_args()
    check_registry_coverage()
    os.makedirs(OG, exist_ok=True)

    written = []
    if args.only == "index":
        written.append(make_index_card(ENTRIES))
    elif args.only:
        match = [e for e in ENTRIES if e["slug"] == args.only]
        if not match:
            raise SystemExit("unknown slug: " + args.only)
        written.append(make_entry_card(match[0]))
    else:
        if args.all_entries:
            for e in ENTRIES:
                written.append(make_entry_card(e))
        else:
            written.append(make_entry_card(ENTRIES[-1]))
        written.append(make_index_card(ENTRIES))

    for path in written:
        print(path)


if __name__ == "__main__":
    main()
