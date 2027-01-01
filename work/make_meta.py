#!/usr/bin/env python3
"""Regenerate static HTML shells with canonical / OG / Twitter meta tags.

Writes site/index.html and site/<slug>.html for every entry registered in
site/fractals/registry.js. The asset version comes from site/fractals/engine.js
and the directory counts come from the registry. Pass --check to report drift
without writing.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")

ENTRIES = [
    {
        "index": "01",
        "slug": "twin-spiral-kleinian-column",
        "title": "Twin-Spiral Kleinian Column",
        "seo_title": "Twin-Spiral Kleinian Column | Interactive WebGL2 Demo",
        "desc": "Live WebGL2 Julia seahorse spirals on a stacked-disc column, with Kleinian-inspired procedural hyperbolic stipple, pan, zoom, and palette cycling.",
        "alt": "Twin-Spiral Kleinian Column fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Julia iteration and Kleinian-inspired procedural hyperbolic stipple"
    },
    {
        "index": "02",
        "slug": "henon-atanh-bifolium-totem",
        "title": "Henon-Atanh Bifolium Totem",
        "seo_title": "Henon-Atanh Bifolium Totem | Interactive WebGL2 Map",
        "desc": "Live WebGL2 complex map z = gain*atanh(beta*z) - z^2 + c under a Henon warp, with a bifolium trap, Lyapunov stretch, and atanh branch-cut markers.",
        "alt": "Henon-Atanh Bifolium Totem fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Henon maps, complex iteration, and branch cuts"
    },
    {
        "index": "03",
        "slug": "mandelbox-cathedral",
        "title": "3D Mandelbox Cathedral",
        "seo_title": "3D Mandelbox Cathedral | Interactive WebGL2 Raymarch",
        "desc": "Real-time WebGL2 raymarch of 3D Mandelbox architecture with ambient occlusion, soft shadows, fold twist, an interior nave camera, and five palettes.",
        "alt": "3D Mandelbox Cathedral raymarched fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Mandelbox folds and numerical raymarching"
    },
    {
        "index": "04",
        "slug": "quaternion-julia-4d",
        "title": "4D Quaternion Julia Sculpture",
        "seo_title": "4D Quaternion Julia Sculpture | WebGL2 Hyperplane Slice",
        "desc": "Real-time WebGL2 3D hyperplane slice of a 4D quaternion Julia set, with W-slice, hyperplane rotations, studio chrome, subsurface glow, and five palettes.",
        "alt": "4D Quaternion Julia Sculpture raymarched fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Quaternion Julia sets and 4D hyperplane slicing"
    },
    {
        "index": "05",
        "slug": "apollonian-crystal-tunnel",
        "title": "Apollonian Crystal Tunnel",
        "seo_title": "Apollonian Crystal Tunnel | Interactive WebGL2 Flight",
        "desc": "Inside-the-world WebGL2 3D Apollonian sphere-inversion tunnel with chromatic dispersion, AgX tone mapping, HDR bloom, aperture, focus, and paused AA refinement.",
        "alt": "Apollonian Crystal Tunnel raymarched 3D fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Sphere inversion and conformal maps"
    },
    {
        "index": "06",
        "slug": "hyperbolic-modular-honeycomb",
        "title": "Hyperbolic H3 Modular Honeycomb",
        "seo_title": "Hyperbolic H3 Modular Honeycomb | WebGL2 Labyrinth",
        "desc": "Real-time WebGL2 labyrinth in hyperbolic H3, folded by Picard-style lattice inversions, with arch tubes, Ford-like spheres, cusp glow, and ART / MATH / DEBUG.",
        "alt": "Hyperbolic H3 Modular Honeycomb raymarched fractal preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Hyperbolic H3 geometry and modular groups"
    },
    {
        "index": "07",
        "slug": "lwe-lattice-horizon",
        "title": "LWE Lattice Horizon",
        "seo_title": "LWE Lattice Horizon | Interactive WebGL2 Lattice Demo",
        "desc": "Interactive WebGL2 3D LWE lattice y = B*z + e with unimodular shear, ambient error sigma, modulus q fold, rounding overlay, and primal/dual Fourier crossfade.",
        "alt": "LWE Lattice Horizon raymarched 3D fractal preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Unimodular lattice bases and dual orthogonality"
    },
    {
        "index": "08",
        "slug": "delay-differential-silk-attractor",
        "title": "Delay-Differential Silk Attractor",
        "seo_title": "Delay-Differential Silk Attractor | WebGL2 Phase Plot",
        "desc": "Live WebGL2 point-splat of CPU-computed Mackey-Glass and sine delay plots, Ikeda map and Chua flow, with HDR accumulation and MATH / DEBUG views.",
        "alt": "Delay-Differential Silk Attractor CPU-integrated GPU point-splat preview in a green terminal frame",
        "level": "Undergraduate",
        "teaches": "Delay-differential equations and delay-coordinate visualization"
    },
    {
        "index": "09",
        "slug": "supersingular-isogeny-expander",
        "title": "Supersingular Isogeny Expander",
        "seo_title": "Supersingular Isogeny Expander | WebGL2 Graph Demo",
        "desc": "Live WebGL2 3D view of the supersingular 2-isogeny graph over F_p^2, with Phi_2 neighbors, Dirac walk diffusion, and Aut-weighted mixing telemetry.",
        "alt": "Supersingular Isogeny Expander 3D graph preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Supersingular isogeny graphs and expander mixing"
    },
    {
        "index": "10",
        "slug": "fricke-vogt-quasicrystal-cavity",
        "title": "Fricke-Vogt / KKT Quasicrystal Cavity",
        "seo_title": "Fricke-Vogt / KKT Quasicrystal Cavity | WebGL2 Demo",
        "desc": "Live WebGL2 raymarch of the Fricke-Vogt cubic I = x^2 + y^2 + z^2 - 2xyz - 1 = C, with Fibonacci bands, Lyapunov stretch, and gold Cayley pinch markers.",
        "alt": "Fricke-Vogt Quasicrystal Cavity raymarched cubic preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Fricke-Vogt invariance of the Fibonacci trace map"
    },
    {
        "index": "11",
        "slug": "hqc-syndrome-decoding",
        "title": "HQC / Quasi-Cyclic Syndrome Decoding",
        "seo_title": "HQC / Quasi-Cyclic Syndrome Decoding | WebGL2 Demo",
        "desc": "Live WebGL2 3D Tanner ring of a real GF(2) quasi-cyclic code, with min-sum and bit-flip decoding, click-to-flip nodes, MATH LLR color, and DEBUG heatmap.",
        "alt": "HQC Quasi-Cyclic Syndrome Decoding 3D Tanner ring preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "GF(2) syndrome decoding of quasi-cyclic codes"
    },
    {
        "index": "12",
        "slug": "fri-polynomial-folding",
        "title": "ZK-STARK / FRI Polynomial Folding",
        "seo_title": "ZK-STARK / FRI Polynomial Folding | WebGL2 Cascade",
        "desc": "Live WebGL2 FRI folding on complex roots of unity, with antipodal butterflies, challenge alpha, query-pair beams, and an apex check. Geometric demo only.",
        "alt": "FRI Polynomial Folding 3D spectral cascade preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "FRI polynomial folding and degree halving"
    },
    {
        "index": "13",
        "slug": "genus2-richelot-humbert",
        "title": "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
        "seo_title": "Genus-2 Richelot Isogenies and Humbert Slice | WebGL2",
        "desc": "Live WebGL2 graph of superspecial genus-2 Richelot (2,2)-isogenies, with a schematic Humbert H_1 membrane, gold splitting bridges, and Dirac walks.",
        "alt": "Genus-2 Richelot Humbert slice 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Genus-2 Richelot isogenies and Humbert splitting"
    },
    {
        "index": "14",
        "slug": "multivariate-quadric-trapdoor",
        "title": "Multivariate Quadratic Trapdoor (UOV / MAYO)",
        "seo_title": "Toy UOV-style Multivariate Quadric Trapdoor | WebGL2 Demo",
        "desc": "3D affine slice of a toy UOV-style quadric system with a hidden Oil subspace and a secret twist T. Gold Oil plane and Vinegar fibers; not MAYO signing.",
        "alt": "Toy UOV-style multivariate quadric trapdoor 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Toy UOV-style Oil-subspace restriction"
    },
    {
        "index": "15",
        "slug": "slh-dsa-hypertree",
        "title": "SLH-DSA / SPHINCS+ Hypertree",
        "seo_title": "SLH-DSA / SPHINCS+ Hypertree (FIPS 205) | WebGL2 Demo",
        "desc": "Live WebGL2 3D raymarch of a toy NIST FIPS 205 stateless hash-based signature hypertree with Merkle/XMSS branching, WOTS+ chains, and FORS reuse leakage.",
        "alt": "SLH-DSA SPHINCS+ hypertree 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Merkle authentication paths and stateless hash-based signatures"
    },
    {
        "index": "16",
        "slug": "falcon-fndsa-lattice",
        "title": "Falcon / FN-DSA Lattice Trapdoor",
        "seo_title": "Falcon / FN-DSA Trapdoor (FIPS 206 in dev) | WebGL2 Demo",
        "desc": "Live WebGL2 3D raymarch of a toy Falcon / FN-DSA (FIPS 206 in development; NIST IR 8413) lattice with schematic rings and a separate 2D basis readout.",
        "alt": "Falcon FN-DSA NTRU lattice trapdoor 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Lattice bases, determinant and orthogonality defect"
    },
    {
        "index": "17",
        "slug": "fhe-noise-budget-cliff",
        "title": "FHE Noise-Budget Cliff",
        "seo_title": "FHE Noise-Budget Cliff (BFV-style toy model) | Interactive WebGL2",
        "desc": "Live WebGL2 3D raymarch of a BFV-style teaching model showing how depth changes noise, the Q/(2t) limit and the effect of an earlier refresh.",
        "alt": "FHE BFV-style toy noise-budget cliff 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Multiplicative depth, modeled noise growth and a toy decoding limit"
    },
    {
        "index": "18",
        "slug": "tropical-padic-tree",
        "title": "Tropical Polytope and p-adic Tree",
        "seo_title": "Tropical Polytope and p-adic Bruhat-Tits Tree | WebGL2",
        "desc": "Live WebGL2 3D raymarch pairing tropical max-plus ridges with a folded canopy inspired by a p-adic Bruhat-Tits tree. Vary the prime and depth in real time.",
        "alt": "Tropical polytope and p-adic Bruhat-Tits tree 3D preview in a green terminal frame",
        "level": "Graduate",
        "teaches": "Tropical max-plus ridges, p-adic distance and ultrametric trees"
    }
]

INDEX_TITLE = "WebGL2 Fractals, Research, and Failure Atlas | fractals.desync.us"
INDEX_DESC = (
    "Interactive WebGL2 fractals and reproducible research experiments, with the Mathematical Failure Atlas, Lean 4 formal proofs, and guided PQC investigations."
)
INDEX_ALT = "fractals.desync.us index showing %d interactive fractals in a green terminal frame"

SHELL = """<!DOCTYPE html>
<html lang="en" data-theme="terminal" data-default-theme="terminal">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#000000">
<meta name="description" content="@@DESC@@">
<title>@@TITLE@@</title>
<link rel="canonical" href="@@URL@@">
<meta property="og:type" content="website">
<meta property="og:site_name" content="fractals.desync.us">
<meta property="og:title" content="@@TITLE@@">
<meta property="og:description" content="@@DESC@@">
<meta property="og:url" content="@@URL@@">
<meta property="og:image" content="@@IMG@@">
<meta property="og:image:secure_url" content="@@IMG@@">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="@@ALT@@">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="@@TITLE@@">
<meta name="twitter:description" content="@@DESC@@">
<meta name="twitter:image" content="@@IMG@@">
<meta name="twitter:image:alt" content="@@ALT@@">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">
<link rel="stylesheet" href="/styles.css?v=@@V@@">
@@CSS@@<link rel="stylesheet" href="/fractals/viewer-shared.css?v=@@V@@">
<script type="application/ld+json">
@@LD@@
</script>
<link rel="stylesheet" href="/silo-nav.css?v=@@V@@">
<link rel="stylesheet" href="/hub-console.css?v=@@V@@">
</head>
<body class="silo-index">
<a class="skip-link" href="#index">Skip to main content</a>
<div class="vignette" aria-hidden="true"></div>

<header class="topbar silo-topbar" id="topbar">
  <div class="silo-bar">
  <a class="topbar-home" href="https://desync.us" title="Back to desync.us">desync.us</a>
    <nav class="silo-nav" aria-label="Primary">
      <a href="/" aria-current="page">Explore</a>
      <a href="/findings">Research</a>
      <a href="/teach">Learn</a>
      <a href="/verify">Verify</a>
    </nav>
    <div class="topbar-right">
      <span class="topbar-count" id="topbarCount"></span>
    <div class="theme-toggle index-theme-toggle" role="group" aria-label="Document theme">
      <button type="button" data-theme-set="terminal" aria-pressed="true">Terminal</button>
      <button type="button" data-theme-set="slate" aria-pressed="false">Slate</button>
      <button type="button" data-theme-set="paper" aria-pressed="false">Paper</button>
    </div>
    </div>
  </div>
</header>

<main class="index" id="index" aria-label="Fractal directory">
  <section class="terminal" aria-labelledby="dirTitle">
    <div class="terminal-header"><h1 class="terminal-title" id="dirTitle">fractals.desync.us - Interactive Computational Mathematics Laboratory</h1></div>
    <div class="terminal-content">
      <nav class="dir-start-here dir-new-row" aria-label="Gallery and entries 15 to 18">
        <a href="#dirGroups">Jump to gallery</a>
        <span class="dir-start-label">Entries 15-18:</span>
        <a href="/slh-dsa-hypertree">15 SLH-DSA Hypertree</a>
        <a href="/falcon-fndsa-lattice">16 Falcon / FN-DSA</a>
        <a href="/fhe-noise-budget-cliff">17 FHE Noise Cliff</a>
        <a href="/tropical-padic-tree">18 Tropical &amp; p-adic</a>
      </nav>
      <div class="dir-intro">
        <p class="dir-line"><span class="prompt">&gt;</span> @@N@@ interactive WebGL2 instruments spanning geometry, dynamics, and post-quantum math.</p>
        <nav class="dir-start-here" aria-label="Start here">
          <span class="dir-start-label">Start Here:</span>
          <a href="/learn/pqc#demo">PQC &amp; Security</a>
          <a href="/learn/investigate/entry-04/">Flagship Proof (Entry 04)</a>
          <a href="/verify">Verify &amp; Proofs</a>
        </nav>
        <p class="dir-meta" id="dirMeta"></p>
        <div class="dir-toolbar">
          <div class="dir-filters" id="dirFilters" role="tablist" aria-label="Directory tracks">
            <button type="button" class="dir-pill" role="tab" id="trackAll" data-track="all" aria-selected="true" aria-controls="dirGroups">All (@@N@@)</button>
            <button type="button" class="dir-pill" role="tab" id="trackGeometry" data-track="geometry" aria-selected="false" aria-controls="dirGroups" tabindex="-1">Geometry &amp; Dynamics (@@GEO@@)</button>
            <button type="button" class="dir-pill" role="tab" id="trackPqzk" data-track="pqzk" aria-selected="false" aria-controls="dirGroups" tabindex="-1">Post-Quantum &amp; ZK (@@PQ@@)</button>
          </div>
          <div class="dir-views" id="dirViews" role="group" aria-label="Directory view">
            <span class="dir-view-bracket" aria-hidden="true">[</span>
            <button type="button" class="dir-view" id="viewGrid" data-view="grid" aria-pressed="true">Grid</button>
            <span class="dir-view-sep" aria-hidden="true">|</span>
            <button type="button" class="dir-view" id="viewLineage" data-view="lineage" aria-pressed="false">Lineage</button>
            <span class="dir-view-bracket" aria-hidden="true">]</span>
          </div>
          <div class="dir-tools">
            <button type="button" id="citeBtn">[ cite ]</button>
          </div>
        </div>
        <p class="dir-flagship"><a href="/findings">Flagship: Mathematical Failure Atlas -&gt;</a></p>
      </div>
      <div class="dir-groups" id="dirGroups"></div>
      <div class="dir-lineage" id="dirLineage" hidden>
        <p class="lineage-swipe" id="lineageSwipe">Swipe sideways to pan map</p>
        <div class="lineage-scroll" id="lineageScroll"></div>
        <div class="lineage-legend" id="lineageLegend">Hover or focus a node to read why connected entries relate.</div>
      </div>
        <details class="dir-progress-toggle">
          <summary>[ directory notes ]</summary>
        <div class="dir-progress">
          <p>The directory climbs cleanly in dimension and math from 01 through @@LAST@@, then groups into two tracks: Geometry &amp; Dynamics, and Post-Quantum &amp; ZK.</p>
          <p>01-02 stay on the 2D complex plane: twin Julia spiral compositions, then iterated complex maps with branch cuts and domain warps.</p>
          <p>03-04 step into 3D Euclidean folding (Mandelbox), then 4D hypercomplex quaternion slices.</p>
          <p>05-06 move from conformal 3D sphere inversions (Apollonian) into non-Euclidean hyperbolic H3 reflections (Picard modular honeycomb).</p>
          <p>07-09 leave classic fractals for post-quantum and dynamical systems: LWE lattices with Fourier duality (07) paired with supersingular 2-isogeny Ramanujan expanders (09), plus continuous chaotic phase-space flows (Delay-Differential Silk Attractor, 08).</p>
          <p>10 returns to an algebraic cubic: the Fricke-Vogt invariant surface of the KKT Fibonacci trace map, with Cayley pinch topology and quasicrystal Cantor-set bands.</p>
          <p>11 opens a coding-theory instrument: a real GF(2) quasi-cyclic HQC-style syndrome decoder on a 3D Tanner ring, with min-sum belief propagation and bit-flipping across the clean-rhythm vs structured-noise phase boundary.</p>
          <p>12 climbs a ZK-STARK instrument: exact FRI polynomial folding of a complex roots-of-unity Reed-Solomon codeword, with antipodal butterflies collapsing an honest low-degree oracle to a constant apex and a single-leaf evaluation corruption splintering that deterministic apex check.</p>
          <p>13 opens a genus-2 isogeny instrument: the superspecial Richelot (2,2)-isogeny graph over F_p^2, with Jacobian arches piercing a schematic translucent Humbert H_1 membrane and gold splitting bridges that drop walk mass onto elliptic products E_1 x E_2.</p>
          <p>14 opens a multivariate quadratic trapdoor: a real-valued R^3 / R^4 toy UOV-style quadric slice, with tangled intersecting quadric sheets, a secret twist T, and a gold isotropic Oil plane whose Oil-Oil block vanishes. The oil solve is a square UOV-style solve, and a schematic whip is not MAYO signing. Distinct from production finite-field F_q signing.</p>
          <p>15 steps into hash-based signatures: a stateless SLH-DSA hypertree of Merkle trees with WOTS+ chains and FORS reuse leakage.</p>
          <p>16 shows the Falcon / FN-DSA NTRU lattice trapdoor, contrasting a short private basis with a skewed public basis (FIPS 206 in development).</p>
          <p>17 tracks an FHE noise budget as multiplication depth grows toward the decoding limit Q/(2t), with a bootstrap refresh.</p>
          <p>18 pairs max-plus tropical ridges with a schematic folded canopy inspired by the p-adic Bruhat-Tits tree.</p>
        </div>
        </details>
      <p class="dir-foot" id="dirFoot"><span class="keys">up / down</span> or <span class="keys">j k</span> to move / <span class="keys">Enter</span> to open / @@N@@ live WebGL2 pieces | ART / MATH / DEBUG modes | zero tracking</p>
      <p class="dir-foot"><a href="/learn/pqc">PQC Academy</a></p>
      <p class="dir-foot" id="dirPrivacy">Privacy: 100% client-side execution with zero tracking or accounts reduces privacy friction for classroom and lecture use. This local execution does not automatically waive every university's institutional review.</p>
    </div>
  </section>
</main>

<div class="stage" id="stage" hidden></div>
<div class="flip" id="flip" aria-hidden="true" hidden><img alt="" draggable="false"></div>

<noscript><p class="noscript">This directory needs JavaScript and WebGL2 to render the fractals.</p></noscript>
<script type="module" src="/app.js?v=@@V@@"></script>
</body>
</html>

"""


def read_registry():
    src = ("import { fractals } from './site/fractals/registry.js';"
           "console.log(JSON.stringify(fractals.map(f => ({ index: f.index, slug: f.slug, track: f.track, title: f.title }))));")
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", src], cwd=ROOT, text=True))


def read_asset_version():
    with open(os.path.join(SITE, "fractals", "engine.js"), encoding="ascii") as f:
        m = re.search(r'export const ASSET_V = "(\d+)"', f.read())
    if not m:
        raise SystemExit("engine.js ASSET_V missing")
    return m.group(1)


def css_block(registry, version):
    return "".join('<link rel="stylesheet" href="/fractals/%s/viewer.css?v=%s">\n' % (r["slug"], version)
                   for r in registry)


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


def page(shell, title, desc, canonical, og_image, alt, ld):
    vals = {"TITLE": title, "DESC": desc, "URL": canonical, "IMG": og_image, "ALT": alt, "LD": ld}
    return re.sub(r"@@([A-Z]+)@@", lambda m: vals[m.group(1)], shell)


def write(path, text):
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(text)
    print(path)


def build_all():
    registry = read_registry()
    version = read_asset_version()
    by_slug = {e["slug"]: e for e in ENTRIES}
    missing = [r["slug"] for r in registry if r["slug"] not in by_slug]
    extra = [s for s in by_slug if s not in {r["slug"] for r in registry}]
    if missing or extra:
        raise SystemExit("make_meta.py ENTRIES out of sync with registry: missing %s extra %s" % (missing, extra))
    n = len(registry)
    common = {
        "V": version,
        "N": str(n),
        "LAST": registry[-1]["index"],
        "GEO": str(sum(1 for r in registry if r["track"] == "geometry")),
        "PQ": str(sum(1 for r in registry if r["track"] == "pqzk")),
    }
    shell = re.sub(r"@@(%s)@@" % "|".join(common), lambda m: common[m.group(1)], SHELL)
    shell = shell.replace("@@CSS@@", css_block(registry, version))
    pages = [(os.path.join(SITE, "index.html"), page(
        shell, INDEX_TITLE, INDEX_DESC, "https://fractals.desync.us/",
        "https://fractals.desync.us/og/index.png", INDEX_ALT % n,
        learning_resource("fractals.desync.us", "https://fractals.desync.us/",
                          "Undergraduate and graduate",
                          "Interactive mathematical instruments spanning geometry, dynamics, and post-quantum cryptography",
                          "Interactive directory"),
    ))]
    for r in registry:
        e = by_slug[r["slug"]]
        if e["title"] != r["title"]:
            raise SystemExit("LearningResource name differs from registry for " + r["slug"])
        url = "https://fractals.desync.us/" + e["slug"]
        pages.append((os.path.join(SITE, e["slug"] + ".html"), page(
            shell, e["seo_title"], e["desc"], url,
            "https://fractals.desync.us/og/" + e["slug"] + ".png", e["alt"],
            learning_resource(e["title"], url, e["level"], e["teaches"], "Interactive simulation"),
        )))
    return pages


def main():
    parser = argparse.ArgumentParser(description="Regenerate fractals.desync.us HTML shells")
    parser.add_argument("--check", action="store_true", help="exit non-zero if any shell would change")
    args = parser.parse_args()
    pages = build_all()
    if args.check:
        drift = []
        for path, text in pages:
            try:
                with open(path, encoding="ascii", newline="") as f:
                    same = f.read() == text
            except FileNotFoundError:
                same = False
            if not same:
                drift.append(os.path.relpath(path, ROOT))
        if drift:
            raise SystemExit("FAIL make_meta drift: " + ", ".join(drift))
        print("PASS make_meta --check: %d shells up to date" % len(pages))
        return
    for path, text in pages:
        write(path, text)


if __name__ == "__main__":
    main()
