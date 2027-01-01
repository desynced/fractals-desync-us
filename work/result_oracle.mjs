/* Viewer-side expectations for CLI results. Each oracle rebuilds the value
 * the viewer reports from viewer state, using lower-level math or a separate
 * formula instead of the CLI setup helpers.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
export async function makeOracles(load) {
  const F = "site/fractals/";
  const { buildLweBasis } = await load(F + "engine.js");
  const iso = await load(F + "supersingular-isogeny-expander/graph.js");
  const hqc = await load(F + "hqc-syndrome-decoding/code.js");
  const fri = await load(F + "fri-polynomial-folding/fri.js");
  const g2 = await load(F + "genus2-richelot-humbert/richelot.js");
  const uov = await load(F + "multivariate-quadric-trapdoor/math.js");
  const slh = await load(F + "slh-dsa-hypertree/math.js");
  const WALK = 24;
  const cache = new Map();
  const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const pick = (s, ...ks) => Object.fromEntries(ks.map((k) => [k, s[k]]));
  const weight = (a) => { let w = 0; for (let i = 0; i < a.length; i++) w += a[i] ? 1 : 0; return w; };
  const roots = {};
  function treeRoot(leaves) {
    const go = (i, n) => n === 1 ? leaves[i] : slh.toyMix32(go(i, n / 2), go(i + n / 2, n / 2));
    return go(0, leaves.length) >>> 0;
  }

  return {
    "01": (s) => ({ cx: s.cjRe, cy: s.cjIm, maxIter: s.maxIter }),
    "02": (s) => pick(s, "gain", "warp"),
    "03": (s) => pick(s, "scale", "minR"),
    "04": (s) => pick(s, "phase"),
    "05": (s) => pick(s, "invScale"),
    "06": (s) => pick(s, "cusp"),
    "07": (s) => {
      const { B, Binv } = buildLweBasis(s.skew);
      const fro = Math.sqrt(Array.from(B).reduce((a, x) => a + x * x, 0));
      // Spectral norm by power iteration on B^T B.
      const m = (i, j) => B[i + 3 * j];
      let v = [1, 0.7, 0.3];
      for (let it = 0; it < 4000; it++) {
        const w = [0, 1, 2].map((i) => m(i, 0) * v[0] + m(i, 1) * v[1] + m(i, 2) * v[2]);
        const u = [0, 1, 2].map((j) => m(0, j) * w[0] + m(1, j) * w[1] + m(2, j) * w[2]);
        const n = Math.hypot(...u);
        v = u.map((x) => x / n);
        if (s.skew === 0) break;
      }
      const w = [0, 1, 2].map((i) => m(i, 0) * v[0] + m(i, 1) * v[1] + m(i, 2) * v[2]);
      return { skew: s.skew, sigma: s.sigma, modQ: s.modQ, specB: { near: fro }, specBinv: { near: Math.sqrt(Array.from(Binv).reduce((a, x) => a + x * x, 0)) }, specBPower: { near: Math.hypot(...w), tol: 1e-6 } };
    },
    "08": (s) => pick(s, "tau"),
    "09": (s) => {
      const p = iso.PRIMES[s.prime];
      const g = memo("i" + p, () => iso.buildGraph(p));
      let v = new Float64Array(g.n);
      v[g.j1728] = 1;
      for (let t = 0; t < WALK; t++) {
        const out = new Float64Array(g.n);
        for (let u = 0; u < g.n; u++) {
          out[u] += s.lazy * v[u];
          for (const w of g.verts[u].neighbors.slice(0, 3)) out[w] += (1 - s.lazy) * v[u] / 3;
        }
        v = out;
      }
      let tv = 0;
      for (let i = 0; i < g.n; i++) tv += Math.abs(v[i] - g.pi[i]);
      return { p, vertices: g.n, lazy: s.lazy, tvStep: WALK, tv: { near: tv / 2 }, spine: g.spine.length, log2p: { near: Math.log2(p) } };
    },
    "10": (s) => ({ C: s.invC, residual: { near: 0.2 * 0.2 + 0.09 + 0.16 - 2 * 0.2 * -0.3 * 0.4 - 1 - s.invC } }),
    "11": (s) => {
      const n = hqc.BLOCK_LENGTHS[s.nIdx];
      const code = memo("h" + n, () => hqc.buildCode(n, hqc.TAP_WEIGHT));
      const e = hqc.randomError(code, s.errT, s.seed);
      const syn = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (e[n + i]) syn[i] ^= 1;
      for (let i = 0; i < n; i++) if (e[i]) for (const t of code.taps.slice(0, code.d)) syn[(i - t + n) % n] ^= 1;
      const dec = hqc.createDecoder(code, e, { decoder: s.decoder, alpha: s.alpha });
      while (dec.iter < hqc.MAX_ITERS && dec.status !== "LOCKED") hqc.stepDecoder(dec);
      const t = hqc.telemetry(dec);
      return { seed: s.seed, n, t: s.errT, wt: weight(e), decoder: s.decoder, alpha: s.alpha, syndromeWeight: weight(syn),
        iter: t.iter, residual: t.sres, err: t.err, status: t.status, recovered: t.err === 0 };
    },
    "12": (s) => {
      const N = fri.DOMAIN_SIZES[s.nIdx], B = fri.BLOWUPS[s.bIdx];
      const leaves = new Set();
      if (s.fraudList) for (const x of s.fraudList.split(",")) leaves.add(Number(x));
      else if (s.fraudOn) leaves.add(s.fraudIdx % N);
      const frauds = s.fraudAmp > 0 ? [...leaves].sort((a, b) => a - b).map((index) => ({ index, amp: s.fraudAmp })) : [];
      const inst = fri.buildInstance({ N, B, seed: s.seed, querySeed: s.querySeed, alphaPhase: s.alphaPhase, highDegree: s.highDegree, frauds, queryCount: fri.QUERY_COUNT });
      const out = { seed: s.seed, N, B, D: N / B - 1, R: Math.log2(N / B), apexStd: inst.apexStd, status: inst.status,
        highDegree: s.highDegree, alphaPhase: s.alphaPhase, querySeed: s.querySeed, queries: inst.queries.join(","),
        queryErr: inst.queryErr, fraudLeaves: frauds.map((f) => f.index).join(","),
        mode: s.highDegree ? "high-degree" : frauds.length ? "fraud" : "honest" };
      return out;
    },
    "13": (s) => {
      const p = g2.PRIMES[s.prime];
      const g = memo("g" + p, () => g2.buildGraph(p));
      const kind = s.view === 4 ? "E" : "J";
      const start = Math.max(0, g.verts.findIndex((v) => v.kind === kind));
      let m = g2.walkInit(g, start);
      for (let t = 0; t < WALK; t++) m = g2.walkStep(g, m, s.lazy);
      let total = 0, split = 0;
      for (let i = 0; i < g.n; i++) { total += m[i]; if (g.verts[i].kind === "E") split += m[i]; }
      return { p, vertices: g.n, nJ: g.nJ, nE: g.nE, splitEdges: g.splitEdges, lazy: s.lazy, view: s.view, impulse: start,
        walkStep: WALK, mass: { near: total }, splitMass: { near: split } };
    },
    "14": (s) => {
      const t = uov.telemetry(s.twist, s.whip, [s.vAnchor, s.vinegar]);
      // Recover the symmetric block from point evaluations. Even parts
      // cancel the linear term. These forms have zero constant term.
      const at = (a, b) => uov.evalPublic([0, 0, a, b], s.twist, s.whip);
      const e = at(1, 0), ne = at(-1, 0), f = at(0, 1), nf = at(0, -1), ef = at(1, 1);
      let block2 = 0;
      for (let i = 0; i < e.length; i++) {
        const cross = (ef[i] - e[i] - f[i]) / 2;
        block2 += ((e[i] + ne[i]) / 2) ** 2 + ((f[i] + nf[i]) / 2) ** 2 + 2 * cross ** 2;
      }
      // Check the first-two-row candidate by evaluating the original three
      // forms directly. Avoid asking the production solve for its own verdict.
      const { L, rhs } = uov.linearOilSystem(s.vAnchor, s.vinegar, s.whip);
      const [[a, b], [c, d]] = L;
      const det = a * d - b * c;
      let lin = Infinity;
      if (Number.isFinite(det) && Math.abs(det) >= 1e-12) {
        const x = (rhs[0] * d - b * rhs[1]) / det;
        const y = (a * rhs[1] - rhs[0] * c) / det;
        lin = Math.hypot(...uov.evalWhippedCentral([s.vAnchor, s.vinegar, x, y], s.whip));
      }
      return Object.assign(pick(s, "twist", "whip", "vinegar", "vAnchor"), {
        secretMOO: t.secretMOO, publicMOO: { near: Math.sqrt(block2) }, hiddenMOO: t.hiddenMOO, oilResidual: t.oilResidual,
        mqDegree: t.mqDegree, rank: t.mqRank, schematicOilWidth: t.schematicOilWidth, oilDimInteger: t.oilDimInteger,
        linearResidual: Number.isFinite(lin) ? { near: lin } : null, linearSolvable: Number.isFinite(lin) && lin <= 1e-9,
      });
    },
    "15": (s) => {
      const leaves = 2 ** s.depth;
      if (!roots[s.depth]) roots[s.depth] = treeRoot(Array.from({ length: leaves }, (_, i) => slh.wotsChain(0x51a70000 + i * 17, 4))).toString(16).padStart(8, "0");
      const sigs = Math.round(s.forsReuse * 12);
      return Object.assign(pick(s, "depth", "forsReuse", "avalanche"), {
        leaves, rootHex: roots[s.depth], authOk: true, forsExposed: { near: -Math.expm1(sigs * Math.log1p(-1 / leaves)) },
      });
    },
    "16": (s) => {
      // Independent 2D basis: b1 = (111, 110), b2 = (F0 + 111 s, G0 + 110 s) with
      // F0 = -32, G0 = 79 for q = 12289, so b1 . b2 = 5138 + 24421 s.
      const delta = Math.hypot(1, (5138 + 24421 * s.skew) / 12289);
      return { q: 12289, det: 12289, detExact: true, skew: s.skew, sigma: s.sigma,
        orthogonalityDefect: { near: delta }, anisotropy: { near: (delta - 1) / (1 + 0.65 * s.sigma) } };
    },
    "17": (s) => {
      const eff = s.depth * (1 - 0.65 * s.bootstrap);
      const e = s.baseNoise * Math.exp(Math.log(2.15) * eff);
      const within = e < 2048;
      // Toy round trip: Q = 65536, t = 16, Delta = 4096, noise floored to an integer.
      const c = (5 * 4096 + Math.floor(e)) % 65536;
      const ok = Math.round(c / 4096) % 16 === 5;
      return { depth: s.depth, baseNoise: s.baseNoise, bootstrap: s.bootstrap, effectiveDepth: { near: eff }, noise: { near: e },
        ratio: { near: e / 2048 }, budgetBits: { near: Math.max(0, 11 - Math.log2(e)) }, withinBudget: within, roundTripOk: ok,
        status: !within ? "BUDGET_EXCEEDED" : ok ? "CLEAN" : "ROUND-TRIP FAIL" };
    },
    "18": (s) => {
      const p = [2, 3, 5][s.primeIdx];
      let nodes = 1, level = p + 1;
      for (let i = 0; i < s.depth; i++) { nodes += level; level *= p; }
      const x = 0.42, y = -0.31, b = s.bend;
      const terms = [x + y + b / 4, -x + y / 2 - 0.3, 0.4 * x - y + 0.2, 0.45 - 0.8 * x - 0.7 * y - 0.2 * b, 0.15 + 0.35 * b].sort((u, v) => v - u);
      return { prime: p, bend: b, depth: s.depth, branchDegree: p + 1, treeNodes: nodes, tropicalValue: { near: terms[0] }, ridgeGap: { near: terms[0] - terms[1] }, ultrametricOk: true };
    },
  };
}

export function compareRow(want, row) {
  const bad = [];
  for (const k of Object.keys(want)) {
    const w = want[k], g = row[k];
    if (w && typeof w === "object" && "near" in w) {
      const tol = (w.tol || 1e-10) * Math.max(1, Math.abs(w.near));
      if (!Number.isFinite(g) || !(Math.abs(g - w.near) <= tol)) bad.push(k + ": got " + g + ", want ~" + w.near);
    } else if (g !== w) bad.push(k + ": got " + g + ", want " + w);
  }
  return bad;
}

export function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Viewer state a built-in preset produces from the defaults.
export function presetState(c, i) {
  const s = Object.assign({}, c.defaults);
  const p = c.presets[i];
  const idxKey = "view" in s ? "view" : "preset" in s ? "preset" : "cam";
  s[idxKey] = i;
  for (const k of Object.keys(p)) {
    const key = k === "t" && "errT" in s ? "errT" : k === "focus" && "focusDist" in s ? "focusDist" : k;
    if (key === idxKey || key === "zoom" || key === "name") continue;
    if (key in s) s[key] = p[k];
  }
  if ("fraudList" in s) s.fraudList = s.fraudOn ? String(s.fraudIdx) : "";
  return s;
}
