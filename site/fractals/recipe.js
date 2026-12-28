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
    const isNumericSpec = specType === "int" || specType === "float" || specType === "num" || specType === "enum";
    const isBoolSpec = specType === "bool" || specType === "invbool";
    const isColorSpec = specType === "color";
    const isStrSpec = specType === "str";

    if (isNumericSpec) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        return { ok: false, error: "Parameter " + k + " requires a finite number (got " + typeof v + ": " + String(v) + ")", params: null };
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
  const seed = o.seed == null || !Number.isFinite(Number(o.seed)) ? 1 : (Number(o.seed) >>> 0);
  const assetVersion = o.assetVersion || "v58";
  const commit = o.commit || null;
  return {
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

  const recipe = buildRecipeObject({
    slug: slug,
    entry: entryForSlug(slug),
    params: params,
    state: params,
    seed: obj.seed == null ? 1 : obj.seed,
    hash: obj.hash || "",
    timestamp: obj.timestamp || new Date().toISOString(),
    assetVersion: obj.assetVersion || obj.version || "v58",
    commit: obj.commit || null,
  });
  return { ok: true, error: null, recipe: recipe, warnings: warnings };
}

// Explicit Restore Experiment (default: clean defaults + recipe overrides)
// vs Apply Parameter Patch (merges recipe overrides onto current state).
export function applyRecipeToState(defaults, currentState, recipeParams, mode = "restore") {
  const base = mode === "patch"
    ? Object.assign({}, defaults || {}, currentState || {})
    : Object.assign({}, defaults || {});
  return Object.assign(base, recipeParams || {});
}

export function recipeToCliParams(recipe) {
  const src = (recipe && (recipe.params || recipe.state)) || {};
  const out = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = src[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v ? 1 : 0;
    else if (typeof v === "string") out[k] = v;
  }
  // Map viewer field names to CLI kernel parameter aliases where they differ
  if (out.invC != null && out.C == null) out.C = out.invC;
  if (out.errT != null && out.t == null) out.t = out.errT;
  if (out.prime != null && out.primeIndex == null) out.primeIndex = out.prime;
  if (out.cjRe != null && out.cx == null) out.cx = out.cjRe;
  if (out.cjIm != null && out.cy == null) out.cy = out.cjIm;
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
