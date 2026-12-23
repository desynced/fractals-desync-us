/* Shared 1-to-1 Recipe JSON format for fractals.desync.us viewer and CLI.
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
]);

export function entryForSlug(slug) {
  for (let i = 0; i < ENTRY_SLUGS.length; i++) {
    if (ENTRY_SLUGS[i].slug === slug) return ENTRY_SLUGS[i].entry;
  }
  return null;
}

export function slugForEntry(entryOrSlug) {
  const raw = String(entryOrSlug || "").trim();
  if (!raw) return null;
  const pad = raw.length === 1 ? "0" + raw : raw;
  for (let i = 0; i < ENTRY_SLUGS.length; i++) {
    if (ENTRY_SLUGS[i].entry === pad || ENTRY_SLUGS[i].slug === raw) return ENTRY_SLUGS[i].slug;
  }
  return null;
}

function cleanParamsObject(src) {
  const out = {};
  if (!src || typeof src !== "object" || Array.isArray(src)) return out;
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = src[k];
    if (typeof v === "number") {
      if (Number.isFinite(v)) out[k] = v;
    } else if (typeof v === "boolean" || typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

export function buildRecipeObject(opts) {
  const o = opts || {};
  const slug = slugForEntry(o.slug || o.entry) || String(o.slug || "");
  const entry = entryForSlug(slug) || (o.entry ? String(o.entry) : null);
  const state = cleanParamsObject(o.state || o.params || {});
  const seed = o.seed == null || !Number.isFinite(Number(o.seed)) ? 1 : (Number(o.seed) >>> 0);
  const assetVersion = o.assetVersion || "v45";
  return {
    schema: RECIPE_SCHEMA,
    recipeSchemaVersion: RECIPE_SCHEMA_VERSION,
    version: assetVersion,
    assetVersion: assetVersion,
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
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { ok: false, error: "Recipe must be a JSON object", recipe: null, warnings: [] };
  }
  const warnings = [];
  if (obj.schema && obj.schema !== RECIPE_SCHEMA) {
    return { ok: false, error: "Unsupported recipe schema: " + String(obj.schema), recipe: null, warnings: warnings };
  }
  const slug = slugForEntry(obj.slug || obj.entry);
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
  const rawParams = obj.params && typeof obj.params === "object" ? obj.params : obj.state;
  if (!rawParams || typeof rawParams !== "object" || Array.isArray(rawParams)) {
    return { ok: false, error: "Recipe is missing params/state object", recipe: null, warnings: warnings };
  }
  const params = cleanParamsObject(rawParams);
  if (!Object.keys(params).length) {
    warnings.push("Recipe contains no parameter overrides; defaults will apply");
  }
  const recipe = buildRecipeObject({
    slug: slug,
    entry: entryForSlug(slug),
    params: params,
    state: params,
    seed: obj.seed == null ? 1 : obj.seed,
    hash: obj.hash || "",
    timestamp: obj.timestamp || new Date().toISOString(),
    assetVersion: obj.assetVersion || obj.version || "v45",
  });
  return { ok: true, error: null, recipe: recipe, warnings: warnings };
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
  return out;
}
