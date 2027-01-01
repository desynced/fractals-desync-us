/* Twin-Spiral Kleinian Column - WebGL2 viewer module for fractals.desync.us.
 * Adapted from the verified local preview ("local preview"):
 * shader code and interaction logic are unchanged; DOM lookups, listeners and the
 * animation loop are scoped so the viewer can be mounted and unmounted by the router.
 * Original header follows.
 * Twin-Spiral Kleinian Column - WebGL2 interactive preview
 * Port of Joseph Ball's Shadertoy (Common + Buffer A + Image). MIT, (c) 2026 Joseph Ball.
 * Shadertoy's Buffer A texel state and bitmap HUD are replaced by JS state + HTML controls.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, halton2,
} from "../engine.js?v=80";

export const VIEW_PRESETS = [
  { name: "Full Composition", center: [0.0, 0.0], zoom: 1.0 },
  { name: "Giant Spiral", center: [0.265, 0.165], zoom: 2.15 },
  { name: "Lower Valley & Core", center: [0.0, -0.195], zoom: 1.85 },
];
export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, panX: 0, panY: 0,
  anim: true, animSpeed: 1.0, breath: 1.0,
  cjRe: 0.2816, cjIm: 0.0094, maxIter: 220, symmetry: true,
  stip: true, stipStrength: 1.0, ss: 4, gamma: 0.96,
  c0: "#000085", c1: "#FFFFF5", c2: "#FFB500", c3: "#9C0000",
  cycle: false, cycleSpeed: 0.06, phase: 0.0,
});

export function mount(host, opts = {}) {

  const MARKUP = `<canvas class="gl" aria-label="Twin-Spiral Kleinian Column fractal. Drag to pan, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">twin-spiral-kleinian-column</span></div>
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

  // ---------------------------------------------------------------- GLSL ----
  const VERT = "#version 300 es\n" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  const FRAG = `#version 300 es\nprecision highp float;
precision highp int;
out vec4 fragColor;

uniform vec2  uResolution;
uniform float uTime;          // meta.x (simulation time, advances while anim or cycle is on)
uniform int   uAnimOn;
uniform int   uStipOn;
uniform int   uCycleOn;
uniform int   uViewPreset;
uniform float uZoom;          // stateB.w
uniform vec2  uPan;           // panDrag.xy

// Customizable parameters (defaults reproduce the original shader exactly)
uniform vec2  uCJ;            // Julia parameter base (0.2816, 0.0094)
uniform float uBreath;        // breathing / phase amplitude multiplier (1.0)
uniform int   uMaxIter;       // max iterations for the giant spiral (220); others scale
uniform int   uSymmetry;      // bilateral mirror (1)
uniform float uStipStrength;  // stipple strength (1.0)
uniform int   uSS;            // 1 = single sample, 4 = 2x2 RGSS
uniform float uGamma;         // output polish exponent (0.96)
uniform vec3  uPal0;
uniform vec3  uPal1;
uniform vec3  uPal2;
uniform vec3  uPal3;
uniform float uCycleSpeed;    // palette cycles per second of sim time (0.06)
uniform float uPhaseShift;    // manual palette phase shift (0.0)
uniform int   uMode;
uniform int   uHeat;
uniform vec2  uJitter;
uniform vec2  uTileOrigin;
uniform vec2  uFullRes;
int gSteps;

#define PI  3.14159265359
#define TAU 6.28318530718

// --- 2D & Complex Math Helpers ----------------------------------------------
mat2 rot2(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
}

vec2 cmul(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

vec2 cdiv(vec2 a, vec2 b) {
    return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-8);
}

vec2 csqr(vec2 z) {
    return vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y);
}

vec2 clog(vec2 z) {
    return vec2(0.5 * log(max(dot(z, z), 1e-10)), (dot(z,z) > 0.0 ? atan(z.y, z.x) : 0.0));
}

vec2 cexp(vec2 z) {
    return exp(clamp(z.x, -8.0, 8.0)) * vec2(cos(z.y), sin(z.y));
}

vec2 ccos(vec2 z) {
    float y = clamp(z.y, -7.0, 7.0);
    return vec2(cos(z.x) * cosh(y), -sin(z.x) * sinh(y));
}

vec2 csinh(vec2 z) {
    float x = clamp(z.x, -7.0, 7.0);
    return vec2(sinh(x) * cos(z.y), cosh(x) * sin(z.y));
}

vec2 catanh(vec2 z) {
    vec2 num = vec2(1.0 + z.x,  z.y);
    vec2 den = vec2(1.0 - z.x, -z.y);
    return 0.5 * clog(cdiv(num, den));
}

// --- 4-Stop Smooth Cyclic Palette (defaults #000085 -> #FFFFF5 -> #FFB500 -> #9C0000)
vec3 sampleCyclicPalette(float t) {
    float u = fract(t) * 4.0;
    int   s = int(floor(u));
    float f = 0.5 - 0.5 * cos(PI * fract(u));

    if (s == 0) return mix(uPal0, uPal1, f);
    if (s == 1) return mix(uPal1, uPal2, f);
    if (s == 2) return mix(uPal2, uPal3, f);
    return mix(uPal3, uPal0, f);
}

// --- Deterministic Hyperbolic Orbit Stipple (cos / exp / atanh / sinh) ------
float hyperbolicStipple(vec2 z, float t) {
    vec2  u = z * 0.48;
    vec2  a = ccos(u * 2.1 + vec2(0.0, t * 0.15));
    vec2  b = cexp(u * 0.65);
    vec2  c = catanh(clamp(u * 0.45, vec2(-0.82), vec2(0.82)));
    vec2  d = csinh(u * 0.55);
    float m = length(a + 0.52 * b + c + 0.52 * d);

    // High-frequency coordinate-locked metallic grain (does not swim on zoom/pan)
    vec2  g = z * 245.0 + vec2(m * 19.3, -m * 13.7);
    float h = fract(sin(dot(floor(g), vec2(127.1, 311.7))) * 43758.5453);
    float h2 = fract(sin(dot(floor(g * 0.5 + 17.0), vec2(269.5, 183.3))) * 28461.123);
    float grain = (h * 0.65 + h2 * 0.35) - 0.5;
    // Analytic fwidth Nyquist attenuation: fade stipple once the grain exceeds the pixel footprint.
    float fw = fwidth(g.x) + fwidth(g.y);
    float nyquist = 1.0 - smoothstep(0.55, 1.85, fw);
    return grain * nyquist;
}

// --- True Complex Escape-Time Seahorse Spiral (z -> z^2 + cJ) ---------------
// Returns vec3(smoothIter, finalArg, escapedFlag)
vec3 evalJuliaSpiral(vec2 z, vec2 cJ, int maxIt) {
    float m2 = dot(z, z);
    int   it = 0;
    for (int i = 0; i < 480; i++) {
        if (i >= maxIt || m2 > 256.0) break;
        z  = csqr(z) + cJ;
        m2 = dot(z, z);
        it++;
    }
    gSteps = max(gSteps, it);
    if (m2 <= 256.0) {
        return vec3(float(maxIt), (dot(z,z) > 0.0 ? atan(z.y, z.x) : 0.0), 0.0);
    }
    float nu = float(it) + 1.0 - log2(max(0.5 * log2(m2), 1e-6));
    return vec3(nu, (dot(z,z) > 0.0 ? atan(z.y, z.x) : 0.0), 1.0);
}

// Fixed point of z^2 + cJ nearest the original eye, including at the default.
vec2 spiralFixedPoint(vec2 cJ) {
    vec2 d = vec2(1.0, 0.0) - 4.0 * cJ;          // 1 - 4c
    float r = length(d);
    float sy = d.y < 0.0 ? -1.0 : 1.0;
    // Compute the larger component first. Near a real discriminant
    // r - abs(d.x) can round to zero. Use 2 * Re(sq) * Im(sq) = d.y.
    float large = sqrt(0.5 * (r + abs(d.x)));
    if (large == 0.0) return vec2(0.5, 0.0);
    float small = d.y / (2.0 * large);
    vec2 sq = d.x >= 0.0 ? vec2(large, small) : vec2(abs(small), sy * large);
    vec2 za = 0.5 * (vec2(1.0, 0.0) + sq);
    vec2 zb = 0.5 * (vec2(1.0, 0.0) - sq);
    // pick the fixed point nearer the original eye so the spiral keeps its place
    return (distance(za, vec2(0.4737, 0.1808)) <= distance(zb, vec2(0.4737, 0.1808))) ? za : zb;
}

int scaledIter(int base) {
    return clamp(int(floor(float(base) * float(uMaxIter) / 220.0 + 0.5)), 8, 480);
}

// --- Full Two-Layer Fractal Evaluation at Aspect-Normalized UV --------------
vec3 evaluateFractal(vec2 p, float t, bool stipOn, float palShift) {
    // Bilateral vertical real-axis symmetry (angle = 90 deg)
    vec2 s = (uSymmetry == 1) ? vec2(abs(p.x), p.y) : p;

    // Subtle live breathing of the Seahorse spiral parameter & phase
    float animPhase = 0.20 * uBreath * sin(t * 0.35);
    vec2  cJ        = vec2(uCJ.x + 0.0014 * uBreath * sin(t * 0.32), uCJ.y + 0.0008 * uBreath * cos(t * 0.27));
    // Nearest spiral fixed point of z^2 + cJ
    vec2  zStar     = spiralFixedPoint(cJ);
    // Full-frame Julia orbit so MATH / DEBUG heatmaps stay meaningful off the spiral disks.
    if (uHeat == 1 || uMode != 0) {
        evalJuliaSpiral(s, cJ, uMaxIter);
    }

    // ========================================================================
    // Select the visible grain domain first. Compute fwidth after the
    // loop has reconverged and before any pixel takes an early return.
    vec2 grainUV = s * 1.65;
    for (int k = 1; k <= 10; k++) {
        float fk = float(k);
        float cy = -0.072 + 0.046 * fk + 0.0019 * fk * fk;
        float R = 0.098 + 0.0072 * fk + 0.00022 * fk * fk;
        if (length(p - vec2(0.0, cy)) < R) {
            grainUV = p * (1.4 + 0.18 * fk);
            break;
        }
    }
    float layerGrain = stipOn ? hyperbolicStipple(grainUV, t) * uStipStrength : 0.0;

    // 1. CENTRAL KLEINIAN STACKED-DISC COLUMN & SOLID MAROON CORE (Front-to-Back)
    // ========================================================================
    // Solid maroon period-2 bulb at (0, -0.092), radius 0.100
    vec2  dCore = p - vec2(0.0, -0.092);
    float rCore = length(dCore);
    if (rCore < 0.100) {
        // Subtle lower-rim shading blending into the lower twin spirals
        float rim = (1.0 - smoothstep(0.088, 0.100, rCore));
        float sh  = 0.72 + 0.28 * smoothstep(-0.19, -0.03, p.y);
        vec3  maroon = vec3(0.48, 0.004, 0.015) * sh;
        return mix(sampleCyclicPalette(0.68 + palShift) * 0.65, maroon, rim);
    }

    // Ascending nested discs climbing vertically from the maroon core to top edge
    // Checked bottom-to-top so each lower disc cleanly occludes the one behind it
    for (int k = 1; k <= 10; k++) {
        float fk = float(k);
        float cy = -0.072 + 0.046 * fk + 0.0019 * fk * fk;
        float R  =  0.098 + 0.0072 * fk + 0.00022 * fk * fk;
        vec2  dp = p - vec2(0.0, cy);
        float r  = length(dp);

        if (r < R) {
            float rn  = r / R;
            // Smooth dome shading: warm amber/crimson lower crescent -> ivory -> deep cobalt top
            float up  = clamp((dp.y / R) * 0.5 + 0.5, 0.0, 1.0);
            float rim = pow(rn, 1.65);

            // Bottom crescents sit warmer (crimson/amber); upper domes shift cooler (ivory/cobalt)
            float tierBias = mix(0.56, 0.04, clamp((fk - 1.0) / 8.5, 0.0, 1.0));
            float phase    = tierBias + 0.44 * (1.0 - up) + 0.26 * rim - 0.18 * (dp.x * dp.x) / (R * R)
                           + 0.03 * sin(t * 0.55 - fk * 0.55);

            // Kleinian-inspired procedural hyperbolic stipple, not Mobius orbit iteration
            float grain = layerGrain;
            vec3  col   = sampleCyclicPalette(phase + grain * 0.055 + palShift);

            // Subtle dark bevel along the upper circular boundary
            float edgeDark = 1.0 - 0.35 * smoothstep(0.92, 1.0, rn);
            // Warm glowing highlight right along the inner overlap rim
            float warmLip  = (1.0 - smoothstep(0.86, 0.98, rn)) * (1.0 - smoothstep(0.0, 0.32, up));
            col = mix(col, sampleCyclicPalette(0.48 + palShift), warmLip * 0.22);
            return clamp(col * edgeDark + grain * 0.045, 0.0, 1.0);
        }
    }

    // ========================================================================
    // 2. GIANT TWIN UPPER SPIRALS, LOWER TWIN SPIRALS & BOTTOM CROWNS
    // ========================================================================
    // Giant upper spiral centered at s1 = (0.280, +0.165)
    vec2  c1 = vec2(0.280, 0.165);
    vec2  d1 = s - c1;
    float r1 = length(d1);

    // Lower twin spiral centered at s2 = (0.088, -0.268)
    vec2  c2 = vec2(0.088, -0.268);
    vec2  d2 = s - c2;
    float r2 = length(d2);

    // Bottom-edge peeking spiral centered at s3 = (0.068, -0.535)
    vec2  c3 = vec2(0.068, -0.535);
    vec2  d3 = s - c3;
    float r3 = length(d3);

    // Evaluate Layer 2 base: radiating upper fans + concentric lower blue basin
    float grainBase = layerGrain;

    // Smooth global potential field wrapping around the 3 spiral poles & central column
    float colDist = abs(s.x) - (0.095 + 0.075 * smoothstep(-0.15, 0.45, s.y));
    float pot1    = log(max(r1, 1e-4));
    float pot2    = log(max(r2, 1e-4));
    float pot3    = log(max(r3, 1e-4));
    float potCore = log(max(rCore, 1e-4));

    // Upper radiating fluted fan petals (visible above/outside the giant spirals)
    vec2 fanDir = vec2(s.x * 1.15, s.y + 0.22);
    float fanAng = all(equal(fanDir, vec2(0.0))) ? 0.0 : atan(fanDir.y, fanDir.x);
    float fanWave  = 0.5 + 0.5 * cos(fanAng * 28.0 + 1.8 * pot1 - t * 0.35);
    float fanMask  = smoothstep(0.02, 0.28, s.y) * smoothstep(0.16, 0.26, r1);
    float fanPhase = 0.03 + 0.48 * pow(fanWave, 0.85) + 0.12 * (1.0 - smoothstep(0.17, 0.28, r1));
    vec3  fanCol   = sampleCyclicPalette(fanPhase + grainBase * 0.055 + palShift) + grainBase * 0.04;

    // Lower deep-indigo striped escape-time basin (concentric cobalt/indigo ripples)
    float lowerPot    = 14.5 * (0.48 * potCore + 0.34 * pot2 + 0.32 * pot3 + 0.14 * pot1) - t * 0.25;
    float stripeWave  = 0.5 + 0.5 * cos(lowerPot * TAU * 0.68);
    float upperFade   = smoothstep(-0.18, 0.14, s.y);
    float lowerVal    = mix(0.88 + 0.16 * pow(stripeWave, 2.2), 0.02 + 0.22 * pow(stripeWave, 1.4), upperFade);
    vec3  lowerCol    = sampleCyclicPalette(lowerVal + palShift);
    // Deepen the lower indigo valley for authentic dark-cobalt contrast
    float darkValley  = (1.0 - smoothstep(-0.32, 0.05, s.y)) * smoothstep(0.055, 0.16, r2) * smoothstep(0.04, 0.14, r3);
    lowerCol         *= mix(1.0, 0.52 + 0.30 * stripeWave, darkValley);

    vec3 bgCol = mix(lowerCol, fanCol, fanMask);

    // --- True Julia Escape-Time Evaluation for the Giant Upper Spiral -------
    float w1 = (1.0 - smoothstep(0.18, 0.32, r1));
    vec3  sp1Col = bgCol;
    if (r1 < 0.33) {
        // Conformal map into the selected spiral fixed point of z^2 + cJ
        vec2 z1 = zStar + rot2(0.85 + animPhase * 0.3) * (d1 * 1.92);
        vec3 j1 = evalJuliaSpiral(z1, cJ, scaledIter(220));

        if (j1.z < 0.5) {
            sp1Col = vec3(0.02, 0.015, 0.04); // Crisp black spiral pinhole eye
        } else {
            // High-frequency concentric blue/white spiral ridges + glowing amber/ivory rim
            float nuNorm = j1.x * 0.036;
            float ridge  = 0.5 + 0.5 * cos(j1.x * 1.55 - t * 0.65);
            float rimG   = smoothstep(0.11, 0.21, r1) * (1.0 - smoothstep(0.20, 0.28, r1));
            float palT   = fract(nuNorm * 0.85 + 0.04 * ridge + 0.38 * rimG + palShift);
            sp1Col       = sampleCyclicPalette(palT);
            // Crisp fine white-cobalt ridge contrast inside the spiral eye
            float eyeZone = (1.0 - smoothstep(0.04, 0.19, r1));
            sp1Col = mix(sp1Col, sampleCyclicPalette(0.02 + 0.25 * pow(ridge, 1.5) + palShift), eyeZone * 0.62);
            // Warm fiery-gold wreath highlighting the recursive sub-spiral necklace
            float subRim = smoothstep(32.0, 78.0, j1.x) * (1.0 - smoothstep(72.0, 145.0, j1.x)) * smoothstep(0.08, 0.18, r1);
            sp1Col = mix(sp1Col, sampleCyclicPalette(0.44 + 0.12 * sin(j1.x * 0.4) + palShift), subRim * 0.55);
        }
    }

    // --- True Julia Escape-Time Evaluation for the Lower Twin Spiral --------
    float w2 = (1.0 - smoothstep(0.068, 0.125, r2));
    vec3  sp2Col = bgCol;
    if (r2 < 0.13) {
        // Mirror chirality (conjugate y) so lower spirals curl opposite to upper spirals
        vec2 z2 = zStar + rot2(-1.35 - animPhase * 0.4) * (vec2(d2.x, -d2.y) * 5.6);
        vec3 j2 = evalJuliaSpiral(z2, cJ, scaledIter(200));
        if (j2.z < 0.5) {
            sp2Col = vec3(0.02, 0.015, 0.05);
        } else {
            float ridge2 = 0.5 + 0.5 * cos(j2.x * 1.45 - t * 0.6);
            float halo2  = smoothstep(0.03, 0.065, r2) * (1.0 - smoothstep(0.068, 0.11, r2));
            sp2Col = sampleCyclicPalette(j2.x * 0.032 + 0.32 * halo2 + palShift);
            sp2Col = mix(sp2Col, sampleCyclicPalette(0.95 + 0.26 * ridge2 + palShift), (1.0 - smoothstep(0.015, 0.075, r2)) * 0.55);
        }
    }

    // --- True Julia Escape-Time Evaluation for Bottom-Edge Peeking Spirals --
    float w3 = (1.0 - smoothstep(0.055, 0.115, r3));
    vec3  sp3Col = bgCol;
    if (r3 < 0.12) {
        vec2 z3 = zStar + rot2(1.10 + animPhase * 0.3) * (d3 * 5.5);
        vec3 j3 = evalJuliaSpiral(z3, cJ, scaledIter(180));
        sp3Col = (j3.z < 0.5) ? vec3(0.02, 0.015, 0.05)
                              : sampleCyclicPalette(j3.x * 0.034 + 0.25 + palShift);
    }

    // --- Filigree Micro-Spiral Border Hugging the Central Column ------------
    // Chained conformal repetitions along |x| ~ column boundary
    vec3 col = mix(bgCol, sp1Col, w1);
    col      = mix(col,   sp2Col, w2);
    col      = mix(col,   sp3Col, w3);

    if (colDist > -0.01 && colDist < 0.065 && s.y > -0.22 && s.y < 0.26) {
        float fy    = fract((s.y + 0.22) * 14.0) - 0.5;
        vec2  dFil  = vec2(colDist - 0.022, fy * 0.065);
        float rFil  = length(dFil);
        if (rFil < 0.042) {
            vec2 zF = zStar + rot2(1.5 + s.y * 6.0) * (dFil * 13.5);
            vec3 jF = evalJuliaSpiral(zF, cJ, scaledIter(140));
            vec3 fC = (jF.z < 0.5) ? vec3(0.02, 0.01, 0.04)
                                   : sampleCyclicPalette(jF.x * 0.038 + 0.30 + palShift);
            float wF = (1.0 - smoothstep(0.018, 0.042, rFil)) * smoothstep(-0.22, -0.14, s.y) * (1.0 - smoothstep(0.18, 0.26, s.y));
            col = mix(col, fC, wF * 0.85);
        }
    }

    // ========================================================================
    // 3. LAYER 3 DIFFERENCE-MODE CONTOUR LOOPS (Carved Black Equipotentials)
    // ========================================================================
    // Where Layer 2 and Layer 3 phase levels intersect in the lower basin,
    // abs(L2 - L3) drops smoothly to #000000, carving the twin black loops
    if (s.y < -0.06) {
        // Inner spectacle / kidney loop wrapping around the lower twin spirals
        vec2  qLoop   = vec2(s.x * 1.15, (s.y + 0.255) * 1.65);
        float fLoop   = length(qLoop - vec2(0.12, 0.0)) + 0.35 * length(qLoop - vec2(0.0, 0.22))
                      - 0.04 * cos(s.x * 14.0) - 0.365;
        float loopCarve = 1.0 - smoothstep(0.002, 0.014, abs(fLoop));
        loopCarve      *= smoothstep(0.055, 0.105, r2) * (1.0 - smoothstep(-0.11, -0.07, s.y));

        // Sweeping outer diagonal dark arms framing the bottom corners
        float fArm     = (s.x - 0.44) - 0.85 * (s.y + 0.34) - 0.55 * (s.y + 0.34) * (s.y + 0.34);
        float armCarve = 1.0 - smoothstep(0.002, 0.015, abs(fArm));
        armCarve      *= (1.0 - smoothstep(-0.26, -0.18, s.y)) * smoothstep(0.32, 0.42, s.x);

        float diffCut = clamp(max(loopCarve, armCarve), 0.0, 1.0);
        col *= (1.0 - 0.94 * diffCut);
    }

    return clamp(col, 0.0, 1.0);
}

// --- Main Render with Rotated-Grid Supersampling (RGSS) ----------------------
${GLSL_HEAT}
void main() {
    vec2 res = (uFullRes.x > 1.0) ? uFullRes : uResolution;
    vec2 fragCoord = gl_FragCoord.xy + uTileOrigin + uJitter;
    gSteps = 0;

    bool  animOn     = uAnimOn == 1;
    bool  stipOn     = uStipOn == 1;
    bool  cycleOn    = uCycleOn == 1;
    int   viewPreset = uViewPreset;
    float zoom       = max(uZoom, 0.45);
    float t          = animOn ? uTime : 0.0;
    float palShift   = (cycleOn ? uTime * uCycleSpeed : 0.0) + uPhaseShift;

    // 3 Framing Presets: Full Composition | Right Giant Spiral | Lower Valley & Core
    vec2  viewCenter = (viewPreset == 1) ? vec2(0.265, 0.165)
                     : (viewPreset == 2) ? vec2(0.000, -0.195)
                                         : vec2(0.000, 0.000);
    float viewZoom   = (viewPreset == 1) ? 2.15
                     : (viewPreset == 2) ? 1.85
                                         : 1.00;
    float effZoom    = viewZoom * zoom;

    // 2x2 Rotated-Grid Supersampling keeps fine spiral filaments razor-crisp
    const vec2 RGSS[4] = vec2[4](
        vec2(-0.375, -0.125),
        vec2( 0.125, -0.375),
        vec2( 0.375,  0.125),
        vec2(-0.125,  0.375)
    );

    vec3 col = vec3(0.0);
    float invH = 1.0 / (max(res.y, 1.0) * effZoom);
    if (uSS == 1) {
        vec2 p = (fragCoord - 0.5 * res.xy) * invH + viewCenter + uPan;
        col = evaluateFractal(p, t, stipOn, palShift);
    } else {
        for (int i = 0; i < 4; i++) {
            vec2 p = (fragCoord + RGSS[i] - 0.5 * res.xy) * invH + viewCenter + uPan;
            col += evaluateFractal(p, t, stipOn, palShift);
        }
        col *= 0.25;
    }

    if (uHeat == 1 || uMode == 2) {
        fragColor = vec4(heatRamp(float(gSteps) / float(max(uMaxIter, 1))), 1.0);
        return;
    }
    if (uMode == 1) {
        float tIter = clamp(float(gSteps) / float(max(uMaxIter, 1)), 0.0, 1.0);
        vec3 mathLo = vec3(0.03, 0.06, 0.20);
        vec3 mathMid = vec3(0.10, 0.72, 0.62);
        vec3 mathHi = vec3(0.95, 0.62, 0.16);
        vec3 mathCol = mix(mathLo, mathMid, smoothstep(0.0, 0.55, tIter));
        mathCol = mix(mathCol, mathHi, smoothstep(0.42, 1.0, tIter));
        fragColor = vec4(mathCol, 1.0);
        return;
    }

    // Subtle crisp output polish
    col = pow(clamp(col, 0.0, 1.0), vec3(uGamma));

    fragColor = vec4(col, 1.0);
}
`;

  // --------------------------------------------------------------- State ----
  const PALETTE_PRESETS = [
    { name: "Original", colors: ["#000085", "#FFFFF5", "#FFB500", "#9C0000"] },
    { name: "Ocean Teal", colors: ["#001B2E", "#E8FBFF", "#2EC4B6", "#0B3D91"] },
    { name: "Ember", colors: ["#1A0500", "#FFF1D6", "#FF7A00", "#7A0019"] },
    { name: "Violet Aurora", colors: ["#12002B", "#F6F0FF", "#7CF5C4", "#6A0DAD"] },
    { name: "Mono Ink", colors: ["#050505", "#FFFFFF", "#9A9A9A", "#2B2B2B"] },
    { name: "Rose Gold", colors: ["#2A0A1E", "#FFF7F0", "#F2B8A0", "#8C2F4B"] },
  ];
  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;

  const ZOOM_MIN = 0.45, ZOOM_MAX = 24.0, PAN_LIMIT = 0.85;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const $ = (id) => host.querySelector("#" + id);

  // ------------------------------------------------------------- WebGL ----
  const canvas = host.querySelector(".gl");
  const errorBox = host.querySelector(".error");
  function fail(msg) {
    errorBox.hidden = false;
    errorBox.textContent = msg;
    console.error(msg);
  }
  const gl = canvas.getContext("webgl2", {
    antialias: false, alpha: false, depth: false, stencil: false,
    preserveDrawingBuffer: true, powerPreference: "high-performance",
  });
  if (!gl) {
    fail("WebGL2 is not available in this browser.");
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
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
  let program;
  let vs = null, fs = null;
  try {
    program = gl.createProgram();
    vs = compile(gl.VERTEX_SHADER, VERT);
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error("Program link error:\n" + gl.getProgramInfoLog(program));
    }
  } catch (e) { fail(String((e && e.message) || e)); program = null; }
  finally {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
  }
  gl.useProgram(program);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const U = {};
  ["uResolution","uTime","uAnimOn","uStipOn","uCycleOn","uViewPreset","uZoom","uPan","uCJ","uBreath",
   "uMaxIter","uSymmetry","uStipStrength","uSS","uGamma","uPal0","uPal1","uPal2","uPal3","uCycleSpeed","uPhaseShift",
   "uMode","uHeat","uJitter","uTileOrigin","uFullRes"
  ].forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  const drs = createDrs({ isAuto: () => state.ss !== 1, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { if (accum) accum.reset(); render(); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let accum = null;
  try { accum = createAccum(gl); } catch (_) { accum = null; }
  let visMode = 0, heatOn = false, jitter = [0, 0];
  let tile = { x: 0, y: 0, fullW: 0, fullH: 0 };
  let chrome = null, interacting = false;
  let dpr = 1;
  function resize() {
    dpr = nativeDpr(state.ss === 1 ? 1 : 0, { highCap: 2.0, autoCap: 2.0 }) * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function drawOnce() {
    gl.useProgram(program);
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, simTime);
    gl.uniform1i(U.uAnimOn, state.anim ? 1 : 0);
    gl.uniform1i(U.uStipOn, state.stip ? 1 : 0);
    gl.uniform1i(U.uCycleOn, state.cycle ? 1 : 0);
    gl.uniform1i(U.uViewPreset, state.view | 0);
    gl.uniform1f(U.uZoom, state.zoom);
    gl.uniform2f(U.uPan, state.panX, state.panY);
    gl.uniform2f(U.uCJ, state.cjRe, state.cjIm);
    gl.uniform1f(U.uBreath, state.breath);
    gl.uniform1i(U.uMaxIter, state.maxIter | 0);
    gl.uniform1i(U.uSymmetry, state.symmetry ? 1 : 0);
    gl.uniform1f(U.uStipStrength, state.stipStrength);
    gl.uniform1i(U.uSS, state.ss === 1 ? 1 : 4);
    gl.uniform1f(U.uGamma, state.gamma);
    gl.uniform3fv(U.uPal0, hexToRgb(state.c0));
    gl.uniform3fv(U.uPal1, hexToRgb(state.c1));
    gl.uniform3fv(U.uPal2, hexToRgb(state.c2));
    gl.uniform3fv(U.uPal3, hexToRgb(state.c3));
    gl.uniform1f(U.uCycleSpeed, state.cycleSpeed);
    gl.uniform1f(U.uPhaseShift, state.phase);
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
    gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
    gl.uniform2f(U.uTileOrigin, tile.x, tile.y);
    gl.uniform2f(U.uFullRes, tile.fullW || canvas.width, tile.fullH || canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render(opt) {
    if (!program || !alive) return;
    noteGpuDraw();
    const tiling = opt && opt.tile;
    if (!tiling) resize();
    const settle = !interacting && drs.settled() && accum && !heatOn && visMode === 0 && !tiling;
    if (settle) {
      const s = accum.samples();
      jitter = s > 0 ? halton2(s + 1) : [0, 0];
      accum.captureCurr();
      drawOnce();
      accum.blendAndPresent();
    } else {
      jitter = [0, 0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      drawOnce();
      if (accum) accum.reset();
    }
    if (chrome) chrome.paintTelemetry();
  }

  // Animation loop (matches Buffer A: dt clamped to 0.1; time advances while anim or cycle is on)
  let lastT = performance.now();
  const keysHeld = new Set();
  function frame(now) {
    const dtInertia = Math.min(Math.max((now - lastT) / 1000, 0), 0.1);
    const coast = inertia.tick(dtInertia);
    if (coast.moving) {
      panByPixels(coast.x * bufScale(), -coast.y * bufScale());
      if (coast.z) zoomAt(state.zoom * Math.exp(coast.z), canvas.clientWidth * 0.5, canvas.clientHeight * 0.5);
      interacting = true; drs.markInteract(); if (accum) accum.reset();
      syncUI(); render();
    } else if (!pointers.size) { interacting = false; drs.markSettle(); }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    let dirty = false, zoomKey = false;
    if (keysHeld.has("ArrowUp")) { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (keysHeld.has("ArrowDown")) { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (state.anim || state.cycle) {
      simTime += dt * (state.anim ? state.animSpeed : 1.0);
      dirty = true;
      interacting = true; drs.markInteract();
    }
    drs.tick(now);
    if (!dirty && !interacting && accum && accum.needsMore() && drs.settled() && !heatOn && visMode === 0) render();
    else if (dirty) { if (zoomKey) syncUI(); render(); }
    if (!(state.anim || state.cycle) && !keysHeld.size) interacting = false;
  }

  // ---------------------------------------------------- Coordinate maths ----
  function viewZoomOf(v) { return VIEW_PRESETS[v].zoom; }
  function viewCenterOf(v) { return VIEW_PRESETS[v].center; }
  // buffer pixel (origin bottom-left) -> plane point
  function pixelToPlane(px, py) {
    const eff = viewZoomOf(state.view) * Math.max(state.zoom, ZOOM_MIN);
    const c = viewCenterOf(state.view);
    return [
      (px - 0.5 * canvas.width) / (canvas.height * eff) + c[0] + state.panX,
      (py - 0.5 * canvas.height) / (canvas.height * eff) + c[1] + state.panY,
    ];
  }
  function clientToBuffer(cx, cy) {
    const r = canvas.getBoundingClientRect();
    return [(cx - r.left) * (canvas.width / r.width), (r.height - (cy - r.top)) * (canvas.height / r.height)];
  }
  // Zoom so the plane point under (cx, cy) stays put.
  function zoomAt(newZoom, cx, cy) {
    newZoom = clamp(newZoom, ZOOM_MIN, ZOOM_MAX);
    const pb = clientToBuffer(cx, cy);
    const before = pixelToPlane(pb[0], pb[1]);
    state.zoom = newZoom;
    const after = pixelToPlane(pb[0], pb[1]);
    state.panX = clamp(state.panX + before[0] - after[0], -PAN_LIMIT, PAN_LIMIT);
    state.panY = clamp(state.panY + before[1] - after[1], -PAN_LIMIT, PAN_LIMIT);
  }
  // Drag by buffer-pixel delta (Shadertoy: pan -= delta / (res.y * zoom))
  function panByPixels(dxBuf, dyBuf) {
    const k = Math.max(canvas.height, 1) * Math.max(state.zoom, ZOOM_MIN);
    state.panX = clamp(state.panX - dxBuf / k, -PAN_LIMIT, PAN_LIMIT);
    state.panY = clamp(state.panY - dyBuf / k, -PAN_LIMIT, PAN_LIMIT);
  }

  // ------------------------------------------------------------- Pointer ----
  const pointers = new Map();
  let lastPinch = null;
  function bufScale() { const r = canvas.getBoundingClientRect(); return canvas.width / r.width; }
  function pinchInfo() {
    const pts = Array.from(pointers.values());
    const a = pts[0], b = pts[1];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  on(canvas, "pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) lastPinch = pinchInfo();
    canvas.classList.add("dragging");
    interacting = true; drs.markInteract(); if (accum) accum.reset();
  });
  on(canvas, "pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    const s = bufScale();
    if (pointers.size === 1) {
      panByPixels((cur.x - prev.x) * s, -(cur.y - prev.y) * s);
    } else if (pointers.size === 2 && lastPinch) {
      const p = pinchInfo();
      panByPixels((p.mx - lastPinch.mx) * s, -(p.my - lastPinch.my) * s);
      if (lastPinch.d > 0 && p.d > 0) zoomAt(state.zoom * (p.d / lastPinch.d), p.mx, p.my);
      lastPinch = p;
    }
    syncUI(); render();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) { canvas.classList.remove("dragging"); interacting = false; drs.markSettle(); if (accum) accum.reset(); }
  }
  on(canvas, "pointerup", endPointer);
  on(canvas, "pointercancel", endPointer);
  on(canvas, "wheel", (e) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= canvas.clientHeight;
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016));
    zoomAt(state.zoom * factor, e.clientX, e.clientY);
    syncUI(); render();
  }, { passive: false, signal });
  on(canvas, "dblclick", (e) => {
    zoomAt(state.zoom * 1.6, e.clientX, e.clientY);
    syncUI(); render();
  });

  bindStandardHotkeys({
    signal,
    onSpace: () => { state.anim = !state.anim; syncUI(); render(); },
    onR: () => { resetView(); syncUI(); render(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("linkBtn")); },
    onS: () => { savePNG(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); keysHeld.add(e.key); interacting = true; drs.markInteract(); return; }
      const k = e.key.toLowerCase();
      if (k === "v") { setView((state.view + 1) % 3); syncUI(); render(); }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });
  on(window, "blur", () => keysHeld.clear());

  // -------------------------------------------------------------- Actions ---
  function setView(v) { state.view = v; state.panX = 0; state.panY = 0; state.zoom = 1.0; }
  function resetView() { state.panX = 0; state.panY = 0; state.zoom = 1.0; }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    simTime = 0;
    try { history.replaceState(history.state, "", location.href.split("#")[0]); } catch (_) {}
  }
  function setUIVisible(v) {
    uiVisible = v;
    host.classList.toggle("ui-hidden", !v);
    updateShowBtn();
  }

  let toastTimer = null;
  function toast(msg) {
    const el = host.querySelector(".toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  async function savePNG() {
    toast("Exporting tiled PNG");
    try {
      const info = await exportTiledPNG({
        canvas, gl, slug: "twin-spiral-kleinian-column", filename: stampName("twin-spiral-kleinian-column"),
        renderTile: (t) => {
          tile = { x: t.tileX, y: t.tileY, fullW: t.fullW, fullH: t.fullH };
          render({ tile: true });
        },
        restore: () => { tile = { x: 0, y: 0, fullW: 0, fullH: 0 }; resize(); render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  // ----------------------------------------------------------- URL hash -----
  // Shared helper: compact, defaults omitted, debounced replaceState, hashchange.
  const hashState = createHashState({
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: 2 },
      { key: "zoom", hash: "z", digits: 4, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "panX", hash: "px", digits: 4, min: -PAN_LIMIT, max: PAN_LIMIT },
      { key: "panY", hash: "py", digits: 4, min: -PAN_LIMIT, max: PAN_LIMIT },
      { key: "animSpeed", hash: "as", digits: 2, min: 0, max: 3 },
      { key: "breath", hash: "br", digits: 2, min: 0, max: 4 },
      { key: "cjRe", hash: "cr", digits: 4, min: 0.2, max: 0.36 },
      { key: "cjIm", hash: "ci", digits: 4, min: -0.06, max: 0.08 },
      { key: "maxIter", hash: "it", type: "int", min: 40, max: 440 },
      { key: "symmetry", hash: "sy", type: "bool" },
      { key: "stip", hash: "st", type: "bool" },
      { key: "stipStrength", hash: "ss", digits: 2, min: 0, max: 3 },
      { key: "ss", hash: "q", type: "int", min: 1, max: 4 },
      { key: "gamma", hash: "g", digits: 2, min: 0.5, max: 1.8 },
      { key: "c0", hash: "p0", type: "color" },
      { key: "c1", hash: "p1", type: "color" },
      { key: "c2", hash: "p2", type: "color" },
      { key: "c3", hash: "p3", type: "color" },
      { key: "cycle", hash: "cy", type: "bool" },
      { key: "cycleSpeed", hash: "cs", digits: 3, min: -0.3, max: 0.3 },
      { key: "phase", hash: "ph", digits: 3, min: 0, max: 1 },
      { key: "anim", hash: "a", type: "bool" },
    ],
    afterDecode: () => {
      state.view = clamp(state.view | 0, 0, VIEW_PRESETS.length - 1);
      state.maxIter = clamp(Math.round(state.maxIter), 40, 440);
      state.ss = state.ss === 1 ? 1 : 4;
    },
  });
  state = hashState.watch(state);
  function encodeHash() { return hashState.encode(); }
  function decodeHash() { return hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    syncUI();
    render();
  }, signal);

  // ------------------------------------------------------------ UI bind -----
  const panel = $("panel");
  function setPressed(container, attr, value) {
    container.querySelectorAll("button").forEach((b) => {
      const pressed = b.dataset[attr] === String(value);
      b.setAttribute("aria-pressed", String(pressed));
      b.classList.toggle("active", pressed);
    });
  }
  function paintRange(el) {
    const min = +el.min, max = +el.max;
    el.style.setProperty("--pct", (((+el.value - min) / (max - min)) * 100).toFixed(2) + "%");
  }
  const ranges = {
    zoom:         { fmt: (v) => v.toFixed(2) + "x" },
    animSpeed:    { fmt: (v) => v.toFixed(2) + "x" },
    breath:       { fmt: (v) => v.toFixed(2) + "x" },
    cjRe:         { fmt: (v) => v.toFixed(4) },
    cjIm:         { fmt: (v) => v.toFixed(4) },
    maxIter:      { fmt: (v) => String(Math.round(v)) },
    stipStrength: { fmt: (v) => v.toFixed(2) + "x" },
    gamma:        { fmt: (v) => v.toFixed(2) },
    cycleSpeed:   { fmt: (v) => v.toFixed(3) },
    phase:        { fmt: (v) => v.toFixed(2) },
  };
  const zoomToSlider = (z) => Math.log(z / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN);
  const sliderToZoom = (s) => ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, s);

  function syncUI() {
    host.querySelectorAll("[data-range]").forEach((el) => {
      const key = el.dataset.range;
      el.value = key === "zoom" ? zoomToSlider(state.zoom) : state[key];
      paintRange(el);
      const out = host.querySelector('[data-val="' + key + '"]');
      if (out) out.textContent = ranges[key].fmt(key === "zoom" ? state.zoom : +state[key]);
    });
    host.querySelectorAll("[data-toggle]").forEach((el) => { el.checked = !!state[el.dataset.toggle]; });
    host.querySelectorAll("[data-color]").forEach((el) => {
      el.value = state[el.dataset.color].toLowerCase();
      const lab = host.querySelector('[data-hex="' + el.dataset.color + '"]');
      if (lab) lab.textContent = state[el.dataset.color].toUpperCase();
    });
    setPressed($("viewSeg"), "view", state.view);
    setPressed($("ssSeg"), "ss", state.ss);
    const cur = [state.c0, state.c1, state.c2, state.c3].map((c) => c.toUpperCase()).join(",");
    $("palPresets").querySelectorAll("button").forEach((b) => {
      const pressed = PALETTE_PRESETS[+b.dataset.pal].colors.join(",") === cur;
      b.setAttribute("aria-pressed", String(pressed));
      b.classList.toggle("active", pressed);
    });
  }

  function bindUI() {
    host.querySelectorAll("[data-range]").forEach((el) => {
      on(el, "input", () => {
        const key = el.dataset.range;
        state[key] = key === "zoom" ? sliderToZoom(+el.value) : (key === "maxIter" ? Math.round(+el.value) : +el.value);
        syncUI(); render();
      });
    });
    host.querySelectorAll("[data-toggle]").forEach((el) => {
      on(el, "change", () => { state[el.dataset.toggle] = el.checked; syncUI(); render(); });
    });
    host.querySelectorAll("[data-color]").forEach((el) => {
      on(el, "input", () => { state[el.dataset.color] = el.value.toUpperCase(); syncUI(); render(); });
    });
    $("viewSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { setView(+b.dataset.view); syncUI(); render(); }));
    $("ssSeg").querySelectorAll("button").forEach((b) => on(b, "click", () => { state.ss = +b.dataset.ss; syncUI(); render(); }));

    const pp = $("palPresets");
    PALETTE_PRESETS.forEach((p, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.pal = String(i);
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.background = "linear-gradient(90deg," + p.colors.join(",") + ")";
      b.appendChild(sw); b.appendChild(document.createTextNode(p.name));
      on(b, "click", () => {
        state.c0 = p.colors[0]; state.c1 = p.colors[1]; state.c2 = p.colors[2]; state.c3 = p.colors[3];
        syncUI(); render();
      });
      pp.appendChild(b);
    });

    on($("resetViewBtn"), "click", () => { resetView(); syncUI(); render(); });
    on($("resetAllBtn"), "click", () => { resetAll(); syncUI(); render(); toast("Reset to original"); });
    on($("saveBtn"), "click", savePNG);
    hashState.bindCopy($("linkBtn"), signal);
    on($("collapseBtn"), "click", () => {
      setCollapsed(!panel.classList.contains("collapsed"));
    });
    on($("hideBtn"), "click", () => setUIVisible(false));
    on($("showBtn"), "click", () => { setCollapsed(false); setUIVisible(true); });
    if (window.innerWidth < 700 && window.innerHeight > window.innerWidth) {
      // phones in portrait: start collapsed so the fractal is the hero
      setCollapsed(true);
    }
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

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; if (accum) accum.reset(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => "01 KLEINIAN  " + (["ART","MATH","DEBUG"][visMode]) +
      ((heatOn || visMode === 2) ? "  HEAT" : "") +
      "  zoom " + state.zoom.toFixed(2) +
      "  stip " + (state.stip ? "on" : "off") +
      "  drs " + drs.scale().toFixed(2),
  });

  // Test / debug hook
  window.kleinian = {
    state: state,
    render: render,
    simTime: () => simTime,
    pixelStats: () => {
      render();
      const w = canvas.width, h = canvas.height;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let sum = 0, sum2 = 0, nonBlack = 0; const colors = new Set();
      const n = w * h;
      for (let i = 0; i < n; i++) {
        const r = buf[i * 4], g = buf[i * 4 + 1], b = buf[i * 4 + 2];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sum += l; sum2 += l * l;
        if (r + g + b > 24) nonBlack++;
        if ((i & 7) === 0) colors.add((r << 16) | (g << 8) | b);
      }
      const mean = sum / n;
      return { width: w, height: h, meanLuma: mean, stdLuma: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), nonBlackFrac: nonBlack / n, sampledUniqueColors: colors.size };
    },
    pixels: () => { render(); const w = canvas.width, h = canvas.height; const buf = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf; },
    snapshot: () => { render(); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
  };

  decodeHash();
  bindUI();
  syncUI();
  updateShowBtn();
  resize();
  render();
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: accum ? accum.samples() : 0, max: accum ? accum.maxSamples() : 16 }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!(state.anim || state.cycle),
      interacting: interacting || keysHeld.size > 0,
      needsMore: !!(accum && accum.needsMore() && !heatOn && visMode === 0),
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
        if (accum) accum.dispose();
        if (program) gl.deleteProgram(program);
        if (vao) gl.deleteVertexArray(vao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.kleinian && window.kleinian.state === state) delete window.kleinian;
    },
  };
}
