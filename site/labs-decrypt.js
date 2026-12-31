/* v2.5.0 Interactive PQC Decryption Workbench UI on /labs.
 * Mounts into <section id="decryptWorkbench"> and drives the pure core
 * site/fractals/research/pqc-decrypt-core.js. Safe DOM only (createElement /
 * textContent), zero storage (URL params + in-memory only), same-origin only.
 * Every status pill carries the (Toy) guardrail. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import * as Core from "./fractals/research/pqc-decrypt-core.js?v=74";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function svg(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, String(attrs[k]));
  return n;
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

/* Button label whose closing " ]" never wraps onto a line by itself. */
function bracketButton(label, onClick) {
  const b = button("", "dw-btn", onClick);
  let i = label.lastIndexOf(" ", label.length - 3);
  if (label.endsWith(" ]") && i > 0) {
    // Keep a short trailing token (for example "s") with the closing bracket and the word before it.
    const tail = label.slice(i + 1, label.length - 2);
    if (tail.length <= 2) {
      const j = label.lastIndexOf(" ", i - 1);
      if (j > 0) i = j;
    }
    b.appendChild(document.createTextNode(label.slice(0, i + 1)));
    b.appendChild(el("span", "dw-nowrap", label.slice(i + 1)));
  } else {
    b.textContent = label;
  }
  return b;
}

function button(label, cls, onClick) {
  const b = el("button", cls || "dw-btn", label);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

function centeredText(x) {
  const c = Core.centered(x);
  return String(c);
}

const MODES = [
  ["lwe-honest", "Honest: Toy ML-KEM / LWE"],
  ["hqc-honest", "Honest: Toy HQC Syndrome"],
  ["lwe-zero-noise", "Challenge 1: Zero-Noise LWE"],
  ["lwe-oracle-leak", "Challenge 2: Leaky FO Oracle"],
  ["hqc-timing-oracle", "Challenge 3: HQC Timing Oracle"],
];

const host = document.getElementById("decryptWorkbench");

if (host) mount(host);

function mount(root) {
  const state = {
    mode: "lwe-honest",
    seed: 7,
    plaintext: Core.DEFAULT_PLAINTEXT,
    challenge: null,
    spec: null,
    pill: "Locked (Toy)",
    pillState: "idle",
    linkNote: "",
  };

  clear(root);
  const h2 = el("h2", null, "Interactive PQC Decryption Workbench");
  h2.id = "decryptWorkbenchTitle";
  root.appendChild(h2);

  const statusWrap = el("div", "hub-status dw-status");
  const statusRow = el("div", "hub-status-row");
  const pill = el("span", "hub-pill", "Locked (Toy)");
  pill.id = "dwStatusPill";
  pill.setAttribute("data-state", "idle");
  pill.setAttribute("data-pill", "decrypt");
  pill.setAttribute("role", "status");
  statusRow.appendChild(pill);
  const kpiMode = el("span", "hub-kpi");
  kpiMode.appendChild(el("span", "hub-kpi-k", "mode"));
  const kpiModeV = el("span", "hub-kpi-v", "lwe-honest");
  kpiModeV.id = "dwKpiMode";
  kpiMode.appendChild(kpiModeV);
  statusRow.appendChild(kpiMode);
  statusWrap.appendChild(statusRow);
  statusWrap.appendChild(el("p", "hub-toy-note", Core.TOY_GUARDRAIL));
  root.appendChild(statusWrap);

  root.appendChild(el("p", "dw-guardrail", "Reduced-parameter toy model (n=4, q=3329 / BCH[15,7]); Mode B succeeds only because a specific implementation flaw is injected."));

  const tabs = el("div", "dw-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Workbench mode");
  const tabButtons = {};
  for (const [mode, label] of MODES) {
    const b = button(label, "dw-tab", () => { state.linkNote = ""; loadMode(mode, state.seed, state.plaintext, true); });
    b.setAttribute("role", "tab");
    b.setAttribute("data-mode", mode);
    b.setAttribute("aria-selected", "false");
    tabButtons[mode] = b;
    tabs.appendChild(b);
  }
  root.appendChild(tabs);

  const linkNote = el("p", "dw-note", "");
  linkNote.id = "dwLinkNote";
  linkNote.setAttribute("role", "status");
  root.appendChild(linkNote);

  // ASCII decoder strip
  const strip = el("div", "dw-strip");
  strip.id = "dwDecoderStrip";
  strip.setAttribute("aria-label", "Plaintext ASCII live decoder strip");
  root.appendChild(strip);

  const primary = el("div", "dw-primary");
  primary.id = "dwPrimary";
  root.appendChild(primary);

  // Solution input (Mode B)
  const solution = el("div", "dw-solution");
  solution.id = "dwSolution";
  const solLabel = el("label", "dw-field", "Recovered word ");
  const solInput = el("input", "dw-input");
  solInput.type = "text";
  solInput.id = "dwSolutionInput";
  solInput.maxLength = 8;
  solInput.autocomplete = "off";
  solInput.spellcheck = false;
  solLabel.appendChild(solInput);
  solution.appendChild(solLabel);
  const verifyBtn = button("", "dw-btn", () => verifySolution(solInput.value));
  verifyBtn.appendChild(document.createTextNode("[ Verify Solution & Show SHA-256 "));
  // Keep the closing bracket on the same line as the last word on narrow screens.
  verifyBtn.appendChild(el("span", "dw-nowrap", "Receipt ]"));
  verifyBtn.id = "dwVerifyBtn";
  solution.appendChild(verifyBtn);
  const solStatus = el("span", "dw-note", "");
  solStatus.id = "dwSolutionStatus";
  solStatus.setAttribute("role", "status");
  solution.appendChild(solStatus);
  root.appendChild(solution);

  // v2.7.0 Honest replay controls (Mode A) and presentation-only Classification Quiz (Mode B)
  const v27Box = el("div", "dw-v27-panel");
  v27Box.id = "dwV27Controls";
  root.appendChild(v27Box);

  // Practitioner drawer: pipeline, oracle log / timing bars, challenge builder
  const prac = el("details", "advanced-drawer dw-drawer");
  prac.setAttribute("data-drawer", "practitioner");
  prac.id = "dwPractitionerDrawer";
  prac.appendChild(el("summary", null, "Step-by-step pipeline, oracle log, and Custom Challenge Builder"));
  const pipeline = el("div", "dw-pipeline");
  pipeline.id = "dwPipeline";
  prac.appendChild(pipeline);
  const logBox = el("div", "dw-log");
  logBox.id = "dwOracleLog";
  prac.appendChild(logBox);

  const builder = el("div", "dw-builder");
  builder.id = "dwChallengeBuilder";
  builder.appendChild(el("h3", "dw-h3", "Custom Challenge Builder"));
  const bSeedLabel = el("label", "dw-field", "Seed ");
  const bSeed = el("input", "dw-input dw-seed");
  bSeed.type = "text";
  bSeed.id = "dwSeedInput";
  bSeed.inputMode = "numeric";
  bSeed.autocomplete = "off";
  bSeed.value = "7";
  bSeedLabel.appendChild(bSeed);
  builder.appendChild(bSeedLabel);
  const bPtLabel = el("label", "dw-field", "Plaintext (Mode A, 1-8 chars) ");
  const bPt = el("input", "dw-input");
  bPt.type = "text";
  bPt.id = "dwPlaintextInput";
  bPt.maxLength = 8;
  bPt.autocomplete = "off";
  bPt.spellcheck = false;
  bPt.value = Core.DEFAULT_PLAINTEXT;
  bPtLabel.appendChild(bPt);
  builder.appendChild(bPtLabel);
  const buildBtn = button("[ Build challenge ]", "dw-btn", () => {
    let sd;
    try { sd = Core.normalizeSeed(bSeed.value.trim()); } catch (_) { setBuilderStatus("Seed must be an integer from 0 to 4294967295."); return; }
    const pt = bPt.value;
    if (!Core.isModeB(state.mode)) {
      const v = Core.validatePlaintext(pt);
      if (!v.ok) { setBuilderStatus(v.error); return; }
    }
    state.linkNote = "";
    loadMode(state.mode, sd, pt, true);
    setBuilderStatus("Built " + state.mode + " with seed " + sd + (Core.isModeB(state.mode) ? " (wordlist-backed; zero plaintext in URL)." : "."));
  });
  buildBtn.id = "dwBuildBtn";
  builder.appendChild(buildBtn);
  const COPY_SEED_LINK_LABEL = "[ Copy #challenge= Seed Link ]";
  const copyBtn = button(COPY_SEED_LINK_LABEL, "dw-btn", async () => {
    if (isCustomHonestText()) {
      setBuilderStatus("Sharing arbitrary custom plaintext is disabled for privacy. Reset plaintext to default preset (" + Core.DEFAULT_PLAINTEXT + ") to share a seed-only preset link.");
      return;
    }
    const link = challengeLink();
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(link); ok = true; }
    } catch (_) { ok = false; }
    copyBtn.textContent = ok ? "Copied!" : COPY_SEED_LINK_LABEL;
    linkOut.value = link;
    linkOut.hidden = false;
    if (!ok) { linkOut.focus(); linkOut.select(); }
    setBuilderStatus(ok ? "Copied!" : "Clipboard unavailable; the link is shown below.");
    if (ok) setTimeout(() => { copyBtn.textContent = COPY_SEED_LINK_LABEL; }, 1800);
  });
  copyBtn.id = "dwCopyLinkBtn";
  builder.appendChild(copyBtn);
  const builderStatus = el("p", "dw-note", "");
  builderStatus.id = "dwBuilderStatus";
  builderStatus.setAttribute("role", "status");
  builder.appendChild(builderStatus);
  const linkOut = el("input", "dw-input dw-link");
  linkOut.type = "text";
  linkOut.id = "dwLinkOut";
  linkOut.readOnly = true;
  linkOut.hidden = true;
  linkOut.setAttribute("aria-label", "Shareable challenge link");
  builder.appendChild(linkOut);
  builder.appendChild(el("p", "dw-note", "Share links serialize only allowlisted { mode, seed } in the URL #hash fragment (zero plaintext, zero notes, zero answers). Custom Mode A text stays local in memory only; legacy links are treated as untrusted and never auto-reshared."));
  prac.appendChild(builder);
  root.appendChild(prac);

  // Research drawer: matrices, noise bounds, receipt
  const res = el("details", "advanced-drawer dw-drawer");
  res.setAttribute("data-drawer", "research");
  res.id = "dwResearchDrawer";
  res.appendChild(el("summary", null, "Full mod 3329 / GF(2) matrices, noise bounds, and SHA-256 receipt"));
  const matrices = el("div", "dw-matrices");
  matrices.id = "dwMatrices";
  res.appendChild(matrices);
  const receiptBox = el("div", "dw-receipt");
  receiptBox.id = "dwReceiptBox";
  res.appendChild(receiptBox);
  root.appendChild(res);

  function setBuilderStatus(msg) { builderStatus.textContent = msg; }

  function setPill(text, st) {
    state.pill = text;
    state.pillState = st;
    pill.textContent = text;
    pill.setAttribute("data-state", st);
    root.setAttribute("data-decrypt-status", text);
  }

  function currentLevel() {
    return document.documentElement.getAttribute("data-level") || "practitioner";
  }

  function isCustomHonestText() {
    return !Core.isModeB(state.mode) && state.plaintext !== Core.DEFAULT_PLAINTEXT;
  }

  function challengeLink() {
    const param = Core.encodeSeedOnlyShareParam({ mode: state.mode, seed: state.seed });
    const u = new URL(location.href);
    const level = u.searchParams.get("level");
    const theme = u.searchParams.get("theme");
    const q = new URLSearchParams();
    if (level) q.set("level", level);
    if (theme) q.set("theme", theme);
    const qs = q.toString();
    return u.origin + "/labs" + (qs ? "?" + qs : "") + "#decryptWorkbench&challenge=" + encodeURIComponent(param);
  }

  function specForState() {
    return Core.isModeB(state.mode) ? { mode: state.mode, seed: state.seed } : { mode: state.mode, seed: state.seed, plaintext: state.plaintext };
  }

  /* ---------------- decoder strip ---------------- */
  function renderStrip(chars) {
    clear(strip);
    strip.appendChild(el("span", "dw-strip-label", "Decoded ASCII"));
    for (const c of chars) {
      const slot = el("span", "dw-slot" + (c.char != null ? " dw-slot-done" : ""));
      slot.appendChild(el("span", "dw-slot-char", "[ " + (c.char != null ? c.char : "?") + " ]"));
      const bits = el("span", "dw-slot-bits");
      for (const b of c.bits) {
        const bb = el("span", "dw-bit" + (b == null ? "" : " dw-bit-known"), b == null ? "?" : String(b));
        bits.appendChild(bb);
      }
      slot.appendChild(bits);
      strip.appendChild(slot);
    }
  }

  function slotsFromBits(bits, width, revealCount) {
    const out = [];
    const nChars = Math.ceil(bits.length / width);
    for (let i = 0; i < nChars; i++) {
      const cb = [];
      let known = true;
      for (let b = 0; b < width; b++) {
        const idx = i * width + b;
        if (idx < revealCount && bits[idx] != null) cb.push(bits[idx]);
        else { cb.push(null); known = false; }
      }
      out.push({ bits: cb, char: known ? Core.bitsToAscii(cb, width) : null });
    }
    return out;
  }

  /* ---------------- receipt ---------------- */
  function showReceipt(text) {
    clear(receiptBox);
    const r = Core.verifySolutionReceipt(specForState(), text);
    receiptBox.appendChild(el("h3", "dw-h3", "Solution receipt (canonical JSON + SHA-256)"));
    const pre = el("pre", "dw-pre", Core.receiptCanonicalJson(r));
    pre.id = "dwReceiptJson";
    receiptBox.appendChild(pre);
    const p = el("p", "dw-note", "solutionHash: ");
    const code = el("code", null, r.solutionHash);
    code.id = "dwReceiptHash";
    p.appendChild(code);
    receiptBox.appendChild(p);
    return r;
  }

  function verifySolution(text) {
    const t = String(text || "").trim();
    const r = showReceipt(t);
    res.open = true;
    if (r.verified) {
      setPill("Key Recovered (Toy)", "ok");
      solStatus.textContent = "Verified (Toy): recovered word matches the hidden target.";
    } else {
      solStatus.textContent = "Not yet (Toy): that word does not match the hidden target.";
    }
    return r;
  }

  /* ---------------- mode loading ---------------- */

  const QUIZ_META = {
    "lwe-zero-noise": {
      correct: "noise-omission",
      explain: "Toy model scope: setting e = 0 turns LWE into an exact linear system over Z_q. Real ML-KEM always samples centered binomial noise.",
    },
    "lwe-oracle-leak": {
      correct: "oracle-leak",
      explain: "Toy model scope: leaking inner decryption error before Fujisaki-Okamoto re-encryption allows basis probing. Real ML-KEM uses implicit rejection.",
    },
    "hqc-timing-oracle": {
      correct: "timing-side-channel",
      explain: "Toy model scope: early-exit decoding leaks remaining error weight through synthetic cycle counts. Real implementations require constant-time decoding.",
    },
  };
  let honestStep = 0;
  let honestPred = null;
  let honestCompared = false;
  let quizChoice = null;
  let quizRevealed = false;

  function renderV27Panel() {
    const activeEl = document.activeElement;
    const activeId = activeEl && v27Box.contains(activeEl) && activeEl.id ? activeEl.id : null;
    clear(v27Box);
    if (!Core.isModeB(state.mode)) {
      const proj = Core.projectHonestReplayFrames(state.mode, state.seed, state.plaintext);
      if (honestStep > proj.frameCount) honestStep = proj.frameCount;
      const sourceTag = isCustomHonestText() ? "Local user input (not shareable)" : "Generated preset (" + Core.DEFAULT_PLAINTEXT + ")";
      v27Box.appendChild(el("p", "dw-note", "Honest Replay (Toy, model " + proj.modelVersion + ") | Source: " + sourceTag + " | Frames: " + honestStep + "/" + proj.frameCount));
      const row = el("div", "dw-actions");
      const bPredPass = button("[ Predict: round trip passes ]", "dw-btn", () => { honestPred = "pass"; renderV27Panel(); });
      bPredPass.id = "dwPredictBtn";
      bPredPass.setAttribute("aria-pressed", honestPred === "pass" ? "true" : "false");
      const bPredFail = button("[ Predict: round trip fails ]", "dw-btn", () => { honestPred = "fail"; renderV27Panel(); });
      bPredFail.id = "dwPredictFailBtn";
      bPredFail.setAttribute("aria-pressed", honestPred === "fail" ? "true" : "false");
      const bStep = button("[ Step ]", "dw-btn", () => { honestStep = Math.min(proj.frameCount, honestStep + 1); renderV27Panel(); });
      bStep.id = "dwStepBtn";
      bStep.disabled = honestStep >= proj.frameCount;
      const bReset = button("[ Reset ]", "dw-btn", () => { honestStep = 0; honestPred = null; honestCompared = false; renderV27Panel(); });
      bReset.id = "dwResetReplayBtn";
      const bCmp = button("[ Compare with expected ]", "dw-btn", () => { honestCompared = true; renderV27Panel(); });
      bCmp.id = "dwCompareBtn";
      row.appendChild(bPredPass);
      row.appendChild(bPredFail);
      row.appendChild(bStep);
      row.appendChild(bReset);
      row.appendChild(bCmp);
      v27Box.appendChild(row);
      const frameBox = el("p", "dw-note", "");
      frameBox.id = "dwReplayFrame";
      if (honestStep > 0 && proj.frames[honestStep - 1]) {
        const fr = proj.frames[honestStep - 1];
        if (fr.kind === "bit") {
          frameBox.textContent = "Frame " + fr.index + "/" + proj.frameCount +
            " (char " + fr.charIndex + ", bit " + fr.bitInChar + "): expected bit = " + fr.expectedBit +
            " | reconstructed bit = " + fr.recoveredBit +
            " | noisy inner (v - s.u mod q) = " + fr.noisyInner +
            " | match = " + fr.match;
        } else {
          frameBox.textContent = "Frame " + fr.index + "/" + proj.frameCount +
            ": expected char = '" + fr.expectedChar + "'" +
            " | reconstructed char = '" + fr.recoveredChar + "'" +
            " | syndrome = " + fr.syndrome +
            " (errors corrected: " + (fr.correctedErrors === null ? "beyond bound" : fr.correctedErrors) + ")" +
            " | match = " + fr.match;
        }
      } else {
        frameBox.textContent = "No frame stepped yet. Click Step to inspect each expected vs. reconstructed frame.";
      }
      v27Box.appendChild(frameBox);
      const st = el("p", "dw-note", "");
      st.id = "dwReplayStatus";
      st.setAttribute("role", "status");
      if (honestCompared) {
        const predMatches = honestPred ? ((honestPred === "pass") === proj.roundTripOK) : null;
        st.textContent = "Expected roundTripOK=" + proj.roundTripOK +
          " (expected '" + proj.expectedText + "', reconstructed '" + proj.recoveredText + "') across " + proj.frameCount + " frames." +
          (honestPred ? " Your prediction (" + honestPred + ") " + (predMatches ? "matches." : "differs.") : "");
      } else if (honestPred) {
        st.textContent = "Prediction recorded: round trip will " + (honestPred === "pass" ? "pass" : "fail") + ". Step through frames or compare with expected.";
      } else {
        st.textContent = "Use Predict (pass or fail), Step, Reset, or Compare with expected.";
      }
      v27Box.appendChild(st);
      if (copyBtn) copyBtn.disabled = isCustomHonestText();
      if (activeId) {
        const nextBtn = document.getElementById(activeId);
        if (nextBtn && !nextBtn.disabled && typeof nextBtn.focus === "function") nextBtn.focus({ preventScroll: true });
      }
    } else {
      if (copyBtn) copyBtn.disabled = false;
      const qm = QUIZ_META[state.mode];
      if (!qm) return;
      const quiz = el("div", "dw-quiz");
      quiz.id = "dwClassQuiz";
      quiz.appendChild(el("p", "dw-note", "Failure Classification Quiz (presentation-only, toy scope): Which flaw breaks this toy mode?"));
      const opts = [
        ["noise-omission", "Noise omission (linear system)"],
        ["oracle-leak", "FO decryption oracle leak"],
        ["timing-side-channel", "Non-constant-time early exit"],
      ];
      const row = el("div", "dw-actions");
      for (const [val, lbl] of opts) {
        const b = button(lbl, "dw-btn", () => { quizChoice = val; renderV27Panel(); });
        b.id = "dwQuizOpt-" + val;
        b.setAttribute("aria-pressed", quizChoice === val ? "true" : "false");
        row.appendChild(b);
      }
      const bRev = button("[ Reveal scope explanation ]", "dw-btn", () => { quizRevealed = true; renderV27Panel(); });
      bRev.id = "dwQuizRevealBtn";
      const bRst = button("[ Reset quiz ]", "dw-btn", () => { quizChoice = null; quizRevealed = false; renderV27Panel(); });
      bRst.id = "dwQuizResetBtn";
      row.appendChild(bRev);
      row.appendChild(bRst);
      quiz.appendChild(row);
      const qStatus = el("p", "dw-note", quizChoice
        ? (quizChoice === qm.correct ? "Classification matches this toy mode." : "Not this mode's primary flaw; try another option or reveal explanation.")
        : "Select a failure class above.");
      qStatus.setAttribute("role", "status");
      quiz.appendChild(qStatus);
      if (quizRevealed) quiz.appendChild(el("p", "dw-note", qm.explain));
      v27Box.appendChild(quiz);
      if (activeId) {
        const nextBtn = document.getElementById(activeId);
        if (nextBtn && !nextBtn.disabled && typeof nextBtn.focus === "function") nextBtn.focus({ preventScroll: true });
      }
    }
  }

  function loadMode(mode, seed, plaintext, updateUrl) {
    honestStep = 0; honestPred = null; honestCompared = false; quizChoice = null; quizRevealed = false;
    state.mode = mode;
    state.seed = seed;
    if (!Core.isModeB(mode)) state.plaintext = plaintext || Core.DEFAULT_PLAINTEXT;
    state.spec = specForState();
    state.challenge = Core.buildChallenge(mode, seed, state.plaintext);
    for (const [m] of MODES) tabButtons[m].setAttribute("aria-selected", m === mode ? "true" : "false");
    kpiModeV.textContent = mode;
    bSeed.value = String(seed);
    bPt.value = state.plaintext;
    bPt.disabled = Core.isModeB(mode);
    bPtLabel.hidden = Core.isModeB(mode);
    linkOut.hidden = true;
    clear(receiptBox);
    solStatus.textContent = "";
    solInput.value = "";
    solution.hidden = !Core.isModeB(mode);
    linkNote.textContent = state.linkNote;
    setPill("Locked (Toy)", "idle");
    clear(primary);
    clear(pipeline);
    clear(logBox);
    clear(matrices);
    if (mode === "lwe-honest") renderLweHonest();
    else if (mode === "hqc-honest") renderHqcHonest();
    else if (mode === "lwe-zero-noise") renderChallenge1();
    else if (mode === "lwe-oracle-leak") renderChallenge2();
    else renderChallenge3();
    renderV27Panel();
    if (updateUrl) syncUrl();
  }

  function syncUrl() {
    try {
      const u = new URL(location.href);
      const hasHashChal = (u.hash || "").indexOf("challenge=") >= 0;
      if (!u.searchParams.has("challenge") && !hasHashChal && !state.fromLink) return;
      u.searchParams.delete("challenge");
      const qs = u.searchParams.toString();
      if (isCustomHonestText()) return;
      const param = Core.encodeSeedOnlyShareParam({ mode: state.mode, seed: state.seed });
      history.replaceState(null, "", u.pathname + (qs ? "?" + qs : "") + "#decryptWorkbench&challenge=" + encodeURIComponent(param));
    } catch (_) { /* ignore */ }
  }

  function matrixBlock(title, rows, fmt) {
    const wrap = el("div", "dw-matrix");
    wrap.appendChild(el("p", "dw-matrix-title", title));
    const pre = el("pre", "dw-pre");
    pre.textContent = rows.map((r) => "[ " + r.map((x) => (fmt ? fmt(x) : String(x)).padStart(5, " ")).join(" ") + " ]").join("\n");
    wrap.appendChild(pre);
    return wrap;
  }

  function vecBlock(title, v, fmt) {
    return matrixBlock(title, [v], fmt);
  }

  /* ================= Honest LWE ================= */
  function renderLweHonest() {
    const ch = state.challenge;
    const nBits = ch.blocks.length;
    const ui = { bit: 0, step: 0, decoded: new Array(nBits).fill(null), injected: 0, threshold: Core.QUARTER_Q, fo: true, tamper: 0 };

    const controls = el("div", "dw-controls");
    const bitLabel = el("label", "dw-field", "Bit ");
    const bitSel = el("select", "dw-input");
    bitSel.id = "dwLweBitSelect";
    for (let i = 0; i < nBits; i++) {
      const o = el("option", null, String(i) + " (char " + (Math.floor(i / 8) + 1) + ")");
      o.value = String(i);
      bitSel.appendChild(o);
    }
    bitLabel.appendChild(bitSel);
    controls.appendChild(bitLabel);
    primary.appendChild(controls);

    const steps = el("div", "dw-steps");
    const s1 = button("1. Inner Product s^T u", "dw-btn", () => { ui.step = Math.max(ui.step, 1); paint(); });
    s1.id = "dwLweStep1";
    const s2 = button("2. Subtract v - s^T u", "dw-btn", () => { ui.step = Math.max(ui.step, 2); paint(); });
    s2.id = "dwLweStep2";
    const s3 = button("3. Compress_1 Threshold", "dw-btn", () => { ui.step = 3; commit(); paint(); });
    s3.id = "dwLweStep3";
    steps.appendChild(s1); steps.appendChild(s2); steps.appendChild(s3);
    const allBtn = button("[ Decrypt all bits ]", "dw-btn", () => {
      for (let i = 0; i < nBits; i++) {
        const r = Core.decryptLweStep({ state: ch, bitIndex: i, injectedNoise: ui.injected, threshold: ui.threshold, tamperDelta: ui.tamper, foCheck: ui.fo });
        ui.decoded[i] = r;
      }
      ui.bit = nBits - 1;
      bitSel.value = String(ui.bit);
      ui.step = 3;
      paint();
    });
    allBtn.id = "dwLweAllBtn";
    steps.appendChild(allBtn);
    primary.appendChild(steps);

    const readout = el("p", "dw-readout", "");
    readout.id = "dwLweReadout";
    primary.appendChild(readout);

    const plot = svg("svg", { viewBox: "0 0 640 120", role: "img", "aria-label": "Modular number line for w mod 3329" });
    plot.setAttribute("class", "dw-plot");
    plot.id = "dwLwePlot";
    primary.appendChild(plot);
    const legend = el("div", "dw-legend");
    legend.id = "dwLweLegend";
    primary.appendChild(legend);

    // sliders
    const sliders = el("div", "dw-controls");
    const nLabel = el("label", "dw-field", "Noise injection ");
    const nSlider = el("input", "dw-range");
    nSlider.type = "range"; nSlider.min = "-1200"; nSlider.max = "1200"; nSlider.step = "1"; nSlider.value = "0";
    nSlider.id = "dwNoiseSlider";
    const nOut = el("output", "dw-out", "0");
    nOut.id = "dwNoiseOut";
    nLabel.appendChild(nSlider); nLabel.appendChild(nOut);
    sliders.appendChild(nLabel);
    const foLabel = el("label", "dw-field dw-check");
    const foBox = el("input");
    foBox.type = "checkbox"; foBox.checked = true; foBox.id = "dwFoToggle";
    foLabel.appendChild(foBox);
    foLabel.appendChild(document.createTextNode(" FO Re-encrypt check"));
    sliders.appendChild(foLabel);
    const tLabel = el("label", "dw-field", "Tamper delta ");
    const tInput = el("input", "dw-input dw-seed");
    tInput.type = "text"; tInput.value = "0"; tInput.id = "dwTamperInput"; tInput.inputMode = "numeric"; tInput.autocomplete = "off";
    tLabel.appendChild(tInput);
    sliders.appendChild(tLabel);
    primary.appendChild(sliders);

    bitSel.addEventListener("change", () => { ui.bit = Number(bitSel.value); ui.step = ui.decoded[ui.bit] ? 3 : 0; paint(); });
    nSlider.addEventListener("input", () => {
      ui.injected = Number(nSlider.value);
      nOut.textContent = String(ui.injected);
      recomputeDecoded();
      paint();
    });
    foBox.addEventListener("change", () => { ui.fo = foBox.checked; recomputeDecoded(); paint(); });
    tInput.addEventListener("change", () => {
      const v = Number(tInput.value.trim());
      ui.tamper = Number.isFinite(v) ? Math.trunc(v) : 0;
      recomputeDecoded();
      paint();
    });

    function recomputeDecoded() {
      for (let i = 0; i < nBits; i++) {
        if (!ui.decoded[i]) continue;
        ui.decoded[i] = Core.decryptLweStep({ state: ch, bitIndex: i, injectedNoise: ui.injected, threshold: ui.threshold, tamperDelta: ui.tamper, foCheck: ui.fo });
      }
    }

    function commit() {
      ui.decoded[ui.bit] = Core.decryptLweStep({ state: ch, bitIndex: ui.bit, injectedNoise: ui.injected, threshold: ui.threshold, tamperDelta: ui.tamper, foCheck: ui.fo });
    }

    function drawPlot(w) {
      clear(plot);
      plot.setAttribute("viewBox", "0 0 640 100");
      const x0 = 24, x1 = 616, y = 40;
      const X = (v) => x0 + (v / (Core.Q - 1)) * (x1 - x0);
      plot.appendChild(svg("rect", { x: X(833), y: y - 10, width: X(2496) - X(833), height: 20, "class": "dw-region-1" }));
      plot.appendChild(svg("rect", { x: X(0), y: y - 10, width: X(832) - X(0), height: 20, "class": "dw-region-0" }));
      plot.appendChild(svg("rect", { x: X(2497), y: y - 10, width: X(3328) - X(2497), height: 20, "class": "dw-region-0" }));
      plot.appendChild(svg("line", { x1: x0, y1: y, x2: x1, y2: y, "class": "dw-axis" }));
      const marks = [[0, "0"], [832, "832 (q/4)"], [1665, "1665 (q/2)"], [2497, "2497 (3q/4)"], [3328, "3328"]];
      for (const [v, label] of marks) {
        plot.appendChild(svg("line", { x1: X(v), y1: y - 16, x2: X(v), y2: y + 16, "class": "dw-tick" }));
      }
      if (w != null) {
        // The w label sits in its own row under the tick labels so it never overlaps them.
        plot.appendChild(svg("circle", { cx: X(w), cy: y, r: 7, "class": "dw-marker" }));
        plot.appendChild(svg("line", { x1: X(w), y1: y + 8, x2: X(w), y2: y + 50, "class": "dw-marker-line" }));
      }
    }

    function paint() {
      const cur = Core.decryptLweStep({ state: ch, bitIndex: ui.bit, injectedNoise: ui.injected, threshold: ui.threshold, tamperDelta: ui.tamper, foCheck: ui.fo });
      const parts = ["bit " + ui.bit + " of " + nBits];
      if (ui.step >= 1) parts.push("inner = s^T u = " + cur.inner);
      if (ui.step >= 2) parts.push("w = v - s^T u = " + cur.w + " (centered " + centeredText(cur.w) + ")");
      if (ui.step >= 3) {
        parts.push("Compress_1(w) = " + cur.mHat);
        parts.push("noise = " + cur.noiseTotal + ", margin to cliff = " + cur.marginToCliff);
        if (ui.fo) parts.push("FO: " + cur.foStatus + (cur.implicitRejectTag ? " tag " + cur.implicitRejectTag : ""));
      }
      readout.textContent = parts.join(" | ");
      drawPlot(ui.step >= 2 ? cur.w : null);
      clear(legend);
      legend.appendChild(el("span", "dw-legend-item", "0"));
      legend.appendChild(el("span", "dw-legend-item", "832 (q/4)"));
      legend.appendChild(el("span", "dw-legend-item", "1665 (q/2)"));
      legend.appendChild(el("span", "dw-legend-item", "2497 (3q/4)"));
      legend.appendChild(el("span", "dw-legend-item", "3328"));
      legend.appendChild(el("span", "dw-legend-item dw-legend-regions", "bit 0: 0..832 and 2497..3328 | bit 1: 833..2496"));
      if (ui.step >= 2) legend.appendChild(el("span", "dw-legend-item dw-legend-w", "w = " + cur.w));
      const bits = ui.decoded.map((d) => (d ? d.mHat : null));
      renderStrip(slotsFromBits(bits, 8, nBits));
      const done = ui.decoded.every((d) => d);
      const anyErr = ui.decoded.some((d) => d && !d.correct);
      const anyReject = ui.decoded.some((d) => d && d.foStatus === "implicit-reject");
      if (anyReject) setPill("FO Implicit Reject (Toy)", "bad");
      else if (anyErr) setPill("Noise Overflow (Toy)", "warn");
      else if (done) setPill("Decrypted (Toy)", "ok");
      else setPill("Locked (Toy)", "idle");

      // pipeline
      clear(pipeline);
      pipeline.appendChild(el("h3", "dw-h3", "Decryption pipeline for bit " + ui.bit));
      const ol = el("ol", "dw-ol");
      ol.appendChild(el("li", null, "Inner product: s^T u_" + ui.bit + " mod 3329 = " + cur.inner));
      ol.appendChild(el("li", null, "Subtract: w = (v_" + ui.bit + " + tamper " + ui.tamper + " + injected " + ui.injected + " - inner) mod 3329 = " + cur.w));
      ol.appendChild(el("li", null, "Compress_1: distance to 0 is " + Math.min(cur.w, Core.Q - cur.w) + "; threshold " + ui.threshold + " gives bit " + cur.mHat));
      ol.appendChild(el("li", null, "FO re-encrypt check: " + (ui.fo ? cur.foStatus : "off")));
      pipeline.appendChild(ol);

      // matrices
      clear(matrices);
      matrices.appendChild(matrixBlock("A (4x4 mod 3329)", ch.A));
      matrices.appendChild(vecBlock("s (secret)", ch.s));
      matrices.appendChild(vecBlock("b = A s + e_pk", ch.b));
      const blk = ch.blocks[ui.bit];
      matrices.appendChild(vecBlock("u_" + ui.bit, blk.u));
      matrices.appendChild(vecBlock("v_" + ui.bit, [blk.v]));
      matrices.appendChild(el("p", "dw-note", "Noise bound: |e_pk^T r + e2 - s^T e1| <= 2*1*4 + 2 + 2*2*4 = 26 per bit at noise scale 1, far below the cliff q/4 = 832. Current bit noise = " + cur.noiseTotal + ", margin to cliff = " + cur.marginToCliff + "."));
      if (done) showReceiptIfHonest();
    }

    function showReceiptIfHonest() {
      const bits = ui.decoded.map((d) => d.mHat);
      showReceipt(Core.bitsToAscii(bits, 8));
    }

    paint();
  }

  /* ================= Honest HQC ================= */
  function renderHqcHonest() {
    const ch = state.challenge;
    const ui = { ch: 0, flips: ch.blocks.map(() => []) };
    primary.appendChild(el("p", "dw-note", "BCH [15, 7] auto-corrects <= 2 channel errors automatically until you flip a 3rd error past the t = 2 decoding cliff."));
    const controls = el("div", "dw-controls");
    const lab = el("label", "dw-field", "Character ");
    const sel = el("select", "dw-input");
    sel.id = "dwHqcCharSelect";
    ch.blocks.forEach((b, i) => { const o = el("option", null, String(i + 1)); o.value = String(i); sel.appendChild(o); });
    lab.appendChild(sel);
    controls.appendChild(lab);
    const reset = button("[ Reset flips ]", "dw-btn", () => { ui.flips[ui.ch] = []; paint(); });
    reset.id = "dwHqcResetBtn";
    controls.appendChild(reset);
    primary.appendChild(controls);

    const tiles = el("div", "dw-tiles");
    tiles.id = "dwHqcTiles";
    tiles.setAttribute("role", "group");
    tiles.setAttribute("aria-label", "15-bit codeword tiles; click to flip a bit");
    primary.appendChild(tiles);
    const synd = el("p", "dw-readout", "");
    synd.id = "dwHqcSyndrome";
    primary.appendChild(synd);
    const hint = el("p", "dw-note");
    hint.appendChild(document.createTextNode("Hint: check "));
    const a = el("a", null, "gf2_syndrome_linear");
    a.href = "/verify#lean-proofs";
    hint.appendChild(a);
    hint.appendChild(document.createTextNode(" on /verify. The syndrome s = H c^T is linear, so flipping error bits back cancels their columns."));
    primary.appendChild(hint);

    sel.addEventListener("change", () => { ui.ch = Number(sel.value); paint(); });

    function paint() {
      clear(tiles);
      const blk = ch.blocks[ui.ch];
      const r = Core.applyHqcFlips(blk, ui.flips[ui.ch]);
      r.c.forEach((bit, i) => {
        const t = button(String(bit), "dw-tile" + (ui.flips[ui.ch].indexOf(i) >= 0 ? " dw-tile-flipped" : "") + (i >= 8 ? " dw-tile-msg" : ""), () => {
          const arr = ui.flips[ui.ch];
          const k = arr.indexOf(i);
          if (k >= 0) arr.splice(k, 1); else arr.push(i);
          paint();
        });
        t.setAttribute("aria-label", "Bit " + i + " = " + bit + (i >= 8 ? " (message position)" : " (parity position)"));
        t.setAttribute("aria-pressed", ui.flips[ui.ch].indexOf(i) >= 0 ? "true" : "false");
        t.setAttribute("data-bit", String(i));
        tiles.appendChild(t);
      });
      synd.textContent = "Syndrome H c^T = " + r.syndrome.join("") + " (weight " + r.syndromeWeight + ") | decoded char: " + (r.decodedCharCode >= 0x20 && r.decodedCharCode <= 0x7E ? r.decodedChar : "?") + (r.cliff ? " | beyond t = 2 correction" : "");
      const decoded = ch.blocks.map((b, i) => Core.applyHqcFlips(b, ui.flips[i]));
      renderStrip(decoded.map((d) => {
        const bits = [];
        for (let k = 6; k >= 0; k--) bits.push((d.decodedCharCode >> k) & 1);
        const printable = d.decodedCharCode >= 0x20 && d.decodedCharCode <= 0x7E;
        return { bits, char: printable ? d.decodedChar : "?" };
      }));
      const allOk = decoded.every((d) => d.correct);
      const anyCliff = decoded.some((d) => !d.correct);
      if (allOk) setPill("Decrypted (Toy)", "ok");
      else if (anyCliff) setPill("Noise Overflow (Toy)", "warn");
      else setPill("Locked (Toy)", "idle");

      clear(pipeline);
      pipeline.appendChild(el("h3", "dw-h3", "Syndrome decoding pipeline for character " + (ui.ch + 1)));
      const ol = el("ol", "dw-ol");
      ol.appendChild(el("li", null, "Encode the 7-bit ASCII character with systematic BCH [15, 7], " + Core.BCH_GENERATOR + "."));
      ol.appendChild(el("li", null, "Channel adds a deterministic error of weight " + ch.errorWeight + " (t = 2 correctable; weight 3 crosses the decoding cliff)."));
      ol.appendChild(el("li", null, "Compute s = H c^T = " + r.syndrome.join("") + "."));
      ol.appendChild(el("li", null, "Look up the lowest-weight error with that syndrome and flip it back; remaining error weight vs. true codeword = " + r.remainingWeight + "."));
      pipeline.appendChild(ol);

      clear(matrices);
      matrices.appendChild(matrixBlock("G (7x15) systematic generator", ch.G));
      matrices.appendChild(matrixBlock("H (8x15) parity check", ch.H));
      matrices.appendChild(vecBlock("c0 (codeword)", blk.c0));
      matrices.appendChild(vecBlock("c (received)", r.c));
      matrices.appendChild(el("p", "dw-note", "Error weight bound: d_min = 5, so every pattern of at most t = 2 errors has a unique syndrome; weight 3 patterns fall into another codeword's decoding ball."));
      if (allOk) showReceipt(decoded.map((d) => d.decodedChar).join(""));
    }
    paint();
  }

  /* ================= Challenge 1 ================= */
  function renderChallenge1() {
    const ch = state.challenge;
    const ui = { M: ch.augmented.map((r) => r.slice()), col: 0, log: [] };
    primary.appendChild(el("p", "dw-note", "The implementation forgot the noise (e = 0), so b = A s exactly. Step through Gauss-Jordan elimination mod 3329 on [A | b] to read off s, then decrypt."));
    const steps = el("div", "dw-steps");
    const stepBtn = button("[ Pivot step: next column ]", "dw-btn", () => {
      if (ui.col >= 4) return;
      const r = Core.gaussStepModQ(ui.M, ui.col);
      ui.log.push("column " + (ui.col + 1) + ": " + r.log.join("; "));
      ui.M = r.matrix;
      ui.col++;
      paint();
    });
    stepBtn.id = "dwC1StepBtn";
    steps.appendChild(stepBtn);
    const resetBtn = button("[ Reset elimination ]", "dw-btn", () => { ui.M = ch.augmented.map((r) => r.slice()); ui.col = 0; ui.log = []; paint(); });
    steps.appendChild(resetBtn);
    primary.appendChild(steps);
    const mat = el("pre", "dw-pre dw-aug");
    mat.id = "dwC1Matrix";
    mat.setAttribute("tabindex", "0");
    mat.setAttribute("aria-label", "Augmented matrix [A | b] mod 3329");
    primary.appendChild(mat);
    const sSlots = el("p", "dw-readout", "");
    sSlots.id = "dwC1Secret";
    primary.appendChild(sSlots);
    const decBtn = bracketButton("[ Decrypt target with recovered s ]", () => {
      if (ui.col < 4) { sSlots.textContent = "Finish all 4 pivot steps first."; return; }
      const s = ui.M.map((r) => r[4]);
      const d = Core.decryptWithSecret(ch, s);
      ui.recovered = d;
      solInput.value = d.recoveredText;
      paint();
    });
    decBtn.id = "dwC1DecryptBtn";
    primary.appendChild(decBtn);

    function paint() {
      mat.textContent = "[ A | b ] after " + ui.col + " pivot step(s)\n" + ui.M.map((r) => "[ " + r.slice(0, 4).map((x) => String(x).padStart(4, " ")).join(" ") + " | " + String(r[4]).padStart(4, " ") + " ]").join("\n");
      const done = ui.col >= 4;
      stepBtn.disabled = done;
      const s = done ? ui.M.map((r) => centeredText(r[4])) : null;
      sSlots.textContent = "Recovered s = [ " + [0, 1, 2, 3].map((k) => (s ? s[k] : "?")).join(", ") + " ]" + (ui.recovered ? " | decrypted: " + ui.recovered.recoveredText : "");
      if (ui.recovered) {
        const bits = ui.recovered.bits;
        renderStrip(slotsFromBits(bits, 8, bits.length));
        if (ui.recovered.exactMatch) setPill("Key Recovered (Toy)", "ok");
      } else {
        renderStrip(slotsFromBits(new Array(ch.bits.length).fill(null), 8, 0));
      }
      clear(pipeline);
      pipeline.appendChild(el("h3", "dw-h3", "Gauss-Jordan pivot log (mod 3329)"));
      const ol = el("ol", "dw-ol");
      if (!ui.log.length) ol.appendChild(el("li", null, "No pivot steps yet."));
      for (const l of ui.log) ol.appendChild(el("li", null, l));
      pipeline.appendChild(ol);
      clear(matrices);
      matrices.appendChild(matrixBlock("A (4x4, invertible mod 3329)", ch.A));
      matrices.appendChild(vecBlock("b = A s (e = 0)", ch.b));
      matrices.appendChild(matrixBlock("Target ciphertext u rows", ch.blocks.map((b) => b.u)));
      matrices.appendChild(vecBlock("Target ciphertext v", ch.blocks.map((b) => b.v)));
      matrices.appendChild(el("p", "dw-note", "Noise bound: e = 0 and encryption noise 0, so decryption is exact once s is known."));
    }
    paint();
  }

  /* ================= Challenge 2 ================= */
  function renderChallenge2() {
    const ch = state.challenge;
    const ui = { probe: 0, delta: 0, queries: 0, log: [], recovered: [null, null, null, null], decrypted: null };
    primary.appendChild(el("p", "dw-note", "The FO re-encrypt check is missing, so the decapsulation answer leaks whether a tweaked ciphertext still decrypts. Probe each basis ciphertext, find the smallest delta that flips ACCEPT to REJECT at xr = 833, and recover s_k = delta_plus - 833."));
    const controls = el("div", "dw-controls");
    const pLab = el("label", "dw-field", "Basis probe k ");
    const pSel = el("select", "dw-input");
    pSel.id = "dwC2ProbeSelect";
    for (let k = 0; k < 4; k++) { const o = el("option", null, "k = " + k); o.value = String(k); pSel.appendChild(o); }
    pLab.appendChild(pSel);
    controls.appendChild(pLab);
    const dLab = el("label", "dw-field", "delta ");
    const dSlider = el("input", "dw-range");
    dSlider.type = "range"; dSlider.min = "0"; dSlider.max = "1100"; dSlider.step = "1"; dSlider.value = "0";
    dSlider.id = "dwC2DeltaSlider";
    const dOut = el("output", "dw-out", "0");
    dOut.id = "dwC2DeltaOut";
    dLab.appendChild(dSlider); dLab.appendChild(dOut);
    controls.appendChild(dLab);
    primary.appendChild(controls);
    const btns = el("div", "dw-steps");
    const qBtn = button("[ Query oracle ]", "dw-btn", () => {
      const r = Core.queryLweOracle(ch, ui.probe, ui.delta);
      ui.queries++;
      ui.last = r;
      ui.log.push("probe k=" + ui.probe + " delta=" + ui.delta + " -> " + r.result);
      paint();
    });
    qBtn.id = "dwC2QueryBtn";
    btns.appendChild(qBtn);
    const bsBtn = button("[ Binary-search helper ]", "dw-btn", () => {
      const r = Core.binarySearchOracleBoundary(ch, ui.probe);
      ui.queries += r.queries;
      ui.recovered[ui.probe] = r.recoveredSk;
      ui.delta = r.deltaPlus;
      dSlider.value = String(r.deltaPlus);
      ui.last = { result: "REJECT", delta: r.deltaPlus };
      ui.log.push("binary search probe k=" + ui.probe + ": delta_plus = " + r.deltaPlus + " after " + r.queries + " queries -> s_" + ui.probe + " = " + r.recoveredSk);
      paint();
    });
    bsBtn.id = "dwC2BinaryBtn";
    btns.appendChild(bsBtn);
    const recBtn = button("[ Record s_k from current delta ]", "dw-btn", () => {
      if (!ui.last || ui.last.result !== "REJECT") { ui.note = "Query a delta that returns REJECT first, then step down to the smallest one."; paint(); return; }
      const prev = Core.queryLweOracle(ch, ui.probe, ui.delta - 1);
      if (ui.delta > 0 && prev.result === "REJECT") { ui.note = "delta " + ui.delta + " is not the smallest REJECT; lower delta."; paint(); return; }
      ui.recovered[ui.probe] = ui.delta - Core.ORACLE_FLIP_XR;
      ui.note = "Recorded s_" + ui.probe + " = " + ui.delta + " - 833 = " + ui.recovered[ui.probe];
      paint();
    });
    recBtn.id = "dwC2RecordBtn";
    btns.appendChild(recBtn);
    primary.appendChild(btns);
    const readout = el("p", "dw-readout", "");
    readout.id = "dwC2Readout";
    primary.appendChild(readout);
    const slots = el("div", "dw-slots-row");
    slots.id = "dwC2Slots";
    primary.appendChild(slots);
    const decBtn = bracketButton("[ Decrypt target with recovered s ]", () => {
      if (ui.recovered.some((x) => x == null)) { ui.note = "Recover all 4 coordinates of s first."; paint(); return; }
      ui.decrypted = Core.decryptWithSecret(ch, ui.recovered);
      solInput.value = ui.decrypted.recoveredText;
      paint();
    });
    decBtn.id = "dwC2DecryptBtn";
    primary.appendChild(decBtn);

    pSel.addEventListener("change", () => { ui.probe = Number(pSel.value); paint(); });
    dSlider.addEventListener("input", () => { ui.delta = Number(dSlider.value); dOut.textContent = String(ui.delta); paint(); });

    function paint() {
      dOut.textContent = String(ui.delta);
      readout.textContent = "probe k=" + ui.probe + " | delta=" + ui.delta + " | oracle: " + (ui.last && ui.last.delta === ui.delta ? ui.last.result : "-") + " | queries: " + ui.queries + (ui.note ? " | " + ui.note : "");
      clear(slots);
      for (let k = 0; k < 4; k++) slots.appendChild(el("span", "dw-slot", "s_" + k + " = [ " + (ui.recovered[k] == null ? "?" : ui.recovered[k]) + " ]"));
      if (ui.decrypted) {
        renderStrip(slotsFromBits(ui.decrypted.bits, 8, ui.decrypted.bits.length));
        if (ui.decrypted.exactMatch) setPill("Key Recovered (Toy)", "ok");
      } else {
        renderStrip(slotsFromBits(new Array(ch.bits.length).fill(null), 8, 0));
      }
      clear(pipeline);
      pipeline.appendChild(el("h3", "dw-h3", "Oracle query log"));
      pipeline.appendChild(el("p", "dw-note", "Rule: compress_1 flips 0 -> 1 at xr = 833. With probe noise e_tot = -s_k, the smallest REJECT delta_plus satisfies e_tot = 833 - delta_plus, so s_k = delta_plus - 833."));
      const ol = el("ol", "dw-ol dw-log-list");
      ol.id = "dwC2Log";
      if (!ui.log.length) ol.appendChild(el("li", null, "No oracle queries yet."));
      for (const l of ui.log) ol.appendChild(el("li", null, l));
      pipeline.appendChild(ol);
      clear(matrices);
      matrices.appendChild(matrixBlock("A (4x4 mod 3329)", ch.A));
      matrices.appendChild(vecBlock("b", ch.b));
      matrices.appendChild(matrixBlock("Basis probes u_k", ch.probes.map((p) => p.u)));
      matrices.appendChild(matrixBlock("Target ciphertext u rows", ch.blocks.map((b) => b.u)));
      matrices.appendChild(vecBlock("Target ciphertext v", ch.blocks.map((b) => b.v)));
      matrices.appendChild(el("p", "dw-note", "Probe noise bound: e_tot = -s_k with s_k in {-2..2}, well inside [-200, 200], so delta_plus stays within [831, 835]."));
    }
    paint();
  }

  /* ================= Challenge 3 ================= */
  function renderChallenge3() {
    const ch = state.challenge;
    const ui = { ch: 0, flips: ch.blocks.map(() => []), history: ch.blocks.map(() => []), queries: 0 };
    primary.appendChild(el("p", "dw-note", "The syndrome loop exits early when the syndrome is zero, so the cycle count leaks the remaining error weight. Probe bit flips, watch the cycles drop, and clear the syndrome to read each character."));
    const controls = el("div", "dw-controls");
    const lab = el("label", "dw-field", "Character ");
    const sel = el("select", "dw-input");
    sel.id = "dwC3CharSelect";
    ch.blocks.forEach((b, i) => { const o = el("option", null, String(i + 1)); o.value = String(i); sel.appendChild(o); });
    lab.appendChild(sel);
    controls.appendChild(lab);
    const reset = button("[ Reset probes ]", "dw-btn", () => { ui.flips[ui.ch] = []; paint(); });
    controls.appendChild(reset);
    primary.appendChild(controls);
    const tiles = el("div", "dw-tiles");
    tiles.id = "dwC3Tiles";
    tiles.setAttribute("role", "group");
    tiles.setAttribute("aria-label", "Bit-probe buttons");
    primary.appendChild(tiles);
    const readout = el("p", "dw-readout", "");
    readout.id = "dwC3Readout";
    primary.appendChild(readout);
    const bars = el("div", "dw-bars");
    bars.id = "dwC3Bars";
    bars.setAttribute("aria-label", "Deterministic toy cycle-count bar chart");
    primary.appendChild(bars);
    sel.addEventListener("change", () => { ui.ch = Number(sel.value); paint(); });

    function cyclesFor(i, flips) {
      return Core.queryHqcTimingOracle(ch, i, flips);
    }

    function paint() {
      clear(tiles);
      const flips = ui.flips[ui.ch];
      for (let i = 0; i < 15; i++) {
        const t = button(String(i), "dw-tile" + (flips.indexOf(i) >= 0 ? " dw-tile-flipped" : ""), () => {
          const k = flips.indexOf(i);
          if (k >= 0) flips.splice(k, 1); else flips.push(i);
          const r = cyclesFor(ui.ch, flips);
          ui.queries++;
          ui.history[ui.ch].push({ flips: flips.slice().sort((a, b) => a - b), cycles: r.cycles });
          paint();
        });
        t.setAttribute("aria-pressed", flips.indexOf(i) >= 0 ? "true" : "false");
        t.setAttribute("aria-label", "Probe bit " + i);
        t.setAttribute("data-bit", String(i));
        tiles.appendChild(t);
      }
      const cur = cyclesFor(ui.ch, flips);
      readout.textContent = "character " + (ui.ch + 1) + " | cycles = " + cur.cycles + (cur.earlyExit ? " (early exit: syndrome 0)" : "") + " | queries: " + ui.queries;
      clear(bars);
      const base = cyclesFor(ui.ch, []);
      const rows = [{ label: "no flips", cycles: base.cycles }].concat(ui.history[ui.ch].map((h) => ({ label: h.flips.length ? "flip " + h.flips.join(",") : "no flips", cycles: h.cycles })));
      const maxC = 40 + 15 * 18;
      for (const r of rows.slice(-12)) {
        const row = el("div", "dw-bar-row");
        row.appendChild(el("span", "dw-bar-label", r.label));
        const track = el("span", "dw-bar-track");
        const fill = el("span", "dw-bar-fill" + (r.cycles === 24 ? " dw-bar-min" : ""));
        fill.style.width = Math.max(2, Math.round((r.cycles / maxC) * 100)) + "%";
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(el("span", "dw-bar-val", String(r.cycles)));
        bars.appendChild(row);
      }
      const decoded = ch.blocks.map((b, i) => cyclesFor(i, ui.flips[i]));
      renderStrip(decoded.map((d) => {
        if (!d.earlyExit) return { bits: new Array(7).fill(null), char: null };
        const code = d.decodedChar.charCodeAt(0);
        const bits = [];
        for (let k = 6; k >= 0; k--) bits.push((code >> k) & 1);
        return { bits, char: d.decodedChar };
      }));
      if (decoded.every((d) => d.earlyExit && d.correct)) setPill("Key Recovered (Toy)", "ok");
      else setPill("Locked (Toy)", "idle");

      clear(logBox);
      logBox.appendChild(el("h3", "dw-h3", "Timing oracle log"));
      const ol = el("ol", "dw-ol dw-log-list");
      const hist = ui.history[ui.ch];
      if (!hist.length) ol.appendChild(el("li", null, "No probes yet for this character."));
      for (const h of hist) ol.appendChild(el("li", null, "flips [" + h.flips.join(",") + "] -> " + h.cycles + " cycles"));
      logBox.appendChild(ol);
      clear(pipeline);
      pipeline.appendChild(el("h3", "dw-h3", "Timing model"));
      pipeline.appendChild(el("p", "dw-note", "cycles = 40 + 18 * w_rem, or 24 on early exit when the syndrome is zero. Flipping a true error position lowers w_rem by 1 (76 -> 58); clearing both errors exits early (24)."));
      clear(matrices);
      matrices.appendChild(matrixBlock("G (7x15)", ch.G));
      matrices.appendChild(matrixBlock("H (8x15)", ch.H));
      matrices.appendChild(matrixBlock("Received words c (one per character)", ch.blocks.map((b) => Core.applyHqcFlips(b, ui.flips[ch.blocks.indexOf(b)]).c)));
      matrices.appendChild(el("p", "dw-note", "Each character carries t = 2 errors; the decoder corrects up to weight 2."));
    }
    paint();
  }

  /* ---------------- deep link ---------------- */
  function readChallengeParam() {
    const rawHash = (location.hash || "").replace(/^#/, "");
    if (rawHash) {
      for (const part of rawHash.split("&")) {
        const eq = part.indexOf("=");
        if (eq > 0 && part.slice(0, eq) === "challenge") {
          try { return decodeURIComponent(part.slice(eq + 1)); } catch (_) { return part.slice(eq + 1); }
        }
      }
    }
    const q = new URLSearchParams(location.search);
    return q.has("challenge") ? q.get("challenge") : null;
  }

  function applyFromUrl() {
    let startMode = "lwe-honest";
    let startSeed = 7;
    let startPt = Core.DEFAULT_PLAINTEXT;
    const rawParam = readChallengeParam();
    if (rawParam !== null) {
      const dec = Core.decodeChallengeFromUrlParam(rawParam);
      if (dec.ok) {
        startMode = dec.spec.mode;
        startSeed = dec.spec.seed;
        if (!Core.isModeB(startMode)) startPt = dec.spec.plaintext || Core.DEFAULT_PLAINTEXT;
        state.fromLink = true;
        state.linkNote = "Loaded shared challenge: " + startMode + " (seed " + startSeed + ").";
      } else {
        state.linkNote = "Shared challenge rejected: " + dec.errors.join("; ");
      }
    }
    loadMode(startMode, startSeed, startPt, false);
  }
  applyFromUrl();
  window.addEventListener("hashchange", () => {
    if (readChallengeParam() !== null) applyFromUrl();
  });
  root.setAttribute("data-decrypt-ready", "1");
  void currentLevel;
}
