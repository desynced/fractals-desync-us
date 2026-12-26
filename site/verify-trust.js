/* v2.3.0 Trust-Boundary Card on /verify.
 * "What Formal Verification Proves vs. What It Doesn't": a short real Lean 4
 * theorem beside the modeled code, with Proved vs. Outside the proof flags.
 * Switchable with accessible tab buttons. Safe DOM only.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

const THEOREMS = {
  gf2: {
    name: "gf2_syndrome_linear",
    entry: "Entry 11 (HQC syndrome decoding)",
    lean: [
      "def gf2Syndrome (H : List (List Bool)) (e : List Bool) : List Bool :=",
      "  H.map (fun row => gf2Dot row e)",
      "",
      "theorem gf2_syndrome_linear (H : List (List Bool)) (e1 e2 : List Bool)",
      "    (hlen : e1.length = e2.length) :",
      "    gf2Syndrome H (vecXor e1 e2) = vecXor (gf2Syndrome H e1) (gf2Syndrome H e2) := by",
      "  induction H with",
      "  | nil => rfl",
      "  | cons row rows ih =>",
      "      unfold gf2Syndrome at ih",
      "      simp only [gf2Syndrome, List.map_cons, vecXor]",
      "      rw [gf2_dot_xor_linear row e1 e2 hlen, ih]",
    ].join("\n"),
    code: [
      "// Modeled code: site/fractals/hqc-syndrome-decoding (toy GF(2) model)",
      "function syndrome(H, e) {",
      "  return H.map((row) => row.reduce((acc, h, i) => acc ^ (h & e[i]), 0));",
      "}",
      "// decoder loop, iteration count and early exit depend on the code:",
      "while (weight(s) > 0 && iter < maxIterations) {",
      "  flip the bit with the most unsatisfied parity checks;",
      "  s = syndrome(H, eHat);",
      "  iter++;",
      "}",
    ].join("\n"),
    proved: "Proved: the exact algebraic invariant H * (e1 xor e2) = (H * e1) xor (H * e2) over Bool / List Bool, for every parity-check matrix H and equal-length error vectors.",
  },
  uov: {
    name: "uov_oil_vanishes",
    entry: "Entry 14 (UOV / MAYO oil subspace)",
    lean: [
      "def uovQuad (a00 a01 a02 a03 a11 a12 a13 : Int) (v1 v2 o1 o2 : Int) : Int :=",
      "  a00 * v1 * v1 + a01 * v1 * v2 + a02 * v1 * o1 + a03 * v1 * o2 +",
      "  a11 * v2 * v2 + a12 * v2 * o1 + a13 * v2 * o2",
      "",
      "theorem uov_oil_vanishes (a00 a01 a02 a03 a11 a12 a13 o1 o2 : Int) :",
      "    uovQuad a00 a01 a02 a03 a11 a12 a13 0 0 o1 o2 = 0 := by",
      "  simp [uovQuad]",
    ].join("\n"),
    code: [
      "// Modeled code: site/fractals/multivariate-quadric-trapdoor (toy R^4 slice)",
      "function publicQ(x, whip) {",
      "  const y = mix(S, x, whip);      // secret invertible mixing S",
      "  return centralQ(y);            // zero Oil-Oil block in the secret frame",
      "}",
      "// whip = 0 leaves S non-mixing, so the Oil line lines up",
      "// with a public axis and Q vanishes along it.",
    ].join("\n"),
    proved: "Proved: the exact algebraic invariant that the central quadratic form with zero Oil-Oil block vanishes identically on the Oil subspace (v = 0), over exact Int.",
  },
};

const OUTSIDE = [
  "Constant-time execution: the proof says nothing about secret-dependent branches, early exits, or timing.",
  "Memory safety: no statement about buffer bounds, aliasing, or memory clearing.",
  "PRNG entropy: randomness quality and seed handling are not modeled.",
  "Float32 rendering: live WebGL2 pictures are finite-precision and are not part of the proof.",
];

function el(tag, attrs, text) {
  const n = document.createElement(tag);
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k === "className" ? "class" : k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  return n;
}

export function mountTrustBoundary() {
  const card = document.getElementById("trustBoundaryCard");
  if (!card) return;
  const tabs = Array.from(card.querySelectorAll("[data-trust-theorem]"));
  const leanPre = card.querySelector("[data-trust-lean]");
  const codePre = card.querySelector("[data-trust-code]");
  const proved = card.querySelector("[data-trust-proved]");
  const entry = card.querySelector("[data-trust-entry]");
  function show(key) {
    const t = THEOREMS[key] || THEOREMS.gf2;
    tabs.forEach((b) => {
      const on = b.getAttribute("data-trust-theorem") === key;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    if (leanPre) leanPre.textContent = t.lean;
    if (codePre) codePre.textContent = t.code;
    if (proved) proved.textContent = t.proved;
    if (entry) entry.textContent = t.entry + ": " + t.name;
    card.setAttribute("data-trust-shown", t.name);
  }
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => show(b.getAttribute("data-trust-theorem")));
    b.addEventListener("keydown", (ev) => {
      let next = null;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (i + 1) % tabs.length;
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
      if (next === null) return;
      ev.preventDefault();
      show(tabs[next].getAttribute("data-trust-theorem"));
      tabs[next].focus();
    });
  });
  const list = card.querySelector("[data-trust-outside]");
  if (list && !list.children.length) {
    for (const line of OUTSIDE) list.appendChild(el("li", {}, line));
  }
  show("gf2");
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountTrustBoundary);
  else mountTrustBoundary();
}
