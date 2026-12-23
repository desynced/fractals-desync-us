/* True dependency-injected mutation tests against the production runInvariant() runner.
 * Every mutation injects a fault directly into runInvariant(id, mutatedDeps)
 * and asserts baseline.ok && !mutated.ok with zero local test-only verifier wrappers.
 * Does not write mutated sources to disk. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import { runInvariant } from "../site/fractals/invariants.js";
import { buildGraph as buildIsoGraph } from "../site/fractals/supersingular-isogeny-expander/graph.js";
import { syndrome } from "../site/fractals/hqc-syndrome-decoding/code.js";
import { foldLayer } from "../site/fractals/fri-polynomial-folding/fri.js";
import { massSum } from "../site/fractals/genus2-richelot-humbert/richelot.js";
import { CENTRAL, evalForm, oilOilBlockNorm } from "../site/fractals/multivariate-quadric-trapdoor/math.js";

function cloneForms(forms) {
  return forms.map((f) => ({ A: f.A.slice(), b: f.b.slice(), c: f.c }));
}

const cases = [
  {
    id: "fricke-trace-coefficient",
    invariantId: "10-fricke-trace-map",
    detail: "trace coefficient 2 -> 2.07",
    mutatedDeps: {
      traceMap: (x, y, z) => [y, z, 2.07 * y * z - x],
    },
  },
  {
    id: "uov-oil-oil-entry",
    invariantId: "14-uov-oil-restriction",
    detail: "nonzero Oil-Oil block entry A[2,2]=0.41",
    mutatedDeps: (() => {
      const forms = cloneForms(CENTRAL);
      forms[0].A[2 * 4 + 2] = 0.41;
      return {
        secretOilOilNorm: () => oilOilBlockNorm(forms),
        evalCentral: (u) => forms.map((f) => evalForm(f, u)),
      };
    })(),
  },
  {
    id: "fri-fold-challenge-sign",
    invariantId: "12-fri-honest-vs-corrupt",
    detail: "flipped FRI fold challenge sign (-alpha)",
    mutatedDeps: {
      foldLayer: (evals, M, alpha) => foldLayer(evals, M, { re: -alpha.re, im: -alpha.im }),
    },
  },
  {
    id: "lwe-transpose-vs-inverse-transpose",
    invariantId: "07-lwe-unimodular-dual",
    detail: "dual basis Binv instead of Binv^T",
    mutatedDeps: {
      dualFromBasis: (B, Binv) => Binv,
    },
  },
  {
    id: "hqc-syndrome-bit",
    invariantId: "11-hqc-syndrome-decode",
    detail: "flipped bit 7 in HQC syndrome vector",
    mutatedDeps: {
      syndrome: (code, e) => {
        const out = Uint8Array.from(syndrome(code, e));
        out[7] ^= 1;
        return out;
      },
    },
  },
  {
    id: "richelot-mass-normalization",
    invariantId: "13-richelot-mass",
    detail: "3% probability mass leak in massSum",
    mutatedDeps: {
      massSum: (mass) => massSum(mass) * 0.97,
    },
  },
  {
    id: "phi2-vertex-degree",
    invariantId: "09-phi2-vertex-degree",
    detail: "dropped Phi_2 neighbor slot (-1)",
    mutatedDeps: {
      buildGraph: (p) => {
        const g = buildIsoGraph(p);
        const verts = g.verts.map((v) => ({ neighbors: v.neighbors.slice(), j: v.j }));
        verts[0].neighbors[2] = -1;
        return Object.assign({}, g, { verts: verts });
      },
    },
  },
];

let killed = 0;
console.log("FAULT  STATUS  ID");
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  const baseline = runInvariant(c.invariantId);
  const mutated = runInvariant(c.invariantId, c.mutatedDeps);
  const ok = !!(baseline && baseline.ok && mutated && !mutated.ok);
  assert.strictEqual(baseline.ok, true, "baseline failed for " + c.id);
  assert.strictEqual(mutated.ok, false, "mutant survived for " + c.id);
  if (ok) killed += 1;
  console.log((ok ? "CAUGHT " : "MISSED ") + "  " + c.id + "  " + c.detail + " baseline.ok=" + baseline.ok + " mutated.ok=" + mutated.ok);
}

console.log("DI mutation testing " + killed + " / " + cases.length + " caught via runInvariant()");
if (killed !== cases.length || cases.length < 7) {
  console.log("FAIL DI mutation testing");
  process.exit(1);
}
console.log("PASS DI mutation testing 7 / 7 caught via production runInvariant()");
