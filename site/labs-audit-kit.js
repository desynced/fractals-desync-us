/* v2.3.0 PQC Audit Prep Kit on /labs.
 * - Printable 1-page code-review cheat sheets (print CSS in labs.html).
 * - "Spot the PQC Bug" PR-review diff cards wired to live reproductions.
 * - Client-side Wycheproof-style boundary vector generator with deterministic
 *   SHA-256 receipts, complementary to NIST ACVP (not a replacement).
 * Zero storage, safe DOM construction only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { encodeRecipeToUrlParam } from "./fractals/research/custom-runner-core.js";
import { sha256Hex } from "./fractals/experiments/provenance.js";
import { canonicalJson } from "./fractals/research/custom-runner-core.js";

function recipeHref(recipe) {
  return "/research?recipe=" + encodeURIComponent(encodeRecipeToUrlParam(recipe)) + "#customRunnerSection";
}

const SPOT_LINKS = {
  "mlkem": { kernel: "entry-07", label: "Spot the Bug: ML-KEM Compress_d float rounding", params: { skew: 8, sigma: 1, samples: 64, seed: 7 } },
  "hqc": { kernel: "entry-11", label: "Spot the Bug: HQC early-exit syndrome loop", params: { errorWeight: 4, samples: 128, seed: 7 } },
  "sidh": { kernel: "entry-13", label: "Spot the Bug: SIDH torsion exposure", params: { delta: 0, steps: 8, samples: 32, seed: 7 } },
  "uov": { kernel: "entry-14", label: "Spot the Bug: UOV non-invertible mixing", params: { whip: 0, samples: 32, seed: 7 } },
};

function wireSpotLinks() {
  for (const a of document.querySelectorAll("[data-spot-recipe]")) {
    const r = SPOT_LINKS[a.getAttribute("data-spot-recipe")];
    if (r) a.setAttribute("href", recipeHref(r));
  }
}

function wirePrint() {
  for (const btn of document.querySelectorAll("[data-print-sheet]")) {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-print-sheet");
      document.body.setAttribute("data-print-only", id);
      const clear = () => { document.body.removeAttribute("data-print-only"); window.removeEventListener("afterprint", clear); };
      window.addEventListener("afterprint", clear);
      window.print();
      setTimeout(clear, 1000);
    });
  }
  const all = document.getElementById("cheatPrintAllBtn");
  if (all) all.addEventListener("click", () => {
      document.body.setAttribute("data-print-only", "sheets");
      const clear = () => { document.body.removeAttribute("data-print-only"); window.removeEventListener("afterprint", clear); };
      window.addEventListener("afterprint", clear);
      window.print();
      setTimeout(clear, 1000);
    });
}

/* ---------------- boundary vector generator ---------------- */

// Small deterministic PRNG (mulberry32) so vectors are reproducible from seed.
function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const VECTOR_FAMILIES = Object.freeze({
  "ml-kem": "ML-KEM q/2 rounding edges and out-of-range coefficients",
  "ml-dsa": "ML-DSA norm boundary edges",
  "hqc": "HQC threshold error-weight edges",
  "uov": "UOV rank-deficient mixing edges",
});

export function generateBoundaryVectors(family, seed, count) {
  const rnd = mulberry32(seed);
  const vectors = [];
  const n = Math.max(1, Math.min(64, count | 0));
  if (family === "ml-kem") {
    const q = 3329;
    const edges = [0, 1, Math.floor(q / 4) - 1, Math.floor(q / 4), Math.floor(q / 2) - 1, Math.floor(q / 2), Math.floor(q / 2) + 1, q - 1, q, q + 1, 65535];
    for (let i = 0; i < n; i++) {
      const x = i < edges.length ? edges[i] : Math.floor(rnd() * 4096);
      const inRange = x >= 0 && x < q;
      const xr = ((x % q) + q) % q;
      vectors.push({
        id: i, coefficient: x, inRange,
        compress1: Math.floor((2 * xr + Math.floor(q / 2)) / q) % 2,
        nearHalfQ: Math.abs(xr - q / 2) <= 1 || Math.abs(xr - q / 4) <= 1,
        expect: inRange ? "accept" : "reject (modulus check)",
      });
    }
  } else if (family === "ml-dsa") {
    const gamma1 = 1 << 17;
    const beta = 78;
    const bound = gamma1 - beta;
    const edges = [0, 1, bound - 2, bound - 1, bound, bound + 1, gamma1 - 1, gamma1, gamma1 + 1];
    for (let i = 0; i < n; i++) {
      const z = i < edges.length ? edges[i] : Math.floor(rnd() * (gamma1 + 100));
      vectors.push({ id: i, zNormInf: z, bound, accept: z < bound, edge: Math.abs(z - bound) <= 1 });
    }
  } else if (family === "hqc") {
    const threshold = 3;
    const edges = [0, 1, 2, 3, 4, 5, 8];
    for (let i = 0; i < n; i++) {
      const w = i < edges.length ? edges[i] : Math.floor(rnd() * 9);
      vectors.push({ id: i, errorWeight: w, threshold, expectRecovered: w < threshold, edge: Math.abs(w - threshold) <= 1 });
    }
  } else if (family === "uov") {
    const edges = [[1, 0, 0, 1], [1, 2, 2, 4], [2, 0, 0, 3], [0, 0, 0, 0], [3, 1, 1, 2], [1, 1, 1, 1], [5, 2, 3, 1]];
    for (let i = 0; i < n; i++) {
      const m = i < edges.length ? edges[i] : [0, 1, 2, 3].map(() => Math.floor(rnd() * 7));
      const det = m[0] * m[3] - m[1] * m[2];
      vectors.push({ id: i, mixing: m, determinant: det, invertible: det !== 0, edge: Math.abs(det) <= 1 });
    }
  } else {
    throw new Error("unknown family " + family);
  }
  const body = {
    format: "fractals-boundary-vectors-v1",
    family,
    description: VECTOR_FAMILIES[family],
    seed,
    count: vectors.length,
    framing: "Complementary to NIST ACVP. Not a replacement for official ACVP validation.",
    vectors,
  };
  const receipt = sha256Hex(canonicalJson(body));
  return Object.assign({}, body, { sha256: receipt });
}

function downloadJson(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wireGenerator() {
  const fam = document.getElementById("bvFamily");
  if (!fam) return;
  const seedEl = document.getElementById("bvSeed");
  const countEl = document.getElementById("bvCount");
  const out = document.getElementById("bvOutput");
  const receiptEl = document.getElementById("bvReceipt");
  const status = document.getElementById("bvStatus");
  const dl = document.getElementById("bvDownloadBtn");
  let last = null;
  function run() {
    const seed = Number(seedEl.value);
    const count = Number(countEl.value);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !Number.isInteger(count) || count < 1 || count > 64) {
      status.textContent = "Seed must be an integer 0..4294967295 and count an integer 1..64.";
      dl.disabled = true;
      last = null;
      return;
    }
    last = generateBoundaryVectors(fam.value, seed, count);
    out.textContent = JSON.stringify(last, null, 2);
    receiptEl.textContent = last.sha256;
    status.textContent = "Generated " + last.count + " deterministic " + fam.value + " boundary vectors.";
    dl.disabled = false;
  }
  document.getElementById("bvGenerateBtn").addEventListener("click", () => {
    run();
    const drawer = out.closest("details.advanced-drawer");
    if (drawer) drawer.open = true;
  });
  dl.addEventListener("click", () => { if (last) downloadJson("boundary-vectors-" + last.family + "-seed" + last.seed + ".json", last); });
  run();
}

export function mountAuditKit() {
  wireSpotLinks();
  wirePrint();
  wireGenerator();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAuditKit);
  else mountAuditKit();
}
