/* Fractal registry - the single place to list fractals in the directory.
 * To add a fractal, append an entry here (see /ADDING-FRACTALS.md).
 * `load` lazily imports the fractal's viewer module so the index stays instant.
 */
export const fractals = [
  {
    id: "twin-spiral-kleinian-column",
    index: "01",
    slug: "twin-spiral-kleinian-column",
    title: "Twin-Spiral Kleinian Column",
    subtitle: "Kleinian limit set with twin Julia seahorse spirals",
    year: 2026,
    author: "Joseph Ball",
    family: "Kleinian / Julia",
    tags: ["webgl2", "kleinian", "julia spiral", "interactive"],
    summary:
      "A live WebGL2 Kleinian limit-set column wrapped by a giant Julia spiral above and a twin spiral below, " +
      "with a filigree micro-spiral border and a hyperbolic orbit stipple. Analytic fwidth Nyquist attenuation " +
      "keeps the stipple stable in motion. Pan, zoom, tune the Julia seed, iterations, stipple and animation, " +
      "and recolor it with palette stops, presets and palette cycling.",
    thumbnail: "/fractals/twin-spiral-kleinian-column/thumb.webp",
    thumbnailFallback: "/fractals/twin-spiral-kleinian-column/thumb.png",
    load: () => import("./twin-spiral-kleinian-column/index.js?v=14"),
  },
  {
    id: "henon-atanh-bifolium-totem",
    index: "02",
    slug: "henon-atanh-bifolium-totem",
    title: "Henon-Atanh Bifolium Totem",
    subtitle: "Continuous full-plane complex atanh + z^2 iteration under a Henon domain warp, with bifolium trap, Lyapunov stretch, and atanh branch cuts",
    year: 2026,
    author: "Joseph Ball",
    family: "Henon / Atanh / Orbit trap",
    tags: ["webgl2", "henon", "atanh", "bifolium trap", "interactive"],
    summary:
      "A genuine continuous fractal across the whole plane: complex atanh orbits with a quadratic term, " +
      "iterating z = gain*atanh(beta*z) - z^2 + c, folded by a smooth Henon domain warp and lit by a polar bifolium orbit trap. " +
      "Pan and zoom, morph the seed, bend the plane with the Henon warp, set the atanh gain and trap strength, " +
      "switch a finite-time Lyapunov / Jacobian stretch exterior, toggle the atanh(beta*z) branch cuts at +/- 1/beta, " +
      "switch Mirror / None / Quad symmetry, and recolor it live with 5 palettes.",
    thumbnail: "/fractals/henon-atanh-bifolium-totem/thumb.webp",
    thumbnailFallback: "/fractals/henon-atanh-bifolium-totem/thumb.png",
    load: () => import("./henon-atanh-bifolium-totem/index.js?v=14"),
  },
  {
    id: "mandelbox-cathedral",
    index: "03",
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
      "and raymarch steps clamp when Fold Twist is non-zero.",
    thumbnail: "/fractals/mandelbox-cathedral/thumb.webp",
    thumbnailFallback: "/fractals/mandelbox-cathedral/thumb.png",
    load: () => import("./mandelbox-cathedral/index.js?v=14"),
  },
  {
    id: "quaternion-julia-4d",
    index: "04",
    slug: "quaternion-julia-4d",
    title: "4D Quaternion Julia Sculpture",
    subtitle: "Real-time 3D cross-section of a 4D quaternion Julia set with XW/YW/ZW hyperplane rotations, liquid chrome, and optional Beer-Lambert absorption",
    year: 2026,
    author: "Joseph Ball",
    family: "4D Raymarching / Quaternion Julia",
    tags: ["webgl2", "4d", "quaternion", "subsurface", "interactive"],
    summary:
      "A smooth 3D slice through a four-dimensional quaternion Julia fractal with analytic derivative distance estimation, " +
      "studio HDR chrome reflections, and luminous subsurface scattering. Scrub the 4D seed phase, the W-slice, " +
      "XW / YW / ZW Givens hyperplane rotations, spatial twist, glass glow, and Beer-Lambert interior thickness " +
      "to melt and reform the floating sculpture, across 5 palettes.",
    thumbnail: "/fractals/quaternion-julia-4d/thumb.webp",
    thumbnailFallback: "/fractals/quaternion-julia-4d/thumb.png",
    load: () => import("./quaternion-julia-4d/index.js?v=14"),
  },
  {
    id: "apollonian-crystal-tunnel",
    index: "05",
    slug: "apollonian-crystal-tunnel",
    title: "Apollonian Crystal Tunnel",
    subtitle: "Inside-the-world infinite 3D sphere-inversion fly-through with chromatic RGB glass dispersion, AgX tone mapping, HDR bloom, and progressive DoF refinement",
    year: 2026,
    author: "Joseph Ball",
    family: "3D Raymarching / Apollonian / Optics",
    tags: ["webgl2", "3d", "apollonian", "dispersion", "bloom", "dof"],
    summary:
      "Fly inside an infinite 3D Apollonian sphere-inversion crystal tunnel carved along a curved flight path, " +
      "with 2-bounce reflections, chromatic RGB dispersion, AgX tone mapping, half-res HDR bloom, cone-traced roughness, " +
      "and progressive 32-sample subpixel AA + depth-of-field refinement whenever you pause. " +
      "Switch autopilot or free look, pick view presets, and tune inversion scale, tunnel twist, dispersion, bloom, aperture, focus distance and 5 palettes.",
    thumbnail: "/fractals/apollonian-crystal-tunnel/thumb.webp",
    thumbnailFallback: "/fractals/apollonian-crystal-tunnel/thumb.png",
    load: () => import("./apollonian-crystal-tunnel/index.js?v=14"),
  },
  {
    id: "hyperbolic-modular-honeycomb",
    index: "06",
    slug: "hyperbolic-modular-honeycomb",
    title: "Hyperbolic H3 Modular Honeycomb",
    subtitle: "Raymarched arithmetic geodesic labyrinth in upper half-space H^3, folded by Picard PSL(2, Z[i]) and PSL(2, Z) modular slices",
    year: 2026,
    author: "Joseph Ball",
    family: "Hyperbolic H3 / Modular Group",
    tags: ["webgl2", "3d", "hyperbolic", "modular", "picard", "interactive"],
    summary:
      "A live WebGL2 raymarch through upper half-space H^3 (z > 0), folded by Gaussian-integer lattice translations, " +
      "unit hemisphere inversion, and fundamental-domain reflections of the Picard group PSL(2, Z[i]). " +
      "The labyrinth is the geodesic 1-skeleton of vertical posts and hemispherical arches, with Ford spheres on the ideal boundary. " +
      "Switch to extruded PSL(2, Z) modular slices, thicken the geodesic arches, raise Ford sphere and horosphere cusp prominence, " +
      "twist the honeycomb, and rescale the hyperbolic metric. Orbit curated camera presets and recolor the labyrinth with lighting, material, and 5 palettes. " +
      "MATH mode shades fold depth, cusp height, and hyperbolic metric; DEBUG shows the raymarch step-count heatmap.",
    thumbnail: "/fractals/hyperbolic-modular-honeycomb/thumb.webp",
    thumbnailFallback: "/fractals/hyperbolic-modular-honeycomb/thumb.png",
    load: () => import("./hyperbolic-modular-honeycomb/index.js?v=14"),
  },
  {
    id: "lwe-lattice-horizon",
    index: "07",
    slug: "lwe-lattice-horizon",
    title: "LWE Lattice Horizon",
    subtitle: "3D projection of Learning With Errors (B*z + e mod q) with spectral-norm Lipschitz bounds, Babai vs shortest-error overlay, and a Primal / Dual Fourier crossfade",
    year: 2026,
    author: "Joseph Ball",
    family: "3D Post-Quantum / LWE Lattice",
    tags: ["webgl2", "3d", "post-quantum", "lwe", "lattice", "fourier", "bloom", "interactive"],
    summary:
      "A 3D projection of Learning With Errors (B*z + e mod q) - the lattice math behind NIST post-quantum standards (ML-KEM / ML-DSA), " +
      "which run in hundreds of dimensions in practice. Inject Gaussian error (sigma) to dissolve crystalline periodicity into structured noise, " +
      "shear the unimodular basis (det B = 1) from Good to Bad Basis, tune the modulus q fold, and crossfade continuously " +
      "between Primal lattice space and Dual / Fourier space. Raymarch steps use the exact largest singular value of B, " +
      "with an optional Babai vs shortest-error overlay and a clean spectral reciprocal mode.",
    thumbnail: "/fractals/lwe-lattice-horizon/thumb.webp",
    thumbnailFallback: "/fractals/lwe-lattice-horizon/thumb.png",
    load: () => import("./lwe-lattice-horizon/index.js?v=14"),
  },
  {
    id: "delay-differential-silk-attractor",
    index: "08",
    slug: "delay-differential-silk-attractor",
    title: "Delay-Differential Silk Attractor",
    subtitle: "GPU point-splatted Takens delay embeddings of Mackey-Glass, Ikeda, and sine-delay flows, plus Chua double-scroll filaments, with HDR log-density tone mapping",
    year: 2026,
    author: "Joseph Ball",
    family: "Chaotic Flow / Delay Embedding",
    tags: ["webgl2", "gpu splat", "dde", "takens", "hdr", "interactive"],
    summary:
      "A live WebGL2 GPU point-splat of continuous delay-differential and chaotic phase-space attractors. " +
      "Mackey-Glass, Ikeda, and sine-delay orbits are embedded with Takens delay coordinates (x(t), x(t-tau), x(t-2*tau)); " +
      "Double-Scroll Filaments traces the 3D Chua flow. Progressive additive HDR accumulation and log-density AgX tone mapping " +
      "keep luminous filaments readable, with velocity and curvature spectral coloring. Tune delay tau, nonlinearity, damping, " +
      "splat size, exposure, orbit, zoom, speed, and 5 palettes. MATH mode false-colors velocity, curvature, and delay phase " +
      "after accumulation; DEBUG / D shows the splat density heatmap.",
    thumbnail: "/fractals/delay-differential-silk-attractor/thumb.webp",
    thumbnailFallback: "/fractals/delay-differential-silk-attractor/thumb.png",
    load: () => import("./delay-differential-silk-attractor/index.js?v=14"),
  },
];

export const bySlug = (slug) => fractals.find((f) => f.slug === slug) || null;
