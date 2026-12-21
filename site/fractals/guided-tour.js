/* Shared 4-step guided tours for fractals.desync.us viewers.
 * Each step writes a real URL hash and lets the viewer's hashchange handler
 * apply it live. Mouse, slider, or control input releases the tour so the
 * visitor can explore freely. Hidden with the HUD (H). Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */

export const TOURS = {
  "twin-spiral-kleinian-column": [
    { hash: "v=0", caption: "Full composition: stacked-disc column wrapped by twin Julia seahorse spirals." },
    { hash: "v=1", caption: "Giant spiral close-up of the upper Julia seahorse arm." },
    { hash: "v=2", caption: "Lower valley and core, where the twin spiral meets the column base." },
    { hash: "v=1&z=2.4&st=0", mode: 1, caption: "MATH mode false-colors Julia iteration count on the giant spiral." },
  ],
  "henon-atanh-bifolium-totem": [
    { hash: "v=0", caption: "Full totem: continuous atanh plus z^2 iteration under a Henon warp." },
    { hash: "v=1", caption: "Heart core zoom into the bifolium trap around the origin." },
    { hash: "v=3", caption: "Lyapunov warp: finite-time stretch from the atanh Jacobian." },
    { hash: "v=2&cu=1", mode: 1, caption: "Left rosette with branch-cut markers at +/- 1/beta in MATH view." },
  ],
  "mandelbox-cathedral": [
    { hash: "v=0", caption: "Cathedral nave: metallic AmazingBox architecture with volumetric shafts." },
    { hash: "v=3&mt=1", caption: "Interior nave with the matte-obsidian material so the folds read clearly." },
    { hash: "v=0&tw=0.85", caption: "Live fold twist bends the cavern while raymarch steps stay clamped." },
    { hash: "v=2", mode: 1, caption: "Deep lattice in MATH mode, showing fold depth through the recursive walls." },
  ],
  "quaternion-julia-4d": [
    { hash: "v=0", caption: "Hero sculpture: a 3D slice of the 4D quaternion Julia set." },
    { hash: "w=0.35", caption: "W-slice offset melts the chrome sculpture through the fourth axis." },
    { hash: "xw=0.9&yw=0.6", caption: "XW and YW hyperplane rotations reframe the 4D seed before slicing." },
    { hash: "v=1&ab=1.2", mode: 1, caption: "Crystal core in MATH mode with stronger Beer-Lambert absorption." },
  ],
  "apollonian-crystal-tunnel": [
    { hash: "v=0", caption: "Infinite nave: autopilot flight through the Apollonian inversion tunnel." },
    { hash: "v=1", caption: "Prism vault preset, closer to the chromatic glass ribs." },
    { hash: "v=2", caption: "Deep singularity fly-through toward the far inversion throat." },
    { hash: "v=1", mode: 1, caption: "Prism vault in MATH mode, showing crisp diagnostic inversion geometry." },
  ],
  "hyperbolic-modular-honeycomb": [
    { hash: "v=0", caption: "Arch nave: Picard-style PSL(2, Z[i]) labyrinth in upper half-space H^3." },
    { hash: "v=1&cu=0.88", caption: "Cusp floor with raised Ford-sphere and cusp-height prominence." },
    { hash: "v=3&g=1&cu=0.46", caption: "Modular slice: extruded PSL(2, Z) honeycomb walls." },
    { hash: "v=4&cu=0.98", mode: 1, caption: "Ford field in MATH mode, shading fold depth, cusp height, and 1/z metric." },
  ],
  "lwe-lattice-horizon": [
    { hash: "pr=1&sig=0&sk=0&mq=0.35&dm=0", caption: "Clean lattice horizon: sigma = 0, good basis, crystalline periodicity." },
    { hash: "sig=0.45&sk=0.45&mq=0.65", caption: "Gaussian error fog dissolves the lattice into structured LWE noise." },
    { hash: "sig=0.92&sk=1.2&mq=0.85", caption: "High-noise ambiguity: large sigma and a skewed unimodular basis." },
    { hash: "pr=2&sig=0.18&sk=1.65&bb=1", mode: 1, caption: "MATH basis geometry with Babai vs nearest-site overlay on a bad basis." },
  ],
  "delay-differential-silk-attractor": [
    { hash: "v=0", caption: "Mackey-Glass silk: Takens delay embedding of the Mackey-Glass DDE." },
    { hash: "v=1&tau=1.15&g=1&dmp=0.88", caption: "Ikeda ribbon: (x, y, x(t-tau)) delay coordinates as a luminous strip." },
    { hash: "v=2&tau=2.2&g=1.18&dmp=0.74", caption: "Sine-delay vortex, a second Takens embedding with longer tau." },
    { hash: "v=3&tau=1.55&g=1.1&dmp=0.92", mode: 1, caption: "Double-scroll filaments in MATH mode, false-coloring velocity and curvature." },
  ],
  "supersingular-isogeny-expander": [
    { hash: "p=1&ai=1&lz=0.18", caption: "Single-node pulse: Dirac impulse on the supersingular 2-isogeny graph." },
    { hash: "p=1&lz=0&sr=2.4", caption: "Rapid Ramanujan mixing as the non-lazy walk floods the expander." },
    { hash: "p=1&lz=0.72&sr=0.6", caption: "Lazy walk comparison: high laziness slows mixing across the constellation." },
    { hash: "p=2&lz=0.18", mode: 1, caption: "MATH stationary law: signed log-deviation from Aut-weighted pi(j)." },
  ],
  "fricke-vogt-quasicrystal-cavity": [
    { hash: "v=0&c=0", caption: "Cayley pinch: the Fricke-Vogt cubic I = C at the four cone points, C = 0." },
    { hash: "v=2&c=-0.22", caption: "Closed pillow: C < 0 pinches the cavity into a compact central body." },
    { hash: "v=1&c=0.203", caption: "Quasicrystal cavity with Fibonacci trace-map escape bands on the surface." },
    { hash: "v=3&c=0.45", mode: 1, caption: "Deep throat zoom in MATH mode, painting local Lyapunov stretch." },
  ],
  "hqc-syndrome-decoding": [
    { hash: "v=0&t=6&sd=3&dec=0", caption: "Below threshold: clean min-sum lock at error weight t = 6." },
    { hash: "v=1&t=14&sd=1&dec=0", caption: "Critical phase transition at the t = 14 threshold edge." },
    { hash: "v=2&t=28&sd=4&dec=0", caption: "Past threshold: decoder stall and syndrome chaos at t = 28." },
    { hash: "v=4&t=28&sd=4&dec=0&cam=1", mode: 2, caption: "DEBUG LLR diagnostics: unsatisfied-check heatmap after the stall." },
  ],
  "fri-polynomial-folding": [
    { hash: "v=0&fr=0&hd=0", caption: "Honest codeword: FRI folding ACCEPT at the constant-check apex." },
    { hash: "v=1&fr=1&hd=0", caption: "Inject 1-bit fraud: a single corrupted leaf enters the folding tower." },
    { hash: "v=1&fr=1&cam=1&ff=5", caption: "Apex splinter REJECT: the high-frequency residual reaches the apex." },
    { hash: "v=1&fr=1&cam=0&ff=3", mode: 2, caption: "DEBUG discrepancy cascade: folding mismatches climb the tower." },
  ],
  "genus2-richelot-humbert": [
    { hash: "v=0&p=1&cam=0&wall=1", caption: "Irreducible arches: Jacobian vertices float above and below the slice." },
    { hash: "v=0&p=1&cam=0&wall=1&op=0.7", caption: "Humbert H_1 wall: the translucent membrane through the Igusa slice." },
    { hash: "v=2&p=2&cam=1&sp=1&wall=1", caption: "SIKE splitting bridge: gold edges drop onto elliptic-product nodes." },
    { hash: "v=1&p=1&cam=1&wall=1", mode: 1, caption: "MATH walk and stationary mass: distance to H_1 and Igusa class." },
  ],
  "multivariate-quadric-trapdoor": [
    { hash: "v=0&tw=1.08&rv=0&wh=0", caption: "Twisted public key: the Oil subspace is hidden by the secret twist." },
    { hash: "v=1&tw=0&rv=1&vg=0&wh=0", caption: "Reveal Oil subspace: the isotropic Oil plane becomes visible." },
    { hash: "v=4&tw=0&rv=1&vg=0.34&va=0.26&wh=0", caption: "Linear solve with Vinegar fixed: the remaining Oil variables drop out." },
    { hash: "v=3&tw=0.7&rv=1&vg=0.3&va=0.12&wh=0.84", mode: 1, caption: "MAYO whip and MATH residuals: |M_OO| and |P(o)| on the whipped map." },
  ],
};

function currentSlug() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

function currentHash() {
  return (location.hash || "").replace(/^#/, "");
}

function stepHash(step) {
  let next = step && step.hash ? String(step.hash).replace(/^#/, "") : "";
  const mode = step && step.mode;
  if (mode === 1 || mode === 2) {
    next = next ? next + "&vm=" + mode : "vm=" + mode;
  }
  return next;
}

function applyHash(hash) {
  const next = hash ? String(hash).replace(/^#/, "") : "";
  const have = currentHash();
  if (have === next) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  if (!next) {
    try { history.replaceState(history.state, "", location.pathname + location.search); } catch (_) {}
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  location.hash = next;
}

function applyMode(host, mode) {
  if (mode == null) return;
  const btn = host.querySelector('#modeViewSeg button[data-vismode="' + mode + '"]');
  if (btn) btn.click();
}

export function mountGuidedTour(host, opts) {
  const signal = opts && opts.signal;
  const slug = (opts && opts.slug) || currentSlug();
  const steps = TOURS[slug];
  if (!host || !steps || !steps.length) return null;

  let root = host.querySelector("#guidedTour");
  if (!root) {
    root = document.createElement("div");
    root.id = "guidedTour";
    root.className = "guided-tour";
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Guided tour");
    host.appendChild(root);
  }

  root.innerHTML =
    '<div class="tour-bar">' +
      '<span class="tour-kicker">Tour:</span>' +
      '<button type="button" data-tour="0">1</button>' +
      '<span class="tour-sep">|</span>' +
      '<button type="button" data-tour="1">2</button>' +
      '<span class="tour-sep">|</span>' +
      '<button type="button" data-tour="2">3</button>' +
      '<span class="tour-sep">|</span>' +
      '<button type="button" data-tour="3">4</button>' +
      '<button type="button" class="tour-x" data-tour-x="1" title="Dismiss tour" aria-label="Dismiss tour">x</button>' +
    "</div>" +
    '<p class="tour-caption" id="tourCaption" hidden></p>' +
    '<button type="button" class="tour-reopen" id="tourReopen" hidden>[ Tour ]</button>';

  const caption = root.querySelector("#tourCaption");
  const reopen = root.querySelector("#tourReopen");
  let active = -1;
  let dismissed = false;
  let applying = false;

  function syncButtons() {
    root.querySelectorAll("[data-tour]").forEach((b) => {
      const on = Number(b.dataset.tour) === active;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("active", on);
    });
    if (caption) {
      if (active >= 0 && steps[active]) {
        caption.hidden = false;
        caption.textContent = steps[active].caption;
      } else {
        caption.hidden = true;
        caption.textContent = "";
      }
    }
  }

  function setDismissed(v) {
    dismissed = !!v;
    root.classList.toggle("dismissed", dismissed);
    const bar = root.querySelector(".tour-bar");
    if (bar) bar.hidden = dismissed;
    if (caption) caption.hidden = dismissed || active < 0;
    if (reopen) reopen.hidden = !dismissed;
  }

  function release() {
    if (active < 0) return;
    active = -1;
    syncButtons();
  }

  function go(i) {
    const step = steps[i];
    if (!step) return;
    applying = true;
    active = i;
    setDismissed(false);
    applyHash(stepHash(step));
    applyMode(host, step.mode == null ? 0 : step.mode);
    syncButtons();
    setTimeout(() => { applying = false; }, 80);
  }

  const on = (target, type, fn, o) => {
    if (!target) return;
    target.addEventListener(type, fn, signal ? Object.assign({ signal }, o || {}) : o);
  };

  on(root, "click", (e) => {
    const x = e.target.closest("[data-tour-x]");
    if (x) { setDismissed(true); return; }
    if (e.target.closest("#tourReopen")) { setDismissed(false); return; }
    const btn = e.target.closest("[data-tour]");
    if (btn) go(Number(btn.dataset.tour));
  });

  const canvas = host.querySelector("canvas");
  on(canvas, "pointerdown", () => { if (!applying) release(); });
  on(host.querySelector("#panel"), "pointerdown", (e) => {
    if (applying) return;
    if (e.target.closest("#guidedTour")) return;
    release();
  });
  on(host.querySelector("#panel"), "input", () => { if (!applying) release(); });
  on(host.querySelector("#panel"), "change", () => { if (!applying) release(); });

  syncButtons();
  setDismissed(false);
  return { go, release, steps };
}
