/* Reusable Guided Discovery lesson engine for fractals.desync.us.
 * Handles stage navigation, URL-hash stage sharing, presenter/clicker
 * keyboard navigation, 3-level progressive hints, Predict -> Manipulate ->
 * Check state, and an in-memory Research Notebook with JSON/CSV export.
 * Separate from the viewer tour engine (../tour-engine.js).
 * Zero localStorage / sessionStorage / cookies. Zero network requests.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const NEXT_KEYS = Object.freeze(["ArrowRight", "PageDown", "ArrowDown"]);
export const PREV_KEYS = Object.freeze(["ArrowLeft", "PageUp", "ArrowUp"]);

export function pad2(i) {
  return String(i).padStart(2, "0");
}

export function stageIndexFromHash(lesson, hash) {
  const h = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  if (!h) return 0;
  const stages = lesson.stages;
  for (let i = 0; i < stages.length; i++) {
    if (stages[i].hash.toLowerCase() === h) return i;
    if (stages[i].key.toLowerCase() === h) return i;
  }
  const m = /^(?:stage-?)?(\d{1,2})(?:-[a-z0-9-]+)?$/.exec(h);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= stages.length) return n - 1;
  }
  return 0;
}

export function createLessonEngine(lesson, hooks) {
  const stages = lesson.stages;
  let index = 0;
  const hintsOpened = stages.map(() => new Set());
  const predictions = stages.map(() => null);
  const checked = stages.map(() => false);
  const listeners = [];

  function emit() {
    for (const fn of listeners) fn(index);
  }

  function go(i, opts) {
    const next = Math.max(0, Math.min(stages.length - 1, i));
    index = next;
    if (!opts || opts.updateHash !== false) {
      try {
        const url = new URL(location.href);
        url.hash = stages[index].hash;
        history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch (_) {}
    }
    if (hooks && hooks.onStage) hooks.onStage(index);
    emit();
    return index;
  }

  function syncFromHash() {
    return go(stageIndexFromHash(lesson, location.hash), { updateHash: false });
  }

  function onKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : "";
    if (tag === "textarea" || tag === "select" || (tag === "input" && t.type !== "button")) return;
    if (NEXT_KEYS.indexOf(e.key) !== -1 || e.key === " " && tag !== "button") {
      e.preventDefault();
      go(index + 1);
    } else if (PREV_KEYS.indexOf(e.key) !== -1) {
      e.preventDefault();
      go(index - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0);
    } else if (e.key === "End") {
      e.preventDefault();
      go(stages.length - 1);
    }
  }

  function mount() {
    window.addEventListener("hashchange", syncFromHash);
    document.addEventListener("keydown", onKey);
    syncFromHash();
  }

  return {
    lesson,
    stages,
    get index() { return index; },
    go,
    next: () => go(index + 1),
    prev: () => go(index - 1),
    mount,
    syncFromHash,
    onChange: (fn) => listeners.push(fn),
    toggleHint(stage, level) {
      const s = hintsOpened[stage];
      if (s.has(level)) s.delete(level); else s.add(level);
      return s.has(level);
    },
    hintOpen: (stage, level) => hintsOpened[stage].has(level),
    setPrediction(stage, choice) { predictions[stage] = choice; },
    getPrediction: (stage) => predictions[stage],
    markChecked(stage) { checked[stage] = true; },
    toggleChecked(stage) { checked[stage] = !checked[stage]; return checked[stage]; },
    isChecked: (stage) => checked[stage],
    resetAll() {
      for (let i = 0; i < stages.length; i++) {
        hintsOpened[i].clear();
        predictions[i] = null;
        checked[i] = false;
      }
    },
  };
}

/* In-memory notebook. Nothing is persisted; reload clears it unless exported. */
export function createNotebook(meta) {
  const entries = [];
  let notes = "";
  return {
    add(entry) {
      entries.push(Object.assign({ recordedAtIndex: entries.length + 1 }, entry));
      return entries.length;
    },
    clear() { entries.length = 0; },
    setNotes(text) { notes = String(text || ""); },
    get notes() { return notes; },
    get entries() { return entries.slice(); },
    get size() { return entries.length; },
    toRecord() {
      return {
        format: "fractals-guided-discovery-notebook-1",
        investigationId: meta.investigationId,
        methodVersion: meta.methodVersion,
        findingId: meta.findingId,
        claimStatus: meta.claimStatus,
        evidenceClassification: meta.evidenceClassification,
        storage: "in-memory only; nothing is uploaded or persisted by the page",
        notes,
        entries: entries.slice(),
      };
    },
  };
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function notebookToCsv(record) {
  const cols = ["recordedAtIndex", "stage", "stageName", "measurement", "value", "tolerance", "path", "details"];
  const lines = [cols.join(",")];
  for (const e of record.entries) lines.push(cols.map((c) => csvCell(e[c])).join(","));
  lines.push("");
  lines.push(["investigationId", record.investigationId].map(csvCell).join(","));
  lines.push(["methodVersion", record.methodVersion].map(csvCell).join(","));
  lines.push(["findingId", record.findingId].map(csvCell).join(","));
  lines.push(["claimStatus", record.claimStatus].map(csvCell).join(","));
  lines.push(["notes", record.notes].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}

export function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
