/* Guided Discovery lesson data for fractals.desync.us.
 * Lesson text lives here as plain data, separate from the viewer camera /
 * morph / presenter tours in ../tour-engine.js and ../tours-data.js.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const HINT_LEVELS = Object.freeze(["NOTICE", "TRY ONE CHANGE", "CHECK THE EVIDENCE"]);
export const PMC_PHASES = Object.freeze(["Predict", "Manipulate", "Check"]);

export const ENTRY04_LESSON = Object.freeze({
  id: "entry-04",
  investigationId: "INV-04-002",
  methodVersion: "1.0.0",
  findingId: "FINDING-04-002",
  priorArt: "The quaternionic two-cycle family used in this lesson is due to Shizuo Nakane (2002), Dynamics of a family of quadratic maps in the quaternion space. FINDING-04-002 is a derived proposition awaiting review.",
  title: "Entry 04 Guided Discovery: when the scalar stretch estimate loses the orbit",
  stages: Object.freeze([
    {
      hash: "stage-01",
      key: "probe",
      nav: "PROBE",
      label: "01 / OBSERVATION",
      title: "When does the shortcut slip?",
      summary: "Entry 04 compares a quick scalar upper bound with the largest stretch in any direction. A ratio of 1x means they agree.",
      predict: {
        prompt: "Predict: at which step will the scalar bound and the true largest stretch first differ for some of the 24 probes?",
        options: ["Step 1", "Step 2", "Step 3", "Step 5"],
        answer: 2,
        reveal: "The first gaps appear at step 3: 22 of the 24 probes exceed 1 + 1e-10, and samples 02 and 11 stay on the baseline.",
      },
      task: "Manipulate: switch the iteration depth between 1, 2, 3 and 5. Check: count the probes above 1x at each depth (expected 0 / 0 / 22 / 22).",
      hints: [
        "Watch the number of probes above 1x. The same 24 starting points are used at every depth.",
        "Switch between steps 2 and 3. Which two sample IDs stay on the baseline?",
        "All 24 agree within 1e-10 at steps 1 and 2. At step 3, 22 exceed the tolerance; only samples 02 and 11 do not.",
      ],
      method: "The map is q -> q^2 + c. R = d / sigmaMax(J), where d is the product of 2|q| along the orbit and J is the real 4x4 Jacobian. Entry 04 calls R scalarOverestRatio. A gap means R > 1 + 1e-10. These are 24 fixed probes, not a population estimate.",
    },
    {
      hash: "stage-02",
      key: "explain",
      nav: "EXPLAIN",
      label: "02 / EXACT CASES",
      title: "Two points stay on the baseline",
      summary: "Samples 02 and 11 stay near 1x at step 3, for two different reasons.",
      predict: {
        prompt: "Predict: do samples 02 and 11 stay at 1x for the same reason?",
        options: ["Yes, the same reason", "No, different reasons"],
        answer: 1,
        reveal: "No. Sample 02 commutes with c on the exact decimal grid; sample 11 starts with Re(q_0) = 0.",
      },
      task: "Manipulate: pick sample 02 or 11 and move the offset away from zero. Check: the agreement breaks as soon as the offset is nonzero.",
      hints: [
        "Read the first value of q for sample 11. Then compare the imaginary parts of q and c for sample 02.",
        "Return the offset to zero. For sample 02 the offset moves the j coordinate; for sample 11 it moves the real coordinate.",
        "On the decimal grid, sample 02 has imaginary part (-0.45, -0.15, 0) parallel to c's (0.6, 0.2, 0), so q and c commute. The binary64 inputs have signed minor -2^-56, and a 115-digit evaluation of those inputs gives an excess of about 1.3957e-33, far below Float64 resolution near 1. Sample 11 has Re(q_0) = 0, so its square is real and the orbit stays in one complex plane afterwards.",
      ],
      method: "Assuming d_n > 0, R_n is exactly 1 through step 2. For n >= 3, R_n = 1 exactly iff Re(q_0) = 0 or q_0 commutes with c. R_n is undefined when d_n = 0.",
    },
    {
      hash: "stage-03",
      key: "orbit",
      nav: "ORBIT",
      label: "03 / DERIVED BOUND",
      title: "One orbit, two alternating points",
      summary: "A constructed two-point orbit keeps both radii fixed. Varying the angle changes the true largest stretch while the scalar bound stays fixed.",
      predict: {
        prompt: "Predict: can the step-8 ratio on this curve rise above 30x?",
        options: ["No, it stays below 30x", "Yes, somewhere above 30x"],
        answer: 1,
        reveal: "Yes. Near 96.21123 degrees the ratio reaches 17 + 12 sqrt(2), about 33.97056x.",
      },
      task: "Manipulate: move the angle from 0 to 180 degrees. Check: compare your best angle with the exact angle button.",
      hints: [
        "At both ends the ratio is 1x. The largest gap is a little to the right of 90 degrees.",
        "Try 90 degrees, then 96 degrees. Why might the best grid point miss the exact answer?",
        "At 96.21122884 degrees, J_8 = diag(A^8, A^8, A^8, 1) with A = 1 + sqrt(2), and R_8 = 17 + 12 sqrt(2), about 33.97056x. This is a maximum for this constrained family, not over all quaternion maps.",
      ],
      method: "Set A = 1 + sqrt(2), X = A^3 - 1, u = sqrt(X) cos(theta/2), v = sqrt(X) sin(theta/2). The orbit alternates between (-1 + u i +/- v j)/2 with c = (X - 3)/4 + u i. c is fixed within a run and changes between runs. The curve uses the constrained exact-cycle Float64 path.",
    },
    {
      hash: "stage-04",
      key: "inspect",
      nav: "INSPECT",
      label: "04 / MEASURED STRUCTURE",
      title: "Look beside the main peak",
      summary: "A magnified view near 90 degrees. Heights are shown as a percent of the exact main peak at that depth.",
      predict: {
        prompt: "Predict: at 40 steps, does the curve simply rise from left to right through 90 degrees?",
        options: ["Yes, one smooth rise", "No, it rises and falls"],
        answer: 1,
        reveal: "No. At N = 40 the four witnesses A, B, C, D read below, above, below, above 19 percent.",
      },
      task: "Manipulate: switch between 32, 40 and 48 steps and select points A, B, C, D. Check: compare each witness with the 19 percent guide.",
      hints: [
        "Look at the dashed 19 percent line. Count how many times the curve crosses it at depth 40.",
        "At depth 40, compare B with A and C, then D with C. Could rounding explain the ordering?",
        "The exact Q(sqrt(2)) certificate at cos(theta) in {1/100, 0, -1/80, -1/25} gives < 19%, > 19%, < 19%, > 19%. Continuity then forces an interior high point and a later low point. It does not locate the turning points.",
      ],
      method: "The normalized score S = R_n / A^(n/2) equals 1 at the main peak for multiples of eight. The browser plots constrained exact-cycle Float64 values; the strict inequalities come from the exact certificate.",
    },
    {
      hash: "stage-05",
      key: "bailout",
      nav: "BAILOUT & DRIFT",
      label: "05 / CALCULATION PATHS",
      title: "Finishing 40 steps is not the same as staying on the cycle",
      summary: "All four witnesses complete 40 steps without bailout, yet a free-running Float64 orbit drifts away from the exact two-cycle.",
      predict: {
        prompt: "Predict: if a free-running Float64 orbit completes all 40 steps, does it give the same normalized score as the exact cycle?",
        options: ["Yes, completing the run means it stayed exact", "No, it can drift off the cycle"],
        answer: 1,
        reveal: "No. Completing 40 steps only means the orbit stayed inside the bailout radius. A free-running Float64 orbit can drift off the exact two-cycle, and its values depend on the JS engine.",
      },
      task: "Manipulate: select a witness A, B, C or D. Check: compare the four calculation paths side by side.",
      hints: [
        "Look at the final drift column: the distance between the free-running orbit after 40 steps and its start (it should return to the start on an exact two-cycle).",
        "Switch witnesses and watch whether the free-running path keeps the below / above / below / above pattern.",
        "Exact arithmetic: every witness keeps |q|^2 = (7 + 5 sqrt(2))/4 < 16 for all 40 steps, so none bails out (bailout radius 4). The constrained cycle, high-precision reference, and exact certificate agree on the sign pattern; the free-running Float64 path is an environment-dependent observation, not a fixture.",
      ],
      method: "Four distinct paths: (1) free-running Float64 orbit, (2) constrained exact-cycle Float64, (3) high-precision reference (mpmath 115 digits, recorded), (4) exact Q(sqrt(2)) certificate (recorded). No path is silently substituted for another.",
    },
    {
      hash: "stage-06",
      key: "explore",
      nav: "EXPLORE",
      label: "06 / OPEN INQUIRY",
      title: "What happens to the smaller peak?",
      summary: "Open questions with no answer key. Record measurements in the in-memory Research Notebook and export them.",
      predict: {
        prompt: "Predict: as the depth grows from 40 to 80, does the smaller peak move toward the main peak?",
        options: ["It moves toward the main peak", "It moves away", "I am not sure yet"],
        answer: null,
        reveal: "This question is intentionally unresolved. Record your measurements and reasoning in the notebook.",
      },
      task: "Manipulate: compare depths 40, 48, 64 and 80 and the grid spacing. Check: record readings and export the notebook as JSON or CSV.",
      hints: [
        "Watch the horizontal distance between the smaller peak and the main peak at 96.21123 degrees.",
        "Multiply that distance by the iteration count (n * delta_theta). Compare the products across depths, and try a finer grid.",
        "Open questions: secondary-peak scaling with depth, whether n * delta_theta tends to a nonzero limit, and the 2-step spectrum. Grid locations are estimates; a few points can suggest a law without proving it.",
      ],
      method: "The curve shows 88 to 95 degrees. Sampled local peaks exclude both endpoints. The readout tracks the rightmost sampled local maximum. A peak can leave the window or escape a coarse grid.",
    },
  ]),
});

export const LESSONS = Object.freeze({ "entry-04": ENTRY04_LESSON });

export const ENTRY08_LESSON = Object.freeze({
  id: "entry-08",
  investigationId: "INV-08-002",
  methodVersion: "1.2.0",
  findingId: null,
  priorArt: "Mackey and Glass (1977) physiological delay-differential model; Shampine and Thompson (2001) Hermite DDE history interpolation.",
  title: "Entry 08 Guided Discovery: Delay History and Cubic Hermite DDE",
  stages: Object.freeze([
    {
      hash: "history",
      key: "history",
      nav: "01 HISTORY",
      label: "01 / HISTORY",
      title: "When does the delayed midpoint first move?",
      summary: "With constant prehistory x(t) = x0 for t <= 0 and fixed physical lag D = (tau - 1) * 0.025, every step before t = D reads constant x0 and never interpolates across t = 0.",
      predict: {
        prompt: "Predict: at tau = 10 and refinement r = 1 (H = 0.025), at which zero-based step n does the delayed midpoint dm first change from x0?",
        options: ["Step 0", "Step 8", "Step 9", "Step 10"],
        answer: 2,
        reveal: "D = (10 - 1) * 0.025 = 0.225, so L = 9 and the first eligible zero-based step is n = 9 (j = n - L = 0). Note that an equilibrium like x0 = 1, beta = 2, gamma = 1 can mask the change.",
      },
      task: "Manipulate: vary tau and seed. Check: verify D = (tau - 1) * 0.025 and inspect the table around step n = L.",
      hints: [
        "Physical time cue: delay D = (tau - 1) * H where H = 0.025.",
        "Index cue: the first non-negative delayed segment index is j = n - L = 0.",
        "Worked numbers: for tau = 10, r = 1, L = 9, D = 0.225, so step n = 9 is the first moving midpoint.",
      ],
    },
    {
      hash: "stages",
      key: "stages",
      nav: "02 STAGES",
      label: "02 / STAGES",
      title: "Which RK4 stages share the Hermite midpoint?",
      summary: "Legacy MG-FROZEN-08-v1 reuses one delayed value xd across all four RK4 stages. MG-HERMITE-08-v2 evaluates d0 at the left end, dm at the midpoint, and d1 at the right end.",
      predict: {
        prompt: "Predict: in MG-HERMITE-08-v2, which two RK4 stages share the cubic Hermite midpoint dm?",
        options: ["k1 and k2", "k2 and k3", "k3 and k4", "k1 and k4"],
        answer: 1,
        reveal: "Stages k2 and k3 both evaluate at t_n + h/2 and share dm = (a+b)/2 + h*(f_j - f_(j+1))/8. Before t = D, frozen and Hermite stages agree within floating-point tolerance.",
      },
      task: "Manipulate: compare frozen xd against Hermite d0, dm, d1 at step n = L and inspect |k4 - F(y, d1)|.",
      hints: [
        "Physical time cue: RK4 evaluates the right-hand side at t_n, twice at t_n + h/2, and once at t_n + h.",
        "Index cue: the two half-step stages are k2 and k3.",
        "Worked numbers: k1 uses d0, k2 and k3 both use dm, k4 uses d1, and the stored history slope is F(y, d1).",
      ],
    },
    {
      hash: "refine",
      key: "refine",
      nav: "03 REFINE",
      label: "03 / REFINE",
      title: "Step refinement at fixed physical lag D and horizon T",
      summary: "Doubling refinement r doubles both internal steps and lag slots L = (tau - 1) * r while holding physical lag D and horizon T fixed.",
      predict: {
        prompt: "Predict: when r doubles from 1 to 2 to 4 at fixed tau and steps, what happens to the physical delay D?",
        options: ["D halves", "D doubles", "D stays fixed", "D becomes zero"],
        answer: 2,
        reveal: "D = L * h = ((tau - 1) * r) * (H / r) = (tau - 1) * H stays fixed. Near the reporting floor or zero, the difference ratio |X1-X2|/|X2-X4| is suppressed.",
      },
      task: "Manipulate: compare |X1 - X2| and |X2 - X4| at T across seeds. Check: monotonicity is not assumed or forced.",
      hints: [
        "Physical time cue: a refinement study must solve the same DDE with the same physical delay D.",
        "Index cue: L = (tau - 1) * r scales with r so L * (H / r) cancels r.",
        "Worked numbers: for tau = 10, D = 0.225 at r = 1 (L = 9), r = 2 (L = 18), and r = 4 (L = 36).",
      ],
    },
    {
      hash: "replay",
      key: "replay",
      nav: "04 REPLAY",
      label: "04 / REPLAY",
      title: "Paired Research A/B and offline CLI replay",
      summary: "Export the paired legacy 1.1.0 and Hermite 1.2.0 runs, open them side-by-side in /research, or verify both SHA-256 digests offline in Node.",
      predict: {
        prompt: "Predict: when you replay the exported bundle with cli/fractals-cli.mjs verify-receipt, what does a PASS prove?",
        options: ["Global PDE accuracy", "Deterministic replay consistency", "Attractor chaos", "Shader parity"],
        answer: 1,
        reveal: "CLI replay proves deterministic consistency (same recipeId, recipeHash, resultHash, and canonical result data) on a supported runtime, not a global accuracy bound.",
      },
      task: "Manipulate: export Notebook JSON or paired CSV, open /research A/B, and inspect the CLI replay commands.",
      hints: [
        "Physical time cue: both recipes share identical beta, gamma, tau, steps, samples, and seed.",
        "Index cue: compare recipeId and resultHash for runnerVersion 1.1.0 vs 1.2.0.",
        "Worked numbers: run-custom emits {recipe, result, receipt} and verify-receipt exits 0 on exact byte-for-byte match.",
      ],
    },
  ]),
});
