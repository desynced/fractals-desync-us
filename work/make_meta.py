#!/usr/bin/env python3
"""Regenerate static HTML shells with canonical / OG / Twitter meta tags.

Writes site/index.html and site/<slug>.html for every registered fractal.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
ASSET_V = "38"

ENTRIES = [
    {
        "index": "01",
        "slug": "twin-spiral-kleinian-column",
        "title": "Twin-Spiral Kleinian Column",
        "seo_title": "Twin-Spiral Kleinian Column | Interactive WebGL2 Demo",
        "desc": "Live WebGL2 Julia seahorse spirals on a stacked-disc column, with Kleinian-inspired procedural hyperbolic stipple, pan, zoom, and palette cycling.",
        "alt": "Twin-Spiral Kleinian Column fractal preview in a green terminal frame",
    },
    {
        "index": "02",
        "slug": "henon-atanh-bifolium-totem",
        "title": "Henon-Atanh Bifolium Totem",
        "seo_title": "Henon-Atanh Bifolium Totem | Interactive WebGL2 Map",
        "desc": "Live WebGL2 complex map z = gain*atanh(beta*z) - z^2 + c under a Henon warp, with a bifolium trap, Lyapunov stretch, and atanh branch-cut markers.",
        "alt": "Henon-Atanh Bifolium Totem fractal preview in a green terminal frame",
    },
    {
        "index": "03",
        "slug": "mandelbox-cathedral",
        "title": "3D Mandelbox Cathedral",
        "seo_title": "3D Mandelbox Cathedral | Interactive WebGL2 Raymarch",
        "desc": "Real-time WebGL2 raymarch of 3D Mandelbox architecture with ambient occlusion, soft shadows, fold twist, an interior nave camera, and five palettes.",
        "alt": "3D Mandelbox Cathedral raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "04",
        "slug": "quaternion-julia-4d",
        "title": "4D Quaternion Julia Sculpture",
        "seo_title": "4D Quaternion Julia Sculpture | WebGL2 Hyperplane Slice",
        "desc": "Real-time WebGL2 3D hyperplane slice of a 4D quaternion Julia set, with W-slice, hyperplane rotations, studio chrome, subsurface glow, and five palettes.",
        "alt": "4D Quaternion Julia Sculpture raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "05",
        "slug": "apollonian-crystal-tunnel",
        "title": "Apollonian Crystal Tunnel",
        "seo_title": "Apollonian Crystal Tunnel | Interactive WebGL2 Flight",
        "desc": "Inside-the-world WebGL2 3D Apollonian sphere-inversion tunnel with chromatic dispersion, AgX tone mapping, HDR bloom, aperture, focus, and paused AA refinement.",
        "alt": "Apollonian Crystal Tunnel raymarched 3D fractal preview in a green terminal frame",
    },
    {
        "index": "06",
        "slug": "hyperbolic-modular-honeycomb",
        "title": "Hyperbolic H3 Modular Honeycomb",
        "seo_title": "Hyperbolic H3 Modular Honeycomb | WebGL2 Labyrinth",
        "desc": "Real-time WebGL2 labyrinth in hyperbolic H3, folded by Picard-style lattice inversions, with arch tubes, Ford-like spheres, cusp glow, and ART / MATH / DEBUG.",
        "alt": "Hyperbolic H3 Modular Honeycomb raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "07",
        "slug": "lwe-lattice-horizon",
        "title": "LWE Lattice Horizon",
        "seo_title": "LWE Lattice Horizon | Interactive WebGL2 Lattice Demo",
        "desc": "Interactive WebGL2 3D LWE lattice y = B*z + e with unimodular shear, ambient error sigma, modulus q fold, rounding overlay, and primal/dual Fourier crossfade.",
        "alt": "LWE Lattice Horizon raymarched 3D fractal preview in a green terminal frame",
    },
    {
        "index": "08",
        "slug": "delay-differential-silk-attractor",
        "title": "Delay-Differential Silk Attractor",
        "seo_title": "Delay-Differential Silk Attractor | WebGL2 Phase Plot",
        "desc": "Live WebGL2 point-splat of CPU-integrated Mackey-Glass, sine-delay, Ikeda, and Chua delay plots, with HDR accumulation and MATH / DEBUG views.",
        "alt": "Delay-Differential Silk Attractor GPU point-splat preview in a green terminal frame",
    },
    {
        "index": "09",
        "slug": "supersingular-isogeny-expander",
        "title": "Supersingular Isogeny Expander",
        "seo_title": "Supersingular Isogeny Expander | WebGL2 Graph Demo",
        "desc": "Live WebGL2 3D view of the supersingular 2-isogeny graph over F_p^2, with Phi_2 neighbors, Dirac walk diffusion, and Aut-weighted mixing telemetry.",
        "alt": "Supersingular Isogeny Expander 3D graph preview in a green terminal frame",
    },
    {
        "index": "10",
        "slug": "fricke-vogt-quasicrystal-cavity",
        "title": "Fricke-Vogt / KKT Quasicrystal Cavity",
        "seo_title": "Fricke-Vogt / KKT Quasicrystal Cavity | WebGL2 Demo",
        "desc": "Live WebGL2 raymarch of the Fricke-Vogt cubic I = x^2 + y^2 + z^2 - 2xyz - 1 = C, with Fibonacci bands, Lyapunov stretch, and gold Cayley pinch markers.",
        "alt": "Fricke-Vogt Quasicrystal Cavity raymarched cubic preview in a green terminal frame",
    },
    {
        "index": "11",
        "slug": "hqc-syndrome-decoding",
        "title": "HQC / Quasi-Cyclic Syndrome Decoding",
        "seo_title": "HQC / Quasi-Cyclic Syndrome Decoding | WebGL2 Demo",
        "desc": "Live WebGL2 3D Tanner ring of a real GF(2) quasi-cyclic code, with min-sum and bit-flip decoding, click-to-flip nodes, MATH LLR color, and DEBUG heatmap.",
        "alt": "HQC Quasi-Cyclic Syndrome Decoding 3D Tanner ring preview in a green terminal frame",
    },
    {
        "index": "12",
        "slug": "fri-polynomial-folding",
        "title": "ZK-STARK / FRI Polynomial Folding",
        "seo_title": "ZK-STARK / FRI Polynomial Folding | WebGL2 Cascade",
        "desc": "Live WebGL2 FRI folding on complex roots of unity, with antipodal butterflies, challenge alpha, query-pair beams, and an apex check. Geometric demo only.",
        "alt": "FRI Polynomial Folding 3D spectral cascade preview in a green terminal frame",
    },
    {
        "index": "13",
        "slug": "genus2-richelot-humbert",
        "title": "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
        "seo_title": "Genus-2 Richelot Isogenies and Humbert Slice | WebGL2",
        "desc": "Live WebGL2 lattice of superspecial genus-2 Richelot (2,2)-isogenies, with a schematic Humbert H_1 membrane, gold splitting bridges, and Dirac walks.",
        "alt": "Genus-2 Richelot Humbert slice 3D preview in a green terminal frame",
    },
    {
        "index": "14",
        "slug": "multivariate-quadric-trapdoor",
        "title": "Multivariate Quadratic Trapdoor (UOV / MAYO)",
        "seo_title": "UOV / MAYO Multivariate Quadric Trapdoor | WebGL2 Demo",
        "desc": "Live WebGL2 raymarch of a real-valued UOV / MAYO quadric slice, with vanishing Oil-Oil block, twist T, gold Oil plane, and Vinegar fibers. Not F_q signing.",
        "alt": "UOV MAYO multivariate quadric trapdoor 3D preview in a green terminal frame",
    },
]

INDEX_TITLE = "14 Interactive WebGL2 Fractals | fractals.desync.us"
INDEX_DESC = (
    "Interactive WebGL2 directory of 14 fractals by Joseph Ball: LWE lattices, "
    "HQC syndrome decoding, FRI folding, isogeny graphs, and UOV / MAYO quadrics."
)
INDEX_ALT = "fractals.desync.us index showing 14 interactive fractals in a green terminal frame"

CSS_LINKS = [
    "/styles.css",
    "/fractals/twin-spiral-kleinian-column/viewer.css",
    "/fractals/henon-atanh-bifolium-totem/viewer.css",
    "/fractals/mandelbox-cathedral/viewer.css",
    "/fractals/quaternion-julia-4d/viewer.css",
    "/fractals/apollonian-crystal-tunnel/viewer.css",
    "/fractals/hyperbolic-modular-honeycomb/viewer.css",
    "/fractals/lwe-lattice-horizon/viewer.css",
    "/fractals/delay-differential-silk-attractor/viewer.css",
    "/fractals/supersingular-isogeny-expander/viewer.css",
    "/fractals/fricke-vogt-quasicrystal-cavity/viewer.css",
    "/fractals/hqc-syndrome-decoding/viewer.css",
    "/fractals/fri-polynomial-folding/viewer.css",
    "/fractals/genus2-richelot-humbert/viewer.css",
    "/fractals/multivariate-quadric-trapdoor/viewer.css",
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
        <details class="dir-progress-toggle">
          <summary>[ directory notes ]</summary>
        <div class="dir-progress">
          <p>The directory climbs cleanly in dimension and math from 01 through 14, then groups into two tracks: Geometry &amp; Dynamics, and Post-Quantum &amp; ZK.</p>
          <p>01-02 stay on the 2D complex plane: twin Julia spiral compositions, then iterated complex maps with branch cuts and domain warps.</p>
          <p>03-04 step into 3D Euclidean folding (Mandelbox), then 4D hypercomplex quaternion slices.</p>
          <p>05-06 move from conformal 3D sphere inversions (Apollonian) into non-Euclidean hyperbolic H3 reflections (Picard modular honeycomb).</p>
          <p>07-09 leave classic fractals for post-quantum and dynamical systems: LWE lattices with Fourier duality (07) paired with supersingular 2-isogeny Ramanujan expanders (09), plus continuous chaotic phase-space flows (Delay-Differential Silk Attractor, 08).</p>
          <p>10 returns to an algebraic cubic: the Fricke-Vogt invariant surface of the KKT Fibonacci trace map, with Cayley pinch topology and quasicrystal Cantor-set bands.</p>
          <p>11 opens a coding-theory instrument: a real GF(2) quasi-cyclic HQC-style syndrome decoder on a 3D Tanner ring, with min-sum belief propagation and bit-flipping across the clean-rhythm vs structured-noise phase boundary.</p>
          <p>12 climbs a ZK-STARK instrument: exact FRI polynomial folding of a complex roots-of-unity Reed-Solomon codeword, with antipodal butterflies collapsing an honest low-degree oracle to a constant apex and a single-leaf evaluation corruption splintering that deterministic apex check.</p>
          <p>13 opens a genus-2 isogeny instrument: the exact superspecial Richelot (2,2)-lattice over F_p^2, with Jacobian arches piercing a schematic translucent Humbert H_1 membrane and gold splitting bridges that drop walk mass onto elliptic products E_1 x E_2.</p>
          <p>14 opens a multivariate quadratic trapdoor: a real-valued R^3 / R^4 slice of a UOV / MAYO public key, with tangled intersecting quadric sheets, a secret twist T, and a gold isotropic Oil plane whose Oil-Oil block vanishes, distinct from production finite-field F_q signing.</p>
        </div>
        </details>
        <p class="dir-meta" id="dirMeta"></p>
        <div class="dir-toolbar">
          <div class="dir-filters" id="dirFilters" role="tablist" aria-label="Directory tracks">
            <button type="button" class="dir-pill" role="tab" id="trackAll" data-track="all" aria-selected="true" aria-controls="dirGroups">All (14)</button>
            <button type="button" class="dir-pill" role="tab" id="trackGeometry" data-track="geometry" aria-selected="false" aria-controls="dirGroups" tabindex="-1">Geometry &amp; Dynamics (8)</button>
            <button type="button" class="dir-pill" role="tab" id="trackPqzk" data-track="pqzk" aria-selected="false" aria-controls="dirGroups" tabindex="-1">Post-Quantum &amp; ZK (6)</button>
          </div>
          <div class="dir-views" id="dirViews" role="group" aria-label="Directory view">
            <span class="dir-view-bracket" aria-hidden="true">[</span>
            <button type="button" class="dir-view" id="viewGrid" data-view="grid" aria-pressed="true">Grid</button>
            <span class="dir-view-sep" aria-hidden="true">|</span>
            <button type="button" class="dir-view" id="viewLineage" data-view="lineage" aria-pressed="false">Lineage</button>
            <span class="dir-view-bracket" aria-hidden="true">]</span>
          </div>
          <div class="dir-tools">
            <a href="/verify">/verify</a>
            <a href="/labs">/labs</a>
            <a href="/teach">/teach</a>
            <button type="button" id="citeBtn">[ cite ]</button>
          </div>
        </div>
      </div>
      <div class="dir-groups" id="dirGroups"></div>
      <div class="dir-lineage" id="dirLineage" hidden>
        <p class="lineage-swipe" id="lineageSwipe">Swipe sideways to pan map</p>
        <div class="lineage-scroll" id="lineageScroll"></div>
        <div class="lineage-legend" id="lineageLegend">Hover or focus a node to read why connected entries relate.</div>
      </div>
      <p class="dir-foot" id="dirFoot"><span class="keys">up / down</span> or <span class="keys">j k</span> to move / <span class="keys">Enter</span> to open / 14 live WebGL2 pieces | ART / MATH / DEBUG modes | zero tracking</p>
      <p class="dir-foot" id="dirPrivacy">Privacy: 100%% client-side execution with zero tracking or accounts reduces privacy friction for classroom and lecture use. This local execution does not automatically waive every university's institutional review.</p>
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


LEVELS = {
    "01": "Undergraduate",
    "02": "Undergraduate",
    "03": "Undergraduate",
    "04": "Undergraduate",
    "05": "Undergraduate",
    "06": "Graduate",
    "07": "Undergraduate",
    "08": "Undergraduate",
    "09": "Graduate",
    "10": "Graduate",
    "11": "Graduate",
    "12": "Graduate",
    "13": "Graduate",
    "14": "Graduate",
}

TEACHES = {
    "01": "Kleinian groups, Mobius maps, and Julia iteration",
    "02": "Henon maps, complex iteration, and branch cuts",
    "03": "Mandelbox folds and numerical raymarching",
    "04": "Quaternion Julia sets and 4D hyperplane slicing",
    "05": "Sphere inversion and conformal maps",
    "06": "Hyperbolic H3 geometry and modular groups",
    "07": "Unimodular lattice bases and dual orthogonality",
    "08": "Delay-differential equations and delay-coordinate visualization",
    "09": "Supersingular isogeny graphs and expander mixing",
    "10": "Fricke-Vogt invariance of the Fibonacci trace map",
    "11": "GF(2) syndrome decoding of quasi-cyclic codes",
    "12": "FRI polynomial folding and degree halving",
    "13": "Genus-2 Richelot isogenies and Humbert splitting",
    "14": "UOV / MAYO Oil-subspace restriction",
}


def learning_resource(name, url, level, teaches, kind):
    payload = {
        "@context": "https://schema.org",
        "@type": "LearningResource",
        "name": name,
        "url": url,
        "author": {"@type": "Person", "name": "Joseph Ball"},
        "educationalLevel": level,
        "teaches": teaches,
        "interactivityType": "active",
        "isAccessibleForFree": True,
        "license": [
            "https://opensource.org/licenses/MIT",
            "https://creativecommons.org/licenses/by/4.0/",
        ],
        "learningResourceType": kind,
    }
    return json.dumps(payload, indent=2, ensure_ascii=True)


def page(title, desc, canonical, og_image, alt, ld):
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
<script type="application/ld+json">
%s
</script>
</head>
%s
""" % (
        desc, title, canonical, title, desc, canonical, og_image, og_image, alt,
        title, desc, og_image, alt, css_block(), ld, BODY,
    )


def write(path, text):
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(text)
    print(path)


def main():
    write(
        os.path.join(SITE, "index.html"),
        page(
            INDEX_TITLE,
            INDEX_DESC,
            "https://fractals.desync.us/",
            "https://fractals.desync.us/og/index.png",
            INDEX_ALT,
            learning_resource(
                "fractals.desync.us",
                "https://fractals.desync.us/",
                "Undergraduate and graduate",
                "Interactive mathematical instruments spanning geometry, dynamics, and post-quantum cryptography",
                "Interactive directory",
            ),
        ),
    )
    for e in ENTRIES:
        write(
            os.path.join(SITE, e["slug"] + ".html"),
            page(
                e["seo_title"],
                e["desc"],
                "https://fractals.desync.us/" + e["slug"],
                "https://fractals.desync.us/og/" + e["slug"] + ".png",
                e["alt"],
                learning_resource(
                    e["title"],
                    "https://fractals.desync.us/" + e["slug"],
                    LEVELS[e["index"]],
                    TEACHES[e["index"]],
                    "Interactive simulation",
                ),
            ),
        )


if __name__ == "__main__":
    main()
