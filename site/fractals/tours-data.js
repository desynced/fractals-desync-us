/* Static guided-tour data for fractals.desync.us.
 * Steps, captions, Predict -> Manipulate -> Check prompts, and caveats live
 * here as plain data. Zero login, zero backend, zero localStorage.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const TOUR_CAVEATS = {
  "lwe-lattice-horizon":
    "3D geometric lattice intuition is NOT a security estimate for production high-dimensional LWE.",
  "fri-polynomial-folding":
    "This low-degree folding demonstration is NOT the complete STARK proof protocol.",
  "multivariate-quadric-trapdoor":
    "Revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack.",
  "slh-dsa-hypertree":
    "Toy educational visualization; production FIPS 205 uses randomized indexing over vast trees.",
  "falcon-fndsa-lattice":
    "Toy 3D lattice slice; FIPS 206 (FN-DSA, in development; selected in NIST IR 8413) operates in degree 512 or 1024 over NTRU rings.",
  "fhe-noise-budget-cliff":
    "Toy scalar noise-budget model; not a production RLWE/RNS homomorphic encryption library.",
  "tropical-padic-tree":
    "The folded canopy illustrates branching. The node count uses the abstract truncated tree.",
};

export const TOURS = {
  "twin-spiral-kleinian-column": {
    id: "twin-spiral-kleinian-column",
    title: "Twin-Spiral Kleinian Column",
    steps: [
      {
        hash: "v=0",
        caption: "How do the twin Julia seahorse arms wrap the stacked-disc column in the full composition?",
        check: {
          prompt: "Predict: do the seahorse arms stay attached to the column, or float as a separate Julia set?",
          choices: [
            "They wrap the stacked-disc column as one composition",
            "They float as an independent Julia set beside the column",
            "They appear only after zooming past the giant spiral",
          ],
          reveal: "The live composition places the twin Julia arms on the stacked-disc column. They are one picture, not two unrelated fractals.",
        },
      },
      {
        hash: "v=1",
        caption: "What changes in the upper seahorse arm when you zoom from the full column into the giant spiral?",
        check: {
          prompt: "Predict: after the zoom, does the giant spiral keep the same Julia seed, or does the seed jump?",
          choices: [
            "The Julia seed stays put; only the camera window changes",
            "The seed jumps to a new c value",
            "The stipple field is replaced by a Mandelbox fold",
          ],
          reveal: "View preset v=1 changes the camera window. The Julia seed remains the same parameter that painted the full column.",
        },
      },
      {
        hash: "v=2",
        caption: "Where does the twin spiral meet the column base, and which structures survive in the lower valley?",
        check: {
          prompt: "Predict: in the Lower Valley view, does the twin spiral detach from the column base?",
          choices: [
            "No: the same composition remains; the camera frames the lower valley and core",
            "Yes: v=2 replaces the column with an independent Julia set",
            "The lower valley appears only after the Julia seed jumps",
          ],
          reveal: "v=2 is the Lower Valley and Core camera, center (0, -0.195) at zoom 1.85. The twin Julia spirals and stacked-disc column are unchanged; only the framing moves to the column base. The stipple is Kleinian-inspired procedural hyperbolic geometry paired with quadratic Julia iteration, not Mobius orbit iteration.",
        },
      },
      {
        hash: "v=1&z=2.4&st=0",
        mode: 1,
        caption: "In MATH mode, how does Julia iteration count vary across the giant spiral?",
        check: {
          prompt: "Predict: in MATH mode, do bright bands mark high iteration count or a change of palette only?",
          choices: [
            "They mark iteration-count structure of the Julia field",
            "They are only a palette recolor of ART mode",
            "They mark WebGL sample noise",
          ],
          reveal: "MATH mode paints the computed iteration field. Palette cycling is a separate ART control.",
        },
      },
    ],
  },
  "henon-atanh-bifolium-totem": {
    id: "henon-atanh-bifolium-totem",
    title: "Henon-Atanh Bifolium Totem",
    steps: [
      {
        hash: "v=0",
        caption: "Start with Henon Warp at zero. Predict what will move when you raise it.",
        check: {
          prompt: "Which part of the calculation does the warp change?",
          choices: [
            "The input coordinates before the complex iteration",
            "Only the color palette",
            "The sign of the quadratic term",
          ],
          reveal: "At zero the input coordinates pass through unchanged. Raising the warp moves them toward the Henon map before iterating z <- gain * atanh(beta z) - z^2 + c.",
        },
      },
      {
        hash: "v=1",
        caption: "What trap geometry appears when you zoom into the bifolium core around the origin?",
        check: {
          prompt: "Predict: is the bifolium a polar trap overlay, or a second independent iteration?",
          choices: [
            "A polar trap painted on the same atanh orbit with a negative quadratic term",
            "A second unrelated iteration with its own seed",
            "A texture loaded from a PNG",
          ],
          reveal: "The bifolium is a polar trap on the same continuous iteration. Zooming changes the window, not the map.",
        },
      },
      {
        hash: "v=3",
        caption: "Where is finite-time Lyapunov stretch largest once the atanh Jacobian is painted?",
        check: {
          prompt: "Predict: on the Lyapunov Warp preset, what does the shader paint?",
          choices: [
            "Finite-time Lyapunov stretch of the same warped atanh orbit with a negative quadratic term",
            "A second independent Julia set",
            "Only the branch-cut markers, with stretch hidden",
          ],
          reveal: "v=3 is Lyapunov Warp. Hash decode turns viz on and sets Henon warp to 0.58. The shader averages the log of the derivative magnitude along each finite orbit. A positive average indicates local expansion over those steps.",
        },
      },
      {
        hash: "v=2&cu=1",
        mode: 1,
        caption: "The left rosette shows part of the warped plane. Which coordinates do the guides mark?",
        check: {
          prompt: "Predict: where should the atanh branch-cut markers sit?",
          choices: [
            "At the abscissae +/- 1/beta",
            "Only at the origin",
            "On a circle of radius beta",
          ],
          reveal: "At beta = 0.80, the real-axis cuts extend outward from -1.25 and 1.25. The guides mark the x coordinates of those endpoints in the warped plane.",
        },
      },
    ],
  },
  "mandelbox-cathedral": {
    id: "mandelbox-cathedral",
    title: "3D Mandelbox Cathedral",
    steps: [
      {
        hash: "v=0",
        caption: "Which recursive folds read as nave architecture when the metallic Mandelbox is viewed down the cathedral axis?",
        check: {
          prompt: "Predict: looking down the cathedral axis, are the nave walls Mandelbox folds?",
          choices: [
            "Yes: recursive box and sphere folds read as the nave architecture",
            "No: the nave is a loaded CAD mesh",
            "The walls are a 2D Mandelbrot extrusion",
          ],
          reveal: "v=0 is Cathedral Nave. The live image is a raymarch of the Mandelbox distance estimator, with box folds and sphere folds.",
        },
      },
      {
        hash: "v=3&mt=1",
        caption: "How does the matte-obsidian interior nave change which fold walls remain visible?",
        check: {
          prompt: "Predict: does the matte-obsidian preset change the fold map, or only the material?",
          choices: [
            "Only the material and interior camera; the fold map stays Mandelbox",
            "It replaces the Mandelbox with a Julia set",
            "It disables recursive folding",
          ],
          reveal: "mt=1 switches the material to matte-obsidian and uses the interior nave camera. The recursive fold is still the Mandelbox.",
        },
      },
      {
        hash: "v=0&tw=0.85",
        caption: "When fold twist is raised, which cavern walls bend while the raymarch step stays clamped?",
        check: {
          prompt: "Predict: raising fold twist to 0.85 changes which part of the raymarch?",
          choices: [
            "It rotates the fold, bending cavern walls, while the step size stays clamped",
            "It disables the Mandelbox recurrence",
            "It only changes bloom, with walls unmoved",
          ],
          reveal: "Twist applies a per-iteration rotation of the fold. The raymarch step is scaled by 0.88 / (1 + abs(twist) * 1.35), so the step stays clamped. That clamp mitigates overshoot and does not automatically establish a globally conservative distance estimator.",
        },
      },
      {
        hash: "v=2",
        mode: 1,
        caption: "In MATH mode, how does fold depth vary through the recursive lattice walls?",
        check: {
          prompt: "Predict: in MATH mode, what do the false-color bands on the Deep Lattice walls mark?",
          choices: [
            "Fold-depth and trap metrics of the Mandelbox estimator",
            "Only the metallic ART palette",
            "WebGL sample noise",
          ],
          reveal: "MATH mode paints a fold and trap metric ramp. v=2 is the Deep Lattice camera on the same Mandelbox estimator.",
        },
      },
    ],
  },
  "quaternion-julia-4d": {
    id: "quaternion-julia-4d",
    title: "4D Quaternion Julia",
    steps: [
      {
        hash: "v=0",
        caption: "What 3D silhouette remains when the 4D quaternion Julia set is sliced at the default W value?",
        check: {
          prompt: "Predict: the default sculpture is which object?",
          choices: [
            "One 3D hyperplane slice of the 4D quaternion Julia set at the default W",
            "A 2D Mandelbrot set",
            "A loaded triangle mesh",
          ],
          reveal: "Default W is 0. The viewer raymarches one 3D slice of the recurrence q <- q^2 + c. The shader update dq = 2.0 * qMul(q, dq) is a scalar derivative-growth bound, not the exact noncommutative derivative Df_q[h] = qh + hq. v=0 is the Hero Sculpture camera.",
        },
      },
      {
        hash: "w=0.35",
        caption: "How does the chrome sculpture change as the W-slice moves through the fourth axis?",
        check: {
          prompt: "Predict: moving W changes which object?",
          choices: [
            "The 3D hyperplane slice of the same 4D Julia set",
            "A different 2D Mandelbrot parameter",
            "Only the chrome highlight color",
          ],
          reveal: "W selects the hyperplane. The quaternion Julia set is 4D; the viewer shows one 3D slice at a time.",
        },
      },
      {
        hash: "xw=0.9&yw=0.6",
        caption: "Which features rotate into view after XW and YW hyperplane turns of the 4D seed?",
        check: {
          prompt: "Predict: XW and YW turns change what before the slice?",
          choices: [
            "They apply 4D Givens rotations of the seed and slice frame",
            "They change only the 2D Mandelbrot c value",
            "They only recolor the chrome material",
          ],
          reveal: "rotXW and rotYW are 4D hyperplane rotations applied before the W-slice. The recurrence remains q <- q^2 + c.",
        },
      },
      {
        hash: "v=1&ab=1.2",
        mode: 1,
        caption: "In MATH mode, where does stronger Beer-Lambert absorption darken the crystal core?",
        check: {
          prompt: "Predict: in MATH mode with absorb 1.2, does Beer-Lambert still darken the ART crystal core?",
          choices: [
            "No: MATH paints a trap and potential metric; Beer-Lambert darkening is an ART interior effect",
            "Yes: MATH uses the same Beer-Lambert path as ART",
            "Absorption deletes the Julia set",
          ],
          reveal: "Beer-Lambert absorption runs in ART when absorb > 0. MATH mode paints a trap and potential metric ramp and skips that ART absorption path. ab=1.2 still sets the absorb uniform, and v=1 is the Crystal Core camera.",
        },
      },
    ],
  },
  "apollonian-crystal-tunnel": {
    id: "apollonian-crystal-tunnel",
    title: "Apollonian Crystal Tunnel",
    steps: [
      {
        hash: "v=0",
        caption: "Which inversion spheres dominate the infinite nave during the default autopilot flight?",
        check: {
          prompt: "Predict: in the Infinite Nave, what dominates the near field?",
          choices: [
            "Large inversion spheres of the Apollonian gasket along the tunnel",
            "A single Euclidean cube",
            "A 2D circle packing only",
          ],
          reveal: "v=0 is Infinite Nave. Default flight is autopilot. The live tunnel is iterated sphere inversion.",
        },
      },
      {
        hash: "v=1",
        caption: "How do the chromatic glass ribs change when the camera moves into the prism vault?",
        check: {
          prompt: "Predict: are the glass ribs a new sphere packing, or the same inversion limit set from another camera?",
          choices: [
            "The same Apollonian inversion set, seen from the prism-vault camera",
            "A new random sphere packing",
            "A 2D circle inversion only",
          ],
          reveal: "View presets change the flight camera. The underlying construction is still iterated sphere inversion.",
        },
      },
      {
        hash: "v=2",
        caption: "What happens to sphere scale as the flight approaches the far inversion throat?",
        check: {
          prompt: "Predict: toward the Deep Singularity throat, what happens to nested sphere scale?",
          choices: [
            "Nested inverted spheres shrink as accumulated inversion scale grows",
            "Spheres grow without bound",
            "The gasket becomes a flat plane",
          ],
          reveal: "v=2 is Deep Singularity. Sphere inversion produces smaller nested spheres, and the viewer tracks the accumulated inversion scale.",
        },
      },
      {
        hash: "v=1",
        mode: 1,
        caption: "In MATH mode, which inversion edges stay crisp in the prism vault diagnostic view?",
        check: {
          prompt: "Predict: in MATH mode, which edges stay crisp?",
          choices: [
            "Inversion-scale false-color edges, with fog and bloom skipped",
            "Only ART glass reflections",
            "WebGL sample noise",
          ],
          reveal: "MATH false-colors accumulated inversion scale and skips fog washout so diagnostic edges stay readable. v=1 is the Prism Vault camera.",
        },
      },
    ],
  },
  "hyperbolic-modular-honeycomb": {
    id: "hyperbolic-modular-honeycomb",
    title: "Hyperbolic H3 Modular Honeycomb",
    steps: [
      {
        hash: "v=0",
        caption: "How do Picard-style PSL(2, Z[i]) identifications organize the arch nave in H^3?",
        check: {
          prompt: "Predict: the Arch Nave is folded by which group?",
          choices: [
            "Picard-style PSL(2, Z[i]) identifications in H^3",
            "A Euclidean cubic lattice only",
            "The extruded PSL(2, Z) modular slice",
          ],
          reveal: "Default group is 0, Picard-style PSL(2, Z[i]). v=0 is Arch Nave, with default cusp height 0.52.",
        },
      },
      {
        hash: "v=1&cu=0.88",
        caption: "What happens to Ford-sphere and cusp-height prominence when the camera drops toward the cusp floor?",
        check: {
          prompt: "Predict: raising cusp height mainly changes which geometric feature?",
          choices: [
            "Cusp and Ford-sphere prominence near the floor of H^3",
            "The modular group from PSL(2, Z[i]) to a Euclidean lattice",
            "The WebGL sample count only",
          ],
          reveal: "cu is the cusp-height control. The honeycomb identifications stay Picard-style; the camera and cusp glow change.",
        },
      },
      {
        hash: "v=3&g=1&cu=0.46",
        caption: "Which walls remain after the view switches to the extruded PSL(2, Z) modular slice?",
        check: {
          prompt: "Predict: v=3 with g=1 shows which honeycomb?",
          choices: [
            "The extruded PSL(2, Z) modular slice",
            "The Picard PSL(2, Z[i]) nave unchanged",
            "A Euclidean grid with no hyperbolic metric",
          ],
          reveal: "g=1 selects the PSL(2, Z) slice. v=3 is Modular Slice, and cu=0.46 is the cusp height on that preset.",
        },
      },
      {
        hash: "v=4&cu=0.98",
        mode: 1,
        caption: "In MATH mode, how do fold depth, cusp height, and the 1/z metric paint the Ford field?",
        check: {
          prompt: "Predict: MATH mode on the Ford Field paints what?",
          choices: [
            "Fold depth, cusp height, and the 1/z metric, with Ford-sphere masks",
            "Only the ART palette",
            "WebGL sample count",
          ],
          reveal: "MATH mixes fold depth, cusp height, the 1/z metric, and Ford masks. v=4 is Ford Field with cu=0.98.",
        },
      },
    ],
  },
  "lwe-lattice-horizon": {
    id: "lwe-lattice-horizon",
    title: "LWE Lattice Horizon",
    arc: "Attack vs Defense",
    caveat: TOUR_CAVEATS["lwe-lattice-horizon"],
    steps: [
      {
        hash: "pr=1&sig=0&sk=0&mq=0.35&dm=0",
        caption: "Defense: with sigma = 0 and a good basis, which lattice periods remain visible on the clean horizon?",
        check: {
          prompt: "Predict: with sigma = 0, should nearest-site decisions look periodic or noisy?",
          choices: [
            "Periodic: the clean lattice periods stay visible",
            "Fully noisy: even sigma = 0 hides the lattice",
            "The dual Fourier view appears automatically",
          ],
          reveal: "sigma = 0 removes the hashed error. A good basis then shows clean lattice periods on the horizon.",
        },
      },
      {
        hash: "sig=0.45&sk=0.45&mq=0.65",
        caption: "Attack: how does raising sigma dissolve those periods into structured LWE noise?",
        check: {
          prompt: "Predict: raising sigma mainly does what to the horizon?",
          choices: [
            "It dissolves clean periods into structured hashed error",
            "It changes det(B) away from 1",
            "It replaces the lattice with an isogeny graph",
          ],
          reveal: "Isotropic ambient hashed error of scale sigma perturbs lattice sites y = B * z + e. The unimodular identity det(B) = 1 is unchanged.",
        },
      },
      {
        hash: "sig=0.92&sk=1.2&mq=0.85",
        caption: "Attack: when both sigma and basis skew are large, which nearest-site decisions become ambiguous?",
        check: {
          prompt: "Predict: with sigma 0.92 and skew 1.2, which decisions become ambiguous?",
          choices: [
            "Nearest-site Voronoi decisions near cell boundaries",
            "None: det(B) = 1 keeps every nearest-site decision exact",
            "The dual Fourier view appears automatically",
          ],
          reveal: "Large hashed error and basis skew make Voronoi nearest-site decisions ambiguous near cell boundaries. det(B) remains 1. 3D geometric lattice intuition is NOT a security estimate for production high-dimensional LWE.",
        },
      },
      {
        hash: "pr=2&sig=0.18&sk=1.65&bb=1",
        mode: 1,
        caption: "Defense diagnostic: on a bad basis, where does basis-coordinate rounding disagree with the true nearest lattice site?",
        check: {
          prompt: "Predict: basis-coordinate rounding on a skewed basis is guaranteed to match the true nearest site?",
          choices: [
            "No: a bad basis can make basis-coordinate rounding disagree with nearest-site",
            "Yes: basis-coordinate rounding is always exact for any unimodular basis",
            "Basis-coordinate rounding ignores the basis and rounds in Euclidean coordinates only",
          ],
          reveal: "Basis-coordinate rounding uses B^{-1} and rounds lattice coordinates independently. That fast approximation is not exact Euclidean closest-vector CVP on a skewed basis, so it can miss the true nearest lattice site. MATH mode overlays that disagreement. The live shear has real det(B) = 1; that is distinct from an integer unimodular basis change and from finite-field LWE over Z_q.",
        },
      },
      {
        hash: "pr=1&sig=0&sk=0&mq=0.35&dm=1",
        caption: "Defense: the dual Fourier crossfade uses B* = B^{-T}. Does dual orthogonality survive the primal noise story?",
        caveat: TOUR_CAVEATS["lwe-lattice-horizon"],
        check: {
          prompt: "Predict: does this 3D horizon estimate production LWE security?",
          choices: [
            "No: 3D geometric lattice intuition is NOT a security estimate for production high-dimensional LWE",
            "Yes: visible periods in 3D certify NIST parameter sizes",
            "Yes: basis-coordinate rounding disagreement in 3D is a complete cryptanalysis",
          ],
          reveal: "3D geometric lattice intuition is NOT a security estimate for production high-dimensional LWE. Dual orthogonality B^T B* = I is exact linear algebra on this teaching slice.",
        },
      },
    ],
  },
  "delay-differential-silk-attractor": {
    id: "delay-differential-silk-attractor",
    title: "Delay-Differential Silk Attractor",
    steps: [
      {
        hash: "v=0",
        caption: "What filament structure appears in the delay-coordinate plot of the Mackey-Glass DDE?",
        check: {
          prompt: "Predict: the default silk is which system?",
          choices: [
            "Mackey-Glass, plotted in delay coordinates (x(t), x(t-tau), x(t-2 tau))",
            "The Ikeda ribbon",
            "A static triangle mesh",
          ],
          reveal: "v=0 is Mackey-Glass Silk. Default tau is 1.85. Trajectory integration runs on the CPU; the GPU renders the history buffer. RK4 staging uses a fixed quantized delay, not 4th-order DDE convergence across continuous delays.",
        },
      },
      {
        hash: "v=1&tau=1.15&g=1&dmp=0.88",
        caption: "How does the Ikeda ribbon differ from the Mackey-Glass silk when delay coordinates are (x, y, x(t-tau))?",
        check: {
          prompt: "Predict: changing tau only recolors the same orbit, or changes the delayed dynamics?",
          choices: [
            "It changes the delayed dynamics and the delay-coordinate plot",
            "It only recolors the same orbit",
            "It switches the renderer from WebGL to Canvas 2D",
          ],
          reveal: "tau is the delay. The live silk is a numerical integration of the delayed system, plotted in delay coordinates.",
        },
      },
      {
        hash: "v=2&tau=2.2&g=1.18&dmp=0.74",
        caption: "Which loops open or close when the sine-delay embedding uses a longer tau?",
        check: {
          prompt: "Predict: the sine-delay vortex with tau 2.20 changes what?",
          choices: [
            "The delayed sine dynamics and the delay-coordinate loops",
            "Only the palette",
            "The renderer from WebGL to Canvas 2D",
          ],
          reveal: "v=2 is Sine-Delay Vortex. tau=2.20 is the delay of that integrated system, plotted in delay coordinates.",
        },
      },
      {
        hash: "v=3&tau=1.55&g=1.1&dmp=0.92",
        mode: 1,
        caption: "In MATH mode, where do velocity and curvature peak along the double-scroll filaments?",
        check: {
          prompt: "Predict: MATH mode colors filaments by what?",
          choices: [
            "Velocity and curvature of the integrated orbit, weighted by log density",
            "Only palette cycling",
            "WebGL sample noise",
          ],
          reveal: "MATH mixes velocity into cyan and curvature into orange-red, weighted by log density. v=3 is Double-Scroll Filaments.",
        },
      },
    ],
  },
  "supersingular-isogeny-expander": {
    id: "supersingular-isogeny-expander",
    title: "Supersingular Isogeny Expander",
    steps: [
      {
        hash: "p=1&ai=1&lz=0.18",
        caption: "After a Dirac impulse, how quickly does walk mass leave the starting supersingular node?",
        check: {
          prompt: "Predict: changing the prime index p interpolates the graph, or rebuilds a new isogeny graph?",
          choices: [
            "p is discrete: a new prime rebuilds the supersingular graph",
            "p morphs continuously between graphs",
            "p only changes the palette",
          ],
          reveal: "Prime field size is discrete. Tour morphs snap p at t = 0 and never interpolate graph topology.",
        },
      },
      {
        hash: "p=1&lz=0&sr=2.4",
        caption: "How many steps does the non-lazy walk need before TV(t) drops across this expander?",
        check: {
          prompt: "Predict: with lz=0, does TV(t) drop faster than a lazy walk?",
          choices: [
            "Yes: the non-lazy walk mixes faster as mass leaves the Dirac node",
            "No: laziness is required for any mixing",
            "TV stays 1 forever on this expander",
          ],
          reveal: "p=1 is prime 1019. After a Dirac impulse at j=1728, non-lazy TV falls from about 0.99; by step 11 TV is about 0.48. A lazy walk with lz=0.72 stays much higher at the same step. sr=2.4 only changes animation speed.",
        },
      },
      {
        hash: "p=1&lz=0.72&sr=0.6",
        caption: "How does high laziness change the same TV(t) mixing curve?",
        check: {
          prompt: "Predict: higher laziness makes TV(t) drop faster or slower?",
          choices: [
            "Slower: more mass stays put on each step",
            "Faster: laziness accelerates mixing",
            "Laziness has no effect on TV(t)",
          ],
          reveal: "A lazy walk keeps mass at the current node with probability lz, so total-variation mixing slows.",
        },
      },
      {
        hash: "p=2&lz=0.18",
        mode: 1,
        caption: "In MATH mode, which nodes sit farthest from the Aut-weighted stationary law pi(j)?",
        check: {
          prompt: "Predict: MATH mode on p=2 colors nodes by what?",
          choices: [
            "Log walk mass, which can be compared with Aut-weighted pi(j)",
            "Only the ART palette",
            "Euclidean distance from the camera",
          ],
          reveal: "p=2 is prime 1787. MATH false-colors log walk mass. The stationary law is pi(j) proportional to 1/|Aut|. Nodes farthest from pi are those whose current mass still differs most from that law.",
        },
      },
    ],
  },
  "fricke-vogt-quasicrystal-cavity": {
    id: "fricke-vogt-quasicrystal-cavity",
    title: "Fricke-Vogt / KKT Quasicrystal Cavity",
    steps: [
      {
        hash: "v=0&c=0",
        caption: "At C = 0, where do the four Cayley cone points pinch the Fricke-Vogt cubic?",
        check: {
          prompt: "Predict: at C = 0, are the Cayley points smooth or pinched?",
          choices: [
            "Pinched: the four Cayley cone points pinch the cubic",
            "Smooth: C = 0 removes all singularities",
            "The surface becomes a sphere",
          ],
          reveal: "The Fricke-Vogt cubic I = C pinches at the Cayley cone points when C = 0.",
        },
      },
      {
        hash: "v=2&c=-0.22&r=2.35",
        caption: "How does the cavity close into a compact pillow when C is negative?",
        check: {
          prompt: "Predict: at C = -0.22, what happens to the cavity?",
          choices: [
            "The central component closes into a compact pillow",
            "The Cayley pinch remains an open cone",
            "The surface becomes a plane",
          ],
          reveal: "At C = -0.22 the central component closes. The cubic still has outer branches. This negative level extends the geometry beyond C = V^2 for real V.",
        },
      },
      {
        hash: "v=1&c=0.2025&r=2.55",
        caption: "Which Fibonacci trace-map escape bands appear on the quasicrystal cavity surface?",
        check: {
          prompt: "Predict: at C = 0.2025, what paints the cavity surface?",
          choices: [
            "Fibonacci trace-map escape and stretch of T(x,y,z) = (y, z, 2yz - x)",
            "A loaded texture atlas",
            "Mandelbox folds",
          ],
          reveal: "At V = 0.45, the invariant level is C = V^2 = 0.2025. Surface hits iterate the Fibonacci trace map, which preserves I, and accumulate stretch and escape.",
        },
      },
      {
        hash: "v=3&c=0.45&r=2.70&z=1.28",
        mode: 1,
        caption: "In MATH mode, where is local Lyapunov stretch largest in the deep throat?",
        check: {
          prompt: "Predict: MATH mode in the deep throat paints what?",
          choices: [
            "Local Lyapunov stretch of the surface-tangent Jacobian",
            "Only ceramic glass lighting",
            "WebGL sample noise",
          ],
          reveal: "MATH false-colors local Lyapunov stretch. v=3 zooms the deep throat at C = 0.45.",
        },
      },
    ],
  },
  "hqc-syndrome-decoding": {
    id: "hqc-syndrome-decoding",
    title: "HQC / Quasi-Cyclic Syndrome Decoding",
    steps: [
      {
        hash: "v=0&t=6&sd=3&dec=0",
        caption: "At error weight t = 6, does min-sum lock with a vanishing residual syndrome?",
        check: {
          prompt: "Predict: at t = 6, should min-sum typically lock with a near-zero residual?",
          choices: [
            "Yes: this weight sits in the clean-decode regime of the demo code",
            "No: every nonzero t stalls the decoder",
            "The decoder ignores the syndrome",
          ],
          reveal: "t = 6 is below the demo threshold. Min-sum can lock with a vanishing residual syndrome on this Tanner ring.",
        },
      },
      {
        hash: "v=1&t=14&sd=1&dec=0",
        caption: "What changes in residual weight as t approaches the t = 14 threshold edge?",
        check: {
          prompt: "Predict: at t = 14 with seed 1, does min-sum still lock on this live preset?",
          choices: [
            "Yes: this seed still locks, but residual takes more iterations than t = 6",
            "No: every t = 14 error stalls with a nonzero residual",
            "The decoder ignores t and always locks in one step",
          ],
          reveal: "Live n = 101, min-sum, seed 1, t = 14 locks with residual 0 after 14 iterations. t = 6 seed 3 locks in 2. Other seeds at t = 14 can stall. t = 14 is the threshold-edge preset, not an automatic failure.",
        },
      },
      {
        hash: "v=2&t=28&sd=4&dec=0",
        caption: "Past threshold, which Tanner-ring checks remain unsatisfied after the decoder stalls?",
        check: {
          prompt: "Predict: at t = 28 seed 4, what remains after the decoder stalls?",
          choices: [
            "Unsatisfied Tanner checks and a nonzero residual syndrome",
            "A guaranteed lock with residual 0",
            "An empty ring with no checks",
          ],
          reveal: "Live chaos preset t = 28 seed 4: after 48 min-sum iterations residual weight stays 41. Checks remain unsatisfied.",
        },
      },
      {
        hash: "v=4&t=28&sd=4&dec=0&cam=1",
        mode: 2,
        caption: "In DEBUG mode, how does the unsatisfied-check heatmap mark the stalled decode?",
        check: {
          prompt: "Predict: DEBUG heatmap marks what on the stalled decode?",
          choices: [
            "Unsatisfied-check counts on the Tanner nodes",
            "Only camera height",
            "Palette cycling",
          ],
          reveal: "DEBUG paints unsatisfied-check counts. cam=1 is the top circulant camera. t=28 seed 4 is still the stalled chaos decode.",
        },
      },
    ],
  },
  "fri-polynomial-folding": {
    id: "fri-polynomial-folding",
    title: "ZK-STARK / FRI Polynomial Folding",
    arc: "Attack vs Defense",
    caveat: TOUR_CAVEATS["fri-polynomial-folding"],
    steps: [
      {
        hash: "v=0&fr=0&hd=0",
        caption: "Defense: for an honest low-degree codeword, does FRI folding reach a constant apex?",
        check: {
          prompt: "Predict: an honest low-degree codeword should fold to what apex?",
          choices: [
            "A constant apex, because degree halves on each honest fold",
            "A random high-frequency residual",
            "An empty tower with no evaluations",
          ],
          reveal: "Honest FRI folding halves the degree bound. After the demo rounds, a low-degree oracle reaches a constant apex.",
        },
      },
      {
        hash: "v=1&fr=1&hd=0",
        caption: "Attack: how does a single corrupted leaf enter the folding tower after single-leaf evaluation corruption is injected?",
        check: {
          prompt: "Predict: a single-leaf evaluation corruption stays local, or propagates through later butterflies?",
          choices: [
            "It propagates: later folds mix the corrupted leaf into the tower",
            "It stays isolated on one leaf forever",
            "Fraud only changes the camera",
          ],
          reveal: "Each FRI butterfly mixes antipodal values. A corrupted leaf therefore enters later layers instead of staying local.",
        },
      },
      {
        hash: "v=1&fr=1&cam=1&ff=5",
        caption: "Attack: does that high-frequency residual survive to the apex and trigger REJECT?",
        check: {
          prompt: "Predict: does the single-leaf corruption residual survive to the apex and trigger REJECT?",
          choices: [
            "Yes: the apex is not constant, so apex std exceeds 1e-11 and the lamp is REJECT",
            "No: five folds average the fraud away and the lamp is ACCEPT",
            "REJECT needs a failed Merkle opening; the apex lamp stays ACCEPT",
          ],
          reveal: "Live preset v=1 with fr=1 uses N=128, B=4, and default single-leaf evaluation corruption at leaf 11. After R=5 folds the B=4 apex is not constant: apex std stays well above ACCEPT_STD = 1e-11, so the lamp is REJECT. High-frequency energy remains at the apex. The FRI butterflies stay collinear; this lamp is the deterministic apex constant check, not Merkle or Fiat-Shamir. Discrepancy |live - honest| is an oracle-reference teaching diagnostic. cam=1 and ff=5 only select the apex camera and fold focus.",
        },
      },
      {
        hash: "v=1&fr=1&cam=0&ff=3",
        mode: 2,
        caption: "DEBUG: on which folding rounds do the discrepancy mismatches first appear?",
        check: {
          prompt: "Predict: in DEBUG, on which folding round do discrepancy mismatches first appear?",
          choices: [
            "On round 0, at the corrupted leaf, then on every later folded layer",
            "Only at the apex on round 5, after the residual survives",
            "Only on the focused layer ff=3",
          ],
          reveal: "DEBUG (vm=2) paints oracle-reference discrepancy |live - honest| on every layer. A real FRI verifier does not hold the honest polynomial. With default single-leaf corruption at leaf 11, round 0 already mismatches on that leaf. Each butterfly carries the mismatch to the folded child, so rounds 1 through 5 stay marked. Worst-layer discrepancy is not monotone across early rounds, and ff=3 only focuses round 3. The mismatches are not created at the apex.",
        },
      },
      {
        hash: "v=0&fr=0&hd=0",
        caption: "Defense close: restore the honest oracle. What does this folding demo leave out of a full STARK?",
        caveat: TOUR_CAVEATS["fri-polynomial-folding"],
        check: {
          prompt: "Predict: is this low-degree folding demonstration the complete STARK proof protocol?",
          choices: [
            "No: this low-degree folding demonstration is NOT the complete STARK proof protocol",
            "Yes: the 3D cascade already includes Merkle openings and Fiat-Shamir queries",
            "Yes: a constant apex is a production STARK verifier",
          ],
          reveal: "This low-degree folding demonstration is NOT the complete STARK proof protocol. The live tower is exact complex FRI folding, not a finite-field STARK with Merkle openings.",
        },
      },
    ],
  },
  "genus2-richelot-humbert": {
    id: "genus2-richelot-humbert",
    title: "Genus-2 / Superspecial Richelot Isogenies and Humbert Slice",
    steps: [
      {
        hash: "v=0&p=1&cam=0&wall=1",
        caption: "Which Jacobian vertices sit above or below the schematic Humbert slice?",
        check: {
          prompt: "Predict: changing p interpolates the Richelot graph, or snaps to a new prime?",
          choices: [
            "p is discrete: the superspecial graph is rebuilt at t = 0",
            "p morphs continuously between primes",
            "p only changes membrane opacity",
          ],
          reveal: "Prime field size and graph topology are discrete. Tour morphs snap p at t = 0.",
        },
      },
      {
        hash: "v=0&p=1&cam=0&wall=1&op=0.7",
        caption: "How does raising membrane opacity change which arches pierce the H_1 wall?",
        check: {
          prompt: "Predict: raising membrane opacity to 0.7 changes the Richelot graph?",
          choices: [
            "No: opacity only changes the Humbert membrane; arches and vertices stay",
            "Yes: new vertices appear on the wall",
            "The H_1 wall disappears",
          ],
          reveal: "op=0.7 raises membrane opacity. Prime, wall, and graph topology stay. Jacobian arches still pierce the schematic H_1 wall.",
        },
      },
      {
        hash: "v=2&p=2&cam=1&sp=1&wall=1",
        caption: "Where do gold splitting bridges drop walk mass onto elliptic-product nodes?",
        check: {
          prompt: "Predict: a vanishing Richelot determinant sends the codomain where?",
          choices: [
            "Onto an elliptic product E_1 x E_2 on the Humbert wall",
            "Onto a genus-3 Jacobian",
            "Off the graph entirely",
          ],
          reveal: "When the Richelot determinant vanishes, the codomain Jacobian splits as E_1 x E_2. Gold bridges mark those splitting edges.",
        },
      },
      {
        hash: "v=1&p=1&cam=1&wall=1",
        mode: 1,
        caption: "In MATH mode, how does walk mass relate to distance from H_1 and Igusa class?",
        check: {
          prompt: "Predict: MATH mode colors Jacobian nodes by what?",
          choices: [
            "Schematic distance from H_1, with elliptic-product nodes marked separately",
            "Only membrane opacity",
            "Camera zoom",
          ],
          reveal: "MATH uses schematic distance from H_1 for Jacobian nodes and a separate ramp for split product nodes. Walk mass still scales node size. v=1 cam=1 is the bridge-dive camera.",
        },
      },
    ],
  },
  "multivariate-quadric-trapdoor": {
    id: "multivariate-quadric-trapdoor",
    title: "Multivariate Quadratic Trapdoor (UOV / MAYO)",
    arc: "Attack vs Defense",
    caveat: TOUR_CAVEATS["multivariate-quadric-trapdoor"],
    steps: [
      {
        hash: "v=0&tw=1.08&rv=0&wh=0",
        caption: "Defense: with the secret twist on, can you still see the hidden Oil subspace in the public quadrics?",
        check: {
          prompt: "Predict: with the secret twist on, is the Oil plane obvious in the public view?",
          choices: [
            "No: the twist mixes Oil into Vinegar, so the public quadrics hide the plane",
            "Yes: the gold Oil plane is always visible",
            "The twist only changes the palette",
          ],
          reveal: "The public map is P(x) = F(T x). A nonzero twist hides the isotropic Oil plane in the public quadrics.",
        },
      },
      {
        hash: "v=1&tw=0&rv=1&vg=0&wh=0",
        caption: "Known-trapdoor view: after the twist is removed, where does the isotropic Oil plane become visible?",
        check: {
          prompt: "Predict: revealing the known Oil plane is a practical key-recovery attack?",
          choices: [
            "No: revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack",
            "Yes: seeing the plane recovers a production MAYO private key",
            "Yes: the R^3 slice is finite-field F_q signing",
          ],
          reveal: "Revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack. This step shows the secret frame of a teaching slice.",
        },
      },
      {
        hash: "v=4&tw=0&rv=1&vg=0.34&va=0.26&wh=0",
        caption: "Defense: with Vinegar fixed, which Oil variables drop out of the remaining linear solve?",
        check: {
          prompt: "Predict: with Vinegar fixed, what happens to the Oil equations?",
          choices: [
            "Oil-Oil quadratic terms drop out, leaving a linear solve in the Oil variables",
            "The Oil variables disappear entirely from the system",
            "A nonzero twist is required before the equations become linear",
          ],
          reveal: "Central forms have M_OO = 0, so F(v, o) is affine in Oil when Vinegar is fixed. Oil variables remain the unknowns of that linear solve. This hash uses v=4, twist 0, reveal on, vg=0.34, va=0.26.",
        },
      },
      {
        hash: "v=3&tw=0.7&rv=1&vg=0.3&va=0.12&wh=0.84",
        mode: 1,
        caption: "MAYO whip: under MATH residuals, how do |M_OO| and |P(o)| change?",
        check: {
          prompt: "Predict: under the MAYO whip, does secret |M_OO| stay zero?",
          choices: [
            "Yes: the whip is Oil-preserving, so secret |M_OO| stays 0 while public |M_OO| can be nonzero under twist",
            "No: the whip destroys Oil vanishing",
            "MATH mode hides the residuals",
          ],
          reveal: "whip=0.84, twist=0.70, reveal=1. Secret Oil vanishing is preserved, so |P(o)| stays near 0 on Oil samples. Public |M_OO| is nonzero because of the twist. The HUD reports schematic Oil width 2 - whip beside the true integer dim(O) = 2. MATH false-colors Vinegar and Oil coordinates. Revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack.",
        },
      },
      {
        hash: "v=0&tw=1.08&rv=0&wh=0",
        caption: "Defense close: restore the public twist. What does this geometric slice not claim?",
        caveat: TOUR_CAVEATS["multivariate-quadric-trapdoor"],
        check: {
          prompt: "Predict: does this viewer implement production finite-field UOV / MAYO signing?",
          choices: [
            "No: this is a real-valued geometric slice, and revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack",
            "Yes: the live shader signs messages over F_q",
            "Yes: the whip animation is a complete reconciliation attack",
          ],
          reveal: "Revealing a known trapdoor subspace is NOT a practical cryptanalytic key-recovery attack. The viewer is a real-valued R^3 / R^4 teaching slice, not production F_q signing.",
        },
      },
    ],
  },
  "slh-dsa-hypertree": {
    id: "slh-dsa-hypertree",
    title: "SLH-DSA / SPHINCS+ Hypertree (FIPS 205)",
    arc: "Stateless Hypertree vs Reuse",
    caveat: TOUR_CAVEATS["slh-dsa-hypertree"],
    steps: [
      {
        hash: "v=0&d=4&fr=0&av=0.65",
        caption: "Intact Merkle/XMSS hypertree converging to a single public root halo.",
        caveat: TOUR_CAVEATS["slh-dsa-hypertree"],
        check: {
          prompt: "Predict: with FORS reuse at 0, does every Merkle authentication path reconstruct the public root?",
          choices: ["Yes: auth=OK and exposed FORS fraction is 0%", "No: the root changes on every leaf", "Only when depth is 2"],
          reveal: "All 16 toy leaves verify cleanly against the public Merkle root (auth=OK) with 0% FORS reuse exposure.",
        },
      },
      {
        hash: "v=1&d=4&fr=0.82&av=0.72",
        caption: "High FORS reuse highlights exposed authentication paths in a toy tree.",
        caveat: TOUR_CAVEATS["slh-dsa-hypertree"],
        check: {
          prompt: "Predict: why does FIPS 205 use huge randomized hypertrees instead of a tiny 16-leaf FORS tree?",
          choices: ["To keep few-time leaf-subset reuse probability negligible", "To avoid hashing altogether", "To make signatures stateful"],
          reveal: "Stateless FIPS 205 avoids mutable state by randomizing across vast FORS/XMSS hypertrees so few-time reuse stays negligible.",
        },
      },
    ],
  },
  "falcon-fndsa-lattice": {
    id: "falcon-fndsa-lattice",
    title: "Falcon / FN-DSA Lattice Trapdoor (FIPS 206 in development)",
    arc: "Private Basis vs Skewed Leak",
    caveat: TOUR_CAVEATS["falcon-fndsa-lattice"],
    steps: [
      {
        hash: "v=0&sk=0.12&sg=1.15&or=0.65",
        caption: "Short-basis illustration. The rings are schematic. The readout uses a separate 2D example.",
        caveat: TOUR_CAVEATS["falcon-fndsa-lattice"],
        check: {
          prompt: "Predict: does the NTRU determinant identity f*G - g*F = q hold exactly in the short private basis?",
          choices: ["Yes: det = q = 12289 exactly", "No: det depends on sigma", "Only when skew > 1"],
          reveal: "The exact integer NTRU identity f*G - g*F = q holds across every unimodular basis shear.",
        },
      },
      {
        hash: "v=1&sk=1.85&sg=0.95&or=0.25",
        caption: "Compare a skewed geometry with the short-basis illustration. The readout measures the 2D example.",
        caveat: TOUR_CAVEATS["falcon-fndsa-lattice"],
        check: {
          prompt: "Predict: what happens to the orthogonality defect when basis skew rises from 0.12 to 1.85?",
          choices: ["Orthogonality defect increases from about 1.20 to 4.21", "Defect drops to 0", "Determinant stops equaling q"],
          reveal: "Both examples have the same area. An integer shear preserves the lattice. The fractional settings interpolate between shapes. No Gaussian samples are drawn.",
        },
      },
    ],
  },
  "fhe-noise-budget-cliff": {
    id: "fhe-noise-budget-cliff",
    title: "FHE Noise-Budget Cliff (BFV / CKKS)",
    arc: "Depth vs Bootstrapping",
    caveat: TOUR_CAVEATS["fhe-noise-budget-cliff"],
    steps: [
      {
        hash: "v=0&l=1.5&e0=2.4&bs=0",
        caption: "Fresh ciphertext well inside the Q/(2t) decoding limit.",
        caveat: TOUR_CAVEATS["fhe-noise-budget-cliff"],
        check: {
          prompt: "Predict: when noise/(Q/(2t)) is well below 1, does toy homomorphic decryption stay clean?",
          choices: ["Yes: decode=CLEAN with positive noise budget bits", "No: it wraps immediately", "Only after bootstrapping"],
          reveal: "In this model, a positive budget guarantees a successful toy round trip. Above the limit, modular wrap can occasionally return the right value even when the budget is exhausted. CLEAN requires both checks.",
        },
      },
      {
        hash: "v=3&l=10.8&e0=4.8&bs=0",
        caption: "Past the Q/(2t) decoding limit, the modeled noise budget is exceeded and wrap-around risk dominates.",
        caveat: TOUR_CAVEATS["fhe-noise-budget-cliff"],
        check: {
          prompt: "Predict: what happens once multiplicative depth pushes noise past Q/(2t)?",
          choices: ["Noise budget hits 0 bits and status becomes BUDGET_EXCEEDED", "Noise automatically shrinks", "Modulus q doubles automatically"],
          reveal: "Budget compares modeled noise with the decoding limit Q/(2t); crossing it sets BUDGET_EXCEEDED, and the round trip uses the same limit. CLEAN requires both.",
        },
      },
      {
        hash: "v=4&l=10.8&e0=4.8&bs=0.92",
        caption: "Compare a run with an earlier refresh. The model lowers effective depth and keeps the result inside the budget.",
        caveat: TOUR_CAVEATS["fhe-noise-budget-cliff"],
        check: {
          prompt: "Predict: what is the purpose of FHE bootstrapping?",
          choices: ["Homomorphically refresh ciphertext noise back below Q/(2t)", "Delete the public key", "Remove the modulus q"],
          reveal: "Refresh before the budget runs out. This slider models a different computation history and cannot recover an already lost answer.",
        },
      },
    ],
  },
  "tropical-padic-tree": {
    id: "tropical-padic-tree",
    title: "Tropical Polytope and p-adic Tree",
    arc: "Max-Plus Ridges & Ultrametric Canopy",
    caveat: TOUR_CAVEATS["tropical-padic-tree"],
    steps: [
      {
        hash: "v=0&pr=1&bd=0.35&d=4&bl=0.52",
        caption: "Balanced dual view of tropical max-plus ridges and the p=3 Bruhat-Tits tree.",
        caveat: TOUR_CAVEATS["tropical-padic-tree"],
        check: {
          prompt: "Predict: what is the vertex branching degree of the p=3 Bruhat-Tits tree?",
          choices: ["p + 1 = 4", "p = 3", "2*p = 6"],
          reveal: "The Bruhat-Tits tree T_p is (p + 1)-regular, so p = 3 gives branching degree 4.",
        },
      },
      {
        hash: "v=3&pr=2&bd=-0.25&d=4&bl=0.82",
        caption: "Prime p=5 increases the ultrametric branching degree to p+1 = 6.",
        caveat: TOUR_CAVEATS["tropical-padic-tree"],
        check: {
          prompt: "Predict: does the p-adic strong triangle inequality |a + b|_p <= max(|a|_p, |b|_p) hold for p=5?",
          choices: ["Yes: ultrametric=OK for every prime p", "No: only for p=2", "Only when bend=0"],
          reveal: "Every p-adic norm satisfies the exact ultrametric strong triangle inequality |a + b|_p <= max(|a|_p, |b|_p).",
        },
      },
    ],
  },
};

export function tourFor(slug) {
  return TOURS[slug] || null;
}

export function stepsFor(slug) {
  const tour = tourFor(slug);
  return tour && tour.steps ? tour.steps : [];
}
