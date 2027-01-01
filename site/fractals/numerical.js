/* Shared numerical accuracy, compensated summation, safeguarded bisection,
 * emulated double-float (hi + lo) GLSL helpers, parameter domain units,
 * and mathematical conditioning / reliability reporting for fractals.desync.us.
 * Zero DOM, zero storage, pure ES module (Node + browser).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export function createKahanAccumulator(initial, options) {
  const strict = !!(options && options.strict);
  const initRaw = initial == null ? 0 : Number(initial);
  let hadNonFinite = !Number.isFinite(initRaw);
  let sum = hadNonFinite ? (strict ? NaN : 0) : initRaw;
  let comp = 0;
  return {
    add(value) {
      const v = Number(value);
      if (!Number.isFinite(v)) {
        hadNonFinite = true;
        if (strict) {
          sum = NaN;
          comp = NaN;
        }
        return sum;
      }
      if (strict && !Number.isFinite(sum)) return NaN;
      const y = v - comp;
      const t = sum + y;
      comp = (t - sum) - y;
      sum = t;
      return sum;
    },
    value() {
      return sum;
    },
    compensation() {
      return comp;
    },
    hadNonFinite() {
      return hadNonFinite;
    },
    reset(next) {
      const raw = next == null ? 0 : Number(next);
      hadNonFinite = !Number.isFinite(raw);
      sum = hadNonFinite ? (strict ? NaN : 0) : raw;
      comp = 0;
    },
  };
}

export function kahanSum(values, options) {
  const acc = createKahanAccumulator(0, options);
  if (!values) return 0;
  for (let i = 0; i < values.length; i++) acc.add(values[i]);
  return acc.value();
}

export function safeguardedBisect(fn, ta, tb, fa, fb, steps) {
  const nSteps = Math.max(1, Math.min(32, Math.round(steps == null ? 6 : steps)));
  let a = Number(ta);
  let b = Number(tb);
  let va = fa == null ? fn(a) : Number(fa);
  let vb = fb == null ? fn(b) : Number(fb);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(va) || !Number.isFinite(vb)) {
    return {
      t: a,
      f: va,
      bracketed: false,
      converged: false,
      nonFiniteMidpoint: false,
      iterations: 0,
      width: Math.abs(b - a),
    };
  }
  if (va === 0) {
    return { t: a, f: 0, bracketed: true, converged: true, nonFiniteMidpoint: false, iterations: 0, width: 0 };
  }
  if (vb === 0) {
    return { t: b, f: 0, bracketed: true, converged: true, nonFiniteMidpoint: false, iterations: 0, width: 0 };
  }
  // Use Math.sign to avoid va * vb underflow to 0 on tiny nonzero values.
  if (Math.sign(va) === Math.sign(vb)) {
    const pickA = Math.abs(va) <= Math.abs(vb);
    return {
      t: pickA ? a : b,
      f: pickA ? va : vb,
      bracketed: false,
      converged: false,
      nonFiniteMidpoint: false,
      iterations: 0,
      width: Math.abs(b - a),
    };
  }
  let executed = 0;
  for (let k = 0; k < nSteps; k++) {
    const mid = 0.5 * (a + b);
    const vm = fn(mid);
    executed += 1;
    if (!Number.isFinite(vm)) {
      return {
        t: mid,
        f: vm,
        bracketed: true,
        converged: false,
        nonFiniteMidpoint: true,
        iterations: executed,
        width: Math.abs(b - a),
      };
    }
    if (vm === 0) {
      return {
        t: mid,
        f: 0,
        bracketed: true,
        converged: true,
        nonFiniteMidpoint: false,
        iterations: executed,
        width: 0,
      };
    }
    if (Math.sign(va) === Math.sign(vm)) {
      a = mid;
      va = vm;
    } else {
      b = mid;
      vb = vm;
    }
  }
  const t = 0.5 * (a + b);
  const ft = fn(t);
  return {
    t: t,
    f: ft,
    bracketed: true,
    converged: Number.isFinite(ft),
    nonFiniteMidpoint: !Number.isFinite(ft),
    iterations: executed,
    width: Math.abs(b - a),
  };
}

export const GLSL_SAFEGUARDED_BISECT = `
// Safeguarded bisection bracket update for 3D implicit raymarching.
// Caller verifies sign change before running 6 refinement steps.
bool bracketCrossed(float fa, float fb) {
  return (fa <= 0.0 && fb >= 0.0) || (fa >= 0.0 && fb <= 0.0);
}
void bisectAdvance(inout float ta, inout float tb, inout float fa, float tm, float fm) {
  if ((fa <= 0.0 && fm <= 0.0) || (fa >= 0.0 && fm >= 0.0)) {
    ta = tm;
    fa = fm;
  } else {
    tb = tm;
  }
}
`;

export const GLSL_DOUBLE_FLOAT = `
// Emulated double-float (hi + lo float32 pair in vec2) for deep-zoom and
// near-singular coordinate accuracy in WebGL2 float32 shaders.
// Uses Knuth TwoSum and Veltkamp split TwoProd (~48-bit effective mantissa).
vec2 df_from(float a) {
  return vec2(a, 0.0);
}
vec2 quickTwoSum(float a, float b) {
  float s = a + b;
  float e = b - (s - a);
  return vec2(s, e);
}
vec2 twoSum(float a, float b) {
  float s = a + b;
  float bb = s - a;
  float e = (a - (s - bb)) + (b - bb);
  return vec2(s, e);
}
vec2 df_split(float a) {
  const float C = 4097.0; // 2^12 + 1 for IEEE-754 binary32
  float p = C * a;
  float hi = p - (p - a);
  float lo = a - hi;
  return vec2(hi, lo);
}
vec2 twoProd(float a, float b) {
  float p = a * b;
  vec2 sa = df_split(a);
  vec2 sb = df_split(b);
  float e = ((sa.x * sb.x - p) + sa.x * sb.y + sa.y * sb.x) + sa.y * sb.y;
  return vec2(p, e);
}
vec2 df_add(vec2 a, vec2 b) {
  vec2 s = twoSum(a.x, b.x);
  vec2 t = twoSum(a.y, b.y);
  s.y += t.x;
  s = quickTwoSum(s.x, s.y);
  s.y += t.y;
  return quickTwoSum(s.x, s.y);
}
vec2 df_sub(vec2 a, vec2 b) {
  return df_add(a, vec2(-b.x, -b.y));
}
vec2 df_mul(vec2 a, vec2 b) {
  vec2 p = twoProd(a.x, b.x);
  p.y += a.x * b.y + a.y * b.x;
  return quickTwoSum(p.x, p.y);
}
`;

// CPU float32-emulated reference matching GLSL_DOUBLE_FLOAT (uses Math.fround).
const f32 = Math.fround;

export function dfFrom(a) {
  const hi = f32(a);
  const lo = f32(a - hi);
  return [hi, lo];
}

export function f32QuickTwoSum(a, b) {
  const fa = f32(a);
  const fb = f32(b);
  const s = f32(fa + fb);
  const e = f32(fb - f32(s - fa));
  return [s, e];
}

export function f32TwoSum(a, b) {
  const fa = f32(a);
  const fb = f32(b);
  const s = f32(fa + fb);
  const bb = f32(s - fa);
  const e = f32(f32(fa - f32(s - bb)) + f32(fb - bb));
  return [s, e];
}

function f32Split(a) {
  const fa = f32(a);
  const p = f32(4097.0 * fa);
  const hi = f32(p - f32(p - fa));
  const lo = f32(fa - hi);
  return [hi, lo];
}

export function f32TwoProd(a, b) {
  const fa = f32(a);
  const fb = f32(b);
  const p = f32(fa * fb);
  const [ah, al] = f32Split(fa);
  const [bh, bl] = f32Split(fb);
  const e = f32(f32(f32(f32(ah * bh) - p) + f32(ah * bl) + f32(al * bh)) + f32(al * bl));
  return [p, e];
}

export function dfAdd(a, b) {
  const s = f32TwoSum(a[0], b[0]);
  const t = f32TwoSum(a[1], b[1]);
  const s1 = f32QuickTwoSum(s[0], f32(s[1] + t[0]));
  return f32QuickTwoSum(s1[0], f32(s1[1] + t[1]));
}

export function dfSub(a, b) {
  return dfAdd(a, [f32(-b[0]), f32(-b[1])]);
}

export function dfMul(a, b) {
  const p = f32TwoProd(a[0], b[0]);
  const lo = f32(p[1] + f32(f32(a[0] * b[1]) + f32(a[1] * b[0])));
  return f32QuickTwoSum(p[0], lo);
}

export function dfValue(df) {
  return Number(df[0]) + Number(df[1]);
}

export const PARAM_UNITS = Object.freeze({
  zoom: "x",
  speed: "x",
  animSpeed: "x",
  breath: "rad",
  cjRe: "re",
  cjIm: "im",
  morph: "rad",
  warp: "ratio",
  gain: "ratio",
  trap: "ratio",
  palShift: "cyc",
  scale: "ratio",
  twist: "rad",
  minR: "r",
  glow: "gain",
  phase: "rad",
  wslice: "w",
  glass: "ior",
  rotXW: "rad",
  rotYW: "rad",
  rotZW: "rad",
  absorb: "1/u",
  invScale: "r^2",
  dispersion: "nm",
  bloom: "gain",
  aperture: "f",
  focusDist: "u",
  thick: "u",
  cusp: "z",
  metric: "ratio",
  dualMix: "mix",
  sigma: "std",
  skew: "shear",
  modQ: "mod",
  tau: "delay",
  damp: "1/s",
  density: "ratio",
  splat: "px",
  exposure: "ev",
  stepRate: "Hz",
  lazy: "prob",
  curve: "ratio",
  invC: "C",
  depth: "iter",
  clipR: "r",
  errT: "bits",
  alpha: "ratio",
  alphaPhase: "rad",
  fraudAmp: "amp",
  foldFocus: "rnd",
  opacity: "ratio",
  vinegar: "v1",
  vAnchor: "v2",
  whip: "mix",
});

export function unitForParam(key) {
  return PARAM_UNITS[key] || "";
}

function finiteNum(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Exact Frobenius condition number kappa_F(B) = ||B||_F * ||B^-1||_F
// for Entry 07's production unimodular shear basis B = U * L.
export function lweFrobeniusConditionNumber(skew) {
  const s = finiteNum(skew, 0);
  const U = [
    1.0, 0.0, 0.0,
    0.62 * s, 1.0, 0.0,
    0.34 * s, 0.52 * s, 1.0,
  ];
  const L = [
    1.0, 0.28 * s, -0.18 * s,
    0.0, 1.0, 0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const Uinv = [
    1.0, 0.0, 0.0,
    -0.62 * s, 1.0, 0.0,
    -0.34 * s + 0.3224 * s * s, -0.52 * s, 1.0,
  ];
  const Linv = [
    1.0, -0.28 * s, 0.18 * s + 0.0896 * s * s,
    0.0, 1.0, -0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const mul3 = (A, B) => {
    const out = new Array(9).fill(0);
    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 3; row++) {
        let sum = 0;
        for (let k = 0; k < 3; k++) sum += A[k * 3 + row] * B[col * 3 + k];
        out[col * 3 + row] = sum;
      }
    }
    return out;
  };
  const frob = (M) => {
    let ss = 0;
    for (let i = 0; i < 9; i++) ss += M[i] * M[i];
    return Math.sqrt(ss);
  };
  const B = mul3(U, L);
  const Binv = mul3(Linv, Uinv);
  const normB = frob(B);
  const normBinv = frob(Binv);
  return {
    normF_B: normB,
    normF_Binv: normBinv,
    kappaF: normB * normBinv,
  };
}

// Entry 10's 4 tetrahedral Cayley singularities (x*y*z = +1, gradI = 0).
export const FRICKE_CAYLEY_SINGULARITIES = Object.freeze([
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
]);

// Domain-specific mathematical conditioning (Entry 07 exact Frobenius kappa_F(B))
// and explicitly labeled heuristic numerical sensitivity indicators for other entries.
export function assessParameterReliability(slug, state) {
  const s = state || {};
  const warnings = [];

  if (slug === "lwe-lattice-horizon") {
    const skew = finiteNum(s.skew, 0.45);
    const { normF_B, normF_Binv, kappaF } = lweFrobeniusConditionNumber(skew);
    if (Math.abs(skew) >= 1.5) {
      warnings.push("High unimodular shear (skew=" + skew.toFixed(2) + ", kappa_F(B)=" + kappaF.toFixed(2) + ") amplifies float32 lattice rounding");
    } else if (Math.abs(skew) >= 1.15) {
      warnings.push("Moderate lattice conditioning (skew=" + skew.toFixed(2) + ", kappa_F(B)=" + kappaF.toFixed(2) + ")");
    }
    let status = "nominal";
    if (kappaF >= 12 || warnings.length >= 2) status = "extreme";
    else if (kappaF >= 5.5 || warnings.length === 1) status = "caution";
    const summary = status === "nominal"
      ? "NOMINAL (kappa_F(B) = " + kappaF.toFixed(2) + ")"
      : status.toUpperCase() + " (kappa_F(B) = " + kappaF.toFixed(2) + "): " + (warnings[0] || "elevated matrix condition number");
    return {
      slug: slug,
      status: status,
      metricKind: "frobenius-condition-number",
      metricLabel: "kappa_F(B)",
      frobeniusConditionNumber: Number(kappaF.toFixed(6)),
      normF_B: Number(normF_B.toFixed(6)),
      normF_Binv: Number(normF_Binv.toFixed(6)),
      value: Number(kappaF.toFixed(6)),
      warnings: warnings,
      summary: summary,
    };
  }

  let sensitivity = 1.0;

  if (slug === "fricke-vogt-quasicrystal-cavity") {
    const invC = finiteNum(s.invC, 0);
    const depth = finiteNum(s.depth, 14);
    const pinchDist = Math.abs(invC);
    sensitivity = 1 + (pinchDist < 0.04 ? 25 / Math.max(0.005, pinchDist + 0.005) : 1 / (pinchDist + 0.1)) + Math.max(0, depth - 14) * 3.5;
    if (pinchDist < 0.015) {
      warnings.push("Near Cayley pinch singularity (C ~ 0); gradient vanishes at the 4 tetrahedral points with x*y*z = +1: (1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)");
    }
    if (depth >= 21) warnings.push("High trace-map depth (" + Math.round(depth) + " iter) amplifies Lyapunov float32 drift");
  } else if (slug === "mandelbox-cathedral") {
    const minR = finiteNum(s.minR, 0.48);
    const scale = finiteNum(s.scale, -1.94);
    sensitivity = (1 / Math.max(0.05, minR * minR)) + Math.abs(scale) * 2;
    if (minR < 0.22) warnings.push("Small minR (" + minR.toFixed(3) + ") creates steep sphere-fold inversion derivatives");
    if (scale > -1.62 || scale < -2.45) warnings.push("Extreme fold scale (" + scale.toFixed(3) + ") nears DE instability");
  } else if (slug === "henon-atanh-bifolium-totem") {
    const gain = finiteNum(s.gain, 1.0);
    sensitivity = 1 / Math.max(0.05, 1.9 - gain);
    if (gain >= 1.55) warnings.push("High gain (" + gain.toFixed(3) + ") scales the atanh term. Pole proximity depends on the orbit.");
  } else if (slug === "delay-differential-silk-attractor") {
    const tau = finiteNum(s.tau, 1.85);
    const damp = finiteNum(s.damp, 1.0);
    sensitivity = (tau / Math.max(0.15, damp)) * 3.2;
    if (damp < 0.35) warnings.push("Low damping (" + damp.toFixed(2) + ") increases stiff chaotic divergence");
    if (s.escaped) warnings.unshift("Sampling stopped at the display limit. Lower gain or change preset.");
    if (tau > 2.8) {
      const label = s.view == null ? "Long model delay tau" : "High control u";
      warnings.push(label + " (" + tau.toFixed(2) + "). Check the model readout.");
    }
  } else if (slug === "hqc-syndrome-decoding") {
    const errT = finiteNum(s.errT, 6);
    sensitivity = 1 + errT * 0.8;
    if (errT >= 22) warnings.push("Error weight t=" + Math.round(errT) + " is high for this toy display. Check the observed syndrome residual");
  } else if (slug === "multivariate-quadric-trapdoor") {
    const twist = Math.abs(finiteNum(s.twist, 1.08));
    const whip = finiteNum(s.whip, 0);
    sensitivity = 1 + twist * 4.5 + whip * 6.0;
    if (twist < 0.03) warnings.push("Small twist. The public and secret frames coincide at twist zero.");
    if (whip > 0.9) warnings.push("Strong toy mixing (" + whip.toFixed(2) + ") changes the public quadrics");
  } else if (slug === "slh-dsa-hypertree") {
    const reuse = finiteNum(s.forsReuse, 0);
    sensitivity = 1 + reuse * 12;
    if (reuse > 0.5) warnings.push("High toy FORS reuse (" + reuse.toFixed(2) + ") increases expected leaf occupancy");
  } else if (slug === "falcon-fndsa-lattice") {
    const skew = finiteNum(s.skew, 0.12);
    const sig = finiteNum(s.sigma, 1.15);
    sensitivity = 1 + skew * 8 / Math.max(0.25, sig);
    if (skew > 1.2) warnings.push("High basis skew (" + skew.toFixed(2) + ") increases orthogonality defect");
  } else if (slug === "fhe-noise-budget-cliff") {
    const L = finiteNum(s.depth, 4);
    sensitivity = 1 + Math.pow(1.6, Math.min(12, L));
    if (L >= 8.5) warnings.push("Multiplicative depth L=" + L.toFixed(1) + " is high. Check the budget readout for the actual modeled limit");
  } else if (slug === "tropical-padic-tree") {
    const d = finiteNum(s.depth, 4);
    sensitivity = 1 + d * 1.5;
  } else if (slug === "hyperbolic-modular-honeycomb") {
    const thick = finiteNum(s.thick, 0.05);
    const cusp = finiteNum(s.cusp, 0.52);
    sensitivity = (0.1 / Math.max(0.005, thick)) + (cusp > 0.85 ? 18 : 2);
    if (thick < 0.018) warnings.push("Very thin geodesic struts (" + thick.toFixed(3) + ") may undersample at distance");
  } else if (slug === "apollonian-crystal-tunnel") {
    const invScale = finiteNum(s.invScale, 1.28);
    sensitivity = 1 + Math.abs(invScale - 1.28) * 35;
    if (invScale < 1.1 || invScale > 1.48) warnings.push("Extreme inversion scale (" + invScale.toFixed(3) + ") is far from the reference setting");
  } else if (slug === "quaternion-julia-4d") {
    const wslice = Math.abs(finiteNum(s.wslice, 0));
    sensitivity = 1 + wslice * 14;
    if (wslice > 0.48) warnings.push("High base W-slice (" + wslice.toFixed(3) + ") is far from the central slice");
  } else if (slug === "fri-polynomial-folding") {
    const fraudAmp = s.fraudOn === false && !s.fraudList ? 0 : finiteNum(s.fraudAmp, 0);
    sensitivity = 1 + fraudAmp * 12;
    if (fraudAmp > 1.5) warnings.push("Large corruption amplitude (" + fraudAmp.toFixed(2) + ") saturates discrepancy scale");
  } else if (slug === "supersingular-isogeny-expander" || slug === "genus2-richelot-humbert") {
    const lazy = finiteNum(s.lazy, 0.18);
    sensitivity = 1 / Math.max(0.08, 1 - lazy);
    if (lazy > 0.75) warnings.push("High laziness (" + lazy.toFixed(2) + ") slows Markov mixing significantly");
  } else {
    const zoom = finiteNum(s.zoom, 1.0);
    sensitivity = Math.max(1, zoom);
    if (zoom > 16) warnings.push("Deep zoom (" + zoom.toFixed(1) + "x) approaches float32 coordinate precision limit");
  }

  let status = "nominal";
  if (sensitivity >= 40 || warnings.length >= 2) status = "extreme";
  else if (sensitivity >= 12 || warnings.length === 1) status = "caution";

  const summary = status === "nominal"
    ? "NOMINAL (heuristic numerical sensitivity = " + sensitivity.toFixed(1) + ")"
    : status.toUpperCase() + " (heuristic numerical sensitivity = " + sensitivity.toFixed(1) + "): " + (warnings[0] || "elevated numerical sensitivity");

  return {
    slug: slug || "",
    status: status,
    metricKind: "heuristic-numerical-sensitivity",
    metricLabel: "heuristic numerical sensitivity",
    sensitivityIndex: Number(sensitivity.toFixed(3)),
    value: Number(sensitivity.toFixed(3)),
    warnings: warnings,
    summary: summary,
  };
}
