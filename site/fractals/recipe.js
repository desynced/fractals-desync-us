/* Shared 1-to-1 Recipe JSON format for fractals.desync.us viewer and CLI.
 * Strict validation (P3): schema version, conflicting entry/slug, conflicting
 * params/state, unknown keys, NaN/Infinity, integer-only controls, out-of-range
 * values, and explicit Restore Experiment vs Apply Parameter Patch modes.
 * Zero DOM, zero storage, pure ES module (Node + browser).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const RECIPE_SCHEMA = "fractals.desync.us/recipe/v1";
export const RECIPE_SCHEMA_VERSION = 1;

export const ENTRY_SLUGS = Object.freeze([
  { entry: "01", slug: "twin-spiral-kleinian-column" },
  { entry: "02", slug: "henon-atanh-bifolium-totem" },
  { entry: "03", slug: "mandelbox-cathedral" },
  { entry: "04", slug: "quaternion-julia-4d" },
  { entry: "05", slug: "apollonian-crystal-tunnel" },
  { entry: "06", slug: "hyperbolic-modular-honeycomb" },
  { entry: "07", slug: "lwe-lattice-horizon" },
  { entry: "08", slug: "delay-differential-silk-attractor" },
  { entry: "09", slug: "supersingular-isogeny-expander" },
  { entry: "10", slug: "fricke-vogt-quasicrystal-cavity" },
  { entry: "11", slug: "hqc-syndrome-decoding" },
  { entry: "12", slug: "fri-polynomial-folding" },
  { entry: "13", slug: "genus2-richelot-humbert" },
  { entry: "14", slug: "multivariate-quadric-trapdoor" },
  { entry: "15", slug: "slh-dsa-hypertree" },
  { entry: "16", slug: "falcon-fndsa-lattice" },
  { entry: "17", slug: "fhe-noise-budget-cliff" },
  { entry: "18", slug: "tropical-padic-tree" },
]);

export function entryForSlug(slug) {
  for (let i = 0; i < ENTRY_SLUGS.length; i++) {
    if (ENTRY_SLUGS[i].slug === slug) return ENTRY_SLUGS[i].entry;
  }
  return null;
}

export function slugForEntry(entryOrSlug) {
  const raw = String(entryOrSlug == null ? "" : entryOrSlug).trim();
  if (!raw) return null;
  const pad = raw.length === 1 ? "0" + raw : raw;
  for (let i = 0; i < ENTRY_SLUGS.length; i++) {
    if (ENTRY_SLUGS[i].entry === pad || ENTRY_SLUGS[i].slug === raw) return ENTRY_SLUGS[i].slug;
  }
  return null;
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

const TROPICAL_PRIMES = [2, 3, 5];

// Viewer field types for every registered entry, so headless CLI replay can
// validate full browser exports with the same contract as the viewer.
// work/test_state_replay.mjs checks this table against each viewer module.
const VIEWER_FIELD_TYPES = {
  "twin-spiral-kleinian-column": { int: "view maxIter ss", float: "zoom panX panY animSpeed breath cjRe cjIm stipStrength gamma cycleSpeed phase", bool: "symmetry stip cycle anim", color: "c0 c1 c2 c3" },
  "henon-atanh-bifolium-totem": { int: "view sym pal ss viz", float: "zoom panX panY morph warp gain trap palShift speed", bool: "cuts anim" },
  "mandelbox-cathedral": { int: "view pal qual mat", float: "zoom yawOff pitchOff scale twist minR glow speed", bool: "anim" },
  "quaternion-julia-4d": { int: "view pal qual", float: "zoom yawOff pitchOff phase wslice twist glass rotXW rotYW rotZW absorb speed", bool: "anim" },
  "apollonian-crystal-tunnel": { int: "mode view pal qual", float: "zoom yawOff pitchOff zFree invScale twist bloom dispersion aperture focusDist speed", invbool: "anim" },
  "hyperbolic-modular-honeycomb": { int: "view group pal qual mat", float: "zoom yawOff pitchOff thick cusp twist metric glow speed", bool: "anim" },
  "lwe-lattice-horizon": { int: "mode preset pal qual", float: "dualMix zoom yawOff pitchOff zFree sigma skew modQ bloom speed", bool: "babai spectral anim" },
  "delay-differential-silk-attractor": { int: "view pal qual", float: "zoom yawOff pitchOff tau gain damp density splat exposure speed", bool: "anim" },
  "supersingular-isogeny-expander": { int: "prime cam pal qual", float: "zoom yawOff pitchOff stepRate lazy curve glow", bool: "spine autoImpulse anim" },
  "fricke-vogt-quasicrystal-cavity": { int: "view depth pal qual", float: "zoom yawOff pitchOff invC clipR phase glass speed", bool: "singul breath anim" },
  "hqc-syndrome-decoding": { int: "view nIdx errT decoder seed cam pal qual", float: "alpha stepRate zoom yawOff pitchOff", bool: "chords ball anim" },
  "fri-polynomial-folding": { int: "view nIdx bIdx foldFocus seed querySeed cam pal qual fraudIdx", float: "alphaPhase fraudAmp zoom yawOff pitchOff", bool: "butterflies queriesOn anim fraudOn highDegree", str: "fraudList" },
  "genus2-richelot-humbert": { int: "view prime cam pal qual", float: "zoom yawOff pitchOff stepRate lazy glow opacity", bool: "wall splitHi anim" },
  "multivariate-quadric-trapdoor": { int: "view pal qual", float: "zoom yawOff pitchOff twist vinegar vAnchor whip glass speed", bool: "reveal q3 anim" },
  "slh-dsa-hypertree": { int: "view depth pal qual", float: "forsReuse avalanche spread zoom yawOff pitchOff speed", bool: "anim" },
  "falcon-fndsa-lattice": { int: "view pal qual", float: "skew sigma ortho rings zoom yawOff pitchOff speed", bool: "anim" },
  "fhe-noise-budget-cliff": { int: "view pal qual", float: "depth baseNoise bootstrap modRing zoom yawOff pitchOff speed", bool: "anim" },
  "tropical-padic-tree": { int: "view primeIdx depth pal qual", float: "bend blend zoom yawOff pitchOff speed", bool: "anim" },
};

export function viewerFieldTypes(slug) {
  const spec = VIEWER_FIELD_TYPES[slug];
  if (!spec) return null;
  const out = {};
  for (const type of Object.keys(spec)) {
    for (const key of spec[type].split(" ")) out[key] = { type: type, integer: type === "int" };
  }
  return out;
}

// CLI kernel names that correspond to a differently named viewer field.
export const CLI_VIEWER_ALIASES = Object.freeze({
  "twin-spiral-kleinian-column": [
    { cli: "cx", viewer: "cjRe" },
    { cli: "cy", viewer: "cjIm" },
  ],
  "supersingular-isogeny-expander": [{ cli: "primeIndex", viewer: "prime" }],
  "fricke-vogt-quasicrystal-cavity": [{ cli: "C", viewer: "invC" }],
  "hqc-syndrome-decoding": [
    { cli: "t", viewer: "errT" },
    { cli: "n", viewer: "nIdx", table: [67, 101, 139, 199] },
  ],
  "fri-polynomial-folding": [
    { cli: "N", viewer: "nIdx", table: [64, 128, 256] },
    { cli: "B", viewer: "bIdx", table: [2, 4, 8] },
  ],
  "genus2-richelot-humbert": [{ cli: "primeIndex", viewer: "prime" }],
});

// Kernel computation budgets with no viewer control. Accepted by the CLI only.
export const CLI_ONLY_PARAMS = Object.freeze({
  "henon-atanh-bifolium-totem": ["maxIter"],
  "mandelbox-cathedral": ["iters"],
  "quaternion-julia-4d": ["maxIter"],
  "apollonian-crystal-tunnel": ["iters"],
  "hyperbolic-modular-honeycomb": ["iters"],
  "delay-differential-silk-attractor": ["steps"],
});

// Entries whose viewer state carries the generator seed. For these entries the
// state field and the top-level recipe seed are one value. Defaults match the
// viewer DEFAULT_SEED constants (checked by work/test_result_replay.mjs).
export const VIEWER_SEED_DEFAULTS = Object.freeze({
  "hqc-syndrome-decoding": 3,
  "fri-polynomial-folding": 7,
});

// Entries whose camera moves with the animation clock. A paused view stores
// that clock in the link (clk) and at the top level of a recipe (clock).
export const MAX_VIEW_CLOCK = 1e7;
export const VIEW_CLOCK_SLUGS = Object.freeze([
  "mandelbox-cathedral",
  "quaternion-julia-4d",
  "apollonian-crystal-tunnel",
  "hyperbolic-modular-honeycomb",
  "lwe-lattice-horizon",
  "delay-differential-silk-attractor",
  "fricke-vogt-quasicrystal-cavity",
  "fri-polynomial-folding",
  "multivariate-quadric-trapdoor",
  "slh-dsa-hypertree",
  "falcon-fndsa-lattice",
  "fhe-noise-budget-cliff",
  "tropical-padic-tree",
]);
export function hasViewClock(slug) {
  return VIEW_CLOCK_SLUGS.indexOf(slug || "") >= 0;
}
export function isViewClock(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_VIEW_CLOCK;
}

// Entries whose CLI kernel is a standalone diagnostic probe rather than the
// viewer readout. CLI output marks these with resultScope "diagnostic".
export const DIAGNOSTIC_CLI_ENTRIES = Object.freeze(["01", "02", "03", "04", "05", "06", "08", "10"]);

export function hasViewerSeed(slug) {
  return Object.prototype.hasOwnProperty.call(VIEWER_SEED_DEFAULTS, slug || "");
}

// Earlier builds exported these boolean viewer fields as the numbers 0 and 1.
const LEGACY_NUMERIC_BOOLS = {
  "henon-atanh-bifolium-totem": ["cuts"],
  "lwe-lattice-horizon": ["babai", "spectral"],
};

function hasOwn(o, k) {
  return Object.prototype.hasOwnProperty.call(o, k);
}

function aliasToViewer(a, v) {
  if (!a.table) return v;
  const i = a.table.indexOf(v);
  return i < 0 ? undefined : i;
}

function aliasToCli(a, v) {
  if (!a.table) return v;
  return Number.isInteger(v) && v >= 0 && v < a.table.length ? a.table[v] : undefined;
}

function normalizeEntryAliases(src, slug, specs) {
  const out = Object.assign({}, src);
  if (slug === "tropical-padic-tree") {
    const hasPrime = Object.prototype.hasOwnProperty.call(out, "prime");
    const hasIdx = Object.prototype.hasOwnProperty.call(out, "primeIdx");
    if (hasPrime) {
      const pv = out.prime;
      if (typeof pv !== "number" || !Number.isInteger(pv) || TROPICAL_PRIMES.indexOf(pv) < 0) {
        return { ok: false, error: "Parameter prime must be an integer in {2, 3, 5} (got " + String(pv) + ")", params: null };
      }
    }
    if (hasIdx) {
      const iv = out.primeIdx;
      if (typeof iv !== "number" || !Number.isInteger(iv) || iv < 0 || iv >= TROPICAL_PRIMES.length) {
        return { ok: false, error: "Parameter primeIdx must be an integer in [0, 2] (got " + String(iv) + ")", params: null };
      }
    }
    if (hasPrime && hasIdx) {
      if (TROPICAL_PRIMES[out.primeIdx] !== out.prime) {
        return {
          ok: false,
          error: "Conflicting prime (" + out.prime + ") and primeIdx (" + out.primeIdx + " -> p=" + TROPICAL_PRIMES[out.primeIdx] + ") in recipe",
          params: null,
        };
      }
    }
    if (specs && Object.prototype.hasOwnProperty.call(specs, "primeIdx") && !Object.prototype.hasOwnProperty.call(specs, "prime")) {
      if (hasPrime) {
        out.primeIdx = TROPICAL_PRIMES.indexOf(out.prime);
        delete out.prime;
      }
    }
  }
  const aliases = CLI_VIEWER_ALIASES[slug] || [];
  for (let i = 0; i < aliases.length; i++) {
    const a = aliases[i];
    if (!hasOwn(out, a.cli)) continue;
    const cv = out[a.cli];
    if (typeof cv !== "number" || !Number.isFinite(cv)) {
      return { ok: false, error: "Parameter " + a.cli + " requires a finite number (got " + typeof cv + ": " + String(cv) + ")", params: null };
    }
    const mapped = aliasToViewer(a, cv);
    if (hasOwn(out, a.viewer) && mapped !== out[a.viewer]) {
      return { ok: false, error: "Conflicting " + a.cli + " (" + cv + ") and " + a.viewer + " (" + String(out[a.viewer]) + ") in recipe", params: null };
    }
    if (specs && hasOwn(specs, a.viewer) && !hasOwn(specs, a.cli)) {
      if (mapped === undefined) {
        return { ok: false, error: "Parameter " + a.cli + " (" + cv + ") has no viewer equivalent; supported values: " + a.table.join(", "), params: null };
      }
      out[a.viewer] = mapped;
      delete out[a.cli];
    }
  }
  if (specs) {
    const only = CLI_ONLY_PARAMS[slug] || [];
    for (let i = 0; i < only.length; i++) {
      if (hasOwn(out, only[i]) && !hasOwn(specs, only[i])) {
        return { ok: false, error: "Parameter " + only[i] + " is a CLI-only computation setting that the viewer cannot represent", params: null };
      }
    }
  }
  return { ok: true, error: null, params: out };
}

function validateAndCleanParams(src, opts) {
  const out = {};
  const specs = opts && opts.fieldSpecs ? opts.fieldSpecs : null;
  const allowedKeys = opts && opts.allowedKeys ? opts.allowedKeys : null;
  const slug = opts && opts.slug ? opts.slug : null;

  const aliased = normalizeEntryAliases(src, slug, specs);
  if (!aliased.ok) return aliased;
  const normSrc = aliased.params;

  const keys = Object.keys(normSrc);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = normSrc[k];

    if (specs && !Object.prototype.hasOwnProperty.call(specs, k)) {
      return { ok: false, error: "Unknown parameter key: " + k, params: null };
    }
    if (allowedKeys && allowedKeys.indexOf(k) < 0) {
      return { ok: false, error: "Unknown parameter key: " + k, params: null };
    }

    const spec = specs ? specs[k] : null;
    const specType = spec && spec.type ? spec.type : null;
    const isNumericSpec = !!spec && (specType === null || specType === "int" || specType === "float" || specType === "num" || specType === "enum");
    const isBoolSpec = specType === "bool" || specType === "invbool";
    const isColorSpec = specType === "color";
    const isStrSpec = specType === "str";

    if (isNumericSpec) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        return { ok: false, error: "Parameter " + k + " requires a finite number (got " + typeof v + ": " + String(v) + ")", params: null };
      }
      if (k === "yawOff" && spec.min != null && spec.max != null && (v < spec.min || v > spec.max)) {
        const tau = 2 * Math.PI;
        let w = v % tau;
        if (w > Math.PI) w -= tau;
        else if (w < -Math.PI) w += tau;
        out[k] = w;
        continue;
      }
      if (spec.integer && !Number.isInteger(v)) {
        return { ok: false, error: "Parameter " + k + " requires an integer value (got " + v + ")", params: null };
      }
      if (spec.min != null && Number.isFinite(spec.min) && v < spec.min - 1e-9) {
        return { ok: false, error: "Parameter " + k + " (" + v + ") is below minimum " + spec.min, params: null };
      }
      if (spec.max != null && Number.isFinite(spec.max) && v > spec.max + 1e-9) {
        return { ok: false, error: "Parameter " + k + " (" + v + ") exceeds maximum " + spec.max, params: null };
      }
      out[k] = v;
    } else if (isBoolSpec) {
      const legacy = LEGACY_NUMERIC_BOOLS[slug];
      if (legacy && legacy.indexOf(k) >= 0 && (v === 0 || v === 1)) {
        out[k] = v === 1;
        continue;
      }
      if (typeof v !== "boolean") {
        return { ok: false, error: "Parameter " + k + " requires a boolean (got " + typeof v + ": " + String(v) + ")", params: null };
      }
      out[k] = v;
    } else if (isColorSpec) {
      if (typeof v !== "string" || !/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
        return { ok: false, error: "Parameter " + k + " requires a 6-digit hex color (got " + String(v) + ")", params: null };
      }
      out[k] = v.trim();
    } else if (isStrSpec) {
      if (typeof v !== "string") {
        return { ok: false, error: "Parameter " + k + " requires a string (got " + typeof v + ")", params: null };
      }
      out[k] = v;
    } else if (typeof v === "number") {
      if (!Number.isFinite(v)) {
        return { ok: false, error: "Non-finite numeric value for parameter: " + k, params: null };
      }
      out[k] = v;
    } else if (typeof v === "boolean") {
      out[k] = v;
    } else if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed === "NaN" || trimmed === "Infinity" || trimmed === "-Infinity") {
        return { ok: false, error: "Non-finite numeric string for parameter: " + k, params: null };
      }
      out[k] = v;
    } else {
      return { ok: false, error: "Unsupported value type for parameter: " + k, params: null };
    }
  }
  return { ok: true, error: null, params: out };
}

export function buildRecipeObject(opts) {
  const o = opts || {};
  const slug = slugForEntry(o.slug || o.entry) || String(o.slug || "");
  const entry = entryForSlug(slug) || (o.entry ? String(o.entry) : null);
  const rawState = isPlainObject(o.state) ? o.state : (isPlainObject(o.params) ? o.params : {});
  const cleaned = validateAndCleanParams(rawState, {});
  const state = cleaned.ok ? cleaned.params : {};
  let seed = o.seed == null || !Number.isFinite(Number(o.seed)) ? (hasViewerSeed(slug) ? VIEWER_SEED_DEFAULTS[slug] : 1) : (Number(o.seed) >>> 0);
  if (hasViewerSeed(slug) && typeof state.seed === "number" && Number.isFinite(state.seed)) seed = state.seed >>> 0;
  const assetVersion = o.assetVersion || "v58";
  const commit = o.commit || null;
  const out = {
    schema: RECIPE_SCHEMA,
    recipeSchemaVersion: RECIPE_SCHEMA_VERSION,
    version: assetVersion,
    assetVersion: assetVersion,
    commit: commit,
    entry: entry,
    slug: slug,
    seed: seed,
    timestamp: o.timestamp || new Date().toISOString(),
    hash: o.hash == null ? "" : String(o.hash),
    params: Object.assign({}, state),
    state: Object.assign({}, state),
  };
  if (hasViewClock(slug) && isViewClock(o.clock) && o.clock > 0) out.clock = o.clock;
  return out;
}

export function parseRecipeJson(input, opts) {
  const o = opts || {};
  let obj = input;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return { ok: false, error: "Recipe JSON is empty", recipe: null, warnings: [] };
    try {
      obj = JSON.parse(trimmed);
    } catch (err) {
      return { ok: false, error: "Invalid JSON: " + (err && err.message ? err.message : String(err)), recipe: null, warnings: [] };
    }
  }
  if (!isPlainObject(obj)) {
    return { ok: false, error: "Recipe must be a JSON object", recipe: null, warnings: [] };
  }
  const warnings = [];

  if (obj.schema != null && obj.schema !== RECIPE_SCHEMA) {
    return { ok: false, error: "Unsupported recipe schema: " + String(obj.schema), recipe: null, warnings: warnings };
  }
  if (obj.recipeSchemaVersion !== undefined) {
    if (typeof obj.recipeSchemaVersion !== "number" || !Number.isInteger(obj.recipeSchemaVersion) || obj.recipeSchemaVersion !== RECIPE_SCHEMA_VERSION) {
      return {
        ok: false,
        error: "Unsupported recipeSchemaVersion: " + String(obj.recipeSchemaVersion) + " (expected " + RECIPE_SCHEMA_VERSION + ")",
        recipe: null,
        warnings: warnings,
      };
    }
  } else if (o.requireSchemaVersion !== false) {
    return {
      ok: false,
      error: "Missing recipeSchemaVersion (expected " + RECIPE_SCHEMA_VERSION + ")",
      recipe: null,
      warnings: warnings,
    };
  }

  // Reject conflicting entry vs slug
  const hasEntry = obj.entry != null && String(obj.entry).trim() !== "";
  const hasSlug = obj.slug != null && String(obj.slug).trim() !== "";
  const slugFromEntry = hasEntry ? slugForEntry(obj.entry) : null;
  const slugFromSlug = hasSlug ? slugForEntry(obj.slug) : null;
  if (hasEntry && !slugFromEntry) {
    return { ok: false, error: "Unknown entry in recipe: " + String(obj.entry), recipe: null, warnings: warnings };
  }
  if (hasSlug && !slugFromSlug) {
    return { ok: false, error: "Unknown slug in recipe: " + String(obj.slug), recipe: null, warnings: warnings };
  }
  if (slugFromEntry && slugFromSlug && slugFromEntry !== slugFromSlug) {
    return {
      ok: false,
      error: "Conflicting entry (" + obj.entry + " -> " + slugFromEntry + ") and slug (" + slugFromSlug + ")",
      recipe: null,
      warnings: warnings,
    };
  }
  const slug = slugFromSlug || slugFromEntry;
  if (!slug) {
    return { ok: false, error: "Unknown or missing entry/slug in recipe", recipe: null, warnings: warnings };
  }
  if (o.expectedSlug && slug !== o.expectedSlug) {
    return {
      ok: false,
      error: "Recipe is for " + slug + ", not active entry " + o.expectedSlug,
      recipe: null,
      warnings: warnings,
    };
  }

  const hasParams = obj.params !== undefined;
  const hasState = obj.state !== undefined;
  if (hasParams && !isPlainObject(obj.params)) {
    return { ok: false, error: "Recipe params must be a JSON object", recipe: null, warnings: warnings };
  }
  if (hasState && !isPlainObject(obj.state)) {
    return { ok: false, error: "Recipe state must be a JSON object", recipe: null, warnings: warnings };
  }
  if (!hasParams && !hasState) {
    return { ok: false, error: "Recipe is missing params/state object", recipe: null, warnings: warnings };
  }

  // Reject conflicting params vs state
  if (hasParams && hasState) {
    const allKeys = new Set(Object.keys(obj.params).concat(Object.keys(obj.state)));
    for (const k of allKeys) {
      const inP = Object.prototype.hasOwnProperty.call(obj.params, k);
      const inS = Object.prototype.hasOwnProperty.call(obj.state, k);
      if (inP && inS) {
        const vp = obj.params[k];
        const vs = obj.state[k];
        if (vp !== vs) {
          return {
            ok: false,
            error: "Conflicting params and state for key " + k + " (" + String(vp) + " vs " + String(vs) + ")",
            recipe: null,
            warnings: warnings,
          };
        }
      }
    }
  }

  const mergedRaw = Object.assign({}, hasState ? obj.state : {}, hasParams ? obj.params : {});
  const validated = validateAndCleanParams(mergedRaw, Object.assign({}, o, { slug: slug }));
  if (!validated.ok) {
    return { ok: false, error: validated.error, recipe: null, warnings: warnings };
  }
  const params = validated.params;
  if (!Object.keys(params).length) {
    warnings.push("Recipe contains no parameter overrides; defaults will apply");
  }

  if (obj.seed != null && (typeof obj.seed !== "number" || !Number.isFinite(obj.seed))) {
    return { ok: false, error: "Recipe seed must be a finite number", recipe: null, warnings: warnings };
  }

  if (obj.seed != null && !hasViewerSeed(slug) && (!Number.isInteger(obj.seed) || obj.seed < 0 || obj.seed > 0xffffffff)) {
    return { ok: false, error: "Recipe seed must be an integer in [0, 4294967295] (got " + obj.seed + ")", recipe: null, warnings: warnings };
  }
  let seed = obj.seed == null ? 1 : obj.seed;
  if (hasViewerSeed(slug)) {
    const top = obj.seed;
    if (hasOwn(params, "seed")) {
      const inner = params.seed;
      if (typeof inner !== "number" || !Number.isInteger(inner) || inner < 1 || inner > 0xffffffff) {
        return { ok: false, error: "Parameter seed must be an integer in [1, 4294967295] (got " + String(inner) + ")", recipe: null, warnings: warnings };
      }
      if (top != null && top !== inner) {
        // Older viewer exports always wrote 1 at the top level while the
        // viewer state held the seed that produced the result.
        const legacyExport = top === 1 && obj.schema === RECIPE_SCHEMA && hasParams && hasState &&
          hasOwn(obj.params, "seed") && hasOwn(obj.state, "seed");
        if (!legacyExport) {
          return { ok: false, error: "Conflicting seed (" + top + ") and state seed (" + inner + ") in recipe", recipe: null, warnings: warnings };
        }
        warnings.push("legacy export: using state seed " + inner + " instead of top-level seed 1");
      }
      seed = inner;
    } else if (top != null) {
      if (!Number.isInteger(top) || top < 1 || top > 0xffffffff) {
        return { ok: false, error: "Recipe seed must be an integer in [1, 4294967295] for " + slug + " (got " + top + ")", recipe: null, warnings: warnings };
      }
      seed = top;
    } else {
      seed = VIEWER_SEED_DEFAULTS[slug];
    }
  }

  if (obj.clock !== undefined) {
    if (!hasViewClock(slug)) return { ok: false, error: "Recipe clock is not used by " + slug, recipe: null, warnings: warnings };
    if (!isViewClock(obj.clock)) return { ok: false, error: "Recipe clock must be a number in [0, " + MAX_VIEW_CLOCK + "] (got " + String(obj.clock) + ")", recipe: null, warnings: warnings };
  }

  const recipe = buildRecipeObject({
    slug: slug,
    clock: obj.clock,
    entry: entryForSlug(slug),
    params: params,
    state: params,
    seed: seed,
    hash: obj.hash || "",
    timestamp: obj.timestamp || new Date().toISOString(),
    assetVersion: obj.assetVersion || obj.version || "v58",
    commit: obj.commit || null,
  });
  const result = { ok: true, error: null, recipe: recipe, warnings: warnings };
  // A recipe that only names the top-level seed still selects that seed.
  if (hasViewerSeed(slug) && !hasOwn(params, "seed") && obj.seed != null) result.viewerSeed = seed;
  return result;
}

// Explicit Restore Experiment (default: clean defaults + recipe overrides)
// vs Apply Parameter Patch (merges recipe overrides onto current state).
export function applyRecipeToState(defaults, currentState, recipeParams, mode = "restore") {
  const base = mode === "patch"
    ? Object.assign({}, defaults || {}, currentState || {})
    : Object.assign({}, defaults || {});
  return Object.assign(base, recipeParams || {});
}

// Cross-field constraints checked on the resulting state before it is applied.
export function checkRecipeCombination(slug, recipeParams, dest) {
  const p = recipeParams || {};
  if (slug === "fri-polynomial-folding" && hasOwn(p, "foldFocus") && dest) {
    const N = [64, 128, 256][dest.nIdx];
    const B = [2, 4, 8][dest.bIdx];
    if (N && B) {
      const R = Math.round(Math.log2(N / B));
      if (p.foldFocus > R) return "Parameter foldFocus (" + p.foldFocus + ") exceeds maximum " + R + " for N=" + N + ", B=" + B;
    }
  }
  // Entry 12: a single fraud leaf must lie inside the domain N. The viewer
  // keeps fraudIdx inside N, so an exported recipe always passes this check.
  if (slug === "fri-polynomial-folding" && dest && dest.fraudOn && !String(dest.fraudList || "")) {
    const N = [64, 128, 256][dest.nIdx];
    if (N && Number.isFinite(dest.fraudIdx) && dest.fraudIdx >= N) {
      return "Parameter fraudIdx (" + dest.fraudIdx + ") is outside N=" + N;
    }
  }
  const ssChoices = slug === "twin-spiral-kleinian-column" ? [1, 4] : slug === "henon-atanh-bifolium-totem" ? [0, 1, 4] : null;
  if (ssChoices && hasOwn(p, "ss") && ssChoices.indexOf(p.ss) < 0) {
    return "Parameter ss must be one of " + ssChoices.join(", ") + " (got " + String(p.ss) + ")";
  }
  return null;
}

export function recipeToCliParams(recipe) {
  const src = (recipe && (recipe.params || recipe.state)) || {};
  const out = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = src[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean" || typeof v === "string") out[k] = v;
  }
  const slug = recipe ? (slugForEntry(recipe.slug || recipe.entry) || recipe.slug) : null;
  // Map viewer field names to CLI kernel parameter aliases where they differ
  const aliases = (slug && CLI_VIEWER_ALIASES[slug]) || [];
  for (let i = 0; i < aliases.length; i++) {
    const a = aliases[i];
    if (out[a.viewer] != null && out[a.cli] == null) {
      const mapped = aliasToCli(a, out[a.viewer]);
      if (mapped !== undefined) out[a.cli] = mapped;
    }
  }
  const isEntry18 = !!(recipe && (recipe.slug === "tropical-padic-tree" || String(recipe.entry) === "18"));
  if (isEntry18 && out.prime == null && out.primeIdx != null) {
    const idx = Math.round(Number(out.primeIdx));
    const primes = [2, 3, 5];
    if (Number.isInteger(idx) && idx >= 0 && idx < primes.length) {
      out.prime = primes[idx];
    } else {
      out.prime = Number(out.primeIdx);
    }
  }
  return out;
}
