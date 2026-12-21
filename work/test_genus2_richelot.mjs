/* Node math unit test for Entry 13 Genus-2 Richelot / Humbert Slice.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  PRIMES, makeFp2, chooseSeed, isSuperspecial, cartierManin,
  igusaClebsch, absoluteIgusa, curveKey, mobiusPoly, richelotNeighbors,
  buildGraph, walkInit, walkStep, massSum, splitMass, firstJacobian,
} from "../site/fractals/genus2-richelot-humbert/richelot.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}

for (const p of PRIMES) {
  const F = makeFp2(p);
  check(p % 4 === 3, "p = 3 (mod 4) p=" + p);

  const seed = chooseSeed(F);
  const M = cartierManin(F, seed);
  check(isSuperspecial(F, seed), "seed Cartier-Manin superspecial p=" + p);
  check(
    F.isZero(M[0][0]) && F.isZero(M[0][1]) && F.isZero(M[1][0]) && F.isZero(M[1][1]),
    "Cartier-Manin matrix zero p=" + p,
  );

  const nb = richelotNeighbors(F, seed);
  check(nb.ok && nb.parts.length === 15, "seed has 15 Richelot partitions p=" + p);

  const key0 = curveKey(F, seed);
  const r = rng(9000 + p);
  let invOk = true;
  for (let t = 0; t < 8; t++) {
    let a, b, c, d, det;
    do {
      a = F.f(r() % p, r() % p);
      b = F.f(r() % p, r() % p);
      c = F.f(r() % p, r() % p);
      d = F.f(r() % p, r() % p);
      det = F.sub(F.mul(a, d), F.mul(b, c));
    } while (F.isZero(det));
    const g = mobiusPoly(F, seed, a, b, c, d);
    if (curveKey(F, g) !== key0) invOk = false;
  }
  check(invOk, "Igusa-Clebsch invariant under random PGL2 p=" + p);

  const abs = absoluteIgusa(F, igusaClebsch(F, seed));
  check(abs.kind !== "singular", "seed Igusa nonsingular p=" + p);

  const t0 = Date.now();
  const g = buildGraph(p);
  const dt = Date.now() - t0;
  check(g.nJ >= 1, "graph has Jacobian vertices p=" + p + " |J|=" + g.nJ);
  check(g.nE >= 1, "graph has elliptic-product vertices p=" + p + " |E|=" + g.nE);
  check(g.splitEdges >= 1, "non-empty splitting edges p=" + p + " splitE=" + g.splitEdges);
  check(g.fails.length === 0, "graph build recorded no failures p=" + p + " fails=" + g.fails.length);
  check(dt < 2000, "graph build under 2s p=" + p + " ms=" + dt);

  let partsOk = true;
  for (let i = 0; i < g.nJ; i++) {
    if (g.verts[i].parts !== 15) partsOk = false;
  }
  check(partsOk, "exact 15 Richelot partitions per Jacobian node p=" + p);

  let splitLand = 0;
  for (let i = 0; i < g.edges.length; i++) {
    const e = g.edges[i];
    if (!e.split) continue;
    const a = g.verts[e.u], b = g.verts[e.v];
    const prod = a.kind === "E" ? a : b;
    const jac = a.kind === "J" ? a : b;
    if (prod.kind === "E" && jac.kind === "J" && prod.j1 && prod.j2) splitLand++;
  }
  check(splitLand >= 1, "splitting edges land on elliptic products p=" + p + " n=" + splitLand);

  let mass = walkInit(g, firstJacobian(g));
  check(Math.abs(massSum(mass) - 1) < 1e-12, "Dirac mass sum = 1 p=" + p);
  for (let t = 0; t < 24; t++) mass = walkStep(g, mass, 0.18);
  const sum = massSum(mass);
  check(Math.abs(sum - 1) < 1e-12, "walk mass conservation p=" + p + " sum=" + sum);
  const sm = splitMass(g, mass);
  check(sm >= 0 && sm <= 1 + 1e-12, "H_1 split mass in [0,1] p=" + p + " splitMass=" + sm);
}

if (fail) {
  console.log("failures", fail);
  process.exit(1);
}
console.log("all math checks passed");
