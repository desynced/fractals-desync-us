/* Educator portal for fractals.desync.us. Plain ASCII. */
import { registerServiceWorker, announce } from "/fractals/a11y.js?v=78";

registerServiceWorker();

const ORIGIN = "https://fractals.desync.us";

export const TEACH_ENTRIES = [
  {
    id: "01",
    slug: "twin-spiral-kleinian-column",
    title: "01 Twin-Spiral Kleinian Column",
    shortTitle: "Twin-Spiral Kleinian Column",
    hash: "v=1",
    notes: [
      "Point out the twin Julia spirals wrapping the stacked-disc column, and name the quadratic recurrence z <- z^2 + c.",
      "Change the Julia seed and maxIter, and describe the Kleinian-inspired procedural hyperbolic stipple.",
      "Conclude that this viewer iterates Julia, not a Mobius group orbit, while composition of Mobius maps remains matrix multiplication in PSL(2, C).",
    ],
  },
  {
    id: "02",
    slug: "henon-atanh-bifolium-totem",
    title: "02 Henon-Atanh Bifolium Totem",
    shortTitle: "Henon-Atanh Bifolium Totem",
    hash: "v=1",
    notes: [
      "Read beta = 0.80. Predict the branch points at +/- 1.25, then toggle the guides in trap view.",
      "Raise the Henon warp and describe how the bifolium trap changes.",
      "The cuts of atanh(beta z) follow the real axis outward from +/- 1/beta. The guides mark their starting x coordinates.",
    ],
  },
  {
    id: "03",
    slug: "mandelbox-cathedral",
    title: "03 3D Mandelbox Cathedral",
    shortTitle: "3D Mandelbox Cathedral",
    hash: "v=1&mt=1",
    notes: [
      "Start in Vault Spire with Matte Obsidian. Identify the box folds and sphere folds.",
      "Raise Fold Twist and watch whether thin walls stay intact under the raymarch step clamp.",
      "Conclude that step clamping mitigates numerical overshoot and does not automatically establish a globally conservative distance estimator.",
    ],
  },
  {
    id: "04",
    slug: "quaternion-julia-4d",
    title: "04 4D Quaternion Julia Sculpture",
    shortTitle: "4D Quaternion Julia Sculpture",
    hash: "v=1",
    notes: [
      "Scrub the W-slice of the 4D quaternion Julia set and name the recurrence q <- q^2 + c.",
      "Apply a small XW rotation and describe how the sculpture changes.",
      "Conclude that a 3D hyperplane slice is one way to visualize a 4D set, and that dq = 2.0 * qMul(q, dq) is a scalar derivative-growth bound, not Df_q[h] = qh + hq.",
    ],
  },
  {
    id: "05",
    slug: "apollonian-crystal-tunnel",
    title: "05 Apollonian Crystal Tunnel",
    shortTitle: "Apollonian Crystal Tunnel",
    hash: "v=1",
    notes: [
      "Pause autopilot and compare Dispersion against Depth of Field.",
      "Trace one sphere inversion x <- c + r^2 (x-c)/|x-c|^2 and the accumulated inversion scale.",
      "Compare the ideal factor r^2 / |x-c|^2 with invScale / max(|z|^2, 0.065) after periodic wrapping.",
    ],
  },
  {
    id: "06",
    slug: "hyperbolic-modular-honeycomb",
    title: "06 Hyperbolic H3 Modular Honeycomb",
    shortTitle: "Hyperbolic H3 Modular Honeycomb",
    hash: "v=1",
    notes: [
      "Switch Picard-style PSL(2, Z[i]) and PSL(2, Z) slices, and write the H^3 metric ds^2 = (dx^2+dy^2+dz^2)/z^2.",
      "Raise cusp height and describe the Ford-sphere proxies near the ideal boundary.",
      "Compare those actions with the reflected display fold. The modular view extrudes a two-dimensional slice.",
    ],
  },
  {
    id: "07",
    slug: "lwe-lattice-horizon",
    title: "07 LWE Lattice Horizon",
    shortTitle: "LWE Lattice Horizon",
    hash: "pr=1&sig=0&sk=0",
    notes: [
      "Start from the clean-rhythm preset with sigma=0 and read det(B)=1 with the dual overlay.",
      "Raise Basis Skew toward the Bad Basis preset and compare basis-coordinate rounding with nearest-site.",
      "Conclude that B^T B* = I is the exact dual identity, basis-coordinate rounding is not exact Euclidean CVP on a skewed basis, and hashed error is a numerical teaching model of LWE.",
    ],
  },
  {
    id: "08",
    slug: "delay-differential-silk-attractor",
    title: "08 Delay-Differential Silk Attractor",
    shortTitle: "Delay-Differential Silk Attractor",
    hash: "v=0",
    notes: [
      "In Mackey-Glass, predict the delay 9 + 6.4u at u = 1.85. Check for 20.84, then increase u.",
      "Compare Mackey-Glass silk with the Ikeda ribbon, and write the Mackey-Glass equation.",
      "Conclude that integration runs on the CPU with interpolated history held fixed per step, the GPU renders that buffer, and Takens' embedding theorem needs extra hypotheses that the live plot does not verify.",
    ],
  },
  {
    id: "09",
    slug: "supersingular-isogeny-expander",
    title: "09 Supersingular Isogeny Expander",
    shortTitle: "Supersingular Isogeny Expander",
    hash: "p=1&lz=0.18&ai=1",
    notes: [
      "Drop a Dirac impulse and watch TV(t) mix toward the Aut-weighted stationary law pi(j).",
      "Switch p=419 versus p=1019 and compare |V| with log2(p).",
      "Conclude that these live primes satisfy p == 11 (mod 12), so |V| = floor(p/12)+2; the general count is floor(p/12)+e_2+e_3.",
    ],
  },
  {
    id: "10",
    slug: "fricke-vogt-quasicrystal-cavity",
    title: "10 Fricke-Vogt / KKT Quasicrystal Cavity",
    shortTitle: "Fricke-Vogt / KKT Quasicrystal Cavity",
    hash: "v=1&c=0.2025&r=2.55",
    notes: [
      "Check that 0.45^2 = 0.2025. Lower C to zero and locate the four pinch points.",
      "Open [ math & scope ] and follow the derivation of I(T(x))=I(x).",
      "Conclude that the polynomial identity is exact, while the float32 raymarch of the level set I=C is numerical.",
    ],
  },
  {
    id: "11",
    slug: "hqc-syndrome-decoding",
    title: "11 HQC / Quasi-Cyclic Syndrome Decoding",
    shortTitle: "HQC / Quasi-Cyclic Syndrome Decoding",
    hash: "v=0&t=6&sd=3&dec=0",
    notes: [
      "Hold the teaching code and seed fixed, then compare a low error weight with a weight near the decoding cliff.",
      "Watch syndrome weight and residual s_res, and write s = H e^T (mod 2).",
      "Conclude that syndrome linearity is exact over GF(2), while LOCKED versus STALLED is an empirical decoder outcome.",
    ],
  },
  {
    id: "12",
    slug: "fri-polynomial-folding",
    title: "12 ZK-STARK / FRI Polynomial Folding",
    shortTitle: "ZK-STARK / FRI Polynomial Folding",
    hash: "v=0&fr=0&hd=0",
    notes: [
      "Confirm the honest apex ACCEPT, then inject single-leaf evaluation corruption and record REJECT.",
      "Scrub folding rounds and watch oracle-reference discrepancy; it need not decrease monotonically.",
      "Conclude that an honest fold halves the degree bound, and that detecting one fraudulent demo proof does not establish protocol soundness.",
    ],
  },
  {
    id: "13",
    slug: "genus2-richelot-humbert",
    title: "13 Genus-2 / Superspecial Richelot Isogenies and Humbert Slice",
    shortTitle: "Genus-2 / Superspecial Richelot Isogenies and Humbert Slice",
    hash: "p=0",
    notes: [
      "Click a Jacobian vertex and watch walk mass fall onto H_1 along gold splitting bridges.",
      "Identify a vanishing Richelot determinant and the resulting elliptic-product node.",
      "Conclude that delta = 0 yields Jac(C') isomorphic to E_1 x E_2, and that sum(mu)=1 is conserved.",
    ],
  },
  {
    id: "14",
    slug: "multivariate-quadric-trapdoor",
    title: "14 Multivariate Quadratic Trapdoor (UOV / MAYO)",
    shortTitle: "Multivariate Quadratic Trapdoor (UOV / MAYO)",
    hash: "v=1&tw=0&rv=1&vg=0&wh=0",
    notes: [
      "Explain why the quadratic forms vanish when restricted to the Oil subspace.",
      "Apply the secret transformation and observe the fixed-coordinate Oil-Oil block change.",
      "Explain why fixing Vinegar variables leaves equations linear in the Oil variables, and distinguish schematic Oil width 2 - whip from integer dim(O) = 2.",
    ],
  },
];

function demoUrl(entry, embed) {
  const base = ORIGIN + "/" + entry.slug;
  if (embed) return base + "?embed=1#" + entry.hash;
  return base + "#" + entry.hash;
}

export function quartoSnippet(entry) {
  const src = demoUrl(entry, true);
  return [
    "---",
    "title: \"" + entry.title + "\"",
    "format: revealjs",
    "---",
    "",
    "## " + entry.shortTitle,
    "",
    "<iframe src=\"" + src + "\" title=\"" + entry.shortTitle + "\" width=\"960\" height=\"540\"></iframe>",
    "",
    "::: {.notes}",
    // Pandoc reads paired carets as superscript delimiters inside equations.
    ...entry.notes.map((line) => "- " + line.replace(/\^/g, "\\^")),
    ":::",
    "",
  ].join("\n");
}

// Escape plain speaker notes separately from URLs. In a fragile frame
// hyperref reads the literal fragment and all query parameters in each URL.
function beamerText(s) {
  const special = {
    "\\": "\\textbackslash{}", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}",
    "<": "\\textless{}", ">": "\\textgreater{}", "|": "\\textbar{}",
  };
  return String(s).replace(/[\\^~<>|#$%&_{}]/g, (ch) => special[ch] || "\\" + ch);
}

export function beamerSnippet(entry) {
  const demo = demoUrl(entry, false);
  return [
    "\\begin{frame}[fragile]{" + beamerText(entry.title) + "}",
    "  \\href{" + demo + "}{Open the live demonstration}\\par",
    "  For a paper image, select [paper] and then [print png].\\par",
    "  \\medskip",
    "  {\\footnotesize\\url{" + demo + "}\\par}",
    "  \\note{",
    ...entry.notes.map((line) => "    " + beamerText(line) + "\\par"),
    "  }",
    "\\end{frame}",
    "",
  ].join("\n");
}

function fillSnippets() {
  TEACH_ENTRIES.forEach((entry) => {
    const q = document.getElementById("q" + entry.id);
    const b = document.getElementById("b" + entry.id);
    if (q) q.textContent = quartoSnippet(entry);
    if (b) b.textContent = beamerSnippet(entry);
  });
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "0";
  ta.style.top = "0";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

async function copyText(text) {
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (_) { ok = false; }
  if (!ok) ok = fallbackCopy(text);
  return ok;
}

fillSnippets();

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-copy]");
  if (!btn) return;
  const id = btn.getAttribute("data-copy");
  const src = document.getElementById(id);
  if (!src) return;
  const text = src.textContent || "";
  const ok = await copyText(text);
  const idle = btn.getAttribute("data-idle") || btn.textContent;
  btn.setAttribute("data-idle", idle);
  btn.textContent = ok ? "[ copied ]" : "[ copy failed ]";
  announce(ok ? "Copied snippet" : "Copy failed");
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = idle; }, 1500);
});

window.teachPortal = {
  entries: TEACH_ENTRIES,
  quartoSnippet,
  beamerSnippet,
};
