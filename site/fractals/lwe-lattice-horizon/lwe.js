/* LWE Lattice Horizon (07) - WebGL2 multi-pass raymarched post-quantum visualization for fractals.desync.us.
 * 3D lattice projection of y = B*z + e (ambient-noise LWE) with a modulus-q fold:
 *   - Exact unimodular basis shear B(skew) with det(B) = 1 (Good Basis -> Bad Basis SVP orthogonality defect)
 *   - Per-cell isotropic bounded ambient hashed error perturbation e(z) * sigma
 *   - Closest-Vector Voronoi decision boundaries (d2 - d1) & Modulus q triangle-wave mirror fold with crisp q-box seam lines
 *   - Dual / Fourier reciprocal lattice mode (B^{-T}) illustrating QFT period-finding breakdown under LWE noise
 *   - Multi-pass RGBA16F HDR optical pipeline: reflections, chromatic dispersion, separable bloom, ACES, 32x progressive DoF.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=75";
import { GLSL_KERNEL_LWE_BASIS } from "../glsl-kernels.js?v=75";
import { createHashState } from "../hash-state.js?v=75";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, bindStandardHotkeys, exportHiResPNG, stampName,
  toggleFullscreen, injectModePanel, mountChrome, updateHint, GLSL_HEAT, buildLweBasis,
} from "../engine.js?v=75";

export const PRESETS = [
  { name: "Quantum Horizon",    dualMix: 0.0, sigma: 0.28, skew: 0.45, modQ: 0.65, bloom: 1.05, zoom: 1.00, yaw: 0.14,  pitch: -0.06, focus: 3.4 },
  { name: "Clean Rhythm (sigma=0)", dualMix: 0.0, sigma: 0.00, skew: 0.00, modQ: 0.35, bloom: 0.95, zoom: 1.04, yaw: 0.22,  pitch: -0.08, focus: 3.6 },
  { name: "Bad Basis SVP",      dualMix: 0.0, sigma: 0.18, skew: 1.65, modQ: 0.55, bloom: 1.15, zoom: 0.96, yaw: -0.18, pitch: 0.08,  focus: 3.1 },
  { name: "Fourier Breakdown",  dualMix: 1.0, sigma: 0.38, skew: 0.40, modQ: 0.85, bloom: 1.20, zoom: 1.00, yaw: 0.10,  pitch: -0.05, focus: 3.5 },
];

export const DEFAULTS = Object.freeze({
  mode: 0,      // 0 = Autopilot, 1 = Free Look
  dualMix: 0.0, // Primal <-> Dual crossfade: 0 = Lattice Space (primal), 1 = Dual / Fourier
  preset: 0,
  zoom: 1.00,
  yawOff: 0.0,
  pitchOff: 0.0,
  zFree: 0.0,
  anim: true,
  speed: 0.90,
  sigma: 0.28,
  skew: 0.45,
  modQ: 0.65,
  bloom: 1.05,
  pal: 0,
  qual: 0,
  babai: false,
  spectral: false,
});

const MAX_SAMPLES = 32;

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="LWE Lattice Horizon 3D post-quantum lattice visualization. Drag to look around, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">lwe-lattice-horizon</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
<div class="toast" role="status" aria-live="polite"></div>
<div class="error" hidden></div>`;

  host.insertAdjacentHTML("beforeend", MARKUP);
  const els = Array.from(host.children);
  const ac = new AbortController();
  const signal = ac.signal;
  const on = (target, type, fn, o) => target.addEventListener(type, fn, Object.assign({ signal }, o || {}));
  let alive = true;
  let rafId = 0;

  const VERT = "#version 300 es\n" +
    "out vec2 vUv;" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  // Pass 1: HDR 3D LWE Lattice / Dual Fourier Raymarch + Volumetric Voronoi/ModQ + Reflections + Progressive AA/DoF
  const FRAG_MARCH = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uCamZ;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uZoom;
uniform float uFocus;
uniform float uSigma;
uniform float uSkew;
uniform float uModQ;
uniform float uBloom;
uniform float uDualMix;
uniform float uSpecB;
uniform float uSpecBinv;
uniform int uPal;
uniform int uQual;
uniform int uSample;
uniform int uIsFloat;
uniform int uMode;
uniform int uHeat;
uniform int uBabai;
uniform int uSpectral;
uniform sampler2D uPrevTex;
int gSteps;

// Global unimodular basis matrices (det = 1 identically)
mat3 gB;
mat3 gBinv;
mat3 gDualB;
mat3 gDualBinv;
float gNormB;
float gNormBinv;
vec3 gCamPos;

${GLSL_KERNEL_LWE_BASIS}
void buildBasis(float s) {
  lweBuildBasis(s, gB, gBinv);
  gDualB = transpose(gBinv);
  gDualBinv = transpose(gB);
  // CPU-uploaded Frobenius norms: guaranteed ||B||_2 <= ||B||_F for Lipschitz-safe steps.
  gNormB = max(uSpecB, 1e-4);
  gNormBinv = max(uSpecBinv, 1e-4);
}

vec3 camPath(float z) {
  return vec3(
    0.85 * sin(z * 0.16) + 0.35 * cos(z * 0.09) + 0.65,
    0.62 * cos(z * 0.13) - 0.25 * sin(z * 0.08) + 0.52,
    z
  );
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// Fast bell-curved 2-term triangular/Gaussian LWE error vector, mean 0
vec3 lweGauss3(vec3 z) {
  return hash33(z) + hash33(z + vec3(19.31, 47.17, 73.89)) - 1.0;
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

struct HitInfo {
  float d;
  float matId;   // 0 = crystal node, 1 = basis wire, 2 = dual spire
  float vorEdge; // d2 - d1 closest-vector Voronoi boundary
  float errMag;  // local LWE error magnitude |e(z)| * sigma
  float modVal;  // modular resonance value
};

const float LAT_A = 1.95;

// Evaluate Lattice Space (y = B*z + e ambient-noise LWE with modulus-q fold)
HitInfo evalLattice(vec3 p) {
  HitInfo hi;

  // Modulus q fold: continuous triangle-wave mirror fold across periodic q-box walls.
  // pFold = qHalf - abs(mod(p + qHalf, 4*qHalf) - 2*qHalf) maps each axis into [-qHalf, qHalf]
  // and equals p inside the central q-box, so the fold is the identity near the camera while
  // qHalf is large. |grad| = 1 everywhere, so the 1-Lipschitz bound (Frobenius gNormBinv) holds.
  // The q-box half size shrinks as uModQ climbs; at uModQ = 0 the lattice is fully unfolded.
  float qAmt = clamp(uModQ / 1.5, 0.0, 1.0);
  float qHalf = mix(12.0, 2.1, pow(qAmt, 0.75));
  vec3 pFold = qHalf - abs(mod(p + qHalf, 4.0 * qHalf) - 2.0 * qHalf);
  float foldW = smoothstep(0.0, 0.12, uModQ);
  vec3 pL = mix(p, pFold, foldW);

  vec3 u = gBinv * (pL / LAT_A);
  vec3 zNear = floor(u + 0.5);

  float d1 = 1e6;
  float d2 = 1e6;
  float dNode = 1e6;
  float bestErr = 0.0;

  if (uSigma == 0.0 && uSkew == 0.0) {
    // Fast exact O(1) path for Clean Rhythm (sigma = 0, cubic basis B = I): zero perturbation.
    // Nearest site is the rounded cell; the second-nearest site is reached by stepping one
    // lattice unit along the axis where the fractional offset f is largest:
    //   d2 = LAT_A * sqrt(|f|^2 + 1 - 2 * max(f)).
    vec3 q = LAT_A * (gB * zNear);
    vec3 v = pL - q;
    float dist = length(v);
    d1 = dist;
    vec3 f = abs(u - zNear);
    float fMax = max(max(f.x, f.y), f.z);
    float dSq = dot(f, f);
    d1 = LAT_A * sqrt(dSq);
    d2 = LAT_A * sqrt(max(0.0, dSq + 1.0 - 2.0 * fMax));
    dNode = sdOctahedron(v, 0.21);
    bestErr = 0.0;
  } else {
    // 3x3x3 integer neighborhood (27 neighbors) around zNear = round(B^-1 * pL / LAT_A).
    // This GPU search is a local nearest-site approximation, distinct from the CPU exact
    // CVP solvers in EXP-07-001.
    // Each site sits at y = LAT_A * (B * z + eAmb) with isotropic bounded ambient error
    // ||eAmb||_2 <= 0.42. At max skew (1.8), max |(B^-1 * eAmb)_i| <= 0.96, so stepping
    // dx,dy,dz in {-1, 0, 1} eliminates cell-boundary popping for d1 and Voronoi d2.
    vec3 baseQ = gB * zNear;
    for (int ix = -1; ix <= 1; ix++) {
      vec3 qx = baseQ + gB[0] * float(ix);
      for (int iy = -1; iy <= 1; iy++) {
        vec3 qxy = qx + gB[1] * float(iy);
        for (int iz = -1; iz <= 1; iz++) {
          vec3 z = zNear + vec3(float(ix), float(iy), float(iz));
          vec3 eRaw = lweGauss3(z);
          vec3 eAmb = eRaw * (0.36 * uSigma);
          float eMag = length(eAmb);
          if (eMag > 0.42) {
            eAmb *= (0.42 / eMag);
            eMag = 0.42;
          }
          vec3 q = LAT_A * (qxy + gB[2] * float(iz) + eAmb);
          vec3 v = pL - q;
          float dist = length(v);

          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestErr = clamp(eMag * 4.0, 0.0, 1.5);
          } else if (dist < d2) {
            d2 = dist;
          }

          // Faceted crystal octahedron at low sigma morphing into luminous plasma orb at high sigma
          float rNode = 0.145 + 0.065 * clamp(eMag * 2.75, 0.0, 1.0);
          float dOct = sdOctahedron(v, rNode * 1.46);
          float dSph = dist - rNode;
          float shape = mix(dOct, dSph, smoothstep(0.08, 0.85, uSigma));
          dNode = min(dNode, shape);
        }
      }
    }
  }

  // Sleek razor-thin sheared Basis Hyperplane Filaments along B*e1, B*e2, B*e3
  vec3 uWarp = u + 0.11 * uSigma * vec3(
    sin(pL.y * 2.0 + pL.z * 1.3 + uTime * 0.55),
    cos(pL.z * 1.8 - pL.x * 1.5 + uTime * 0.45),
    sin(pL.x * 2.2 + pL.y * 1.7 - uTime * 0.50)
  );
  vec3 fw = abs(fract(uWarp + 0.5) - 0.5);
  float wLine = min(min(length(fw.yz), length(fw.xz)), length(fw.xy));
  float wireR = mix(0.011, 0.006, clamp(uSigma * 0.8, 0.0, 1.0));
  float dWire = (wLine - wireR) * (LAT_A / gNormBinv);
  // Depth aerial extinction + Fresnel falloff on high Modulus q Fold wires.
  float qWireFade = mix(1.0, 0.42, clamp(uModQ / 1.5, 0.0, 1.0));
  dWire += (1.0 - qWireFade) * 0.012;

  // Exact distance to the q-box seam planes: seamDist = qHalf - max(|pFold|).
  // Edge distance (where two seam planes meet) gives crisp modular wrap frame lines.
  float seamLine = 0.0;
  float dSeam = 1e3;
  if (foldW > 0.0) {
    vec3 fd = qHalf - abs(pFold);
    float fMax = max(fd.x, max(fd.y, fd.z));
    float fMin = min(fd.x, min(fd.y, fd.z));
    float fMid = fd.x + fd.y + fd.z - fMax - fMin;
    float seamEdge = length(vec2(fMin, fMid));
    float seamR = 0.007 + 0.006 * qAmt;
    dSeam = seamEdge - seamR;
    seamLine = exp(-seamEdge * 26.0) * foldW;
  }

  float camClear = 0.56 - length(p - gCamPos);
  float dLat = smin(dNode, dWire, 0.03);
  if (foldW > 0.0) dLat = smin(dLat, dSeam, 0.02);
  float dGeom = smax(dLat, camClear, 0.14);

  hi.d = dGeom;
  hi.matId = (dSeam < dLat + 0.004 && dSeam < dNode && dSeam < dWire) ? 1.0 : ((dNode < dWire + 0.015) ? 0.0 : 1.0);
  hi.vorEdge = max(d2 - d1, 0.0);
  hi.errMag = bestErr;
  if (uBabai == 1) {
    vec3 zBabai = floor(u + 0.5);
    vec3 qBabai = LAT_A * (gB * zBabai);
    float babaiErr = length(pL - qBabai);
    hi.errMag = clamp(abs(babaiErr - d1) * 2.4, 0.0, 1.5);
  }
  hi.modVal = seamLine;
  return hi;
}

// Evaluate Dual / Fourier Reciprocal Space (B^{-T} k) - QFT Period-Finding Breakdown
HitInfo evalFourier(vec3 p) {
  HitInfo hi;
  float dualA = 1.80;
  vec3 kCoord = gDualBinv * (p / dualA);
  vec3 kCell = floor(kCoord + 0.5);
  vec3 kf = kCoord - kCell;

  // Coherent reciprocal lattice spikes (Dirac comb) dissolving under LWE phase noise
  float phaseNoise = 0.0;
  if (uSigma > 0.005) {
    vec3 eShift = clamp(lweGauss3(kCell) * (uSigma * 0.24), vec3(-0.22), vec3(0.22));
    kf -= eShift;
    float p1 = sin(p.x * 2.5 + p.y * 1.9 + uTime * 0.65 + eShift.x * 12.0);
    float p2 = cos(p.y * 2.8 - p.z * 2.3 - uTime * 0.55 + eShift.y * 12.0);
    float p3 = sin(p.z * 2.4 + p.x * 2.6 + uTime * 0.45 + eShift.z * 12.0);
    phaseNoise = abs(p1 + p2 + p3) * 0.333 * uSigma;
  }

  // Sleek holographic Dirac spectral needles + glowing reciprocal resonance nodes (zero cell clipping)
  float rSpire = mix(0.016, 0.044, uSigma);
  float dSpire = (length(kf.xz) - rSpire) * (dualA / gNormB);
  float dPeak  = (length(kf) - (0.075 + 0.045 * uSigma)) * (dualA / gNormB);
  // Subtle reciprocal horizontal diffraction ring at each dual node
  float dRing  = (length(vec2(length(kf.xz) - 0.20, kf.y)) - 0.014) * (dualA / gNormB);

  // Modulus q fold in dual space: stacked 1/q reciprocal sub-rings along each Dirac spire.
  // Rings sit at integer multiples of the reciprocal spacing 1/nQ along the spire axis kCoord.y,
  // so they are continuous across dual cell walls. Thickness has a floor that grows with camera
  // distance so mid-distance sub-rings never fall below the march epsilon (no shimmer / dropout).
  float qAmtD = clamp(uModQ / 1.5, 0.0, 1.0);
  float subW = smoothstep(0.0, 0.25, uModQ);
  float dSub = 1e3;
  float subNear = 0.0;
  if (subW > 0.0) {
    float nQ = mix(2.0, 5.5, qAmtD);
    float yS = kCoord.y * nQ;
    float yRep = (fract(yS + 0.5) - 0.5) / nQ;
    float subR = 0.15 + 0.05 * qAmtD;
    float distCam = length(p - gCamPos);
    float toWorld = dualA / gNormB;
    float thickW = max(0.0060, 0.0018 + 0.0013 * distCam);
    float dSubT = length(vec2(length(kf.xz) - subR, yRep)) * toWorld - thickW;
    // fade the central sub-ring into the existing node ring so they do not double up
    float centerFade = smoothstep(0.10, 0.30, abs(kf.y));
    dSub = dSubT + (1.0 - subW * centerFade) * 0.8;
    subNear = exp(-max(dSubT, 0.0) * 30.0) * subW;
  }

  float qHarm = abs(fract(p.y * (0.55 + uModQ * 0.75) - uTime * 0.16) - 0.5);
  float dGeom = smin(smin(dSpire, dPeak, 0.04), dRing, 0.03) + phaseNoise * 0.045;
  if (uSpectral == 1) {
    // Clean Fourier / spectral reciprocal: Dirac comb without extra noise smear.
    dGeom = smin(dSpire, dPeak, 0.03);
    phaseNoise = 0.0;
  }
  if (subW > 0.0 && uSpectral == 0) dGeom = smin(dGeom, dSub, 0.02);

  float camClear = 0.62 - length(p - gCamPos);
  dGeom = smax(dGeom, camClear, 0.14);

  hi.d = dGeom;
  hi.matId = (subW > 0.0 && dSub < dSpire && dSub < dPeak && dSub < dRing) ? 2.0 : ((dPeak < dSpire + 0.015) ? 0.0 : 2.0);
  hi.vorEdge = abs(length(kf.xz) - 0.38);
  hi.errMag = clamp(uSigma * 1.25 + phaseNoise * 0.85, 0.0, 1.5);
  hi.modVal = exp(-qHarm * 18.0) * (0.30 + uModQ) + phaseNoise * 0.9 + subNear * 0.15;
  return hi;
}

// Continuous Primal <-> Dual crossfade (0 = primal B*z + e, 1 = dual (B^{-1})^T Dirac comb)
float gDualM;
HitInfo gLat, gFou;

HitInfo mapScene(vec3 p) {
  gDualM = smoothstep(0.0, 1.0, uDualMix);
  if (uDualMix <= 0.005) { gLat = evalLattice(p); return gLat; }
  if (uDualMix >= 0.995) { gFou = evalFourier(p); return gFou; }
  gLat = evalLattice(p);
  gFou = evalFourier(p);
  float m = gDualM;
  HitInfo hi;
  float bridge = 4.0 * m * (1.0 - m); // peaks at the 50% midpoint
  // A linear SDF mix lets the two fields cancel and shreds the geometry, so instead
  // each field is smoothly eroded (distance offset) as its weight falls and the two
  // are joined with a smooth union: both stay intact and phase-locked at 50%.
  float latOff = smoothstep(0.45, 0.985, m) * 0.60;
  float fouOff = smoothstep(0.45, 0.985, 1.0 - m) * 0.60;
  hi.d = smin(gLat.d + latOff, gFou.d + fouOff, 0.05 + 0.05 * bridge);
  hi.matId   = mix(gLat.matId,   gFou.matId,   m);
  hi.vorEdge = mix(gLat.vorEdge, gFou.vorEdge, m);
  hi.errMag  = mix(gLat.errMag,  gFou.errMag,  m);
  hi.modVal  = mix(gLat.modVal,  gFou.modVal,  m);
  return hi;
}

float mapDist(vec3 p) {
  return mapScene(p).d;
}

vec3 calcNormal(vec3 p, float t) {
  float e = max(0.0014, 0.0013 * t);
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapDist(p + k.xyy * e) +
    k.yyx * mapDist(p + k.yyx * e) +
    k.yxy * mapDist(p + k.yxy * e) +
    k.xxx * mapDist(p + k.xxx * e)
  );
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 3; i++) {
    float h = 0.04 + 0.11 * float(i);
    float d = mapDist(p + h * n);
    occ += (h - d) * sca;
    sca *= 0.65;
  }
  return clamp(1.0 - 2.4 * occ, 0.12, 1.0);
}

// 5 curated high-contrast obsidian + luminous post-quantum palettes
void getPalette(int id, float errT, float modT, out vec3 baseCol, out vec3 latticeCol, out vec3 noiseCol, out vec3 fogCol) {
  if (id == 0) {
    // Quantum Phosphor: deep obsidian glass + electric emerald/cyan lattice + molten gold LWE noise cores
    baseCol    = mix(vec3(0.006, 0.022, 0.020), vec3(0.024, 0.075, 0.065), 1.0 - errT);
    latticeCol = mix(vec3(0.02, 1.0, 0.45), vec3(0.04, 0.85, 1.0), modT);
    noiseCol   = mix(vec3(1.0, 0.72, 0.12), vec3(1.0, 0.36, 0.04), errT);
    fogCol     = vec3(0.001, 0.006, 0.008);
  } else if (id == 1) {
    // Kyber Sapphire: deep indigo glass + ice blue / electric violet + white-hot nodes
    baseCol    = mix(vec3(0.006, 0.012, 0.042), vec3(0.032, 0.075, 0.20), 1.0 - errT);
    latticeCol = mix(vec3(0.18, 0.72, 1.0), vec3(0.58, 0.28, 1.0), modT);
    noiseCol   = mix(vec3(0.92, 0.96, 1.0), vec3(0.82, 0.35, 1.0), errT);
    fogCol     = vec3(0.002, 0.004, 0.018);
  } else if (id == 2) {
    // Obsidian Gold: dark volcanic bronze + molten amber + warm ivory
    baseCol    = mix(vec3(0.018, 0.010, 0.004), vec3(0.085, 0.048, 0.016), 1.0 - errT);
    latticeCol = mix(vec3(1.0, 0.65, 0.12), vec3(1.0, 0.88, 0.50), modT);
    noiseCol   = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.38, 0.06), errT);
    fogCol     = vec3(0.007, 0.004, 0.001);
  } else if (id == 3) {
    // Infrared Entropy: dark crimson glass + neon magenta + molten amber
    baseCol    = mix(vec3(0.024, 0.004, 0.012), vec3(0.11, 0.015, 0.055), 1.0 - errT);
    latticeCol = mix(vec3(1.0, 0.10, 0.45), vec3(0.82, 0.12, 1.0), modT);
    noiseCol   = mix(vec3(1.0, 0.62, 0.08), vec3(1.0, 0.20, 0.10), errT);
    fogCol     = vec3(0.009, 0.001, 0.006);
  } else {
    // Monochrome Silver: dark gunmetal chrome + crisp architectural white
    baseCol    = mix(vec3(0.014, 0.016, 0.020), vec3(0.08, 0.09, 0.11), 1.0 - errT);
    latticeCol = mix(vec3(0.80, 0.88, 0.98), vec3(1.0, 1.0, 1.0), modT);
    noiseCol   = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.96, 0.88), errT);
    fogCol     = vec3(0.003, 0.004, 0.006);
  }
}

vec3 prismSpectrum(float phase) {
  return 0.55 + 0.45 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
}

vec3 envHorizon(vec3 rd, vec3 fogCol, vec3 latticeCol, vec3 noiseCol) {
  float hor = exp(-abs(rd.y) * 7.5);
  float fwd = pow(max(rd.z, 0.0), 14.0);
  vec3 sky = fogCol * (0.35 + 0.65 * hor);
  sky += mix(latticeCol, noiseCol, clamp(uSigma * 0.95, 0.0, 1.0)) * (hor * 0.045 + fwd * 0.08 * (0.3 + 0.7 * uBloom));
  if (uDualMix > 0.001) {
    float band = pow(0.5 + 0.5 * sin(rd.y * 32.0 + uTime * 0.8), 6.0) * hor;
    sky += mix(latticeCol, noiseCol, 0.45) * band * 0.09 * smoothstep(0.0, 1.0, uDualMix);
  }
  return sky;
}

float halton(int idx, int base) {
  float f = 1.0, r = 0.0;
  int i = idx;
  for (int k = 0; k < 10; k++) {
    if (i <= 0) break;
    f /= float(base);
    r += f * float(i - (i / base) * base);
    i /= base;
  }
  return r;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 encodeHdr(vec3 c) { return (uIsFloat == 1) ? c : (c / (1.0 + c)); }
vec3 decodeHdr(vec3 c) { return (uIsFloat == 1) ? c : (c / max(1.0 - c, 0.002)); }
${GLSL_HEAT}
void main() {
  buildBasis(uSkew);
  gSteps = 0;

  vec2 frag = gl_FragCoord.xy;
  vec2 jitter = vec2(0.0);
  if (uSample > 0) {
    float h = hash21(frag + float(uSample) * 17.13);
    jitter = vec2(
      fract(halton(uSample + 1, 2) + h),
      fract(halton(uSample + 1, 3) + h * 1.618)
    ) - 0.5;
  }

  vec2 uv = ((frag + jitter) - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

  vec3 ro = camPath(uCamZ);
  vec3 ahead = camPath(uCamZ + 3.2);
  gCamPos = ro;

  vec3 fwd = normalize(ahead - ro);
  vec3 worldUp = vec3(sin(uRoll), cos(uRoll), 0.0);
  vec3 right = normalize(cross(worldUp, fwd));
  vec3 up = cross(fwd, right);

  float cy = cos(uYaw), sy = sin(uYaw);
  vec3 fwd1 = fwd * cy + right * sy;
  right = normalize(right * cy - fwd * sy);
  float cp = cos(uPitch), sp = sin(uPitch);
  vec3 lookDir = normalize(fwd1 * cp + up * sp);
  up = normalize(cross(lookDir, right));

  float fovScale = 1.12 * uZoom;
  vec3 rd = normalize(lookDir * fovScale + right * uv.x + up * uv.y);

  float dofAmt = clamp(uBloom * 0.55, 0.0, 1.1);
  if (uMode == 0 && uHeat == 0 && uSample > 0 && dofAmt > 0.01) {
    float h = hash21(frag * 0.73 + float(uSample) * 31.7);
    float a = 6.28318 * fract(halton(uSample + 1, 5) + h);
    float r = sqrt(fract(halton(uSample + 1, 7) + h * 1.414));
    vec2 disk = vec2(cos(a), sin(a)) * r * (dofAmt * 0.052);
    vec3 focusPt = ro + rd * uFocus;
    ro += right * disk.x + up * disk.y;
    rd = normalize(focusPt - ro);
  }

  vec3 l1Pos = camPath(uCamZ + 3.4) + vec3(0.8, 0.7, 0.0);
  vec3 l2Pos = camPath(uCamZ + 9.5) + vec3(-0.9, -0.5, 0.0);

  vec3 pBase0, pLat0, pNoise0, pFog0;
  getPalette(uPal, 0.45, 0.5, pBase0, pLat0, pNoise0, pFog0);

  int maxSteps = (uQual == 0) ? 48 : ((uQual == 2) ? 78 : 60);
  float t = 0.08;
  float maxDist = 22.0;
  bool hit = false;
  HitInfo hitInfo;
  vec3 volGlow = vec3(0.0);

  for (int i = 0; i < 78; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    vec3 pos = ro + rd * t;
    HitInfo hi = mapScene(pos);

    float distFade = exp(-t * 0.20) * smoothstep(0.55, 1.9, t);

    // ART keeps volumetric glow; MATH / DEBUG skip it so false-color and heat stay readable.
    if (uMode == 0 && uHeat == 0) {
      vec3 volLat = vec3(0.0);
      vec3 volFou = vec3(0.0);
      if (uDualMix < 0.995) {
        // Crisp, selective Voronoi CVP boundary filaments (no milky wash!)
        float vorGlow = exp(-gLat.vorEdge * 28.0) * (0.0018 + 0.0045 * uBloom) * (0.25 + 1.15 * uSigma + 0.30 * uSkew);
        // Smooth Modulus q interference bands
        float qGlow = gLat.modVal * (0.0012 + 0.0032 * uBloom);
        // Tight plasma halo around high-error LWE nodes
        float nearGlow = exp(-abs(gLat.d) * 26.0) * (0.0014 + 0.0042 * uBloom);

        vec3 nodeTint = mix(pLat0, pNoise0, clamp(gLat.errMag * 1.15, 0.0, 1.0));
        volLat = (pLat0 * vorGlow + mix(pLat0, pNoise0, 0.55) * qGlow + nodeTint * nearGlow) * distFade;
      }
      if (uDualMix > 0.005) {
        // Dual / Fourier volumetric spectral spires & QFT noise smearing
        float spikeGlow = exp(-abs(gFou.d) * mix(22.0, 7.5, uSigma)) * (0.0045 + 0.0085 * uBloom);
        float smearMist = gFou.modVal * (0.0022 + 0.0065 * uSigma) * (0.40 + 0.65 * uBloom);
        vec3 specCol = mix(pLat0, pNoise0, clamp(uSigma * 1.1, 0.0, 1.0));
        specCol = mix(specCol, prismSpectrum(pos.y * 0.32 + t * 0.09), clamp(uBloom * 0.30, 0.0, 0.55));
        volFou = (specCol * spikeGlow + mix(pNoise0, pLat0, 0.30) * smearMist) * distFade;
      }
      volGlow += volLat * (1.0 - gDualM) + volFou * gDualM;
    }

    if (hi.d < 0.0020 * (1.0 + t * 0.45)) {
      hit = true;
      hitInfo = hi;
      break;
    }
    t += clamp(hi.d * 0.86, 0.018, 0.95);
    if (t > maxDist) break;
    // Stop once depth fog is effectively opaque so open corridors do not burn max steps.
    float fogSat = 1.0 - exp(-t * t * 0.011 - t * 0.055);
    if (fogSat >= 0.965) break;
  }

  vec3 col;
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p, t);
    float ao = calcAO(p, n);

    float errT = clamp(hitInfo.errMag, 0.0, 1.0);
    float modT = clamp(hitInfo.modVal * 0.85 + 0.25 * sin(p.z * 0.7 - uTime * 0.5), 0.0, 1.0);
    vec3 baseCol, latticeCol, noiseCol, fogCol;
    getPalette(uPal, errT, modT, baseCol, latticeCol, noiseCol, fogCol);

    vec3 activeGlow = mix(latticeCol, noiseCol, smoothstep(0.08, 0.72, errT));

    vec3 toL1 = l1Pos - p;
    float dL1 = length(toL1);
    vec3 l1Dir = toL1 / max(dL1, 0.001);
    float att1 = 1.0 / (1.0 + 0.08 * dL1 * dL1);
    float diff1 = max(dot(n, l1Dir), 0.0);
    float spec1 = pow(max(dot(n, normalize(l1Dir - rd)), 0.0), 64.0);

    vec3 toL2 = l2Pos - p;
    float dL2 = length(toL2);
    vec3 l2Dir = toL2 / max(dL2, 0.001);
    float att2 = 1.0 / (1.0 + 0.04 * dL2 * dL2);
    float diff2 = max(dot(n, l2Dir), 0.0);
    float spec2 = pow(max(dot(n, normalize(l2Dir - rd)), 0.0), 32.0);

    float NdotV = max(dot(n, -rd), 0.0);
    float fres = 0.06 + 0.94 * pow(1.0 - NdotV, 2.8);

    // High-contrast jewel-like obsidian glass with glowing core & rim
    vec3 emissive;
    if (hitInfo.matId < 0.5) {
      float coreGlow = pow(NdotV, 1.8);
      float rimGlow = pow(1.0 - NdotV, 2.2);
      float pulse = 0.78 + 0.22 * sin(p.z * 1.9 - uTime * 1.6 + errT * 6.0);
      emissive = activeGlow * (0.35 * coreGlow + 1.15 * rimGlow + 0.85 * errT) * pulse * (0.35 + 0.65 * uBloom);
    } else if (hitInfo.matId < 1.5) {
      emissive = latticeCol * (0.55 + 0.35 * uSkew * 0.4) * (0.35 + 0.60 * uBloom);
    } else {
      emissive = mix(latticeCol, noiseCol, uSigma) * (0.65 + 0.75 * hitInfo.modVal) * (0.35 + 0.65 * uBloom);
    }

    vec3 direct = baseCol * (0.10 * ao + 1.35 * diff1 * att1 * (0.45 + 0.55 * activeGlow) + 0.75 * diff2 * att2)
                + mix(vec3(1.0), activeGlow, 0.40) * (2.6 * spec1 * att1 + 1.1 * spec2 * att2)
                + emissive;

    vec3 rDir = reflect(rd, n);
    vec3 reflEnv = envHorizon(rDir, fogCol, latticeCol, noiseCol);
    vec3 dispCol = vec3(0.0);
    if (uBloom > 0.01) {
      vec3 irid = prismSpectrum(NdotV * 2.2 + errT * 1.3 + p.z * 0.14);
      dispCol = irid * pow(1.0 - NdotV, 2.4) * (0.24 * uBloom + 0.16 * uBloom * uBloom);
    }

    col = direct * ao + (reflEnv * 0.90 + dispCol) * fres;

    float fogAmt = 1.0 - exp(-t * t * 0.011 - t * 0.055);
    if (uMode == 1) {
      // Dark indigo -> teal -> amber ramp from error magnitude, with Voronoi
      // boundaries (vorEdge ~ 0) picking up a crisp amber/gold highlight.
      vec3 mathLo = vec3(0.035, 0.055, 0.20);
      vec3 mathMid = vec3(0.055, 0.40, 0.44);
      vec3 mathHi = vec3(0.82, 0.52, 0.12);
      vec3 mathCol = mix(mathLo, mathMid, smoothstep(0.0, 0.50, errT));
      mathCol = mix(mathCol, mathHi, smoothstep(0.40, 1.0, errT));
      float vorLine = exp(-max(hitInfo.vorEdge, 0.0) * 34.0);
      mathCol = mix(mathCol, vec3(0.96, 0.76, 0.20), clamp(vorLine, 0.0, 1.0));
      if (hitInfo.matId > 0.5 && hitInfo.matId < 1.5) {
        mathCol = mix(mathCol, mathMid * 1.18, 0.38);
      }
      float shade = ao * (0.24 + 0.58 * diff1 + 0.18 * diff2);
      mathCol *= shade;
      col = mathCol;
    } else {
      vec3 horizon = envHorizon(rd, fogCol, latticeCol, noiseCol);
      col = mix(col, horizon, clamp(fogAmt, 0.0, 0.97));
      if (hitInfo.matId > 0.5 && hitInfo.matId < 1.5) {
        float aerial = exp(-t * (0.08 + 0.22 * clamp(uModQ / 1.5, 0.0, 1.0)));
        float fresWire = pow(1.0 - NdotV, 2.2);
        col *= mix(0.55, 1.0, aerial);
        col += latticeCol * fresWire * 0.18 * aerial;
      }
    }
  } else {
    col = envHorizon(rd, pFog0, pLat0, pNoise0);
    if (uMode == 1) col *= 0.16;
  }

  if (uMode == 0 && uHeat == 0) col += min(volGlow, vec3(0.85));
  col = max(col, vec3(0.0));
  if (uHeat == 1 || uMode == 2) {
    col = heatRamp(float(gSteps) / float(max(maxSteps, 1)));
  }

  if (uSample > 0) {
    vec3 prev = decodeHdr(texture(uPrevTex, vUv).rgb);
    float w = 1.0 / float(uSample + 1);
    col = mix(prev, col, w);
  }

  fragColor = vec4(encodeHdr(col), 1.0);
}`;

  // Pass 2A: Bright-pass HDR threshold + Horizontal 9-tap Gaussian Blur
  const FRAG_BLOOM_H = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform int uIsFloat;
uniform float uBloom;

vec3 decodeHdr(vec3 c) { return (uIsFloat == 1) ? c : (c / max(1.0 - c, 0.002)); }

vec3 brightPass(vec3 c) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.48;
  float soft = max(lum - knee, 0.0);
  return c * (soft / max(lum, 0.0001));
}

void main() {
  if (uBloom <= 0.005) { fragColor = vec4(0.0); return; }
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 acc = brightPass(decodeHdr(texture(uTex, vUv).rgb)) * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = vec2(uTexelSize.x * float(i) * 1.9, 0.0);
    acc += brightPass(decodeHdr(texture(uTex, vUv + off).rgb)) * w[i];
    acc += brightPass(decodeHdr(texture(uTex, vUv - off).rgb)) * w[i];
  }
  vec3 outCol = (uIsFloat == 1) ? acc : (acc / (1.0 + acc));
  fragColor = vec4(outCol, 1.0);
}`;

  // Pass 2B: Vertical 9-tap Gaussian Blur
  const FRAG_BLOOM_V = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform int uIsFloat;

vec3 decodeHdr(vec3 c) { return (uIsFloat == 1) ? c : (c / max(1.0 - c, 0.002)); }

void main() {
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 acc = decodeHdr(texture(uTex, vUv).rgb) * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = vec2(0.0, uTexelSize.y * float(i) * 1.9);
    acc += decodeHdr(texture(uTex, vUv + off).rgb) * w[i];
    acc += decodeHdr(texture(uTex, vUv - off).rgb) * w[i];
  }
  vec3 outCol = (uIsFloat == 1) ? acc : (acc / (1.0 + acc));
  fragColor = vec4(outCol, 1.0);
}`;

  // Pass 3: Optical Composite (Chromatic Edge Aberration + Additive HDR Bloom + Vignette + ACES Filmic)
  const FRAG_COMP = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBloom;
uniform int uIsFloat;
uniform int uBypassTone;
uniform int uMode;
uniform int uHeat;

vec3 decodeHdr(vec3 c) { return (uIsFloat == 1) ? c : (c / max(1.0 - c, 0.002)); }

vec3 acesFilm(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d);

  if (uBypassTone == 1) {
    // MATH / DEBUG: diagnostic ramps straight to the canvas, no bloom, CA, vignette, or ACES.
    vec3 col = decodeHdr(texture(uSceneTex, vUv).rgb);
    col = clamp(col, 0.0, 1.0);
    if (uMode == 1 && uHeat == 0) {
      col = pow(col, vec3(1.0 / 2.2));
    }
    fragColor = vec4(col, 1.0);
    return;
  }

  vec2 caOff = d * (0.0044 * uBloom * r2);
  vec3 scene;
  scene.r = decodeHdr(texture(uSceneTex, clamp(vUv + caOff, 0.001, 0.999)).rgb).r;
  scene.g = decodeHdr(texture(uSceneTex, vUv).rgb).g;
  scene.b = decodeHdr(texture(uSceneTex, clamp(vUv - caOff, 0.001, 0.999)).rgb).b;

  vec3 bloom = decodeHdr(texture(uBloomTex, vUv).rgb);
  vec3 col = scene + bloom * (0.42 * uBloom * uBloom + 0.22 * uBloom);

  float vig = 1.0 - 0.38 * r2;
  col *= vig;

  col = acesFilm(col * 1.16);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

  const PALETTE_META = [
    { name: "Quantum Phosphor",  swatches: ["#041814", "#0dff7a", "#14e0ff", "#ffb829"] },
    { name: "Kyber Sapphire",    swatches: ["#060c28", "#38b8ff", "#8f57ff", "#e8f2ff"] },
    { name: "Obsidian Gold",     swatches: ["#1a1008", "#a86c1c", "#ffae2e", "#fff2d1"] },
    { name: "Infrared Entropy",  swatches: ["#1c0510", "#ff247a", "#d129ff", "#ffa31f"] },
    { name: "Monochrome Silver", swatches: ["#101216", "#6a7482", "#d6e6fa", "#ffffff"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0.0;
  let sampleCount = 0;
  let accumRead = 0;
  let uiVisible = true;
  let toastTimer = 0;

  const ZOOM_MIN = 0.55, ZOOM_MAX = 2.40;
  const $ = (id) => host.querySelector("#" + id);
  const canvas = host.querySelector(".gl");
  const panel = $("panel");
  const toastEl = host.querySelector(".toast");
  const errEl = host.querySelector(".error");

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }
  function fail(msg) {
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  if (!gl) {
    fail("WebGL2 is required to render LWE Lattice Horizon.");
    return { unmount() { els.forEach((e) => e.remove()); } };
  }

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error("Shader compile error:\n" + log);
    }
    return sh;
  }
  function link(vSrc, fSrc) {
    const prog = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, vSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
      throw new Error("Program link error:\n" + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  let progMarch = null, progBloomH = null, progBloomV = null, progComp = null;
  try {
    progMarch  = link(VERT, FRAG_MARCH);
    progBloomH = link(VERT, FRAG_BLOOM_H);
    progBloomV = link(VERT, FRAG_BLOOM_V);
    progComp   = link(VERT, FRAG_COMP);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { unmount() { els.forEach((e) => e.remove()); } };
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const getUniforms = (prog, names) => {
    const m = {};
    names.forEach((n) => { m[n] = gl.getUniformLocation(prog, n); });
    return m;
  };
  const UM = getUniforms(progMarch, [
    "uResolution","uTime","uCamZ","uYaw","uPitch","uRoll","uZoom","uFocus",
    "uSigma","uSkew","uModQ","uBloom","uDualMix","uSpecB","uSpecBinv","uPal","uQual","uSample","uIsFloat","uMode","uHeat","uBabai","uSpectral","uPrevTex",
  ]);
  const UBH = getUniforms(progBloomH, ["uTex","uTexelSize","uIsFloat","uBloom"]);
  const UBV = getUniforms(progBloomV, ["uTex","uTexelSize","uIsFloat"]);
  const UC  = getUniforms(progComp,   ["uSceneTex","uBloomTex","uBloom","uIsFloat","uBypassTone","uMode","uHeat"]);

  const hasFloatExt = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  let useFloatFbo = hasFloatExt;

  let accumTex = [null, null], accumFbo = [null, null];
  let bloomTex = [null, null], bloomFbo = [null, null];
  let fboW = 0, fboH = 0, bloomW = 0, bloomH = 0;

  function createTarget(w, h, useFloat) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, fbo, ok: status === gl.FRAMEBUFFER_COMPLETE };
  }

  function destroyTargets() {
    for (let i = 0; i < 2; i++) {
      if (accumFbo[i]) gl.deleteFramebuffer(accumFbo[i]);
      if (accumTex[i]) gl.deleteTexture(accumTex[i]);
      if (bloomFbo[i]) gl.deleteFramebuffer(bloomFbo[i]);
      if (bloomTex[i]) gl.deleteTexture(bloomTex[i]);
      accumFbo[i] = accumTex[i] = bloomFbo[i] = bloomTex[i] = null;
    }
  }

  function rebuildTargets(w, h) {
    destroyTargets();
    fboW = w;
    fboH = h;
    bloomW = Math.max(1, w >> 1);
    bloomH = Math.max(1, h >> 1);

    let t0 = createTarget(fboW, fboH, useFloatFbo);
    if (!t0.ok && useFloatFbo) {
      gl.deleteFramebuffer(t0.fbo);
      gl.deleteTexture(t0.tex);
      useFloatFbo = false;
      t0 = createTarget(fboW, fboH, false);
    }
    const t1 = createTarget(fboW, fboH, useFloatFbo);
    const b0 = createTarget(bloomW, bloomH, useFloatFbo);
    const b1 = createTarget(bloomW, bloomH, useFloatFbo);
    accumTex = [t0.tex, t1.tex];
    accumFbo = [t0.fbo, t1.fbo];
    bloomTex = [b0.tex, b1.tex];
    bloomFbo = [b0.fbo, b1.fbo];
    sampleCount = 0;
    accumRead = 0;
  }

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function effectiveQual() {
    if (state.qual === 1) return 0;
    if (state.qual === 2) return 2;
    return isMobileViewport() ? 0 : 1;
  }
  function effectiveDpr() {
    return nativeDpr(state.qual, { highCap: 1.75, autoCap: 1.35 }) * drs.scale();
  }
  const drs = createDrs({ isAuto: () => state.qual === 0, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { resetAccum(); render(false); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let visMode = 0, heatOn = false, chrome = null;

  function resetAccum() {
    sampleCount = 0;
    updateRefineUI();
  }

  function resize() {
    const dpr = effectiveDpr();
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h || fboW !== w || fboH !== h) {
      canvas.width = w;
      canvas.height = h;
      rebuildTargets(w, h);
    }
  }
  on(window, "resize", () => { resize(); render(false); });

  function getCameraParams() {
    const p = PRESETS[state.preset] || PRESETS[0];
    const zPos = (state.mode === 0) ? (1.2 + simTime * 1.05) : (1.2 + state.zFree);
    const bank = (state.mode === 0) ? (0.09 * Math.cos(zPos * 0.16)) : 0.0;
    const yaw = p.yaw + state.yawOff;
    const pitch = clamp(p.pitch + state.pitchOff, -1.25, 1.25);
    const effZoom = clamp(state.zoom, ZOOM_MIN, ZOOM_MAX);
    return { zPos, yaw, pitch, roll: bank, zoom: effZoom, focus: p.focus };
  }

  const keysHeld = new Set();
  let dragging = false;

  function isMoving() {
    return (state.anim && state.speed > 0 && state.mode === 0) || dragging || keysHeld.size > 0;
  }

  function updateRefineUI() {
    const row = $("refineStatus");
    const lbl = $("refineLabel");
    if (!row || !lbl) return;
    if (isMoving()) {
      row.classList.remove("refined");
      lbl.textContent = "Live Flight";
    } else if (sampleCount >= MAX_SAMPLES) {
      row.classList.add("refined");
      lbl.textContent = `Refined (${MAX_SAMPLES}x)`;
    } else {
      row.classList.remove("refined");
      lbl.textContent = `Refining ${Math.max(1, sampleCount)}/${MAX_SAMPLES}`;
    }
  }

  let keepSize = false;
  function render(stepSample = false) {
    if (!alive || !progMarch) return;
    noteGpuDraw();
    if (!keepSize) resize();

    const writeIdx = 1 - accumRead;
    const cam = getCameraParams();
    const sIdx = stepSample ? sampleCount : 0;

    // Pass 1: HDR Raymarch + Temporal Accumulation
    gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo[writeIdx]);
    gl.viewport(0, 0, fboW, fboH);
    gl.useProgram(progMarch);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
    gl.uniform1i(UM.uPrevTex, 0);
    gl.uniform2f(UM.uResolution, fboW, fboH);
    gl.uniform1f(UM.uTime, simTime);
    gl.uniform1f(UM.uCamZ, cam.zPos);
    gl.uniform1f(UM.uYaw, cam.yaw);
    gl.uniform1f(UM.uPitch, cam.pitch);
    gl.uniform1f(UM.uRoll, cam.roll);
    gl.uniform1f(UM.uZoom, cam.zoom);
    gl.uniform1f(UM.uFocus, cam.focus);
    gl.uniform1f(UM.uSigma, state.sigma);
    gl.uniform1f(UM.uSkew, state.skew);
    gl.uniform1f(UM.uModQ, state.modQ);
    gl.uniform1f(UM.uBloom, state.bloom);
    gl.uniform1f(UM.uDualMix, state.dualMix);
    const basis = buildLweBasis(state.skew);
    gl.uniform1f(UM.uSpecB, basis.specB);
    gl.uniform1f(UM.uSpecBinv, basis.specBinv);
    gl.uniform1i(UM.uPal, state.pal | 0);
    gl.uniform1i(UM.uQual, effectiveQual());
    gl.uniform1i(UM.uSample, sIdx);
    gl.uniform1i(UM.uIsFloat, useFloatFbo ? 1 : 0);
    gl.uniform1i(UM.uMode, visMode | 0);
    gl.uniform1i(UM.uHeat, heatOn ? 1 : 0);
    gl.uniform1i(UM.uBabai, state.babai ? 1 : 0);
    gl.uniform1i(UM.uSpectral, state.spectral ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    accumRead = writeIdx;
    sampleCount = stepSample ? Math.min(sampleCount + 1, MAX_SAMPLES) : 1;

    const opticsOn = visMode === 0 && !heatOn;

    // Pass 2: separable bloom. MATH / DEBUG skip both bloom draws.
    if (opticsOn) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[0]);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.useProgram(progBloomH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
      gl.uniform1i(UBH.uTex, 0);
      gl.uniform2f(UBH.uTexelSize, 1.0 / bloomW, 1.0 / bloomH);
      gl.uniform1i(UBH.uIsFloat, useFloatFbo ? 1 : 0);
      gl.uniform1f(UBH.uBloom, state.bloom);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[1]);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.useProgram(progBloomV);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bloomTex[0]);
      gl.uniform1i(UBV.uTex, 0);
      gl.uniform2f(UBV.uTexelSize, 1.0 / bloomW, 1.0 / bloomH);
      gl.uniform1i(UBV.uIsFloat, useFloatFbo ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Pass 3: Optical Composite to Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
    gl.uniform1i(UC.uSceneTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex[1]);
    gl.uniform1i(UC.uBloomTex, 1);
    gl.uniform1f(UC.uBloom, opticsOn ? state.bloom : 0.0);
    gl.uniform1i(UC.uIsFloat, useFloatFbo ? 1 : 0);
    gl.uniform1i(UC.uBypassTone, opticsOn ? 0 : 1);
    gl.uniform1i(UC.uMode, visMode | 0);
    gl.uniform1i(UC.uHeat, heatOn ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    updateRefineUI();
    if (chrome) chrome.paintTelemetry();
  }

  let lastT = performance.now();
  function frame(now) {
    const dtInertia = Math.min(Math.max((now - lastT) / 1000, 0), 0.1);
    const coast = inertia.tick(dtInertia);
    if (coast.moving) {
      state.yawOff += coast.x * 0.0045;
      state.pitchOff = clamp(state.pitchOff + coast.y * 0.0040, -1.1, 1.1);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      resetAccum();
      render(false);
    }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    drs.tick(now);
    let moved = false, zoomKey = false;
    if (keysHeld.has("ArrowUp")) {
      if (state.mode === 1) { state.zFree += 1.6 * dt; }
      else { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); zoomKey = true; }
      moved = true;
    }
    if (keysHeld.has("ArrowDown")) {
      if (state.mode === 1) { state.zFree -= 1.6 * dt; }
      else { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); zoomKey = true; }
      moved = true;
    }
    if (state.anim && state.speed > 0 && state.mode === 0) {
      simTime += dt * state.speed;
      moved = true;
    }

    if (moved) {
      if (zoomKey) syncUI();
      sampleCount = 0;
      drs.markInteract();
      render(false);
    } else if (!dragging && sampleCount < MAX_SAMPLES) {
      drs.markSettle();
      render(true);
    }
  }

  // Pointer orbit & pinch-zoom
  const pointers = new Map();
  let lastDrag = null, pinchStart = null;
  function pointerDist() {
    const pts = Array.from(pointers.values());
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  on(canvas, "pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = true;
    drs.markInteract();
    if (pointers.size === 1) {
      lastDrag = { x: e.clientX, y: e.clientY };
      pinchStart = null;
    } else if (pointers.size === 2) {
      pinchStart = { dist: pointerDist(), zoom: state.zoom };
      lastDrag = null;
    }
  });
  on(canvas, "pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1 && lastDrag) {
      const dx = e.clientX - lastDrag.x;
      const dy = e.clientY - lastDrag.y;
      lastDrag = { x: e.clientX, y: e.clientY };
      state.yawOff += dx * 0.0045;
      state.pitchOff = clamp(state.pitchOff + dy * 0.0040, -1.1, 1.1);
      resetAccum();
      render(false);
    } else if (pointers.size === 2 && pinchStart && pinchStart.dist > 10) {
      const ratio = pointerDist() / pinchStart.dist;
      state.zoom = clamp(pinchStart.zoom * ratio, ZOOM_MIN, ZOOM_MAX);
      syncUI();
      resetAccum();
      render(false);
    }
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      dragging = false;
      lastDrag = null;
      pinchStart = null;
      drs.markSettle();
      updateRefineUI();
    } else if (pointers.size === 1) {
      const pt = Array.from(pointers.values())[0];
      lastDrag = { x: pt.x, y: pt.y };
      pinchStart = null;
    }
  }
  on(canvas, "pointerup", endPointer);
  on(canvas, "pointercancel", endPointer);

  on(canvas, "wheel", (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0014);
    state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    drs.markInteract();
    syncUI();
    resetAccum();
    render(false);
    drs.markSettle();
  }, { passive: false });

  bindStandardHotkeys({
    signal,
    onSpace: () => { state.anim = !state.anim; syncUI(); resetAccum(); render(false); },
    onR: () => {
      state.zoom = (PRESETS[state.preset] || PRESETS[0]).zoom;
      state.yawOff = 0.0;
      state.pitchOff = 0.0;
      state.zFree = 0.0;
      syncUI();
      resetAccum();
      render(false);
      toast("View reset");
    },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("shareBtn")); },
    onS: () => { saveHiRes(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { keysHeld.add(e.key); e.preventDefault(); return; }
      const k = (e.key || "").toLowerCase();
      if (k === "v") {
        applyPreset((state.preset + 1) % PRESETS.length);
        toast("Preset: " + PRESETS[state.preset].name);
      }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });

  function applyPreset(idx) {
    const p = PRESETS[idx] || PRESETS[0];
    state.preset = idx;
    state.dualMix = p.dualMix;
    state.sigma = p.sigma;
    state.skew = p.skew;
    state.modQ = p.modQ;
    state.bloom = p.bloom;
    state.zoom = p.zoom;
    state.yawOff = 0.0;
    state.pitchOff = 0.0;
    state.zFree = 0.0;
    syncUI();
    resetAccum();
    render(false);
  }

  // URL hash state (shared helper): compact, defaults omitted, debounced replaceState.
  const hashState = createHashState({
    clock: { get: () => simTime, set: (t) => { simTime = t; }, held: () => state.mode !== 0 },
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "mode", hash: "m", type: "int", min: 0, max: 1 },
      { key: "dualMix", hash: "dm", digits: 2, min: 0, max: 1 },
      { key: "preset", hash: "pr", type: "int", min: 0, max: PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX, fallback: (s) => (PRESETS[s.preset] || PRESETS[0]).zoom },
      { key: "yawOff", hash: "yo", digits: 3, min: -6.28, max: 6.28 },
      { key: "pitchOff", hash: "po", digits: 3, min: -1.1, max: 1.1 },
      { key: "zFree", hash: "zf", digits: 3 },
      { key: "sigma", hash: "sig", digits: 2, min: 0, max: 1 },
      { key: "skew", hash: "sk", digits: 2, min: 0, max: 1.8 },
      { key: "modQ", hash: "mq", digits: 2, min: 0, max: 1.5 },
      { key: "bloom", hash: "bl", digits: 2, min: 0, max: 2 },
      { key: "babai", hash: "bb", type: "bool" },
      { key: "spectral", hash: "sf", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTE_META.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "speed", hash: "sp", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "a", type: "bool" },
    ],
    afterDecode: (map) => {
      // vm now stores ART / MATH / DEBUG. Dual mix lives on dm.
      // Older links stored user zoom as a multiplier on the preset zoom.
      if (!("z" in map)) {
        const p = PRESETS[state.preset] || PRESETS[0];
        state.zoom = p.zoom;
      }
    },
  });
  state = hashState.watch(state);
  function encodeHash() {
    const q = hashState.encode();
    return q ? "#" + q : "";
  }
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    syncUI();
    resize();
    resetAccum();
    render(false);
  }, signal);

  function syncUI() {
    host.querySelectorAll("[data-range]").forEach((el) => {
      const k = el.getAttribute("data-range");
      if (k in state) el.value = String(state[k]);
      const min = parseFloat(el.min), max = parseFloat(el.max);
      const pct = ((Number(el.value) - min) / (max - min)) * 100;
      el.style.setProperty("--pct", clamp(pct, 0, 100).toFixed(1) + "%");
    });
    const fmt = {
      zoom: (v) => v.toFixed(2) + "x",
      sigma: (v) => v.toFixed(2),
      skew: (v) => v.toFixed(2),
      modQ: (v) => v.toFixed(2),
      bloom: (v) => v.toFixed(2),
      speed: (v) => v.toFixed(2) + "x",
    };
    host.querySelectorAll("[data-val]").forEach((el) => {
      const k = el.getAttribute("data-val");
      if (k === "dualMix") { el.textContent = Math.round(state.dualMix * 100) + "%"; return; }
      if (k in state) el.textContent = fmt[k] ? fmt[k](state[k]) : String(state[k]);
    });
    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", String(pressed));
        b.classList.toggle("active", pressed);
      });
    };
    mark("#modeSeg button", (b) => Number(b.dataset.mode) === state.mode);
    host.querySelectorAll("#viewModeSeg button").forEach((b) => {
      const target = Number(b.dataset.vmode);
      const pressed = target === 0 ? state.dualMix <= 0.005 : state.dualMix >= 0.995;
      b.setAttribute("aria-pressed", String(pressed));
      b.classList.toggle("active", pressed);
      b.classList.toggle("partial", state.dualMix > 0.005 && state.dualMix < 0.995);
    });
    mark("#presetSeg button", (b) => Number(b.dataset.preset) === state.preset);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const babaiEl = $("babai");
    if (babaiEl) babaiEl.checked = !!state.babai;
    const specEl = $("spectral");
    if (specEl) specEl.checked = !!state.spectral;
    const playBtn = $("playBtn");
    if (playBtn) {
      playBtn.textContent = state.anim ? "|| Pause" : "> Play";
      playBtn.setAttribute("aria-pressed", String(state.anim));
    }
    updateRefineUI();
  }

  function bindUI() {
    const palWrap = $("palPresets");
    if (palWrap) {
      palWrap.innerHTML = "";
      PALETTE_META.forEach((meta, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.pal = String(i);
        const grad = `linear-gradient(90deg, ${meta.swatches.join(",")})`;
        b.innerHTML = `<span class="swatch" style="background:${grad}"></span><span>${meta.name}</span>`;
        on(b, "click", () => {
          state.pal = i;
          syncUI();
          resetAccum();
          render(false);
        });
        palWrap.appendChild(b);
      });
    }

    host.querySelectorAll("[data-range]").forEach((el) => {
      const k = el.getAttribute("data-range");
      on(el, "input", () => {
        state[k] = parseFloat(el.value);
        syncUI();
        resetAccum();
        render(false);
      });
    });

    host.querySelectorAll("#modeSeg button").forEach((b) => {
      on(b, "click", () => {
        state.mode = Number(b.dataset.mode);
        if (state.mode === 1) state.zFree = simTime * 1.05;
        syncUI();
        resetAccum();
        render(false);
      });
    });
    host.querySelectorAll("#viewModeSeg button").forEach((b) => {
      on(b, "click", () => {
        state.dualMix = Number(b.dataset.vmode);
        syncUI();
        resetAccum();
        render(false);
      });
    });
    host.querySelectorAll("#presetSeg button").forEach((b) => {
      on(b, "click", () => {
        applyPreset(Number(b.dataset.preset));
      });
    });
    host.querySelectorAll("#qualSeg button").forEach((b) => {
      on(b, "click", () => {
        state.qual = Number(b.dataset.qual);
        syncUI();
        resize();
        resetAccum();
        render(false);
      });
    });

    on($("playBtn"), "click", () => {
      state.anim = !state.anim;
      syncUI();
      resetAccum();
      render(false);
    });
    on($("resetViewBtn"), "click", () => {
      state.zoom = (PRESETS[state.preset] || PRESETS[0]).zoom;
      state.yawOff = 0.0;
      state.pitchOff = 0.0;
      state.zFree = 0.0;
      syncUI();
      resetAccum();
      render(false);
      toast("View reset");
    });
    on($("resetBtn"), "click", () => {
      Object.assign(state, DEFAULTS);
      simTime = 0.0;
      syncUI();
      resize();
      resetAccum();
      render(false);
      toast("All settings reset");
    });
    on($("saveBtn"), "click", () => { saveHiRes(); });
    if ($("babai")) on($("babai"), "change", () => { state.babai = !!$("babai").checked; syncUI(); resetAccum(); render(false); });
    if ($("spectral")) on($("spectral"), "change", () => { state.spectral = !!$("spectral").checked; syncUI(); resetAccum(); render(false); });
    hashState.bindCopy($("shareBtn"), signal);

    on($("collapseBtn"), "click", () => setCollapsed(!panel.classList.contains("collapsed")));
    on($("hideBtn"), "click", () => setUIVisible(false));
    on($("showBtn"), "click", () => { setCollapsed(false); setUIVisible(true); });

    // Collapse panel by default on narrow mobile screens so the fractal shines first
    if (window.innerWidth < 820) setCollapsed(true);
  }

  function setUIVisible(vis) {
    uiVisible = !!vis;
    host.classList.toggle("ui-hidden", !uiVisible);
    panel.hidden = !uiVisible;
    updateShowBtn();
  }
  function setCollapsed(c) {
    panel.classList.toggle("collapsed", !!c);
    const b = $("collapseBtn");
    b.setAttribute("aria-expanded", String(!c));
    b.setAttribute("aria-label", c ? "Expand controls" : "Collapse controls");
    const chev = b.querySelector(".chev");
    if (chev) chev.textContent = c ? "[+]" : "[-]";
  }
  function updateShowBtn() {
    const b = host.querySelector(".show-btn");
    if (b) { b.hidden = uiVisible; b.setAttribute("aria-expanded", String(uiVisible)); }
  }
  on(host.querySelector(".back-btn"), "click", () => { if (opts.onBack) opts.onBack(); });

  async function saveHiRes() {
    toast("Exporting tiled PNG");
    try {
      keepSize = true;
      const info = await exportHiResPNG({
        canvas, gl, slug: "lwe-lattice-horizon", filename: stampName("lwe-lattice-horizon"),
        scale: 2,
        rebuild: (w, h) => { rebuildTargets(w, h); },
        render: () => { render(false); },
        restore: () => { keepSize = false; resize(); resetAccum(); render(false); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; resetAccum(); render(false); },
    onHeat: (v) => { heatOn = v; resetAccum(); render(false); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      const basis = buildLweBasis(state.skew);
      return "07 LWE  " + (["ART","MATH","DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  sigma " + state.sigma.toFixed(2) +
        "  skew " + state.skew.toFixed(2) +
        "  ||B||_F " + basis.specB.toFixed(3) +
        "  s1(B) " + basis.specBPower.toFixed(3) +
        "  q " + state.modQ.toFixed(2) +
        "  drs " + drs.scale().toFixed(2);
    },
  });

  window.lweLattice = {
    state,
    render: (step = false) => render(step),
    resetAccum,
    applyPreset,
    syncUI,
    simTime: () => simTime,
    sampleCount: () => sampleCount,
    isFloatFbo: () => useFloatFbo,
    snapshot: () => { render(false); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
  };

  decodeHash();
  bindUI();
  syncUI();
  updateShowBtn();
  resize();
  render(false);
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: sampleCount, max: MAX_SAMPLES }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!(state.anim && state.speed > 0 && state.mode === 0),
      interacting: dragging || keysHeld.size > 0,
      needsMore: sampleCount < MAX_SAMPLES,
    }),
  });
  bindGpuWake(gpuLoop, host, signal);
  gpuLoop.start();

  return {
    canvas,
    state,
    render,
    setUIVisible,
    unmount() {
      if (!alive) return;
      alive = false;
      if (gpuLoop) gpuLoop.stop();
      inertia.stop();
      if (window.fractalsPerf) window.fractalsPerf = null;
      if (window.fractalsInertia === inertia) window.fractalsInertia = null;
      ac.abort();
      clearTimeout(toastTimer);
      hashState.dispose();
      keysHeld.clear();
      try {
        destroyTargets();
        if (progMarch)  gl.deleteProgram(progMarch);
        if (progBloomH) gl.deleteProgram(progBloomH);
        if (progBloomV) gl.deleteProgram(progBloomV);
        if (progComp)   gl.deleteProgram(progComp);
        if (vao) gl.deleteVertexArray(vao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.lweLattice && window.lweLattice.state === state) delete window.lweLattice;
    },
  };
}
