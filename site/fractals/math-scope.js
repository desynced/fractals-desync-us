/* Central math and scope notes for entries 01-14.
 * Plain ASCII. Code MIT, Copyright (c) 2026 Joseph Ball.
 * Educational prose in this module is CC BY 4.0. See LICENSE-CONTENT.
 */

export const SCOPE_BADGES = [
  "EXACT ALGEBRA",
  "NUMERICAL MODEL",
  "SCHEMATIC GEOMETRY",
  "ARTISTIC COMPOSITION",
];

export const MATH_SCOPE = {
  "twin-spiral-kleinian-column": {
    index: "01",
    title: "Twin-Spiral Kleinian Column",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Kleinian generators act by Mobius maps g(z) = (a z + b) / (c z + d).",
      "Julia iteration z <- z^2 + c with escape radius and maxIter.",
      "Limit-set stipple uses an analytic fwidth Nyquist weight.",
    ],
    disclosure: "The Mobius generators and Julia recurrence are the exact maps being iterated. Pixel escape counts, stipple density, and the stacked-disc column are a numerical model. Twin-spiral framing, palette, and lighting are an artistic composition of that limit set.",
    citations: [
      "Maskit, B. (1988). Kleinian Groups. Springer.",
      "Mumford, D., Series, C., Wright, D. (2002). Indra's Pearls: The Vision of Felix Klein. Cambridge University Press.",
      "Milnor, J. (2006). Dynamics in One Complex Variable. Princeton University Press.",
    ],
  },
  "henon-atanh-bifolium-totem": {
    index: "02",
    title: "Henon-Atanh Bifolium Totem",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Domain warp is the Henon map (x, y) <- (1 - a x^2 + y, b x).",
      "Complex step z <- gain * atanh(beta * z) - z^2 + c.",
      "Principal atanh branch cuts sit at +/- 1/beta.",
    ],
    disclosure: "The Henon warp, atanh branch-cut abscissae, and quadratic recurrence are the exact maps. Escape-time coloring, finite-time Lyapunov stretch, and the bifolium trap are numerical. Totem layout and palette are an artistic composition.",
    citations: [
      "Henon, M. (1976). A two-dimensional mapping with a strange attractor. Communications in Mathematical Physics 50, 69-77.",
      "Milnor, J. (2006). Dynamics in One Complex Variable. Princeton University Press.",
    ],
  },
  "mandelbox-cathedral": {
    index: "03",
    title: "3D Mandelbox Cathedral",
    badges: ["NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Box fold: v <- clamp(v, -1, 1) * 2 - v.",
      "Sphere fold with min radius minR, then v <- scale * v + c.",
      "Distance estimator accumulates the running scale derivative.",
    ],
    disclosure: "The Mandelbox fold rules are the exact recurrence. The live image is a numerical raymarch of that distance estimator, with optional fold twist. Cathedral architecture, volumetric shafts, and materials are an artistic composition.",
    citations: [
      "Lowe, T. (2010). Mandelbox notes and Amazing Box fold, fractalforums.com.",
      "Hart, J. C., Sandin, D. J., Kauffman, L. H. (1989). Ray tracing deterministic 3-D fractals. SIGGRAPH Computer Graphics 23(3), 289-296.",
    ],
  },
  "quaternion-julia-4d": {
    index: "04",
    title: "4D Quaternion Julia Sculpture",
    badges: ["NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Quaternion recurrence q <- q^2 + c in H.",
      "XW, YW, ZW Givens rotations act before the W-slice.",
      "A 3D hyperplane slice of the 4D orbit is raymarched.",
    ],
    disclosure: "The quaternion square-plus-c map is the exact recurrence. Escape tests, 4D slicing, and Beer-Lambert absorption are numerical. Chrome materials and studio lighting are an artistic composition of that slice.",
    citations: [
      "Norton, A. (1982). Generation and display of geometric fractals in 3-D. SIGGRAPH Computer Graphics 16(3), 61-67.",
      "Hart, J. C., Sandin, D. J., Kauffman, L. H. (1989). Ray tracing deterministic 3-D fractals. SIGGRAPH Computer Graphics 23(3), 289-296.",
    ],
  },
  "apollonian-crystal-tunnel": {
    index: "05",
    title: "Apollonian Crystal Tunnel",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Sphere inversion x <- c + r^2 (x - c) / |x - c|^2.",
      "Accumulated inversion scale tracks the local Lipschitz factor.",
      "RGB dispersion offsets the sample along the view ray.",
    ],
    disclosure: "Sphere inversions are the exact conformal maps. Distance estimates, dispersion, bloom, and depth of field are a numerical optical model. Crystal materials and tunnel flight are an artistic composition.",
    citations: [
      "Mumford, D., Series, C., Wright, D. (2002). Indra's Pearls: The Vision of Felix Klein. Cambridge University Press.",
      "Maskit, B. (1988). Kleinian Groups. Springer.",
      "Lagarias, J. C., Mallows, C. L., Wilks, A. R. (2002). Beyond the Descartes circle theorem. American Mathematical Monthly 109, 338-361.",
    ],
  },
  "hyperbolic-modular-honeycomb": {
    index: "06",
    title: "Hyperbolic H3 Modular Honeycomb",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Upper half-space H^3 uses the hyperbolic metric ds^2 = (dx^2 + dy^2 + dz^2) / z^2.",
      "Picard-style generators from PSL(2, Z[i]) and PSL(2, Z) fold the cell.",
      "Cusp height and Ford-sphere proxies shade the modular walls.",
    ],
    disclosure: "The modular generators and H^3 metric are the exact group action. Raymarching, cusp glow, and Ford-like spheres are a numerical model of that honeycomb. Arch lighting and palettes are an artistic composition.",
    citations: [
      "Coxeter, H. S. M. (1973). Regular Polytopes. Dover.",
      "Thurston, W. P. (1997). Three-Dimensional Geometry and Topology. Princeton University Press.",
      "Epstein, D. B. A., Petronio, C. (1994). An exposition of Poincare's polyhedron theorem. L'Enseignement Mathematique 40, 113-170.",
    ],
  },
  "lwe-lattice-horizon": {
    index: "07",
    title: "LWE Lattice Horizon",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Unimodular basis B(skew) with det(B) = 1 and dual B* = B^{-T}.",
      "Lattice samples B * (z + e) with hashed error scale sigma.",
      "Babai rounding uses B^{-1}; dual view uses the Fourier reciprocal lattice.",
    ],
    disclosure: "The unimodular shear, det(B) = 1, dual basis, and Babai rounding are exact linear algebra. Gaussian-like hashed error, modulus-q fold shading, and Voronoi distances are a numerical model. Horizon flight, bloom, and palettes are an artistic composition. This is a 3D teaching slice, not a production LWE cryptosystem.",
    citations: [
      "Regev, O. (2005). On lattices, learning with errors, random linear codes, and cryptography. STOC 2005.",
      "NIST (2024). FIPS 203: Module-Lattice-Based Key-Encapsulation Mechanism Standard (ML-KEM).",
      "Lenstra, A. K., Lenstra, H. W., Lovasz, L. (1982). Factoring polynomials with rational coefficients. Mathematische Annalen 261, 515-534.",
    ],
  },
  "delay-differential-silk-attractor": {
    index: "08",
    title: "Delay-Differential Silk Attractor",
    badges: ["NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Mackey-Glass: x'(t) = beta x(t - tau) / (1 + x(t - tau)^n) - gamma x(t).",
      "Ikeda map uses a delayed phase in a 2D optical cavity model.",
      "Takens embedding plots (x(t), x(t - tau), x(t - 2 tau)).",
    ],
    disclosure: "The delay-differential and Ikeda recurrences are integrated numerically on the GPU. Density accumulation, velocity coloring, and silk filaments are a numerical visualization. Ribbon layout and palettes are an artistic composition of that attractor.",
    citations: [
      "Mackey, M. C., Glass, L. (1977). Oscillation and chaos in physiological control systems. Science 197, 287-289.",
      "Ikeda, K. (1979). Multiple-valued stationary state and its instability of the transmitted light by a ring cavity system. Optics Communications 30, 257-261.",
      "Takens, F. (1981). Detecting strange attractors in turbulence. Lecture Notes in Mathematics 898, 366-381.",
    ],
  },
  "supersingular-isogeny-expander": {
    index: "09",
    title: "Supersingular Isogeny Expander",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY"],
    equations: [
      "Vertices are supersingular j-invariants over F_p^2 for p = 11 (mod 12).",
      "Neighbors are roots of the modular polynomial Phi_2(X, Y) = 0.",
      "Lazy walk mass mixes toward the Aut-weighted stationary law pi(j).",
    ],
    disclosure: "The supersingular j-set, Phi_2 neighbor relation, Aut weights, and random-walk probabilities are computed exactly over F_p^2. The 3D constellation layout, arc curvature, and glow are a schematic embedding of that graph, not a geometric realization of the j-line.",
    citations: [
      "Pizer, A. K. (1990). Ramanujan graphs and Hecke operators. Bulletin of the AMS 23, 127-137.",
      "Charles, D., Goren, E., Lauter, K. (2009). Cryptographic hash functions from expander graphs. Journal of Cryptology 22, 93-113.",
    ],
  },
  "fricke-vogt-quasicrystal-cavity": {
    index: "10",
    title: "Fricke-Vogt / KKT Quasicrystal Cavity",
    badges: ["EXACT ALGEBRA", "NUMERICAL MODEL", "ARTISTIC COMPOSITION"],
    equations: [
      "Live invariant I(x,y,z) = x^2 + y^2 + z^2 - 2 x y z - 1.",
      "Fibonacci trace map T(x,y,z) = (y, z, 2 y z - x) preserves I.",
      "The cavity is the clipped level set I(x,y,z) = C.",
    ],
    disclosure: "The Fricke-Vogt cubic and Fibonacci trace map are exact. Raymarch hits, Lyapunov stretch, and escape bands are a numerical model of that surface. Ceramic glass, pinch markers, and lighting are an artistic composition. The live shader uses I = x^2 + y^2 + z^2 - 2 x y z - 1, the half-trace form of the classical Fricke identity.",
    citations: [
      "Kohmoto, M., Kadanoff, L. P., Tang, C. (1983). Localization problem in one dimension: mapping and escape. Physical Review Letters 50, 1870-1872.",
      "Ostlund, S., Pandit, R., Rand, D., Schellnhuber, H. J., Siggia, E. D. (1983). One-dimensional Schrodinger equation with an almost periodic potential. Physical Review Letters 50, 1873-1876.",
      "Roberts, J. A. G. (1996). Escaping orbits in trace maps. Physica A 228, 295-325.",
    ],
  },
  "hqc-syndrome-decoding": {
    index: "11",
    title: "HQC / Quasi-Cyclic Syndrome Decoding",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY"],
    equations: [
      "Parity check H = [rot(h) | I_n] over GF(2).",
      "Syndrome s = H e^T (mod 2).",
      "Decoders: normalized min-sum belief propagation and Gallager bit-flipping.",
    ],
    disclosure: "The quasi-cyclic code, syndrome, and iterative decoder states are exact GF(2) arithmetic. The 3D Tanner ring is a schematic layout of that bipartite graph. Lighting and pulse animation are presentation, not part of the decoder.",
    citations: [
      "Melchor, C. A. et al. (2018-2025). HQC: Hamming Quasi-Cyclic, NIST Round 4 / selected KEM submission.",
      "Gallager, R. G. (1962). Low-density parity-check codes. IRE Transactions on Information Theory 8, 21-28.",
    ],
  },
  "fri-polynomial-folding": {
    index: "12",
    title: "ZK-STARK / FRI Polynomial Folding",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY"],
    equations: [
      "Reed-Solomon evaluations of P(x) on the complex N-th roots of unity.",
      "FRI butterfly: f_next(x^2) = f_even(x^2) + alpha * f_odd(x^2).",
      "Honest degree <= D = N/B - 1 folds to a constant B-point apex.",
    ],
    disclosure: "The complex roots-of-unity evaluations and FRI butterflies are computed exactly in IEEE-754 complex arithmetic. The 3D spectral cascade is a schematic drawing of those layers. This is a geometric FRI demo, not a production finite-field STARK with Merkle openings or Fiat-Shamir queries.",
    citations: [
      "Ben-Sasson, E., Bentov, I., Horesh, Y., Riabzev, M. (2018). Fast Reed-Solomon Interactive Oracle Proofs of Proximity (FRI). ICALP 2018.",
      "Ben-Sasson, E., Bentov, I., Horesh, Y., Riabzev, M. (2018). Scalable, transparent, and post-quantum secure computational integrity. IACR ePrint 2018/046.",
    ],
  },
  "genus2-richelot-humbert": {
    index: "13",
    title: "Genus-2 / Superspecial Richelot Isogenies & Humbert Slice",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY"],
    equations: [
      "Superspecial genus-2 curves over F_p^2 with vanishing Cartier-Manin matrix.",
      "Richelot (2,2)-neighbors from 15 quadratic partitions of the sextic.",
      "A vanishing Richelot determinant splits onto an elliptic product on H_1.",
    ],
    disclosure: "Igusa-Clebsch classes, Richelot neighbors, splitting edges, and walk mass are computed exactly over F_p^2. The translucent Humbert H_1 membrane and Jacobian arches are a schematic 3D embedding of that locus, not a Euclidean model of the genus-2 moduli space.",
    citations: [
      "Richelot, F. J. (1836). De transformatione integralium Abelianorum primi ordinis commentatio. Journal fur die reine und angewandte Mathematik 16, 221-341. Bost, J.-B., Mestre, J.-F. (1988). Moyenne arithmetico-geometrique et periodes des courbes de genre 1 et 2.",
      "Smith, B. (2005). Explicit endomorphisms and correspondences. University of Sydney. Katsura, T., Takashima, K. (2020). Counting superspecial Richelot isogenies and its application to cryptography. ANTS XIV.",
      "Castryck, W., Decru, T. (2022). An efficient key recovery attack on SIDH. EUROCRYPT 2023. Cited here for cryptanalytic context.",
    ],
  },
  "multivariate-quadric-trapdoor": {
    index: "14",
    title: "Multivariate Quadratic Trapdoor (UOV / MAYO)",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "Central forms F_i with Oil-Oil block M_OO = 0.",
      "Public map P(x) = F(T x) for a secret twist T.",
      "Oil restriction: U^T P_i U = 0 and P(o) = 0 on Oil vectors.",
    ],
    disclosure: "The vanishing Oil-Oil block, twist T, and Oil residuals are exact real linear algebra on an R^4 slice. Quadric sheets in R^3 are a schematic embedding of those level sets. Glass, whip animation, and palettes are an artistic composition. This is not production finite-field F_q UOV / MAYO signing.",
    citations: [
      "Kipnis, A., Patarin, J., Goubin, L. (1999). Unbalanced Oil and Vinegar signature schemes. EUROCRYPT 1999.",
      "Beullens, W. (2022). MAYO: practical post-quantum signatures from Oil-and-Vinegar maps. SAC 2021 / ePrint 2021/1144.",
    ],
  },
};

export function scopeFor(slug) {
  return MATH_SCOPE[slug] || null;
}

export function allScopeEntries() {
  return Object.keys(MATH_SCOPE).map((slug) => Object.assign({ slug }, MATH_SCOPE[slug]));
}
