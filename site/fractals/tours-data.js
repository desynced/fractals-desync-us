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
        caption: "How does the Henon warp organize the continuous atanh plus z^2 iteration across the full totem?",
      },
      {
        hash: "v=1",
        caption: "What trap geometry appears when you zoom into the bifolium core around the origin?",
        check: {
          prompt: "Predict: is the bifolium a polar trap overlay, or a second independent iteration?",
          choices: [
            "A polar trap painted on the same atanh plus z^2 orbit",
            "A second unrelated iteration with its own seed",
            "A texture loaded from a PNG",
          ],
          reveal: "The bifolium is a polar trap on the same continuous iteration. Zooming changes the window, not the map.",
        },
      },
      {
        hash: "v=3",
        caption: "Where is finite-time Lyapunov stretch largest once the atanh Jacobian is painted?",
      },
      {
        hash: "v=2&cu=1",
        mode: 1,
        caption: "Do the MATH branch-cut markers sit at the predicted abscissae +/- 1/beta on the left rosette?",
        check: {
          prompt: "Predict: where should the atanh branch-cut markers sit?",
          choices: [
            "At the abscissae +/- 1/beta",
            "Only at the origin",
            "On a circle of radius beta",
          ],
          reveal: "The real atanh branch cuts of atanh(beta z) sit at +/- 1/beta. MATH mode draws those markers on the left rosette.",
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
      },
      {
        hash: "v=2",
        mode: 1,
        caption: "In MATH mode, how does fold depth vary through the recursive lattice walls?",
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
      },
      {
        hash: "v=1&ab=1.2",
        mode: 1,
        caption: "In MATH mode, where does stronger Beer-Lambert absorption darken the crystal core?",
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
      },
      {
        hash: "v=1",
        mode: 1,
        caption: "In MATH mode, which inversion edges stay crisp in the prism vault diagnostic view?",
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
      },
      {
        hash: "v=4&cu=0.98",
        mode: 1,
        caption: "In MATH mode, how do fold depth, cusp height, and the 1/z metric paint the Ford field?",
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
          reveal: "Hashed error of scale sigma perturbs samples B (z + e). The unimodular identity det(B) = 1 is unchanged.",
        },
      },
      {
        hash: "sig=0.92&sk=1.2&mq=0.85",
        caption: "Attack: when both sigma and basis skew are large, which nearest-site decisions become ambiguous?",
      },
      {
        hash: "pr=2&sig=0.18&sk=1.65&bb=1",
        mode: 1,
        caption: "Defense diagnostic: on a bad basis, where does Babai rounding disagree with the true nearest lattice site?",
        check: {
          prompt: "Predict: Babai rounding on a skewed basis is guaranteed to match the true nearest site?",
          choices: [
            "No: a bad basis can make Babai disagree with nearest-site",
            "Yes: Babai is always exact for any unimodular basis",
            "Babai ignores the basis and rounds in Euclidean coordinates only",
          ],
          reveal: "Babai uses B^{-1} and coordinate rounding. On a skewed basis that rounding can miss the true nearest lattice site. MATH mode overlays that disagreement.",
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
            "Yes: Babai disagreement in 3D is a complete cryptanalysis",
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
      },
      {
        hash: "v=3&tau=1.55&g=1.1&dmp=0.92",
        mode: 1,
        caption: "In MATH mode, where do velocity and curvature peak along the double-scroll filaments?",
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
        hash: "v=2&c=-0.22",
        caption: "How does the cavity close into a compact pillow when C is negative?",
      },
      {
        hash: "v=1&c=0.203",
        caption: "Which Fibonacci trace-map escape bands appear on the quasicrystal cavity surface?",
      },
      {
        hash: "v=3&c=0.45",
        mode: 1,
        caption: "In MATH mode, where is local Lyapunov stretch largest in the deep throat?",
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
      },
      {
        hash: "v=2&t=28&sd=4&dec=0",
        caption: "Past threshold, which Tanner-ring checks remain unsatisfied after the decoder stalls?",
      },
      {
        hash: "v=4&t=28&sd=4&dec=0&cam=1",
        mode: 2,
        caption: "In DEBUG mode, how does the unsatisfied-check heatmap mark the stalled decode?",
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
        caption: "Attack: how does a single corrupted leaf enter the folding tower after 1-bit fraud is injected?",
        check: {
          prompt: "Predict: a 1-bit leaf fraud stays local, or propagates through later butterflies?",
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
          prompt: "Predict: does the 1-bit fraud residual survive to the apex and trigger REJECT?",
          choices: [
            "Yes: the apex is not constant, so apex std exceeds 1e-11 and the lamp is REJECT",
            "No: five folds average the fraud away and the lamp is ACCEPT",
            "REJECT needs a failed Merkle opening; the apex lamp stays ACCEPT",
          ],
          reveal: "Live preset v=1 with fr=1 uses N=128, B=4, and default 1-bit fraud at leaf 11. After R=5 folds the B=4 apex is not constant: apex std stays well above ACCEPT_STD = 1e-11, so the lamp is REJECT. High-frequency energy remains at the apex. The FRI butterflies stay collinear; this lamp is the deterministic apex constant check, not Merkle or Fiat-Shamir. cam=1 and ff=5 only select the apex camera and fold focus.",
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
          reveal: "DEBUG (vm=2) paints discrepancy |live - honest| on every layer. With default fraud at leaf 11, round 0 already mismatches on that leaf. Each butterfly carries the mismatch to the folded child, so rounds 1 through 5 stay marked. Worst-layer discrepancy is not monotone across early rounds, and ff=3 only focuses round 3. The mismatches are not created at the apex.",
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
      },
      {
        hash: "v=3&tw=0.7&rv=1&vg=0.3&va=0.12&wh=0.84",
        mode: 1,
        caption: "MAYO whip: under MATH residuals, how do |M_OO| and |P(o)| change?",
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
};

export function tourFor(slug) {
  return TOURS[slug] || null;
}

export function stepsFor(slug) {
  const tour = tourFor(slug);
  return tour && tour.steps ? tour.steps : [];
}
