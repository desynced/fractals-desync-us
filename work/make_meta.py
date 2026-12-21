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
ASSET_V = "37"

ENTRIES = [
    {
        "index": "01",
        "slug": "twin-spiral-kleinian-column",
        "title": "Twin-Spiral Kleinian Column",
        "desc": "01 // Twin-Spiral Kleinian Column by Joseph Ball: a live WebGL2 stacked-disc column wrapped by twin Julia seahorse spirals, with analytic fwidth Nyquist attenuation on the hyperbolic stipple. Pan, zoom, tune the Julia seed, stipple and animation, and recolor it with palette presets and cycling.",
        "alt": "Twin-Spiral Kleinian Column fractal preview in a green terminal frame",
    },
    {
        "index": "02",
        "slug": "henon-atanh-bifolium-totem",
        "title": "Henon-Atanh Bifolium Totem",
        "desc": "02 // Henon-Atanh Bifolium Totem by Joseph Ball: a continuous full-plane complex fractal, z = gain*atanh(beta*z) - z^2 + c, under a smooth Henon domain warp, with a polar bifolium trap, finite-time Lyapunov stretch, and toggleable vertical markers at the atanh branch-cut abscissae +/- 1/beta.",
        "alt": "Henon-Atanh Bifolium Totem fractal preview in a green terminal frame",
    },
    {
        "index": "03",
        "slug": "mandelbox-cathedral",
        "title": "3D Mandelbox Cathedral",
        "desc": "03 // 3D Mandelbox Cathedral by Joseph Ball: real-time raymarched 3D Mandelbox architecture with ambient occlusion, soft shadows, Fresnel reflections, volumetric light shafts, auto-orbit, live fold twist, a matte-obsidian material preset, an interior nave camera, and 5 palettes in WebGL2. Fold-twist step clamping mitigates numerical overshoot and does not automatically establish a globally conservative distance estimator.",
        "alt": "3D Mandelbox Cathedral raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "04",
        "slug": "quaternion-julia-4d",
        "title": "4D Quaternion Julia Sculpture",
        "desc": "04 // 4D Quaternion Julia Sculpture by Joseph Ball: a real-time 3D hyperplane slice, one way to visualize a 4D quaternion Julia set, with studio chrome reflections and subsurface glow, plus 4D seed phase, W-slice, XW/YW/ZW hyperplane rotations, optional Beer-Lambert absorption, twist, and 5 palettes in WebGL2.",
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
        "slug": "hyperbolic-modular-honeycomb",
        "title": "Hyperbolic H3 Modular Honeycomb",
        "desc": "06 // Hyperbolic H3 Modular Honeycomb by Joseph Ball: a real-time raymarched labyrinth in upper half-space H^3, folded by Picard-style PSL(2, Z[i]) and PSL(2, Z) lattice inversions, with arch tubes, Ford-like spheres, cusp-height glow, ART / MATH / DEBUG modes, and 5 palettes in WebGL2. Cross-listed under hyperbolic geometry, geometric group theory, and arithmetic groups.",
        "alt": "Hyperbolic H3 Modular Honeycomb raymarched fractal preview in a green terminal frame",
    },
    {
        "index": "07",
        "slug": "lwe-lattice-horizon",
        "title": "LWE Lattice Horizon",
        "desc": "07 // LWE Lattice Horizon by Joseph Ball: a 3D lattice projection of B*(z + e) with unimodular basis shear, hashed error sigma, modulus q fold, exact largest-singular-value distance scaling, Babai vs nearest-site overlay, and a continuous Primal / Dual Fourier crossfade.",
        "alt": "LWE Lattice Horizon raymarched 3D fractal preview in a green terminal frame",
    },
    {
        "index": "08",
        "slug": "delay-differential-silk-attractor",
        "title": "Delay-Differential Silk Attractor",
        "desc": "08 // Delay-Differential Silk Attractor by Joseph Ball: a live WebGL2 GPU point-splat of Mackey-Glass and sine-delay delay-coordinate plots, Ikeda ribbons, and Chua double-scroll filaments, with progressive additive HDR accumulation, log-density AgX tone mapping, velocity and curvature spectral coloring, MATH false-color, and a DEBUG density heatmap. The delay-coordinate visualization is distinct from the formal hypotheses of Takens' embedding theorem.",
        "alt": "Delay-Differential Silk Attractor GPU point-splat preview in a green terminal frame",
    },
    {
        "index": "09",
        "slug": "supersingular-isogeny-expander",
        "title": "Supersingular Isogeny Expander",
        "desc": "09 // Supersingular Isogeny Expander by Joseph Ball: a live WebGL2 3D constellation of the real supersingular 2-isogeny graph G_2(F_p^2) for p = 11 (mod 12), with Phi_2 neighbors, F_p spine symmetry, Dirac random-walk diffusion, Aut-weighted TV mixing telemetry, MATH log-deviation coloring, and a DEBUG flux heatmap.",
        "alt": "Supersingular Isogeny Expander 3D graph preview in a green terminal frame",
    },
    {
        "index": "10",
        "slug": "fricke-vogt-quasicrystal-cavity",
        "title": "Fricke-Vogt / KKT Quasicrystal Cavity",
        "desc": "10 // Fricke-Vogt / KKT Quasicrystal Cavity by Joseph Ball: a live WebGL2 raymarch of the invariant cubic I = x^2 + y^2 + z^2 - 2xyz - 1 = C, with Fibonacci trace-map escape bands, local Lyapunov stretch, gold Cayley pinch markers, ART ceramic glass, MATH Lyapunov coloring, and a DEBUG step-count heatmap.",
        "alt": "Fricke-Vogt Quasicrystal Cavity raymarched cubic preview in a green terminal frame",
    },
    {
        "index": "11",
        "slug": "hqc-syndrome-decoding",
        "title": "HQC / Quasi-Cyclic Syndrome Decoding",
        "desc": "11 // HQC / Quasi-Cyclic Syndrome Decoding by Joseph Ball: a live WebGL2 3D Tanner ring of a real GF(2) quasi-cyclic code H = [rot(h) | I_n], with exact syndrome decoding by normalized min-sum belief propagation and Gallager bit-flipping, click-to-flip variable nodes, MATH LLR coloring, and a DEBUG upc heatmap.",
        "alt": "HQC Quasi-Cyclic Syndrome Decoding 3D Tanner ring preview in a green terminal frame",
    },
    {
        "index": "12",
        "slug": "fri-polynomial-folding",
        "title": "ZK-STARK / FRI Polynomial Folding",
        "desc": "12 // ZK-STARK / FRI Polynomial Folding by Joseph Ball: a live WebGL2 3D spectral cascade of exact FRI folding on the complex N-th roots of unity, as a geometric demo rather than a production finite-field FRI protocol, with antipodal butterflies, a scrubbable folding challenge alpha, query-pair collinearity beams, a deterministic apex standard-deviation check, MATH phase-wheel spectra, and a DEBUG discrepancy heatmap.",
        "alt": "FRI Polynomial Folding 3D spectral cascade preview in a green terminal frame",
    },
    {
        "index": "13",
        "slug": "genus2-richelot-humbert",
        "title": "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
        "desc": "13 // Genus-2 / Superspecial Richelot Isogenies & Humbert Slice by Joseph Ball: a live WebGL2 lattice of the exact superspecial genus-2 Richelot (2,2)-isogeny graph over F_p^2, with Jacobian arches above and below a translucent Humbert H_1 membrane that is a schematic 3D embedding of the Humbert locus, gold splitting bridges onto elliptic products E_1 x E_2, Dirac walk diffusion, MATH distance-to-H_1 coloring, and a DEBUG flux heatmap.",
        "alt": "Genus-2 Richelot Humbert slice 3D preview in a green terminal frame",
    },
    {
        "index": "14",
        "slug": "multivariate-quadric-trapdoor",
        "title": "Multivariate Quadratic Trapdoor (UOV / MAYO)",
        "desc": "14 // Multivariate Quadratic Trapdoor (UOV / MAYO) by Joseph Ball: a live WebGL2 raymarch of a real-valued R^3 / R^4 quadric slice of a UOV / MAYO public key, with a vanishing Oil-Oil block, a secret twist T, a gold isotropic Oil plane and straight-line rulings, Vinegar slice linear fibers, MAYO whip, MATH Oil vs Vinegar coloring, and a DEBUG log residual heatmap. This is a geometric demonstration, not production finite-field F_q signing.",
        "alt": "UOV MAYO multivariate quadric trapdoor 3D preview in a green terminal frame",
    },
]

INDEX_DESC = (
    "An interactive directory of 14 fractals by Joseph Ball, rendered live in WebGL2. "
    "The index climbs from 2D complex-plane maps (01-02) through 3D Euclidean folding and 4D quaternion slices (03-04), "
    "conformal sphere inversions and hyperbolic H3 reflections (05-06), then modular crypto lattices, chaotic delay-differential phase-space flows, and supersingular isogeny expanders (07-09), "
    "the Fricke-Vogt cubic cavity of the KKT Fibonacci trace map (10), a real GF(2) quasi-cyclic HQC syndrome decoder (11), "
    "exact FRI polynomial folding of a complex roots-of-unity Reed-Solomon codeword (12), "
    "the superspecial genus-2 Richelot (2,2)-isogeny lattice on a schematic Humbert H_1 slice (13), "
    "and a real-valued UOV / MAYO multivariate quadric trapdoor slice with a hidden isotropic Oil subspace (14). "
    "The directory groups Geometry & Dynamics (01-06, 08, 10) and Post-Quantum & ZK (07, 09, 11-14)."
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
          <p>12 climbs a ZK-STARK instrument: exact FRI polynomial folding of a complex roots-of-unity Reed-Solomon codeword, with antipodal butterflies collapsing an honest low-degree oracle to a constant apex and a 1-bit fraud splintering that deterministic apex check.</p>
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
            "fractals.desync.us",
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
                e["title"] + " / fractals.desync.us",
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
