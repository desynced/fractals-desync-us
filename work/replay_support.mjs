/* Shared helpers for the replay suites: viewer modules and their resolved
 * field declarations. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
export const load = (p) => import(pathToFileURL(path.join(ROOT, p)).href);

export function viewerPath(slug) {
  const dir = path.join(ROOT, "site/fractals", slug);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith(".js"))
    .map((f) => "site/fractals/" + slug + "/" + f)
    .filter((f) => read(f).includes("createHashState({"));
  if (hits.length !== 1) throw new Error("expected one viewer module for " + slug);
  return hits[0];
}

// Evaluate a bound expression such as PALETTES.length - 1 against the viewer.
function symbols(slug, src, mod, imported) {
  const env = Object.assign({}, imported, mod);
  for (const m of src.matchAll(/\b([A-Z][A-Z0-9_]+)\s*=\s*(-?[0-9.]+|Math\.PI\s*\*\s*2)\s*[,;]/g)) {
    if (!(m[1] in env)) env[m[1]] = m[2].startsWith("Math") ? Math.PI * 2 : Number(m[2]);
  }
  for (const m of src.matchAll(/^( *)const (PALETTES|PALETTE_META)\s*=\s*\[([\s\S]*?)\n\1?\];/gm)) {
    if (m[2] in env) continue;
    env[m[2]] = { length: (m[3].match(/["']?name["']?\s*:/g) || []).length };
  }
  return env;
}

export async function viewerContract(slug) {
  const file = viewerPath(slug);
  const src = read(file);
  const mod = await load(file);
  const imported = {};
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*"([^"]+)"/g)) {
    const dep = await import(new URL(m[2].split("?")[0], pathToFileURL(path.join(ROOT, file))).href);
    for (const part of m[1].split(",")) {
      const [a, b] = part.trim().split(/\s+as\s+/);
      if (a) imported[b || a] = dep[a];
    }
  }
  const env = symbols(slug, src, mod, imported);
  const evalBound = (expr) => {
    const t = expr.trim();
    let m;
    if ((m = t.match(/^-?[0-9.eExa-f]+$/))) return Number(t);
    if ((m = t.match(/^([A-Z_0-9]+)\.length\s*-\s*1$/)) && env[m[1]]) return env[m[1]].length - 1;
    if ((m = t.match(/^(-?)([A-Z_0-9]+)$/)) && typeof env[m[2]] === "number") return (m[1] ? -1 : 1) * env[m[2]];
    throw new Error(slug + ": cannot resolve bound " + t);
  };
  const fields = [];
  for (const m of src.matchAll(/\{\s*key:\s*"([^"]+)",\s*hash:\s*"([^"]+)"([^\n]*)/g)) {
    const rest = m[3];
    const type = (rest.match(/type:\s*"([^"]+)"/) || [])[1] || "float";
    const b = rest.match(/min:\s*([^,]+),\s*max:\s*([^,}]+)/);
    const field = { key: m[1], hash: m[2], type, integer: type === "int", min: b ? evalBound(b[1]) : null, max: b ? evalBound(b[2]) : null };
    const digits = rest.match(/digits:\s*(\d+)/);
    if (digits) field.digits = Number(digits[1]);
    const fb = rest.match(/fallback: \(s\) => \(([A-Z_0-9]+)\[s\.([a-z]+)\] \|\| \1\[0\]\)\.([A-Za-z]+)/);
    if (fb) field.fallback = (s) => (env[fb[1]][s[fb[2]]] || env[fb[1]][0])[fb[3]];
    else if (rest.includes("fallback:")) throw new Error(slug + ": cannot resolve fallback for " + m[1]);
    fields.push(field);
  }
  const presets = mod.VIEW_PRESETS || mod.PRESETS || mod.ATTRACTOR_PRESETS || mod.CAMERA_PRESETS;
  return { slug, file, src, mod, fields, defaults: mod.DEFAULTS, presets };
}
