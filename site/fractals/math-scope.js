/* Central math and scope notes for entries 01-18.
 * Plain ASCII. Code MIT, Copyright (c) 2026 Joseph Ball.
 * Educational prose in this module is CC BY 4.0. See LICENSE-CONTENT.
 * MathML source uses ASCII HTML entities so this file stays 0 non-ASCII bytes.
 */

export const SCOPE_BADGES = [
  "EXACT ALGEBRA",
  "EXACT DISCRETE HASH",
  "EXACT INTEGER IDENTITY",
  "EXACT ULTRAMETRIC",
  "ANALYTIC TOY MODEL",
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
      "Julia iteration z <- z^2 + c with escape radius and maxIter.",
      "The stipple is Kleinian-inspired procedural hyperbolic geometry, not Mobius orbit iteration.",
      "Breath shifts c around the slider values. Set Breath to zero to keep c fixed. MATH uses the largest iteration count across the Julia orbits sampled for each pixel.",
    ],
    mathml: [
      "<math display=\"block\"><mi>g</mi><mo>(</mo><mi>z</mi><mo>)</mo><mo>=</mo><mfrac><mrow><mi>a</mi><mi>z</mi><mo>+</mo><mi>b</mi></mrow><mrow><mi>c</mi><mi>z</mi><mo>+</mo><mi>d</mi></mrow></mfrac></math>",
      "<math display=\"block\"><msub><mi>z</mi><mrow><mi>n</mi><mo>+</mo><mn>1</mn></mrow></msub><mo>=</mo><msubsup><mi>z</mi><mi>n</mi><mn>2</mn></msubsup><mo>+</mo><mi>c</mi></math>",
    ],
    latex: "g(z) = \\frac{a z + b}{c z + d},\\qquad z_{n+1} = z_n^2 + c",
    derivation: [
      "The Julia recurrence is the quadratic polynomial map; escape means |z_n| exceeds a fixed radius.",
      "The live shader iterates that quadratic map. It does not iterate a Kleinian Mobius group action.",
      "The stipple field is Kleinian-inspired procedural hyperbolic geometry paired with that Julia iteration.",
      "A Mobius map g(z) = (a z + b) / (c z + d) remains the algebraic background for the classroom discussion, not a live orbit iterator in this viewer.",
    ],
    exactNote: "Exact algebraic identity: the quadratic recurrence z <- z^2 + c. The stipple is procedural, not an iterated Mobius orbit.",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 on the CPU hash path and WebGL2 float32 escape counts, stipple density, and fwidth weights.",
    disclosure: "The Julia recurrence is the exact map being iterated. The stipple is Kleinian-inspired procedural hyperbolic geometry, not actual Mobius group orbit iteration. Pixel escape counts, stipple density, and the stacked-disc column are a numerical model. Twin-spiral framing, palette, and lighting are an artistic composition.",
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
      "The real-axis cuts of atanh(beta z) start at +/- 1/beta and extend outward.",
    ],
    mathml: [
      "<math display=\"block\"><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>)</mo><mo>&mapsto;</mo><mo>(</mo><mn>1</mn><mo>&minus;</mo><mi>a</mi><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mi>y</mi><mo>,</mo><mi>b</mi><mi>x</mi><mo>)</mo></math>",
      "<math display=\"block\"><mi>z</mi><mo>&mapsto;</mo><mi>gain</mi><mo>&sdot;</mo><mi>atanh</mi><mo>(</mo><mi>&beta;</mi><mi>z</mi><mo>)</mo><mo>&minus;</mo><msup><mi>z</mi><mn>2</mn></msup><mo>+</mo><mi>c</mi></math>",
    ],
    latex: "(x,y) \\mapsto (1 - a x^2 + y,\\, b x),\\qquad z \\mapsto \\mathrm{gain}\\,\\mathrm{atanh}(\\beta z) - z^2 + c",
    derivation: [
      "The Henon map is area-contracting when |b| < 1, with Jacobian determinant equal to -b.",
      "The inverse hyperbolic tangent atanh(w) has principal branch cuts on the real axis for |w| >= 1.",
      "With beta = 0.80 the branch points are -1.25 and 1.25. The trap view marks their x coordinates in the warped plane.",
      "The live step composes the Henon warp of the plane with this branched quadratic recurrence.",
    ],
    exactNote: "Exact algebraic identity: the nominal Henon warp, the atanh branch-cut abscissae +/- 1/beta, and the quadratic recurrence; the live shader blends the warp and guards inputs within radius 0.03 of +/-1.",
    numericNote: "Finite-precision evaluation: IEEE-754 / WebGL2 float32 escape-time coloring, finite-time Lyapunov stretch, and trap intensity.",
    disclosure: "A blended Henon warp sets the input. The shader pushes atanh inputs inside radius 0.03 of either pole to the circle boundary, choosing the inner real side at a pole. The stretch proxy uses the nominal recurrence derivative at that guarded input and omits the projection derivative. Totem layout and palette are an artistic composition.",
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
    mathml: [
      "<math display=\"block\"><mi>v</mi><mo>&mapsto;</mo><mn>2</mn><mi>clamp</mi><mo>(</mo><mi>v</mi><mo>,</mo><mo>&minus;</mo><mn>1</mn><mo>,</mo><mn>1</mn><mo>)</mo><mo>&minus;</mo><mi>v</mi></math>",
      "<math display=\"block\"><mi>v</mi><mo>&mapsto;</mo><mi>scale</mi><mo>&sdot;</mo><mi>v</mi><mo>+</mo><mi>c</mi></math>",
    ],
    latex: "v \\mapsto 2\\,\\mathrm{clamp}(v,-1,1) - v,\\qquad v \\mapsto \\mathrm{scale}\\, v + c",
    derivation: [
      "The box fold reflects any coordinate outside [-1, 1] back across the nearer face.",
      "Below minR multiply by 1/minR^2. Between minR and 1 invert by multiplying by 1/|v|^2. Outside, leave v unchanged.",
      "Each fold multiplies a running derivative that becomes the Mandelbox distance estimator.",
      "Step clamping mitigates numerical overshoot when fold twist is nonzero. That clamp does not automatically establish a globally conservative distance estimator.",
    ],
    exactNote: "Exact algebraic identity: the box-fold and sphere-fold recurrences that define the Mandelbox map.",
    numericNote: "Finite-precision evaluation: WebGL2 float32 raymarch of the distance estimator, ambient occlusion, and fold-twist step clamps that mitigate overshoot.",
    disclosure: "The Mandelbox fold rules are the exact recurrence. The live image is a numerical raymarch of that distance estimator, with optional fold twist. Step clamping mitigates numerical overshoot and does not automatically establish a globally conservative distance estimator. Cathedral architecture, volumetric shafts, and materials are an artistic composition.",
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
      "Set W on the sampled point, then rotate the 4D seed in the XW, YW and ZW planes before iterating.",
      "A 3D hyperplane slice is one way to visualize the 4D orbit; other representations are possible.",
    ],
    mathml: [
      "<math display=\"block\"><msub><mi>q</mi><mrow><mi>n</mi><mo>+</mo><mn>1</mn></mrow></msub><mo>=</mo><msubsup><mi>q</mi><mi>n</mi><mn>2</mn></msubsup><mo>+</mo><mi>c</mi><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>q</mi><mo>,</mo><mi>c</mi><mo>&isin;</mo><mi mathvariant=\"double-struck\">H</mi></math>",
    ],
    latex: "q_{n+1} = q_n^2 + c,\\qquad q,c \\in \\mathbb{H}",
    derivation: [
      "Quaternion multiplication is associative and noncommutative, with q^2 = (a^2 - |v|^2) + 2 a v.",
      "The Julia recurrence therefore mixes the scalar and vector parts at every step.",
      "A Givens rotation in an XW, YW, or ZW plane is an orthogonal 4D change of slice before projection.",
      "The live sculpture is one numerical 3D hyperplane slice of that 4D orbit, not a closed-form algebraic surface. A 3D slice is one visualization of a 4D set, among other possible representations.",
      "The shader update dq = 2.0 * qMul(q, dq) is a scalar derivative-growth bound, not the exact noncommutative directional derivative Df_q[h] = qh + hq.",
    ],
    exactNote: "Exact algebraic identity: the quaternion square-plus-c map in H and the Givens hyperplane rotations.",
    numericNote: "Finite-precision evaluation: WebGL2 float32 escape tests, 4D slicing, Beer-Lambert absorption, and a scalar derivative-growth bound for the distance estimator.",
    disclosure: "The quaternion square-plus-c map is the exact recurrence. The live dq update is a scalar derivative-growth bound, not the exact noncommutative quaternion directional derivative Df_q[h] = qh + hq. Escape tests, 4D slicing, and Beer-Lambert absorption are numerical. A 3D hyperplane slice is one way to visualize the 4D set. Chrome materials and studio lighting are an artistic composition of that slice.",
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
      "The periodic viewer fold uses a capped inversion scale.",
      "Red and blue sample perturbed reflection directions. Green keeps the original reflection.",
    ],
    mathml: [
      "<math display=\"block\"><mi>x</mi><mo>&mapsto;</mo><mi>c</mi><mo>+</mo><msup><mi>r</mi><mn>2</mn></msup><mfrac><mrow><mi>x</mi><mo>&minus;</mo><mi>c</mi></mrow><msup><mrow><mo>|</mo><mi>x</mi><mo>&minus;</mo><mi>c</mi><mo>|</mo></mrow><mn>2</mn></msup></mfrac></math>",
    ],
    latex: "x \\mapsto c + r^2 \\frac{x-c}{|x-c|^2}",
    derivation: [
      "Inversion in the sphere of center c and radius r sends x to c + r^2 (x - c) / |x - c|^2.",
      "The map is conformal and involutive: applying it twice returns the original point.",
      "The ideal local scale is r^2 / |x - c|^2. The viewer wraps coordinates to [-1,1) and multiplies by invScale / max(|z|^2, 0.065). Inside the cap this is a linear scaling.",
      "The capped fold is a rendering model. The color split is a separate lighting effect.",
    ],
    exactNote: "Exact algebraic identity: sphere inversion as a conformal involution of R^3 union {infinity}.",
    numericNote: "Finite-precision evaluation: WebGL2 float32 distance estimates, RGB dispersion, bloom, and depth of field.",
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
    mathml: [
      "<math display=\"block\"><mi>d</mi><msup><mi>s</mi><mn>2</mn></msup><mo>=</mo><mfrac><mrow><mi>d</mi><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mi>d</mi><msup><mi>y</mi><mn>2</mn></msup><mo>+</mo><mi>d</mi><msup><mi>z</mi><mn>2</mn></msup></mrow><msup><mi>z</mi><mn>2</mn></msup></mfrac></math>",
    ],
    latex: "ds^2 = \\frac{dx^2 + dy^2 + dz^2}{z^2}",
    derivation: [
      "Upper half-space H^3 = {(x, y, z) : z > 0} carries the metric ds^2 = (dx^2 + dy^2 + dz^2) / z^2.",
      "The isometry group contains PSL(2, C); the Picard group is the arithmetic subgroup PSL(2, Z[i]).",
      "The display combines translations, absolute-value reflections and inversion. The modular view extrudes a 2D fold.",
      "Cusp height 1/z and Ford-sphere proxies are numerical shades of that exact hyperbolic geometry.",
      "The same fold is a hyperbolic-geometry, geometric-group-theory, and arithmetic-groups example: PSL(2, Z) and PSL(2, Z[i]) act on H^3.",
    ],
    exactNote: "Exact algebraic identity: the H^3 metric and the modular / Picard generator action.",
    numericNote: "Finite-precision evaluation: WebGL2 float32 raymarching, cusp glow, and Ford-like sphere proxies.",
    disclosure: "The H^3 metric is exact. The reflected and twisted display is inspired by the modular and Picard groups. This instrument is cross-listed under hyperbolic geometry, geometric group theory, and arithmetic groups. Raymarching, cusp glow, and Ford-like spheres are a numerical model of that honeycomb. Arch lighting and palettes are an artistic composition.",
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
      "Real volume-preserving basis B(skew) with det(B) = 1 and dual B* = B^{-T}.",
      "Toy sites y = B * z + e with bounded deterministic jitter e controlled by sigma.",
      "Basis-coordinate rounding uses B^{-1}; dual view uses the Fourier reciprocal lattice.",
      "Research experiment EXP-07-001 studies exact integer unimodular shears B = B_0 * U (|det U| = 1) with true ambient noise y = B*z + e across coordinate rounding, Babai nearest-plane, Gauss/LLL-reduced Babai, and exact CVP enumeration.",
    ],
    mathml: [
      "<math display=\"block\"><mi>det</mi><mo>(</mo><mi>B</mi><mo>)</mo><mo>=</mo><mn>1</mn><mo>,</mo><mspace width=\"0.8em\"></mspace><msup><mi>B</mi><mo>*</mo></msup><mo>=</mo><msup><mi>B</mi><mrow><mo>&minus;</mo><mi>T</mi></mrow></msup></math>",
      "<math display=\"block\"><msup><mi>B</mi><mi>T</mi></msup><msup><mi>B</mi><mo>*</mo></msup><mo>=</mo><mi>I</mi></math>",
      "<math display=\"block\"><mi>y</mi><mo>=</mo><mi>B</mi><mi>z</mi><mo>+</mo><mi>e</mi></math>",
    ],
    latex: "\\det(B) = 1,\\qquad B^* = B^{-T},\\qquad B^T B^* = I,\\qquad y = B z + e",
    derivation: [
      "Write B = U L with unimodular triangular factors, so det(U) = det(L) = 1 and therefore det(B) = 1.",
      "The dual basis is defined by B* = B^{-T}, which is the unique matrix satisfying B^T B* = I.",
      "Indeed B^T B* = B^T (B^{-1})^T = (B^{-1} B)^T = I.",
      "Basis-coordinate rounding maps a target t to B * round(B^{-1} t). That lattice-coordinate approximation is not exact Euclidean closest-vector CVP on a skewed basis.",
      "Deterministic hashed error e of scale sigma perturbs lattice sites y = B * z + e directly in ambient space; that noise is a numerical model, not part of the dual identity.",
      "The live shear has det(B) = 1 as a real matrix. That is distinct from an integer unimodular basis change in GL(3, Z), and distinct from finite-field LWE over Z_q.",
    ],
    exactNote: "Exact algebraic identity: det(B) = 1, B* = B^{-T}, and dual orthogonality B^T B* = I.",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 CPU checks at 1e-12, and WebGL2 float32 distances, continuous q mirror folding, and bounded deterministic jitter. Raymarch steps use the Frobenius bound ||B||_2 <= ||B||_F.",
    disclosure: "The real det(B) = 1 shear, dual basis, and basis-coordinate rounding are linear algebra on this teaching slice. Basis-coordinate rounding is not exact Euclidean CVP for skewed bases. Integer unimodular basis changes and finite-field LWE over Z_q are different objects. In lattice space the q control blends in a triangle-wave mirror fold. The shader adds bounded jitter to the sites. The shader's 27-neighbor GPU nearest-site search is a local nearest-site approximation, distinct from the CPU exact CVP solvers in EXP-07-001. This is a 3D teaching slice, not a production LWE cryptosystem.",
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
      "Ikeda uses the current squared radius for phase. A past x supplies the display depth only.",
      "Delay-coordinate visualization plots (x(t), x(t - tau), x(t - 2 tau)).",
    ],
    mathml: [
      "<math display=\"block\"><msup><mi>x</mi><mo>&prime;</mo></msup><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo><mi>&beta;</mi><mfrac><mrow><mi>x</mi><mo>(</mo><mi>t</mi><mo>&minus;</mo><mi>&tau;</mi><mo>)</mo></mrow><mrow><mn>1</mn><mo>+</mo><mi>x</mi><mo>(</mo><mi>t</mi><mo>&minus;</mo><mi>&tau;</mi><mo>)</mo><msup><mrow></mrow><mi>n</mi></msup></mrow></mfrac><mo>&minus;</mo><mi>&gamma;</mi><mi>x</mi><mo>(</mo><mi>t</mi><mo>)</mo></math>",
      "<math display=\"block\"><mo>(</mo><mi>x</mi><mo>(</mo><mi>t</mi><mo>)</mo><mo>,</mo><mi>x</mi><mo>(</mo><mi>t</mi><mo>&minus;</mo><mi>&tau;</mi><mo>)</mo><mo>,</mo><mi>x</mi><mo>(</mo><mi>t</mi><mo>&minus;</mo><mn>2</mn><mi>&tau;</mi><mo>)</mo><mo>)</mo></math>",
    ],
    latex: "x'(t) = \\beta \\frac{x(t-\\tau)}{1 + x(t-\\tau)^n} - \\gamma x(t)",
    derivation: [
      "Mackey-Glass is a scalar delay-differential equation: the production term depends on x(t - tau).",
      "The linear damping -gamma x(t) competes with that delayed nonlinear production.",
      "The Mackey-Glass and sine plots use delay coordinates (x(t), x(t - tau), x(t - 2 tau)). That visualization is distinct from the formal hypotheses of Takens' embedding theorem, which needs a smooth compact manifold, a generic observation, and sufficient embedding dimension.",
      "For slider u, Mackey-Glass delay is 9 + 6.4u and sine delay is 7.5 + 5.6u. Ikeda depth samples 6 + 5u steps back. Chua uses beta = 24 + 3.4u.",
      "RK4 staging uses one linearly interpolated history sample per step. That is not a claim of 4th-order DDE convergence across continuous delays.",
    ],
    exactNote: "Exact algebraic identity: the Mackey-Glass vector field. The delay-coordinate map is a visualization, not by itself a verification of Takens' embedding hypotheses.",
    numericNote: "Finite-precision evaluation: CPU float64/float32 integration with interpolated delay history, then GPU density accumulation and velocity coloring.",
    disclosure: "The delay-differential and Ikeda recurrences are integrated numerically on the CPU. The GPU renders the history buffer. Each DDE step holds the interpolated history sample fixed across RK stages. Fourth-order DDE convergence is not assumed. The delay-coordinate plot does not by itself check Takens' embedding hypotheses. Ribbon layout and palettes are an artistic composition of that attractor.",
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
    mathml: [
      "<math display=\"block\"><msub><mi>&Phi;</mi><mn>2</mn></msub><mo>(</mo><mi>X</mi><mo>,</mo><mi>Y</mi><mo>)</mo><mo>=</mo><mn>0</mn></math>",
      "<math display=\"block\"><mo>|</mo><mi>V</mi><mo>|</mo><mo>=</mo><mo>&lfloor;</mo><mi>p</mi><mo>/</mo><mn>12</mn><mo>&rfloor;</mo><mo>+</mo><msub><mi>e</mi><mn>2</mn></msub><mo>+</mo><msub><mi>e</mi><mn>3</mn></msub></math>",
    ],
    latex: "\\Phi_2(X,Y) = 0,\\qquad |V| = \\lfloor p/12 \\rfloor + e_2 + e_3",
    derivation: [
      "For p = 11 (mod 12), every supersingular j-invariant of elliptic curves lives in F_p^2.",
      "The classical count is |V| = floor(p/12) + e_2 + e_3. It simplifies to floor(p/12) only when p == 1 (mod 12), and adds 1 or 2 extra vertices for p == 5, 7, 11 (mod 12).",
      "The live primes satisfy p == 11 (mod 12), so e_2 = e_3 = 1 and |V| = floor(p/12) + 2, including the extra Aut-weighted classes at j = 0 and j = 1728.",
      "A 2-isogeny neighbor is a root of Phi_2(j, Y) = 0; counting multiplicity, each vertex has 3 neighbor slots.",
      "The lazy random walk therefore has degree multiplicity sum 3, and mixes toward pi(j) proportional to 1/|Aut(E_j)|.",
    ],
    exactNote: "Exact algebraic identity: the supersingular j-set, Phi_2 neighbor relation, |V| = floor(p/12)+e_2+e_3 (equal to floor(p/12)+2 for the live primes p == 11 (mod 12)), and degree multiplicity 3.",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 walk mass and TV(t); the 3D constellation layout is schematic, not a geometric j-line.",
    disclosure: "The j-set and Phi_2 neighbor relation use finite-field arithmetic over F_p^2. Automorphism orders are integer counts. Reciprocal weights and normalized walk probabilities are real-valued float64 numbers. The 3D constellation layout, arc curvature, and glow are a schematic embedding of that graph, not a geometric realization of the j-line.",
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
    mathml: [
      "<math display=\"block\"><mi>I</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>,</mo><mi>z</mi><mo>)</mo><mo>=</mo><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><msup><mi>y</mi><mn>2</mn></msup><mo>+</mo><msup><mi>z</mi><mn>2</mn></msup><mo>&minus;</mo><mn>2</mn><mi>x</mi><mi>y</mi><mi>z</mi><mo>&minus;</mo><mn>1</mn></math>",
      "<math display=\"block\"><mi>T</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>,</mo><mi>z</mi><mo>)</mo><mo>=</mo><mo>(</mo><mi>y</mi><mo>,</mo><mi>z</mi><mo>,</mo><mn>2</mn><mi>y</mi><mi>z</mi><mo>&minus;</mo><mi>x</mi><mo>)</mo><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>I</mi><mo>(</mo><mi>T</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>,</mo><mi>z</mi><mo>)</mo><mo>)</mo><mo>=</mo><mi>I</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>,</mo><mi>z</mi><mo>)</mo></math>",
    ],
    latex: "I(x,y,z) = x^2 + y^2 + z^2 - 2 x y z - 1,\\qquad T(x,y,z) = (y, z, 2 y z - x),\\qquad I(T(x,y,z)) = I(x,y,z)",
    derivation: [
      "Let T(x, y, z) = (y, z, 2 y z - x) and I(x, y, z) = x^2 + y^2 + z^2 - 2 x y z - 1.",
      "Substitute: I(T(x,y,z)) = y^2 + z^2 + (2 y z - x)^2 - 2 y z (2 y z - x) - 1.",
      "Expand (2 y z - x)^2 = 4 y^2 z^2 - 4 x y z + x^2 and 2 y z (2 y z - x) = 4 y^2 z^2 - 2 x y z.",
      "The 4 y^2 z^2 terms cancel, leaving x^2 + y^2 + z^2 - 2 x y z - 1, which is I(x, y, z).",
      "Therefore I(T(x,y,z)) = I(x,y,z) as a polynomial identity, independent of floating-point evaluation.",
    ],
    exactNote: "Exact algebraic identity: I(T(x,y,z)) = I(x,y,z) as a polynomial identity over Z[x,y,z].",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 CPU residual |I(T)-I| at 1e-12, and WebGL2 float32 raymarch hits on the level set I = C.",
    disclosure: "The Fricke-Vogt cubic and Fibonacci trace map are exact. Raymarch hits, Lyapunov stretch, and escape bands are a numerical model of that surface. Ceramic glass, pinch markers, and lighting are an artistic composition. The live shader uses I = x^2 + y^2 + z^2 - 2 x y z - 1, the half-trace form of the classical Fricke identity. Convention: the cavity level is C = V^2 with V >= 0. Where a source writes the level as lambda^2 / 4, this viewer uses lambda = 2 V, so lambda = 0.9 corresponds to V = 0.45 and C = 0.2025.",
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
    mathml: [
      "<math display=\"block\"><mi>H</mi><mo>=</mo><mo>[</mo><mi>rot</mi><mo>(</mo><mi>h</mi><mo>)</mo><mo>|</mo><msub><mi>I</mi><mi>n</mi></msub><mo>]</mo><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>s</mi><mo>=</mo><mi>H</mi><msup><mi>e</mi><mi>T</mi></msup><mspace width=\"0.4em\"></mspace><mo>(</mo><mi>mod</mi><mspace width=\"0.3em\"></mspace><mn>2</mn><mo>)</mo></math>",
    ],
    latex: "H = [\\mathrm{rot}(h) \\mid I_n],\\qquad s = H e^T \\pmod{2}",
    derivation: [
      "The ring is F_2[X] / (X^n - 1). The sparse polynomial h generates the circulant block rot(h).",
      "The parity-check matrix is H = [rot(h) | I_n], so H has n rows and 2n columns.",
      "For an error vector e in {0,1}^{2n}, the syndrome is the matrix-vector product s = H e^T over GF(2).",
      "Linearity: s(e + e') = s(e) + s(e') (mod 2), because matrix multiplication distributes over XOR.",
      "A decoder seeks a low-weight eHat with the same syndrome; residual s_res = H eHat^T + s vanishes on a successful lock.",
    ],
    exactNote: "Exact algebraic identity: GF(2) linearity of s = H e^T and the quasi-cyclic parity-check layout.",
    numericNote: "Finite-precision evaluation: min-sum LLRs use IEEE-754 floats; hard decisions and syndrome bits remain exact mod 2. The 3D Tanner ring is schematic.",
    disclosure: "The quasi-cyclic code and syndrome are exact GF(2) arithmetic. The iterative min-sum decoder computes with JavaScript numbers and stores q, r and L in Float32Array buffers. Decisions are bits and syndrome checks use GF(2). The 3D Tanner ring is a schematic layout of that bipartite graph. Lighting and pulse animation are presentation, not part of the decoder.",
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
    mathml: [
      "<math display=\"block\"><msub><mi>f</mi><mi>even</mi></msub><mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>)</mo><mo>=</mo><mfrac><mn>1</mn><mn>2</mn></mfrac><mo>(</mo><mi>f</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>+</mo><mi>f</mi><mo>(</mo><mo>&minus;</mo><mi>x</mi><mo>)</mo><mo>)</mo></math>",
      "<math display=\"block\"><msub><mi>f</mi><mi>next</mi></msub><mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>)</mo><mo>=</mo><msub><mi>f</mi><mi>even</mi></msub><mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>)</mo><mo>+</mo><mi>&alpha;</mi><msub><mi>f</mi><mi>odd</mi></msub><mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>)</mo></math>",
    ],
    latex: "f_{\\mathrm{even}}(x^2) = \\tfrac12 (f(x)+f(-x)),\\qquad f_{\\mathrm{next}}(x^2) = f_{\\mathrm{even}}(x^2) + \\alpha f_{\\mathrm{odd}}(x^2)",
    derivation: [
      "Write f(x) = f_even(x^2) + x f_odd(x^2). Then f(-x) = f_even(x^2) - x f_odd(x^2).",
      "Solving the 2x2 antipodal system recovers f_even(x^2) = (f(x) + f(-x))/2 and f_odd(x^2) = (f(x) - f(-x))/(2x).",
      "The FRI fold is the random linear combination f_next = f_even + alpha f_odd, which halves the domain size.",
      "If deg(f) <= D, then deg(f_even) and deg(f_odd) are at most floor(D/2), so each honest fold halves the degree bound.",
      "After R = log2(N/B) honest folds the remaining B evaluations of a degree-0 polynomial are constant; a single-leaf evaluation corruption breaks that apex.",
      "Layer discrepancy |live - honest| is an oracle-reference teaching diagnostic. A real FRI verifier does not hold the honest polynomial.",
    ],
    exactNote: "Exact algebraic identity: the even/odd decomposition and degree-halving FRI fold of a low-degree polynomial.",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 complex roots-of-unity arithmetic; honest apex std ~ 0 within 1e-11. This is a geometric demo, not a finite-field STARK.",
    disclosure: "The FRI butterfly folding identity over C is algebraically exact, while the WebGL2 viewer evaluates complex roots-of-unity samples and layers numerically in approximate IEEE-754 floating-point arithmetic. The 3D spectral cascade is a schematic drawing of those layers. This is a geometric FRI demo, not a production finite-field STARK with Merkle openings or Fiat-Shamir queries.",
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
    mathml: [
      "<math display=\"block\"><mi>&iota;</mi><mo>:</mo><mi>Jac</mi><mo>(</mo><mi>C</mi><mo>)</mo><mo>&mapsto;</mo><mi>A</mi><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>ker</mi><mo>(</mo><mi>&iota;</mi><mo>)</mo><mo>&sube;</mo><mi>Jac</mi><mo>(</mo><mi>C</mi><mo>)</mo><mo>[</mo><mn>2</mn><mo>]</mo></math>",
      "<math display=\"block\"><mi>&delta;</mi><mo>=</mo><mn>0</mn><mo>&Implies;</mo><mi>A</mi><mo>&cong;</mo><msub><mi>E</mi><mn>1</mn></msub><mo>&times;</mo><msub><mi>E</mi><mn>2</mn></msub></math>",
    ],
    latex: "\\ker(\\iota) \\subseteq \\mathrm{Jac}(C)[2],\\qquad \\delta = 0 \\implies A \\cong E_1 \\times E_2",
    derivation: [
      "A genus-2 curve C has Jacobian Jac(C), a principally polarized abelian surface.",
      "A Richelot isogeny is a (2,2)-isogeny whose kernel is a maximal isotropic subgroup of Jac(C)[2].",
      "Those kernels correspond to quadratic partitions of the sextic defining C; there are 15 such partitions.",
      "Let A be the target principally polarized abelian surface. When delta vanishes, A splits as an elliptic product E_1 x E_2 on H_1.",
      "Walk mass on the finite graph is a probability vector, so each lazy step preserves sum_v mu(v) = 1.",
    ],
    exactNote: "Exact algebraic identity: Richelot (2,2)-neighbors over F_p^2, splitting when delta = 0, and probability conservation sum(mu) = 1.",
    numericNote: "Finite-precision evaluation: IEEE-754 float64 walk mass at 1e-12. The Humbert membrane is a schematic 3D embedding, not a Euclidean moduli space.",
    disclosure: "Igusa-Clebsch classes, Richelot neighbors, and splitting edges are computed exactly over F_p^2. The walk mass is a real-valued float64 probability vector on the displayed graph. That display graph adds edges from Jacobian vertices only and does not enumerate edges that start at a product vertex, so it is a projected incidence graph, not the full Richelot correspondence. The translucent Humbert H_1 membrane and Jacobian arches are a schematic 3D embedding of that locus, not a Euclidean model of the genus-2 moduli space.",
    citations: [
      "Richelot, F. J. (1836). De transformatione integralium Abelianorum primi ordinis commentatio. Journal fur die reine und angewandte Mathematik 16, 221-341. Bost, J.-B., Mestre, J.-F. (1988). Moyenne arithmetico-geometrique et periodes des courbes de genre 1 et 2.",
      "Smith, B. (2005). Explicit endomorphisms and correspondences. University of Sydney. Katsura, T., Takashima, K. (2020). Counting superspecial Richelot isogenies and its application to cryptography. ANTS XIV.",
      "Castryck, W., Decru, T. (2022). An efficient key recovery attack on SIDH. EUROCRYPT 2023. Cited here for cryptanalytic context.",
    ],
  },
  "multivariate-quadric-trapdoor": {
    index: "14",
    title: "Multivariate Quadratic Trapdoor (toy UOV-style slice)",
    badges: ["EXACT ALGEBRA", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "Central forms F_i with Oil-Oil block M_OO = 0.",
      "Public map P(x) = F(T x) for a secret twist T.",
      "For a secret Oil basis E, set U = T^(-1) E. Then U^T P_i U = 0 and P(U a) = 0 for every coefficient vector a.",
    ],
    mathml: [
      "<math display=\"block\"><msub><mi>M</mi><mrow><mi>O</mi><mi>O</mi></mrow></msub><mo>=</mo><mn>0</mn><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>P</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><mi>F</mi><mo>(</mo><mi>T</mi><mi>x</mi><mo>)</mo></math>",
      "<math display=\"block\"><msup><mi>U</mi><mi>T</mi></msup><msub><mi>P</mi><mi>i</mi></msub><mi>U</mi><mo>=</mo><mn>0</mn><mo>,</mo><mspace width=\"0.6em\"></mspace><mi>P</mi><mo>(</mo><mi>U</mi><mi>a</mi><mo>)</mo><mo>=</mo><mn>0</mn></math>",
    ],
    latex: "M_{OO} = 0,\\qquad P(x) = F(T x),\\qquad U^T P_i U = 0,\\qquad P(U a) = 0",
    derivation: [
      "In the secret frame the central forms F_i have vanishing Oil-Oil block, so F_i(o) = 0 for every Oil vector o.",
      "The polar identity then gives o^T M_i o' = 0 for Oil vectors o, o', which is the matrix statement E^T F_i E = 0 for a secret Oil basis E.",
      "The public map is P(x) = F(T x) for a secret invertible twist T.",
      "Use U = T^(-1) E in public coordinates. For the quadratic blocks, U^T P_i U = E^T F_i E = 0. The hidden plane is the span of U.",
      "A nonzero twist mixes Oil into Vinegar, so the public |M_OO| is no longer numerically zero even though the secret restriction remains an exact identity.",
    ],
    exactNote: "Exact algebraic identity: secret M_OO = 0, F(o) = 0 on Oil, and U^T P_i U = 0 for the public basis U = T^(-1) E.",
    numericNote: "Finite-precision evaluation: float64 residuals with a 1e-9 solve tolerance and a 1e-12 determinant guard, and WebGL2 float32 raymarch of the R^3 quadric slice. This is not production F_q signing.",
    disclosure: "The Oil restriction is an algebraic identity over the reals. The viewer measures its residuals in float64 on an R^4 model. The verified hidden Oil subspace has integer dimension dim(O) = 2. The toy mix is inspired by MAYO. The readout 2 - w is a schematic width. Quadric sheets in R^3 are a schematic embedding of those level sets. Glass, whip animation, and palettes are an artistic composition. This is not production finite-field F_q UOV / MAYO signing.",
    citations: [
      "Kipnis, A., Patarin, J., Goubin, L. (1999). Unbalanced Oil and Vinegar signature schemes. EUROCRYPT 1999.",
      "Beullens, W. (2022). MAYO: practical post-quantum signatures from Oil-and-Vinegar maps. SAC 2021 / ePrint 2021/1144.",
      "NIST IR 8610 (May 2026). Status Report on the Second Round of the Additional Digital Signature Schemes for the NIST Post-Quantum Cryptography Standardization Process.",
    ],
  },
  "slh-dsa-hypertree": {
    index: "15",
    title: "SLH-DSA / SPHINCS+ Hypertree (FIPS 205)",
    badges: ["EXACT DISCRETE HASH", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "Merkle parent digest: H(left || right) ascending d layers to public root R.",
      "WOTS+ toy chain: c_{k+1} = F(c_k, k+1), where the toy F takes only the step number k+1 and the leaf index enters the seed; real WOTS+ uses a full hash address.",
      "FORS toy reuse leakage: P_exposed = 1 - (1 - 1/2^d)^(s - 1), where s is the total number of signatures including the current one, so s - 1 counts the earlier signatures.",
    ],
    mathml: [
      "<math display=\"block\"><msub><mi>h</mi><mrow><mi>i</mi><mo>,</mo><mi>j</mi></mrow></msub><mo>=</mo><mi>H</mi><mo>(</mo><msub><mi>h</mi><mrow><mi>i</mi><mo>-</mo><mn>1</mn><mo>,</mo><mn>2</mn><mi>j</mi></mrow></msub><mo>&#x2225;</mo><msub><mi>h</mi><mrow><mi>i</mi><mo>-</mo><mn>1</mn><mo>,</mo><mn>2</mn><mi>j</mi><mo>+</mo><mn>1</mn></mrow></msub><mo>)</mo></math>",
    ],
    latex: String.raw`h_{i,j} = H(h_{i-1,2j} \parallel h_{i-1,2j+1}),\qquad P_{\text{exp}} = 1 - (1 - 2^{-d})^{s-1}`,
    derivation: [
      "A binary Merkle tree commits to 2^d one-time or few-time public keys under a single root hash R.",
      "Each authentication path supplies d sibling digests so any verifier reconstructs R in O(d) hash calls.",
      "SLH-DSA (FIPS 205) stacks XMSS trees into a stateless hypertree over FORS few-time signature forests so signers never maintain mutable state.",
      "Reusing a small FORS leaf subset reveals more authentication paths; production FIPS 205 uses randomized indexing over huge hypertrees to keep reuse negligible.",
    ],
    exactNote: "Exact uint32 toy Merkle root and authentication-path verification in math.js and cli/kernels.mjs.",
    numericNote: "WebGL2 float32 raymarch renders a 3D folded hypertree schematic. The fold mirrors in both x and z, so it draws up to 4^d branch tips, while the metrics count the 2^d leaves of the binary Merkle tree. The highlighted branches use the same FORS exposure formula as the readout, 1 - (1 - 1/2^d)^round(12 * reuse); the fraction of highlighted branches follows it approximately because the branch ids are close to uniform. Not production SHA-256 / SHAKE256 FIPS 205 signing.",
    disclosure: "Toy educational values; no real-world cryptanalytic break is claimed. Contrasts stateless FIPS 205 hypertrees against stateful XMSS/LMS in NIST SP 800-208.",
    citations: [
      "NIST FIPS 205 (Aug 2024). Stateless Hash-Based Digital Signature Standard (SLH-DSA). https://csrc.nist.gov/pubs/fips/205/final",
      "NIST SP 800-208 (Oct 2020). Recommendation for Stateful Hash-Based Signature Schemes (XMSS / LMS). https://csrc.nist.gov/pubs/sp/800/208/final",
      "Bernstein, D. J. et al. (2019). The SPHINCS+ Signature Framework. ACM CCS 2019.",
    ],
  },
  "falcon-fndsa-lattice": {
    index: "16",
    title: "Falcon / FN-DSA Lattice Trapdoor (FIPS 206 in development)",
    badges: ["EXACT INTEGER IDENTITY", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "NTRU trapdoor identity: f*G - g*F = q, on a 2D integer toy basis with f = 111 and g = 110.",
      "Orthogonality defect: delta(B) = (||b1|| * ||b2||) / |det(B)| >= 1.",
      "Discrete Gaussian distribution (background theory only; no sampler or density is evaluated): D_{Lambda, sigma}(x) proportional to exp(-||x||^2 / (2*sigma^2)). The anisotropy readout is a heuristic index from the orthogonality defect and sigma.",
    ],
    mathml: [
      "<math display=\"block\"><mi>f</mi><mi>G</mi><mo>-</mo><mi>g</mi><mi>F</mi><mo>=</mo><mi>q</mi><mo>,</mo><mspace width=\"0.6em\"/><mi>&#x03B4;</mi><mo>(</mo><mi>B</mi><mo>)</mo><mo>=</mo><mfrac><mrow><mo>&#x2225;</mo><msub><mi>b</mi><mn>1</mn></msub><mo>&#x2225;</mo><mo>&#x2225;</mo><msub><mi>b</mi><mn>2</mn></msub><mo>&#x2225;</mo></mrow><mrow><mo>|</mo><mo>det</mo><mo>(</mo><mi>B</mi><mo>)</mo><mo>|</mo></mrow></mfrac></math>",
    ],
    latex: String.raw`fG - gF = q,\qquad \delta(B) = \frac{\|b_1\|\|b_2\|}{|\det(B)|}`,
    derivation: [
      "Falcon / FN-DSA uses a short secret NTRU basis (f, g; F, G) satisfying the exact determinant identity f*G - g*F = q.",
      "Naive Babai rounding on a skewed basis produces signatures shaped like the basis parallelepiped, leaking secret basis directions over many signatures.",
      "Fast Fourier Orthogonalization (FFO) with discrete Gaussian sampling produces spherical distributions independent of the secret basis geometry.",
    ],
    exactNote: "Exact integer determinant identity f*G - g*F = q on the constructed integer NTRU basis (f, g; F, G) in math.js. Gram-Schmidt norms are evaluated in IEEE-754 Float64.",
    numericNote: "The continuous viewer skew slider applies a schematic geometric shear (not an exact integer unimodular basis transformation at non-integer skew) in a 3D WebGL2 Float32 slice. The rendered scene is a 3D cubic grid of lattice points with a schematic leak shade driven by skew and sigma; it is not the 2D integer NTRU basis that the readouts measure. Production FN-DSA uses degree n = 512 or 1024 over Z[x]/(x^n + 1).",
    disclosure: "Toy educational values; no real-world cryptanalytic break is claimed. FIPS 206 (FN-DSA / FALCON) is in NIST development following selection in NIST IR 8413.",
    citations: [
      "NIST FIPS 206 (in development; selected in NIST IR 8413). FFT over NTRU-Lattice-Based Digital Signature Algorithm (FN-DSA / FALCON).",
      "Fouque, P.-A. et al. (2020). FALCON: Fast-Fourier Lattice-based Compact Signatures over NTRU. NIST PQC Round 3 Specification.",
      "Gentry, C., Peikert, C., Vaikuntanathan, V. (2008). Trapdoors for Hard Lattices and New Cryptographic Constructions. STOC 2008.",
    ],
  },
  "fhe-noise-budget-cliff": {
    index: "17",
    title: "FHE Noise-Budget Cliff (BFV-style toy model)",
    badges: ["ANALYTIC TOY MODEL", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "Toy growth: e = e_0 * 2.15^L_eff, where L_eff = L * (1 - 0.65 * bootstrap). This models an earlier refresh.",
      "Remaining noise budget (bits): B(L) = max(0, log2((Q/(2t)) / e(L))), with Q = 65536, t = 16, Delta = Q/t = 4096 and Q/(2t) = 2048.",
      "Illustrative budget indicator: B(L) > 0 when e(L) < Q/(2t); clean decoding requires both withinBudget and observed toy roundTripOk.",
    ],
    mathml: [
      "<math display=\"block\"><mi>e</mi><mo>(</mo><mi>L</mi><mo>)</mo><mo>=</mo><msub><mi>e</mi><mn>0</mn></msub><msup><mn>2.15</mn><msub><mi>L</mi><mi>eff</mi></msub></msup><mo>,</mo><mspace width=\"0.5em\"></mspace><msub><mi>L</mi><mi>eff</mi></msub><mo>=</mo><mi>L</mi><mo>(</mo><mn>1</mn><mo>-</mo><mn>0.65</mn><mi>bootstrap</mi><mo>)</mo><mo>,</mo><mtext>within budget if </mtext><mi>e</mi><mo>(</mo><mi>L</mi><mo>)</mo><mo>&lt;</mo><mfrac><mrow><mi>Q</mi></mrow><mrow><mn>2</mn><mi>t</mi></mrow></mfrac></math>",
    ],
    latex: String.raw`e(L) = e_0 2.15^{L_{\mathrm{eff}}},\quad L_{\mathrm{eff}}=L(1-0.65\,\mathrm{bootstrap}),\qquad B(L) = \max\left(0, \log_2\frac{Q/(2t)}{e(L)}\right)`,
    derivation: [
      "The integer round trip is a BFV-style teaching model. CKKS uses approximate arithmetic. The threshold shown here belongs to the toy integer model.",
      "Additions grow noise slowly, whereas homomorphic multiplications amplify noise rapidly with circuit depth L.",
      "Budget compares modeled noise with the decoding limit Q/(2t) = 2048. Round trip reports a separate toy decoding check with the same limit, so while the budget holds the round trip succeeds. Once modeled noise reaches or crosses Q/(2t), the status is BUDGET_EXCEEDED; after the noise wraps past whole multiples of Q the round trip can succeed again, so CLEAN requires both checks. Bootstrapping homomorphically refreshes the ciphertext. The status is CLEAN only when both withinBudget and roundTripOk hold.",
    ],
    exactNote: "Deterministic Float64 scalar noise-budget indicator and separate observed toy modular round-trip check in math.js and cli/kernels.mjs; clean decoding is reported only when both succeed.",
    numericNote: "The ring and shell are visual cues. Their contact does not mark the numeric limit. Use the ratio readout. The wrap distortion starts visually at 0.65 of the decoding limit and is a smooth ramp up to 1.15, while the status switches exactly at 1.0.",
    disclosure: "Toy educational values; no real-world cryptanalytic break is claimed. Production FHE uses high-degree RLWE rings with RNS modulus chains.",
    citations: [
      "NIST IR 8214C (Jan 2026). NIST First Call for Multi-Party Threshold Schemes (Class S, Category S5: FHE). https://csrc.nist.gov/pubs/ir/8214/c/final",
      "NIST Privacy-Enhancing Cryptography (PEC) FHE Program. https://csrc.nist.gov/Projects/pec/fhe",
      "Brakerski, Z. (2012) / Fan, J. & Vercauteren, F. (2012). Somewhat Practical Fully Homomorphic Encryption (BFV). ePrint 2012/144.",
      "Cheon, J. H. et al. (2017). Homomorphic Encryption for Arithmetic of Approximate Numbers (CKKS). ASIACRYPT 2017.",
    ],
  },
  "tropical-padic-tree": {
    index: "18",
    title: "Tropical Polytope and p-adic Tree",
    badges: ["EXACT ULTRAMETRIC", "NUMERICAL MODEL", "SCHEMATIC GEOMETRY", "ARTISTIC COMPOSITION"],
    equations: [
      "Real max-affine envelope (tropical-style max-plus form with real slopes a_i, b_i): f_trop(x, y) = max_i (a_i x + b_i y + c_i).",
      "p-adic norm: |n|_p = p^{-v_p(n)}, obeying |a + b|_p <= max(|a|_p, |b|_p).",
      "Bruhat-Tits tree vertex degree: deg(T_p) = p + 1.",
    ],
    mathml: [
      "<math display=\"block\"><msub><mi>f</mi><mrow><mi>trop</mi></mrow></msub><mo>(</mo><mi>x</mi><mo>,</mo><mi>y</mi><mo>)</mo><mo>=</mo><munder><mo>max</mo><mi>i</mi></munder><mo>(</mo><msub><mi>a</mi><mi>i</mi></msub><mi>x</mi><mo>+</mo><msub><mi>b</mi><mi>i</mi></msub><mi>y</mi><mo>+</mo><msub><mi>c</mi><mi>i</mi></msub><mo>)</mo><mo>,</mo><mspace width=\"0.6em\"/><mo>|</mo><mi>a</mi><mo>+</mo><mi>b</mi><msub><mo>|</mo><mi>p</mi></msub><mo>&#x2264;</mo><mo>max</mo><mo>(</mo><mo>|</mo><mi>a</mi><msub><mo>|</mo><mi>p</mi></msub><mo>,</mo><mo>|</mo><mi>b</mi><msub><mo>|</mo><mi>p</mi></msub><mo>)</mo></math>",
    ],
    latex: String.raw`f_{\mathrm{trop}}(x,y) = \max_i(a_i x + b_i y + c_i),\qquad |a+b|_p \le \max(|a|_p, |b|_p)`,
    derivation: [
      "The maximum of affine functions gives a convex piecewise-linear surface. Ridges occur where the winning term changes. ReLU classifiers can have decision boundaries along parts of a tropical hypersurface. This viewer draws the ridges of a max-plus function and has no classifier.",
      "Over the p-adic numbers Q_p, the valuation v_p(n) induces an ultrametric where every triangle is isosceles and balls are either disjoint or nested.",
      "The Bruhat-Tits tree T_p is the infinite (p+1)-regular tree encoding p-adic lattice classes in PGL_2(Q_p).",
    ],
    exactNote: "Integer p-adic valuations and finite ultrametric checks. Real max-affine envelope values are evaluated numerically in Float64. WebGL2 geometry uses floating-point rendering.",
    numericNote: "The shader is a finite-depth folded visualization inspired by the (p+1)-regular Bruhat-Tits tree. Its polar fold makes p + 1 branches at every level, while the abstract tree has p + 1 branches at the root and p children below it. The HUD reports the tropical value and ridge gap at the movable probe. It starts at (0.42, -0.31), the fixed CLI sample. Links and recipes omit the probe. The shader evaluates the full surface. CPU node counts describe the abstract truncated tree. The rendered geometry is schematic.",
    disclosure: "The shader is a finite-depth folded visualization inspired by the (p+1)-regular Bruhat-Tits tree. CPU node counts describe the abstract truncated tree. The rendered geometry is schematic. Integer p-adic valuations and finite ultrametric checks are exact. The real max-affine envelope is evaluated numerically in Float64.",
    citations: [
      "Maclagan, D. & Sturmfels, B. (2015). Introduction to Tropical Geometry. AMS Graduate Studies in Mathematics, Vol. 161.",
      "Zhang, L., Naitzat, G., Lim, L.-H. (2018). Tropical Geometry of Deep Neural Networks. ICML 2018.",
      "Serre, J.-P. (1980). Trees. Springer-Verlag (Bruhat-Tits tree of SL_2(Q_p)).",
    ],
  },
};

export function scopeFor(slug) {
  return MATH_SCOPE[slug] || null;
}

export function allScopeEntries() {
  return Object.keys(MATH_SCOPE).map((slug) => Object.assign({ slug }, MATH_SCOPE[slug]));
}
