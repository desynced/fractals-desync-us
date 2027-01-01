/* Fractal registry - the single place to list fractals in the directory.
 * To add a fractal, append an entry here (see /ADDING-FRACTALS.md).
 * `load` lazily imports the fractal's viewer module so the index stays instant.
 * `track` is "geometry" (Geometry & Dynamics) or "pqzk" (Post-Quantum & ZK).
 */
export const TRACKS = [
  { id: "geometry", label: "Geometry & Dynamics" },
  { id: "pqzk", label: "Post-Quantum & ZK" },
];

/* Index lineage map: node layout and mathematical threads for every entry.
 * Coordinates are SVG user units. Node size is LINEAGE_NODE.
 */
export const LINEAGE_NODE = { w: 200, h: 50 };
export const LINEAGE_VIEW = { w: 1000, h: 646 };
export const LINEAGE_BANDS = [
  { id: "spine", label: "Modular and Isogeny Spine", x: 28, y: 28 },
  { id: "escape", label: "Escape-Time / Folding Geometry", x: 28, y: 214 },
  { id: "dyn", label: "Dynamical Systems and Algebraic Surfaces", x: 28, y: 314 },
  { id: "pq", label: "Coding, Lattices, Trapdoors and Proofs", x: 28, y: 454 },
];
export const LINEAGE_NODES = {
  "01": { x: 28, y: 48, short: "Twin-Spiral Kleinian" },
  "05": { x: 28, y: 118, short: "Apollonian Tunnel" },
  "06": { x: 276, y: 48, short: "Picard H3 Modular" },
  "09": { x: 524, y: 48, short: "Isogeny Expander" },
  "13": { x: 772, y: 48, short: "Genus-2 Richelot" },
  "03": { x: 28, y: 234, short: "Mandelbox Cathedral" },
  "04": { x: 276, y: 234, short: "4D Quaternion Julia" },
  "02": { x: 28, y: 334, short: "Henon-Atanh Bifolium" },
  "08": { x: 276, y: 334, short: "Delay-Diff Silk" },
  "10": { x: 524, y: 334, short: "Fricke-Vogt Cavity" },
  "07": { x: 28, y: 474, short: "LWE Lattice Horizon" },
  "11": { x: 276, y: 474, short: "HQC Syndrome Decode" },
  "12": { x: 524, y: 474, short: "ZK STARK FRI Fold" },
  "14": { x: 772, y: 474, short: "UOV / MAYO Quadric" },
  "16": { x: 28, y: 564, short: "Falcon Lattice" },
  "17": { x: 276, y: 564, short: "FHE Noise Cliff" },
  "15": { x: 524, y: 564, short: "SLH-DSA Hypertree" },
  "18": { x: 772, y: 564, short: "Tropical / p-adic" },
};
export const LINEAGE_EDGES = [
  { a: "01", b: "06", route: "h", why: "Kleinian Mobius limit sets continue into Picard modular H3 reflections." },
  { a: "06", b: "09", route: "h", why: "Modular j-invariants and Phi_2 feed the supersingular isogeny graph." },
  { a: "09", b: "13", route: "h", why: "Genus-1 supersingular isogenies lift to genus-2 Richelot (2,2)-isogenies." },
  { a: "01", b: "05", route: "v", why: "Mobius maps and sphere inversions share Apollonian limit-set geometry." },
  { a: "03", b: "04", route: "h", why: "Escape-time folding steps from 3D Mandelbox folds to 4D quaternion Julia slices." },
  { a: "02", b: "08", route: "h", why: "Iterated complex maps continue into delay embeddings of chaotic flows." },
  { a: "08", b: "10", route: "h", why: "Lyapunov stretch on chaotic filaments meets the KKT Fibonacci trace map." },
  { a: "01", b: "10", route: "bridge-01-10", why: "Kleinian character varieties and traces land on the Fricke-Vogt cubic." },
  { a: "07", b: "11", route: "h", why: "Lattice decoding and quasi-cyclic syndrome decoding are sister PQ families." },
  { a: "11", b: "12", route: "h", why: "Coding-theory syndromes continue into Reed-Solomon FRI polynomial folding." },
  { a: "12", b: "14", route: "h", why: "Algebraic proof folding sits beside multivariate quadric trapdoors." },
  { a: "09", b: "07", route: "bridge-09-07", why: "Isogeny expanders and LWE lattices are the two core PQ hardness families." },
  { a: "13", b: "14", route: "v", why: "Genus-2 isogeny walks and UOV / MAYO quadrics are algebraic PQ trapdoors." },
];
// Additional threads drawn on the index map. LINEAGE_EDGES stays unchanged for
// the frozen research relationship registry.
export const LINEAGE_MAP_EXTRA_EDGES = [
  { a: "07", b: "16", route: "v", why: "LWE lattices and Falcon's NTRU trapdoor basis are both lattice constructions." },
  { a: "16", b: "17", route: "h", why: "Both rest on structured lattices: an NTRU trapdoor basis and a BFV/CKKS noise budget." },
  { a: "12", b: "15", route: "v", why: "Hash-based commitments in the FRI family of proofs sit beside the hash-based SLH-DSA hypertree." },
  { a: "14", b: "18", route: "v", why: "Quadric algebraic surfaces meet the piecewise-linear surfaces of tropical geometry." },
];

export const fractals = [
  {
    id: "twin-spiral-kleinian-column",
    index: "01",
    track: "geometry",
    slug: "twin-spiral-kleinian-column",
    title: "Twin-Spiral Kleinian Column",
    subtitle: "Stacked-disc column wrapped by twin Julia seahorse spirals",
    year: 2026,
    author: "Joseph Ball",
    family: "Julia / procedural column",
    tags: ["webgl2", "julia spiral", "stipple", "interactive"],
    summary:
      "A live WebGL2 stacked-disc column wrapped by a giant Julia spiral above and a twin spiral below, " +
      "with a filigree micro-spiral border and a hyperbolic orbit stipple. Analytic fwidth Nyquist attenuation " +
      "keeps the stipple stable in motion. Pan, zoom, tune the Julia seed, iterations, stipple and animation, " +
      "and recolor it with palette stops, presets and palette cycling. The stipple is Kleinian-inspired procedural hyperbolic geometry " +
      "paired with genuine quadratic Julia iteration, not Mobius group orbit iteration. MATH false-colors Julia iteration count; " +
      "DEBUG / D shows the iteration heatmap.",
    thumbnail: "/fractals/twin-spiral-kleinian-column/thumb.webp",
    thumbnailFallback: "/fractals/twin-spiral-kleinian-column/thumb.png",
    load: () => import("./twin-spiral-kleinian-column/index.js?v=80"),
  },
  {
    id: "henon-atanh-bifolium-totem",
    index: "02",
    track: "geometry",
    slug: "henon-atanh-bifolium-totem",
    title: "Henon-Atanh Bifolium Totem",
    subtitle: "Complex iteration z <- gain * atanh(beta z) - z^2 + c under a Henon domain warp, with bifolium trap, Lyapunov stretch, and atanh branch cuts",
    year: 2026,
    author: "Joseph Ball",
    family: "Henon / Atanh / Orbit trap",
    tags: ["webgl2", "henon", "atanh", "bifolium trap", "interactive"],
    summary:
      "A genuine continuous fractal across the whole plane: complex atanh orbits with a quadratic term, " +
      "iterating z = gain*atanh(beta*z) - z^2 + c, folded by a smooth Henon domain warp and lit by a polar bifolium orbit trap. " +
      "Pan and zoom, morph the seed, bend the plane with the Henon warp, set the atanh gain and trap strength, " +
      "switch a finite-time Lyapunov stretch exterior from the atanh Jacobian, toggle vertical markers at the atanh(beta*z) branch-cut abscissae +/- 1/beta, " +
      "switch None / Mirror / Quad symmetry (unmirrored full plane by default), and recolor it live with 5 palettes.",
    thumbnail: "/fractals/henon-atanh-bifolium-totem/thumb.webp",
    thumbnailFallback: "/fractals/henon-atanh-bifolium-totem/thumb.png",
    load: () => import("./henon-atanh-bifolium-totem/index.js?v=80"),
  },
  {
    id: "mandelbox-cathedral",
    index: "03",
    track: "geometry",
    slug: "mandelbox-cathedral",
    title: "3D Mandelbox Cathedral",
    subtitle: "Real-time raymarched 3D AmazingBox architecture with volumetric light shafts, soft shadows, live fold twisting, and a matte-obsidian material preset",
    year: 2026,
    author: "Joseph Ball",
    family: "3D Raymarching / Mandelbox",
    tags: ["webgl2", "3d", "mandelbox", "volumetric", "interactive"],
    summary:
      "Infinite folded metallic cathedral geometry raymarched live in WebGL2 with ambient occlusion, " +
      "soft penumbra shadows, Fresnel reflections, and volumetric light shafts. The camera slowly auto-orbits while playing. Orbit or glide through the nave " +
      "and bend the entire cavern in real time with fold scale, fold twist, and min radius controls, across 5 palettes. " +
      "A matte-obsidian / restrained-gold material and an interior nave camera keep the recursive geometry readable, " +
      "and raymarch steps clamp when Fold Twist is non-zero. That clamp mitigates numerical overshoot and does not automatically establish a globally conservative distance estimator.",
    thumbnail: "/fractals/mandelbox-cathedral/thumb.webp",
    thumbnailFallback: "/fractals/mandelbox-cathedral/thumb.png",
    load: () => import("./mandelbox-cathedral/index.js?v=80"),
  },
  {
    id: "quaternion-julia-4d",
    index: "04",
    track: "geometry",
    slug: "quaternion-julia-4d",
    title: "4D Quaternion Julia Sculpture",
    subtitle: "Real-time 3D hyperplane slice of a 4D quaternion Julia set with XW/YW/ZW rotations, liquid chrome, and optional Beer-Lambert absorption",
    year: 2026,
    author: "Joseph Ball",
    family: "4D Raymarching / Quaternion Julia",
    tags: ["webgl2", "4d", "quaternion", "subsurface", "interactive"],
    summary:
      "A smooth 3D hyperplane slice, one way to visualize a four-dimensional quaternion Julia fractal, with a derivative-based distance estimate, " +
      "studio HDR chrome reflections, and luminous subsurface scattering. Scrub the 4D seed phase, the W-slice, " +
      "XW / YW / ZW Givens hyperplane rotations, spatial twist, glass glow, and Beer-Lambert interior thickness " +
      "to melt and reform the floating sculpture, across 5 palettes.",
    thumbnail: "/fractals/quaternion-julia-4d/thumb.webp",
    thumbnailFallback: "/fractals/quaternion-julia-4d/thumb.png",
    load: () => import("./quaternion-julia-4d/index.js?v=80"),
  },
  {
    id: "apollonian-crystal-tunnel",
    index: "05",
    track: "geometry",
    slug: "apollonian-crystal-tunnel",
    title: "Apollonian Crystal Tunnel",
    subtitle: "Inside-the-world infinite 3D sphere-inversion fly-through with chromatic RGB glass dispersion, AgX tone mapping, HDR bloom, and progressive DoF refinement",
    year: 2026,
    author: "Joseph Ball",
    family: "3D Raymarching / Apollonian / Optics",
    tags: ["webgl2", "3d", "apollonian", "dispersion", "bloom", "dof"],
    summary:
      "Fly inside an infinite 3D Apollonian sphere-inversion crystal tunnel carved along a curved flight path, " +
      "with one traced reflection plus an environment second bounce, chromatic RGB dispersion, AgX tone mapping, half-res HDR bloom, cone-traced roughness, " +
      "and progressive 32-sample subpixel AA + depth-of-field refinement whenever you pause. " +
      "Switch autopilot or free look, pick view presets, and tune inversion scale, tunnel twist, dispersion, bloom, aperture, focus distance and 5 palettes.",
    thumbnail: "/fractals/apollonian-crystal-tunnel/thumb.webp",
    thumbnailFallback: "/fractals/apollonian-crystal-tunnel/thumb.png",
    load: () => import("./apollonian-crystal-tunnel/index.js?v=80"),
  },
  {
    id: "hyperbolic-modular-honeycomb",
    index: "06",
    track: "geometry",
    slug: "hyperbolic-modular-honeycomb",
    title: "Hyperbolic H3 Modular Honeycomb",
    subtitle: "Raymarched labyrinth in upper half-space H^3, with reflections and inversions inspired by the Picard group PSL(2, Z[i]) and the modular group PSL(2, Z)",
    year: 2026,
    author: "Joseph Ball",
    family: "Hyperbolic H3 / Modular Group",
    tags: ["webgl2", "3d", "hyperbolic", "modular", "picard", "interactive"],
    summary:
      "A live WebGL2 raymarch through upper half-space H^3 (z > 0), folded by Gaussian-integer lattice translations, " +
      "absolute-value reflections, and unit-sphere inversions inspired by the Picard group PSL(2, Z[i]). " +
      "The labyrinth is a 1-skeleton of vertical posts and arch tubes, with Ford-like spheres near the ideal boundary. " +
      "Switch to extruded PSL(2, Z) modular slices, thicken the arches, raise Ford sphere and cusp-height prominence, " +
      "twist the honeycomb, and rescale the view metric. Orbit curated camera presets and recolor the labyrinth with lighting, material, and 5 palettes. " +
      "MATH mode shades fold depth, cusp height, and 1/z metric; DEBUG shows the raymarch step-count heatmap.",
    thumbnail: "/fractals/hyperbolic-modular-honeycomb/thumb.webp",
    thumbnailFallback: "/fractals/hyperbolic-modular-honeycomb/thumb.png",
    load: () => import("./hyperbolic-modular-honeycomb/index.js?v=80"),
  },
  {
    id: "lwe-lattice-horizon",
    index: "07",
    track: "pqzk",
    slug: "lwe-lattice-horizon",
    title: "LWE Lattice Horizon",
    subtitle: "3D lattice projection of y = B*z + e with a modulus-q fold, basis-coordinate rounding vs nearest-site overlay, and a Primal / Dual Fourier crossfade",
    year: 2026,
    author: "Joseph Ball",
    family: "3D Post-Quantum / LWE Lattice",
    tags: ["webgl2", "3d", "post-quantum", "lwe", "lattice", "fourier", "bloom", "interactive"],
    summary:
      "A 3D lattice projection of y = B*z + e (ambient-noise LWE) with a modulus-q fold, inspired by Learning With Errors " +
      "(the lattice math behind NIST post-quantum standards ML-KEM / ML-DSA, which run in hundreds of dimensions in practice). " +
      "Inject hashed error (sigma) to dissolve crystalline periodicity into structured noise, " +
      "change the real basis (det B = 1) from Good to Bad Basis, tune the mirror fold, and crossfade continuously " +
      "between Primal lattice space and Dual / Fourier space. Raymarch steps use the Frobenius bound ||B||_2 <= ||B||_F. " +
      "Basis-coordinate rounding is not exact Euclidean CVP on a skewed basis. The live shear has real det(B) = 1, " +
      "distinct from an integer unimodular basis change and from finite-field LWE over Z_q.",
    thumbnail: "/fractals/lwe-lattice-horizon/thumb.webp",
    thumbnailFallback: "/fractals/lwe-lattice-horizon/thumb.png",
    load: () => import("./lwe-lattice-horizon/index.js?v=80"),
  },
  {
    id: "delay-differential-silk-attractor",
    index: "08",
    track: "geometry",
    slug: "delay-differential-silk-attractor",
    title: "Delay-Differential Silk Attractor",
    subtitle: "CPU-integrated Mackey-Glass and sine-delay delay-coordinate plots, Ikeda ribbons, and Chua filaments, GPU point-splatted with HDR log-density tone mapping",
    year: 2026,
    author: "Joseph Ball",
    family: "Chaotic Flow / Delay Embedding",
    tags: ["webgl2", "gpu splat", "dde", "takens", "hdr", "interactive"],
    summary:
      "A live WebGL2 point-splat of delay-differential and chaotic phase-space attractors. Trajectory integration runs on the CPU; the GPU renders the history buffer. " +
      "Each DDE step holds an interpolated history sample fixed across RK stages. " +
      "Mackey-Glass and sine-delay orbits use delay coordinates (x(t), x(t-tau), x(t-2*tau)), a visualization distinct from the formal hypotheses of Takens' embedding theorem; " +
      "Ikeda uses (x, y, x(t-tau)); Double-Scroll Filaments traces the 3D Chua flow. Progressive additive HDR accumulation and log-density AgX tone mapping " +
      "keep luminous filaments readable. Tune the mode-specific control u, nonlinearity, damping, " +
      "splat size, exposure, camera orbit, zoom, speed, and 5 palettes. Color channels use lag displacement and strand phase, " +
      "with three-point curvature on Mackey-Glass and sine-delay or a lag-based proxy on Ikeda and Chua. MATH shows these channels " +
      "after accumulation; DEBUG / D shows the splat density heatmap.",
    thumbnail: "/fractals/delay-differential-silk-attractor/thumb.webp",
    thumbnailFallback: "/fractals/delay-differential-silk-attractor/thumb.png",
    load: () => import("./delay-differential-silk-attractor/index.js?v=80"),
  },
  {
    id: "supersingular-isogeny-expander",
    index: "09",
    track: "pqzk",
    slug: "supersingular-isogeny-expander",
    title: "Supersingular Isogeny Expander",
    subtitle: "Real supersingular 2-isogeny graph G_2(F_p^2) as a 3D Ramanujan constellation with Dirac random-walk diffusion",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / Isogeny Expander",
    tags: ["webgl2", "3d", "post-quantum", "isogeny", "ramanujan", "interactive"],
    summary:
      "A live WebGL2 constellation of the real supersingular 2-isogeny graph G_2(F_p^2) for primes p = 11 (mod 12). " +
      "Vertices are supersingular j-invariants; each node has three Phi_2 neighbors with multiplicity. " +
      "The F_p-rational spine sits on the symmetry axis and Frobenius conjugate pairs mirror across it. " +
      "Click a node to drop a Dirac impulse and watch the lazy random walk mix, with live step t, TV(t), |V|, p, and log2(p). " +
      "The walk mixes to the automorphism-weighted stationary law pi(j) proportional to 1/|Aut(E_j)|. " +
      "MATH mode colors signed log-deviation from that stationary law; DEBUG / D shows wavefront flux and multiplicity.",
    thumbnail: "/fractals/supersingular-isogeny-expander/thumb.webp",
    thumbnailFallback: "/fractals/supersingular-isogeny-expander/thumb.png",
    load: () => import("./supersingular-isogeny-expander/index.js?v=80"),
  },
  {
    id: "fricke-vogt-quasicrystal-cavity",
    index: "10",
    track: "geometry",
    slug: "fricke-vogt-quasicrystal-cavity",
    title: "Fricke-Vogt / KKT Quasicrystal Cavity",
    subtitle: "Raymarched Fricke-Vogt cubic I = C with Fibonacci trace-map escape bands, local Lyapunov stretch, and Cayley pinch topology",
    year: 2026,
    author: "Joseph Ball",
    family: "Algebraic Surface / KKT Trace Map",
    tags: ["webgl2", "3d", "fricke-vogt", "kkt", "quasicrystal", "interactive"],
    summary:
      "A live WebGL2 raymarch of the Fricke-Vogt invariant cubic I(x,y,z) = x^2 + y^2 + z^2 - 2xyz - 1 = C, " +
      "clipped by a bounding sphere. Scrubbing C opens the closed central pillow (C < 0), pinches it at the four Cayley cones (C = 0), " +
      "and flares four hyperbolic horns (C > 0). Each surface hit iterates the KKT Fibonacci trace map and paints smooth escape-rate bands (using a trap color for traces that survive the iteration budget) plus a finite-step directional stretch proxy. " +
      "Toggle Cayley cone markers to draw gold ray-space reticles at the four tetrahedral pinch points, breathe C, orbit the cavity, and switch ART ceramic glass, MATH Lyapunov coloring, and a DEBUG map of step count and small-gradient highlights.",
    thumbnail: "/fractals/fricke-vogt-quasicrystal-cavity/thumb.webp",
    thumbnailFallback: "/fractals/fricke-vogt-quasicrystal-cavity/thumb.png",
    load: () => import("./fricke-vogt-quasicrystal-cavity/index.js?v=80"),
  },
  {
    id: "hqc-syndrome-decoding",
    index: "11",
    track: "pqzk",
    slug: "hqc-syndrome-decoding",
    title: "HQC / Quasi-Cyclic Syndrome Decoding",
    subtitle: "Real GF(2) quasi-cyclic Tanner ring with min-sum BP and bit-flip syndrome decoding",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / QC Syndrome Decoding",
    tags: ["webgl2", "3d", "post-quantum", "hqc", "ldpc", "interactive"],
    summary:
      "A live WebGL2 instrument for a real rate-1/2 quasi-cyclic code over F_2[X]/(X^n - 1) with H = [rot(h) | I_n]. " +
      "Systematic, check, and parity nodes sit on three rings; Tanner chords carry min-sum messages while a central error ball tracks |s_res| / n. " +
      "Switch Min-Sum BP and Gallager bit-flipping, scrub error weight t, click a variable node to flip it, and watch clean decode lock or stall into syndrome chaos. " +
      "MATH mode paints signed LLRs; DEBUG / D shows the unsatisfied-check heatmap.",
    thumbnail: "/fractals/hqc-syndrome-decoding/thumb.webp",
    thumbnailFallback: "/fractals/hqc-syndrome-decoding/thumb.png",
    load: () => import("./hqc-syndrome-decoding/index.js?v=80"),
  },
  {
    id: "fri-polynomial-folding",
    index: "12",
    track: "pqzk",
    slug: "fri-polynomial-folding",
    title: "ZK-STARK / FRI Polynomial Folding",
    subtitle: "Illustrative visual model of FRI folding of a roots-of-unity Reed-Solomon codeword through a 3D spectral cascade to a numerical constant-check apex",
    year: 2026,
    author: "Joseph Ball",
    family: "ZK-STARK / FRI Folding",
    tags: ["webgl2", "3d", "fri", "stark", "reed-solomon", "interactive"],
    summary:
      "A live WebGL2 instrument for exact FRI polynomial folding on the complex N-th roots of unity, as a geometric demo rather than a production finite-field FRI protocol. " +
      "A degree-<= D Reed-Solomon codeword is evaluated on domain D_0 and folded by the antipodal butterfly " +
      "f_even + alpha * f_odd until the remaining B evaluations are a constant. " +
      "Inject a single-leaf evaluation corruption or a degree-(D+1) cheat and watch the high-frequency residual climb the tower until the apex splinters. " +
      "Layer discrepancy is an oracle-reference teaching diagnostic; a real FRI verifier does not hold the honest polynomial. " +
      "The apex ACCEPT / REJECT lamp is a deterministic standard-deviation check, not Merkle / Fiat-Shamir probabilistic verification. " +
      "Scrub the folding challenge alpha, trace query-pair collinearity beams, and switch ART holographic ribbons, MATH phase-wheel spectra, and a DEBUG discrepancy heatmap.",
    thumbnail: "/fractals/fri-polynomial-folding/thumb.webp",
    thumbnailFallback: "/fractals/fri-polynomial-folding/thumb.png",
    load: () => import("./fri-polynomial-folding/index.js?v=80"),
  },
  {
    id: "genus2-richelot-humbert",
    index: "13",
    track: "pqzk",
    slug: "genus2-richelot-humbert",
    title: "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
    subtitle: "A superspecial Richelot (2,2)-isogeny graph with splitting edges leading to elliptic products on a schematic Humbert surface",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / Genus-2 Richelot",
    tags: ["webgl2", "3d", "post-quantum", "richelot", "humbert", "interactive"],
    summary:
      "A live WebGL2 instrument for the exact superspecial genus-2 Richelot (2,2)-isogeny graph over F_p^2, for primes p = 11, 19, 23, 31. " +
      "Irreducible Jacobian vertices float in arches above and below a translucent Humbert membrane H_1, a schematic 3D embedding of the Humbert locus rather than a literal Euclidean moduli space. " +
      "When the Richelot determinant vanishes, a gold splitting bridge drops onto an elliptic-product node E_1 x E_2 embedded on the membrane. " +
      "Click a vertex to drop a Dirac impulse and watch walk mass cascade down the splitting bridges onto H_1. " +
      "MATH mode colors distance to H_1 and Igusa class; DEBUG / D shows degree and wave-flux.",
    thumbnail: "/fractals/genus2-richelot-humbert/thumb.webp",
    thumbnailFallback: "/fractals/genus2-richelot-humbert/thumb.png",
    load: () => import("./genus2-richelot-humbert/index.js?v=80"),
  },
  {
    id: "multivariate-quadric-trapdoor",
    index: "14",
    track: "pqzk",
    slug: "multivariate-quadric-trapdoor",
    title: "Multivariate Quadratic Trapdoor (UOV / MAYO)",
    subtitle: "3D affine slice of a toy UOV-style quadric system with a hidden Oil subspace and a secret twist T",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / UOV MAYO Trapdoor",
    tags: ["webgl2", "3d", "post-quantum", "uov", "mayo", "quadric", "interactive"],
    summary:
      "A live WebGL2 raymarch of a real-valued R^3 / R^4 slice of a multivariate quadratic public key P_i(x) = 0. " +
      "The secret central map has a vanishing Oil-Oil block, so the Oil subspace is totally isotropic and fixing Vinegar reduces the system to linear equations in Oil. " +
      "A secret twist T hides that flat Oil plane inside tangled intersecting quadric sheets. " +
      "Reveal the Oil intersection, scrub Vinegar, vary the toy mix, and read |M_OO|, |P(T^-1 o)|, schematic Oil width, integer dim(O), and MQ degree / rank. " +
      "MATH mode bypasses AgX and paints Oil vs Vinegar; DEBUG shows the log residual heatmap. This is a geometric slice, not production F_q signing.",
    thumbnail: "/fractals/multivariate-quadric-trapdoor/thumb.webp",
    thumbnailFallback: "/fractals/multivariate-quadric-trapdoor/thumb.png",
    load: () => import("./multivariate-quadric-trapdoor/index.js?v=80"),
  },
  {
    id: "slh-dsa-hypertree",
    index: "15",
    track: "pqzk",
    slug: "slh-dsa-hypertree",
    title: "SLH-DSA / SPHINCS+ Hypertree",
    subtitle: "Toy 3D Merkle/XMSS hypertree with WOTS+ chains and a FORS reuse readout (SLH-DSA, FIPS 205)",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / Hash-Based Signatures",
    tags: ["webgl2", "3d", "post-quantum", "slh-dsa", "fips-205", "merkle", "interactive"],
    summary:
      "A 3D raymarched educational toy visualization of a NIST FIPS 205 (SLH-DSA / SPHINCS+) stateless hash-based signature hypertree. " +
      "Clean multi-layer Merkle/XMSS branching symmetry converges to a public root digest halo while WOTS+ hash chains and FORS few-time leaf subsets inject avalanche diffusion. " +
      "Tune tree depth d, FORS reuse leakage, avalanche contrast, and branch spread. Toy educational values; no real-world cryptanalytic break is claimed.",
    thumbnail: "/fractals/slh-dsa-hypertree/thumb.webp",
    thumbnailFallback: "/fractals/slh-dsa-hypertree/thumb.png",
    load: () => import("./slh-dsa-hypertree/index.js?v=80"),
  },
  {
    id: "falcon-fndsa-lattice",
    index: "16",
    track: "pqzk",
    slug: "falcon-fndsa-lattice",
    title: "Falcon / FN-DSA Lattice Trapdoor",
    subtitle: "Schematic 3D lattice with a separate 2D basis readout (FIPS 206 in development; NIST IR 8413)",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / NTRU Lattice Trapdoor",
    tags: ["webgl2", "3d", "post-quantum", "falcon", "fn-dsa", "fips-206", "ntru", "interactive"],
    summary:
      "A 3D raymarched educational toy visualization of a Falcon / FN-DSA (FIPS 206 in development, selected in NIST IR 8413) lattice trapdoor. The 3D rings illustrate the idea of sampling. " +
      "A separate 2D example shows the determinant identity and how skew changes the orthogonality defect. The viewer does not run a discrete Gaussian sampler. " +
      "Toy educational values; no real-world cryptanalytic break is claimed.",
    thumbnail: "/fractals/falcon-fndsa-lattice/thumb.webp",
    thumbnailFallback: "/fractals/falcon-fndsa-lattice/thumb.png",
    load: () => import("./falcon-fndsa-lattice/index.js?v=80"),
  },
  {
    id: "fhe-noise-budget-cliff",
    index: "17",
    track: "pqzk",
    slug: "fhe-noise-budget-cliff",
    title: "FHE Noise-Budget Cliff",
    subtitle: "BFV-style toy noise budget, decoding limit Q/(2t) and modeled refresh",
    year: 2026,
    author: "Joseph Ball",
    family: "Post-Quantum / Homomorphic Encryption",
    tags: ["webgl2", "3d", "post-quantum", "fhe", "bfv", "ckks", "lattice", "interactive"],
    summary:
      "A 3D raymarched educational toy visualization of noise growth in fully homomorphic encryption. The round trip uses a BFV-style integer model. CKKS uses approximate arithmetic. " +
      "Compare an illustrative noise-budget indicator against the decoding limit Q/(2t) with a separate observed toy modular round-trip check across multiplicative depth L (both use the same limit; CLEAN requires both), or refresh the budget with bootstrapping. " +
      "Toy educational values; no real-world cryptanalytic break is claimed.",
    thumbnail: "/fractals/fhe-noise-budget-cliff/thumb.webp",
    thumbnailFallback: "/fractals/fhe-noise-budget-cliff/thumb.png",
    load: () => import("./fhe-noise-budget-cliff/index.js?v=80"),
  },
  {
    id: "tropical-padic-tree",
    index: "18",
    track: "geometry",
    slug: "tropical-padic-tree",
    title: "Tropical Polytope and p-adic Tree",
    subtitle: "Max-plus tropical polyhedral ridges, related to ReLU network regions, paired with a schematic folded canopy inspired by the (p+1)-regular p-adic Bruhat-Tits tree",
    year: 2026,
    author: "Joseph Ball",
    family: "Tropical Geometry / p-adic Ultrametric",
    tags: ["webgl2", "3d", "tropical", "padic", "bruhat-tits", "relu", "interactive"],
    summary:
      "A 3D raymarched pairing of max-plus ridges and a folded canopy inspired by the p-adic Bruhat-Tits tree. Related geometry occurs in ReLU networks. " +
      "Switch primes p in {2, 3, 5}, deform the tropical bend, tune tree depth, and crossfade between the polyhedral amoeba spine and the ultrametric canopy.",
    thumbnail: "/fractals/tropical-padic-tree/thumb.webp",
    thumbnailFallback: "/fractals/tropical-padic-tree/thumb.png",
    load: () => import("./tropical-padic-tree/index.js?v=80"),
  },
];

export const bySlug = (slug) => fractals.find((f) => f.slug === slug) || null;
