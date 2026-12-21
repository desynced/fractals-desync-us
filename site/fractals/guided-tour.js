/* Shared 4-step guided tours for fractals.desync.us viewers.
 * Each step writes a real URL hash and lets the viewer's hashchange handler
 * apply it live. Mouse, slider, or control input releases the tour so the
 * visitor can explore freely. Hidden with the HUD (H). Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */

export const TOURS = {
  "twin-spiral-kleinian-column": [
    { hash: "v=0", caption: "How do the twin Julia seahorse arms wrap the stacked-disc column in the full composition?" },
    { hash: "v=1", caption: "What changes in the upper seahorse arm when you zoom from the full column into the giant spiral?" },
    { hash: "v=2", caption: "Where does the twin spiral meet the column base, and which structures survive in the lower valley?" },
    { hash: "v=1&z=2.4&st=0", mode: 1, caption: "In MATH mode, how does Julia iteration count vary across the giant spiral?" },
  ],
  "henon-atanh-bifolium-totem": [
    { hash: "v=0", caption: "How does the Henon warp organize the continuous atanh plus z^2 iteration across the full totem?" },
    { hash: "v=1", caption: "What trap geometry appears when you zoom into the bifolium core around the origin?" },
    { hash: "v=3", caption: "Where is finite-time Lyapunov stretch largest once the atanh Jacobian is painted?" },
    { hash: "v=2&cu=1", mode: 1, caption: "Do the MATH branch-cut markers sit at the predicted abscissae +/- 1/beta on the left rosette?" },
  ],
  "mandelbox-cathedral": [
    { hash: "v=0", caption: "Which recursive folds read as nave architecture when the metallic Mandelbox is viewed down the cathedral axis?" },
    { hash: "v=3&mt=1", caption: "How does the matte-obsidian interior nave change which fold walls remain visible?" },
    { hash: "v=0&tw=0.85", caption: "When fold twist is raised, which cavern walls bend while the raymarch step stays clamped?" },
    { hash: "v=2", mode: 1, caption: "In MATH mode, how does fold depth vary through the recursive lattice walls?" },
  ],
  "quaternion-julia-4d": [
    { hash: "v=0", caption: "What 3D silhouette remains when the 4D quaternion Julia set is sliced at the default W value?" },
    { hash: "w=0.35", caption: "How does the chrome sculpture change as the W-slice moves through the fourth axis?" },
    { hash: "xw=0.9&yw=0.6", caption: "Which features rotate into view after XW and YW hyperplane turns of the 4D seed?" },
    { hash: "v=1&ab=1.2", mode: 1, caption: "In MATH mode, where does stronger Beer-Lambert absorption darken the crystal core?" },
  ],
  "apollonian-crystal-tunnel": [
    { hash: "v=0", caption: "Which inversion spheres dominate the infinite nave during the default autopilot flight?" },
    { hash: "v=1", caption: "How do the chromatic glass ribs change when the camera moves into the prism vault?" },
    { hash: "v=2", caption: "What happens to sphere scale as the flight approaches the far inversion throat?" },
    { hash: "v=1", mode: 1, caption: "In MATH mode, which inversion edges stay crisp in the prism vault diagnostic view?" },
  ],
  "hyperbolic-modular-honeycomb": [
    { hash: "v=0", caption: "How do Picard-style PSL(2, Z[i]) identifications organize the arch nave in H^3?" },
    { hash: "v=1&cu=0.88", caption: "What happens to Ford-sphere and cusp-height prominence when the camera drops toward the cusp floor?" },
    { hash: "v=3&g=1&cu=0.46", caption: "Which walls remain after the view switches to the extruded PSL(2, Z) modular slice?" },
    { hash: "v=4&cu=0.98", mode: 1, caption: "In MATH mode, how do fold depth, cusp height, and the 1/z metric paint the Ford field?" },
  ],
  "lwe-lattice-horizon": [
    { hash: "pr=1&sig=0&sk=0&mq=0.35&dm=0", caption: "With sigma = 0 and a good basis, which lattice periods remain visible on the clean horizon?" },
    { hash: "sig=0.45&sk=0.45&mq=0.65", caption: "How does raising sigma dissolve those periods into structured LWE noise?" },
    { hash: "sig=0.92&sk=1.2&mq=0.85", caption: "When both sigma and basis skew are large, which nearest-site decisions become ambiguous?" },
    { hash: "pr=2&sig=0.18&sk=1.65&bb=1", mode: 1, caption: "On a bad basis, where does Babai rounding disagree with the true nearest lattice site?" },
  ],
  "delay-differential-silk-attractor": [
    { hash: "v=0", caption: "What filament structure appears in the Takens delay embedding of the Mackey-Glass DDE?" },
    { hash: "v=1&tau=1.15&g=1&dmp=0.88", caption: "How does the Ikeda ribbon differ from the Mackey-Glass silk when delay coordinates are (x, y, x(t-tau))?" },
    { hash: "v=2&tau=2.2&g=1.18&dmp=0.74", caption: "Which loops open or close when the sine-delay embedding uses a longer tau?" },
    { hash: "v=3&tau=1.55&g=1.1&dmp=0.92", mode: 1, caption: "In MATH mode, where do velocity and curvature peak along the double-scroll filaments?" },
  ],
  "supersingular-isogeny-expander": [
    { hash: "p=1&ai=1&lz=0.18", caption: "After a Dirac impulse, how quickly does walk mass leave the starting supersingular node?" },
    { hash: "p=1&lz=0&sr=2.4", caption: "How many steps does the non-lazy walk need before TV(t) drops across this expander?" },
    { hash: "p=1&lz=0.72&sr=0.6", caption: "How does high laziness change the same TV(t) mixing curve?" },
    { hash: "p=2&lz=0.18", mode: 1, caption: "In MATH mode, which nodes sit farthest from the Aut-weighted stationary law pi(j)?" },
  ],
  "fricke-vogt-quasicrystal-cavity": [
    { hash: "v=0&c=0", caption: "At C = 0, where do the four Cayley cone points pinch the Fricke-Vogt cubic?" },
    { hash: "v=2&c=-0.22", caption: "How does the cavity close into a compact pillow when C is negative?" },
    { hash: "v=1&c=0.203", caption: "Which Fibonacci trace-map escape bands appear on the quasicrystal cavity surface?" },
    { hash: "v=3&c=0.45", mode: 1, caption: "In MATH mode, where is local Lyapunov stretch largest in the deep throat?" },
  ],
  "hqc-syndrome-decoding": [
    { hash: "v=0&t=6&sd=3&dec=0", caption: "At error weight t = 6, does min-sum lock with a vanishing residual syndrome?" },
    { hash: "v=1&t=14&sd=1&dec=0", caption: "What changes in residual weight as t approaches the t = 14 threshold edge?" },
    { hash: "v=2&t=28&sd=4&dec=0", caption: "Past threshold, which Tanner-ring checks remain unsatisfied after the decoder stalls?" },
    { hash: "v=4&t=28&sd=4&dec=0&cam=1", mode: 2, caption: "In DEBUG mode, how does the unsatisfied-check heatmap mark the stalled decode?" },
  ],
  "fri-polynomial-folding": [
    { hash: "v=0&fr=0&hd=0", caption: "For an honest low-degree codeword, does FRI folding reach a constant apex?" },
    { hash: "v=1&fr=1&hd=0", caption: "How does a single corrupted leaf enter the folding tower after 1-bit fraud is injected?" },
    { hash: "v=1&fr=1&cam=1&ff=5", caption: "Does that high-frequency residual survive to the apex and trigger REJECT?" },
    { hash: "v=1&fr=1&cam=0&ff=3", mode: 2, caption: "In DEBUG mode, on which folding rounds do the discrepancy mismatches first appear?" },
  ],
  "genus2-richelot-humbert": [
    { hash: "v=0&p=1&cam=0&wall=1", caption: "Which Jacobian vertices sit above or below the schematic Humbert slice?" },
    { hash: "v=0&p=1&cam=0&wall=1&op=0.7", caption: "How does raising membrane opacity change which arches pierce the H_1 wall?" },
    { hash: "v=2&p=2&cam=1&sp=1&wall=1", caption: "Where do gold splitting bridges drop walk mass onto elliptic-product nodes?" },
    { hash: "v=1&p=1&cam=1&wall=1", mode: 1, caption: "In MATH mode, how does walk mass relate to distance from H_1 and Igusa class?" },
  ],
  "multivariate-quadric-trapdoor": [
    { hash: "v=0&tw=1.08&rv=0&wh=0", caption: "With the secret twist on, can you still see the hidden Oil subspace in the public quadrics?" },
    { hash: "v=1&tw=0&rv=1&vg=0&wh=0", caption: "After the twist is removed, where does the isotropic Oil plane become visible?" },
    { hash: "v=4&tw=0&rv=1&vg=0.34&va=0.26&wh=0", caption: "With Vinegar fixed, which Oil variables drop out of the remaining linear solve?" },
    { hash: "v=3&tw=0.7&rv=1&vg=0.3&va=0.12&wh=0.84", mode: 1, caption: "Under MAYO whip, how do the MATH residuals |M_OO| and |P(o)| change?" },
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
