#!/usr/bin/env python3
"""Regenerate static HTML shells with canonical / OG / Twitter meta tags.

Writes site/index.html and site/<slug>.html for every registered fractal.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
ASSET_V = "13"

ENTRIES = [
    {
        "index": "01",
        "slug": "twin-spiral-kleinian-column",
        "title": "Twin-Spiral Kleinian Column",
        "desc": "01 // Twin-Spiral Kleinian Column by Joseph Ball: a live WebGL2 Kleinian limit-set column wrapped by twin Julia seahorse spirals, with analytic fwidth Nyquist attenuation on the hyperbolic stipple. Pan, zoom, tune the Julia seed, stipple and animation, and recolor it with palette presets and cycling.",
        "alt": "Twin-Spiral Kleinian Column fractal preview in a green terminal frame",
    },
    {
        "index": "02",
        "slug": "henon-atanh-bifolium-totem",
        "title": "Henon-Atanh Bifolium Totem",
        "desc": "02 // Henon-Atanh Bifolium Totem by Joseph Ball: a continuous full-plane complex fractal, z = gain*atanh(beta*z) - z^2 + c, under a smooth Henon domain warp, with a polar bifolium trap, finite-time Lyapunov stretch, and toggleable atanh branch cuts at +/- 1/beta.",
        "alt": "Henon-Atanh Bifolium Totem fractal preview in a green terminal frame",
    },
    {
        "index": "03",
        "slug": "mandelbox-cathedral",
        "title": "3D Mandelbox Cathedral",
        "desc": "03 // 3D Mandelbox Cathedral by Joseph Ball: real-time raymarched 3D Mandelbox architecture with ambient occlusion, soft shadows, Fresnel reflections, volumetric light shafts, auto-orbit, live fold twist, a matte-obsidian material preset, an interior nave camera, and 5 palettes in WebGL2.",
        "alt": "3D Mandelbox Cathedral raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "04",
        "slug": "quaternion-julia-4d",
        "title": "4D Quaternion Julia Sculpture",
        "desc": "04 // 4D Quaternion Julia Sculpture by Joseph Ball: a real-time 3D slice of a 4D quaternion Julia set with studio chrome reflections and subsurface glow, plus 4D seed phase, W-slice, XW/YW/ZW hyperplane rotations, optional Beer-Lambert absorption, twist, and 5 palettes in WebGL2.",
        "alt": "4D Quaternion Julia Sculpture raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "05",
        "slug": "apollonian-crystal-tunnel",
        "title": "Apollonian Crystal Tunnel",
        "desc": "05 // Apollonian Crystal Tunnel by Joseph Ball: an inside-the-world 3D Apollonian sphere-inversion crystal tunnel with chromatic RGB dispersion, AgX tone mapping, multi-pass HDR bloom, independent aperture and focus distance, and progressive 32-sample AA and depth-of-field refinement on pause, in WebGL2.",
        "alt": "Apollonian Crystal Tunnel raymarched 3D fractal preview in a green terminal frame",
    },
    {
        "index": "06",
        "slug": "lwe-lattice-horizon",
        "title": "LWE Lattice Horizon",
        "desc": "06 // LWE Lattice Horizon by Joseph Ball: a 3D projection of Learning With Errors (B*z + e mod q) with unimodular basis shear, Gaussian error sigma, modulus q fold, exact largest-singular-value Lipschitz bounds, Babai vs shortest-error overlay, and a continuous Primal / Dual Fourier crossfade.",
        "alt": "LWE Lattice Horizon raymarched 3D fractal preview in a green terminal frame",
    },
    {
        "index": "07",
        "slug": "hyperbolic-modular-honeycomb",
        "title": "Hyperbolic H3 Modular Honeycomb",
        "desc": "07 // Hyperbolic H3 Modular Honeycomb by Joseph Ball: a real-time raymarched arithmetic geodesic labyrinth in upper half-space H^3, folded by the Picard group PSL(2, Z[i]) and PSL(2, Z) modular slices, with geodesic arch tubes, Ford spheres, horosphere cusp glow, ART / MATH / DEBUG modes, and 5 palettes in WebGL2.",
        "alt": "Hyperbolic H3 Modular Honeycomb raymarched fractal preview in a green terminal frame",
    },
]

INDEX_DESC = (
    "An interactive directory of 7 fractals by Joseph Ball, rendered live in WebGL2: "
    "Twin-Spiral Kleinian Column, Henon-Atanh Bifolium Totem, 3D Mandelbox Cathedral, "
    "4D Quaternion Julia Sculpture, Apollonian Crystal Tunnel, LWE Lattice Horizon, "
    "and Hyperbolic H3 Modular Honeycomb."
)
INDEX_ALT = "fractals.desync.us index showing 7 interactive fractals in a green terminal frame"

CSS_LINKS = [
    "/styles.css",
    "/fractals/twin-spiral-kleinian-column/viewer.css",
    "/fractals/henon-atanh-bifolium-totem/viewer.css",
    "/fractals/mandelbox-cathedral/viewer.css",
    "/fractals/quaternion-julia-4d/viewer.css",
    "/fractals/apollonian-crystal-tunnel/viewer.css",
    "/fractals/lwe-lattice-horizon/viewer.css",
    "/fractals/hyperbolic-modular-honeycomb/viewer.css",
    "/fractals/viewer-shared.css",
]

BODY = """<body>
<div class="vignette" aria-hidden="true"></div>

<header class="topbar" id="topbar">
  <a class="topbar-home" href="https://desync.us" title="Back to desync.us">desync.us</a>
  <nav class="topbar-route" aria-label="Breadcrumb">
    <a href="/" data-link id="routeHome">fractals.desync.us</a><span class="sep" id="routeSep" hidden>/</span><span class="route-here" id="routeHere"></span>
  </nav>
  <span class="topbar-count" id="topbarCount"></span>
</header>

<main class="index" id="index" aria-label="Fractal directory">
  <section class="terminal" aria-labelledby="dirTitle">
    <div class="terminal-header"><h1 class="terminal-title" id="dirTitle">fractals.desync.us</h1></div>
    <div class="terminal-content">
      <div class="dir-intro">
        <p class="dir-line"><span class="prompt">&gt;</span> index of interactive fractals by Joseph Ball</p>
        <p class="dir-meta" id="dirMeta"></p>
      </div>
      <ol class="dir-list" id="dirList" role="list"></ol>
      <p class="dir-foot" id="dirFoot"><span class="keys">up / down</span> or <span class="keys">j k</span> to move / <span class="keys">Enter</span> to open / drag to pan / scroll to zoom</p>
    </div>
  </section>
</main>

<div class="stage" id="stage" hidden></div>
<div class="flip" id="flip" aria-hidden="true" hidden><img alt="" draggable="false"></div>

<noscript><p class="noscript">This directory needs JavaScript and WebGL2 to render the fractals.</p></noscript>
<script type="module" src="/app.js?v=%s"></script>
</body>
</html>
""" % ASSET_V


def css_block():
    return "\n".join(
        '<link rel="stylesheet" href="%s?v=%s">' % (href, ASSET_V) for href in CSS_LINKS
    )


def page(title, desc, canonical, og_image, alt):
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#000000">
<meta name="description" content="%s">
<title>%s</title>
<link rel="canonical" href="%s">
<meta property="og:type" content="website">
<meta property="og:site_name" content="fractals.desync.us">
<meta property="og:title" content="%s">
<meta property="og:description" content="%s">
<meta property="og:url" content="%s">
<meta property="og:image" content="%s">
<meta property="og:image:secure_url" content="%s">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="%s">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="%s">
<meta name="twitter:description" content="%s">
<meta name="twitter:image" content="%s">
<meta name="twitter:image:alt" content="%s">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">
%s
</head>
%s
""" % (
        desc, title, canonical, title, desc, canonical, og_image, og_image, alt,
        title, desc, og_image, alt, css_block(), BODY,
    )


def write(path, text):
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(text)
    print(path)


def main():
    write(
        os.path.join(SITE, "index.html"),
        page(
            "fractals.desync.us",
            INDEX_DESC,
            "https://fractals.desync.us/",
            "https://fractals.desync.us/og/index.png",
            INDEX_ALT,
        ),
    )
    for e in ENTRIES:
        write(
            os.path.join(SITE, e["slug"] + ".html"),
            page(
                e["title"] + " / fractals.desync.us",
                e["desc"],
                "https://fractals.desync.us/" + e["slug"],
                "https://fractals.desync.us/og/" + e["slug"] + ".png",
                e["alt"],
            ),
        )


if __name__ == "__main__":
    main()
