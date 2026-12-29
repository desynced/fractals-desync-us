/* Node tests for the graphics-free fractals CLI.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "cli", "fractals-cli.mjs");

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function run(args) {
  return spawnSync(process.execPath, [cli].concat(args), { encoding: "utf8" });
}

const help = run(["--help"]);
check(help.status === 0 && help.stdout.indexOf("fractals-cli") >= 0, "help exits 0");

const list = run(["list"]);
check(list.status === 0 && list.stdout.indexOf("01") >= 0 && list.stdout.indexOf("14") >= 0, "list prints entries 01 and 14");
check(list.stdout.indexOf("twin-spiral-kleinian-column") >= 0, "list prints slug");

const listJson = run(["list", "--json"]);
let catalog = null;
try { catalog = JSON.parse(listJson.stdout); } catch (_) { catalog = null; }
check(listJson.status === 0 && Array.isArray(catalog) && catalog.length === 18, "list --json returns 18 entries");

const run01 = run(["run", "01", "--format", "json", "--seed", "3"]);
let row01 = null;
try { row01 = JSON.parse(run01.stdout); } catch (_) { row01 = null; }
check(run01.status === 0 && row01 && row01.entry === "01" && Number.isFinite(row01.escape), "run 01 json");

const run11csv = run(["run", "11", "--param", "t=6", "--seed", "3", "--format", "csv"]);
check(run11csv.status === 0 && run11csv.stdout.indexOf("syndromeWeight") >= 0, "run 11 csv header");
check(run11csv.stdout.trim().split("\n").length === 2, "run 11 csv has one data row");

const run14 = run(["run", "multivariate-quadric-trapdoor", "--param", "twist=0", "--format", "json"]);
let row14 = null;
try { row14 = JSON.parse(run14.stdout); } catch (_) { row14 = null; }
check(run14.status === 0 && row14 && row14.slug === "multivariate-quadric-trapdoor", "run slug json");

const sweep = run(["sweep", "07", "--param", "skew", "--from", "0", "--to", "1.2", "--steps", "3", "--format", "csv"]);
check(sweep.status === 0 && sweep.stdout.trim().split("\n").length === 4, "sweep 07 csv has header plus 3 rows");

const sweepJson = run(["sweep", "12", "--param", "B", "--values", "2,4", "--format", "json"]);
let sweepRows = null;
try { sweepRows = JSON.parse(sweepJson.stdout); } catch (_) { sweepRows = null; }
check(sweepJson.status === 0 && Array.isArray(sweepRows) && sweepRows.length === 2, "sweep 12 json");

const verify = run(["verify"]);
check(verify.status === 0 && verify.stdout.indexOf("PASS") >= 0, "verify all exits 0");

const piped = spawnSync("bash", ["-lc", "node " + JSON.stringify(cli) + " list | head -n 5"], { encoding: "utf8" });
check(piped.status === 0, "list | head exits 0");
check(String(piped.stderr || "").indexOf("EPIPE") < 0, "list | head has no EPIPE stack");
check(String(piped.stdout || "").indexOf("ENTRY") >= 0, "list | head prints header");

const verifyOne = run(["verify", "11", "--json"]);
let ver = null;
try { ver = JSON.parse(verifyOne.stdout); } catch (_) { ver = null; }
check(verifyOne.status === 0 && ver && ver.ok === true, "verify 11 json");

const verifyQuick = run(["verify", "--profile", "quick", "--json", "--seed", "1"]);
let quick = null;
try { quick = JSON.parse(verifyQuick.stdout); } catch (_) { quick = null; }
check(verifyQuick.status === 0 && quick && quick.ok === true, "verify --profile quick --json");
check(quick && quick.profile === "quick" && quick.seed === 1, "quick json profile and seed");
check(quick && typeof quick.durationMs === "number" && quick.passed === quick.total, "quick json passed/total/durationMs");
check(quick && (quick.commit === null || typeof quick.commit === "string"), "quick json commit field");
check(quick && Array.isArray(quick.results) && quick.results[0] && "residual" in quick.results[0] && "tolerance" in quick.results[0] && "margin" in quick.results[0] && "durationMs" in quick.results[0], "quick json per-invariant residual fields");
check(quick && quick.propertySweep && quick.propertySweep.ok === true && quick.propertySweep.total > 0, "quick json property sweep summary");
if (quick && quick.results) {
  for (let i = 0; i < quick.results.length; i++) {
    const m = quick.results[i].margin;
    check(m === null || Number.isFinite(m), "margin JSON-safe for " + quick.results[i].id);
  }
}

const verifyGeom = run(["verify", "01"]);
check(verifyGeom.status === 0 && verifyGeom.stdout.indexOf("PASS") >= 0, "verify geometry entry without invariant still exits 0");

const bad = run(["run", "99"]);
check(bad.status !== 0, "unknown entry exits non-zero");

// Gate B Finding 09: explicit entry + --recipe canonical ID conflict & alias checks
{
  const { mkdtempSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const tmp = mkdtempSync(join(tmpdir(), "fractals-cli-conflict-"));
  try {
    const rec09 = run(["recipe", "09", "--seed", "7"]);
    check(rec09.status === 0, "recipe 09 exits 0");
    const recPath = join(tmp, "rec09.json");
    writeFileSync(recPath, rec09.stdout, "utf8");

    // Matching alias: numeric "09" vs slug "supersingular-isogeny-expander" in recipe
    const aliasMatch = run(["run", "09", "--recipe", recPath, "--format", "json"]);
    check(aliasMatch.status === 0, "run 09 --recipe rec09.json succeeds on matching alias");

    // Matching slug explicitly
    const slugMatch = run(["run", "supersingular-isogeny-expander", "--recipe", recPath, "--format", "json"]);
    check(slugMatch.status === 0, "run slug --recipe rec09.json succeeds on matching slug");

    // Conflicting explicit entry vs recipe entry must fail non-zero and name BOTH entries
    const conflict = run(["run", "11", "--recipe", recPath, "--format", "json"]);
    check(conflict.status !== 0, "run 11 --recipe rec09.json exits non-zero on conflict");
    const errText = String(conflict.stderr || "");
    check(errText.includes("11") && errText.includes("09"), "conflict error names both entry numbers");
    check(
      errText.includes("hqc-syndrome-decoding") && errText.includes("supersingular-isogeny-expander"),
      "conflict error names both canonical slugs"
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}


function verifyReceipt(path) {
  return run(["verify-receipt", path]);
}

// v2.3.0: verify-receipt re-runs a Custom Recipe Runner receipt.
{
  const { mkdtempSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const tmp = mkdtempSync(join(tmpdir(), "fractals-cli-receipt-"));
  try {
    const receiptRun = core.runCustomRecipe({ kernel: "entry-11", params: { errorWeight: 2 } });
    check(receiptRun.ok, "custom recipe entry-11 runs for receipt test");
    const good = join(tmp, "good-receipt.json");
    writeFileSync(good, JSON.stringify(Object.assign({}, receiptRun.receipt, { recipe: receiptRun.recipe }), null, 2) + "\n");
    const okRun = verifyReceipt(good);
    check(okRun.status === 0, "verify-receipt exits 0 on a matching receipt");
    check(okRun.stdout.includes("PASS verify-receipt"), "verify-receipt prints PASS on match");
    const alias = run(["--verify-receipt", good]);
    check(alias.status === 0 && alias.stdout.includes("PASS verify-receipt"), "--verify-receipt alias exits 0 on match");

    const wrapped = join(tmp, "wrapped.json");
    writeFileSync(wrapped, JSON.stringify({ receipt: receiptRun.receipt, result: receiptRun.result }));
    check(verifyReceipt(wrapped).status === 0, "verify-receipt accepts { receipt, result } wrapper");

    const tampered = Object.assign({}, receiptRun.receipt, { recipe: receiptRun.recipe });
    tampered.resultHash = (tampered.resultHash[0] === "0" ? "1" : "0") + tampered.resultHash.slice(1);
    const bad = join(tmp, "tampered-receipt.json");
    writeFileSync(bad, JSON.stringify(tampered));
    const badRun = verifyReceipt(bad);
    check(badRun.status !== 0, "verify-receipt exits non-zero on a tampered resultHash");
    check(badRun.stdout.includes("FAIL verify-receipt") && badRun.stdout.includes("resultHash  MISMATCH"), "tampered receipt reports resultHash MISMATCH");

    const tamperedRecipe = Object.assign({}, receiptRun.receipt, { recipe: { kernel: "entry-11", params: { errorWeight: 3 } } });
    const bad2 = join(tmp, "tampered-recipe.json");
    writeFileSync(bad2, JSON.stringify(tamperedRecipe));
    check(verifyReceipt(bad2).status !== 0, "verify-receipt exits non-zero when the embedded recipe was changed");

    const noRecipe = join(tmp, "no-recipe.json");
    writeFileSync(noRecipe, JSON.stringify(receiptRun.receipt));
    const nr = verifyReceipt(noRecipe);
    check(nr.status !== 0 && nr.stdout.includes("invalid schema"), "receipt without its recipe is rejected as invalid schema");

    const notJson = join(tmp, "bad.json");
    writeFileSync(notJson, "{not json");
    const nj = verifyReceipt(notJson);
    check(nj.status !== 0 && nj.stdout.includes("invalid schema"), "non-JSON receipt is rejected as invalid schema");

    const arr = join(tmp, "arr.json");
    writeFileSync(arr, "[1,2]");
    check(verifyReceipt(arr).status !== 0, "array receipt is rejected");

    const badRecipe = join(tmp, "badrecipe.json");
    writeFileSync(badRecipe, JSON.stringify(Object.assign({}, receiptRun.receipt, { recipe: { kernel: "entry-99" } })));
    const br = verifyReceipt(badRecipe);
    check(br.status !== 0 && br.stdout.includes("invalid schema"), "unknown kernel in embedded recipe is invalid schema");

    check(verifyReceipt(join(tmp, "missing.json")).status !== 0, "missing receipt file exits non-zero");
    check(run(["verify-receipt"]).status !== 0, "verify-receipt without a path exits non-zero");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}


// Regression: dynamic column widths keep >= 2-space separation even for longest invariant ID
{
  const res = run(["list"]);
  check(res.status === 0, "list exits 0 for column spacing check");
  const lines = res.stdout.trim().split(/\r?\n/);
  const row18 = lines.find((l) => l.startsWith("18"));
  check(Boolean(row18 && row18.includes("18-tropical-padic-ultrametric  tropical-padic-tree")), "list separates 18-tropical-padic-ultrametric from tropical-padic-tree");
  check(lines.slice(1).every((l) => l.trim().split(/\s{2,}/).length === 5), "all 18 list rows keep >= 2-space column gaps");
}


// Entry 12: fraudIdx outside N is rejected like an out-of-range fraudList leaf
// when the single-leaf fraud is on, instead of wrapping modulo N.
{
  const { mkdtempSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const tmp = mkdtempSync(join(tmpdir(), "fractals-cli-limits-"));
  for (const n of [64, 128]) {
    const bad = run(["run", "12", "--param", "N=" + n, "--param", "fraudOn=true", "--param", "fraudIdx=" + n]);
    check(bad.status === 2 && bad.stderr.includes("fraudIdx " + n + " is outside N=" + n), "run 12 fraudIdx=" + n + " with fraud on is rejected for N=" + n);
  }
  const ok = run(["run", "12", "--param", "N=64", "--param", "fraudOn=true", "--param", "fraudIdx=63"]);
  let okRow = null;
  try { okRow = JSON.parse(ok.stdout); } catch (_) {}
  check(ok.status === 0 && okRow && okRow.fraudLeaves === "63", "run 12 fraudIdx=63 stays valid for N=64");
  const off = run(["run", "12", "--param", "N=64", "--param", "fraudOn=false", "--param", "fraudIdx=100"]);
  check(off.status === 0, "run 12 fraudIdx=100 with fraud off is unused and accepted");
  const listed = run(["run", "12", "--param", "N=64", "--param", "fraudOn=true", "--param", "fraudIdx=100", "--param", "fraudList=5"]);
  check(listed.status === 0 && JSON.parse(listed.stdout).fraudLeaves === "5", "run 12 fraudList wins over an unused fraudIdx");
  const badRecipe = run(["recipe", "12", "--param", "nIdx=0", "--param", "fraudOn=true", "--param", "fraudIdx=100"]);
  check(badRecipe.status === 2, "recipe 12 refuses fraudIdx=100 for N=64");
  for (const params of [{ nIdx: 0, fraudOn: true, fraudIdx: 100 }, { N: 64, fraudOn: true, fraudIdx: 200 }]) {
    const p = join(tmp, "fraud.json");
    writeFileSync(p, JSON.stringify({ schema: "fractals.desync.us/recipe/v1", recipeSchemaVersion: 1, entry: "12", slug: "fri-polynomial-folding", seed: 7, params }));
    const rr = run(["run", "--recipe", p]);
    check(rr.status === 2 && rr.stderr.includes("outside N=64"), "run --recipe rejects " + JSON.stringify(params));
  }
  const good = join(tmp, "good.json");
  writeFileSync(good, run(["recipe", "12", "--param", "nIdx=0", "--param", "fraudOn=true", "--param", "fraudIdx=36"]).stdout);
  check(run(["run", "--recipe", good]).status === 0, "run --recipe replays a valid Entry 12 fraud recipe");

  // sweep --values shares the 10,000 limit of --steps, checked before any run.
  const vals = (n) => Array.from({ length: n }, () => "0").join(",");
  const big = run(["sweep", "01", "--param", "cx", "--values", vals(10001), "--format", "csv"]);
  check(big.status === 2 && big.stderr.includes("--values must list at most 10000") && big.stdout === "", "sweep --values with 10001 values is rejected before running");
  const edge = spawnSync(process.execPath, [cli, "sweep", "01", "--param", "cx", "--values", vals(10000), "--format", "csv"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  check(edge.status === 0 && edge.stdout.trim().split("\n").length === 10001, "sweep --values with 10000 values still runs");
  const steps = run(["sweep", "01", "--param", "cx", "--from", "0", "--to", "1", "--steps", "10001"]);
  check(steps.status === 2, "sweep --steps 10001 is rejected");

  // Recipe files are size-checked before they are read or parsed.
  const base = run(["recipe", "01"]).stdout;
  const pad = (n) => base + " ".repeat(Math.max(0, n - Buffer.byteLength(base)));
  const small = join(tmp, "small.json");
  writeFileSync(small, pad(16384));
  check(run(["run", "--recipe", small]).status === 0, "run --recipe accepts a valid recipe padded to 16384 bytes");
  const large = join(tmp, "large.json");
  writeFileSync(large, pad(16385));
  const lr = run(["run", "--recipe", large]);
  check(lr.status === 2 && lr.stderr.includes("exceeds size cap (16384 bytes)"), "run --recipe rejects a recipe file above 16384 bytes");
  const huge = join(tmp, "huge.json");
  writeFileSync(huge, pad(2 * 1024 * 1024));
  const hr = run(["run", "--recipe", huge]);
  check(hr.status === 2 && hr.stderr.includes("exceeds size cap"), "run --recipe rejects a 2 MB recipe file");
  const badJson = join(tmp, "bad.json");
  writeFileSync(badJson, "{".padEnd(20000, " "));
  const bj = run(["run", "--recipe", badJson]);
  check(bj.status === 2 && bj.stderr.includes("exceeds size cap"), "oversized recipe is rejected for size before JSON parsing");
  rmSync(tmp, { recursive: true, force: true });
}

// Recipe size limits count UTF-8 bytes, not UTF-16 code units. Each payload is
// a valid recipe whose string field holds 2-byte, 3-byte or 4-byte characters,
// padded with spaces to exactly 16384 or 16385 bytes.
{
  const { mkdtempSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const core = await import("../site/fractals/research/custom-runner-core.js");
  const tmp = mkdtempSync(join(tmpdir(), "fractals-cli-utf8-"));
  const units = { "ASCII": " ", "2-byte": "\u00e9", "3-byte": "\u20ac", "4-byte": "\ud83d\ude00" };
  const bytesOf = (t) => Buffer.byteLength(t, "utf8");
  const fill = (obj, field, unit, target) => {
    const o = JSON.parse(JSON.stringify(obj));
    o[field] = "";
    const base = JSON.stringify(o);
    const n = unit === " " ? 0 : 8;
    o[field] = unit.repeat(n);
    const text = JSON.stringify(o);
    const out = text + " ".repeat(target - bytesOf(text));
    if (bytesOf(out) !== target) throw new Error("pad failed");
    return out;
  };
  const viewerBase = JSON.parse(run(["recipe", "01"]).stdout);
  const customBase = { kernel: "entry-01", params: {}, label: "" };
  let i = 0;
  for (const [name, unit] of Object.entries(units)) {
    for (const target of [16384, 16385]) {
      const want = target === 16384;
      const vText = fill(viewerBase, "hash", unit, target);
      const cText = fill(customBase, "label", unit, target);
      const vPath = join(tmp, "v" + (i) + ".json");
      const cPath = join(tmp, "c" + (i++) + ".json");
      writeFileSync(vPath, vText);
      writeFileSync(cPath, cText);
      const vr = run(["run", "--recipe", vPath]);
      check(want ? vr.status === 0 : vr.status === 2 && vr.stderr.includes("exceeds size cap (16384 bytes)"),
        "run --recipe " + name + " recipe of " + target + " bytes is " + (want ? "accepted" : "rejected"));
      const cr = run(["run-custom", cPath]);
      check(want ? cr.status === 0 : cr.status === 2 && cr.stderr.includes("exceeds size cap (16384 bytes)"),
        "run-custom " + name + " recipe of " + target + " bytes is " + (want ? "accepted" : "rejected"));
      const cv = core.validateCustomRecipe(cText);
      check(want ? cv.ok : !cv.ok && cv.errors.join("; ").includes("exceeds " + core.MAX_RECIPE_BYTES + " bytes"),
        "custom runner import " + name + " recipe text of " + target + " bytes is " + (want ? "accepted" : "rejected"));
    }
  }
  check(core.utf8ByteLength("\u20ac".repeat(9000)) === 27000 && core.utf8ByteLength("\ud83d\ude00") === 4 && core.utf8ByteLength("\u00e9") === 2,
    "utf8ByteLength counts UTF-8 bytes");
  const obj = Object.assign({}, customBase, { label: "\u20ac".repeat(6000) });
  check(JSON.stringify(obj).length < 16384 && bytesOf(JSON.stringify(obj)) > 16384, "object recipe is under 16384 code units but over 16384 bytes");
  const ov = core.validateCustomRecipe(obj);
  check(!ov.ok && ov.errors.join("; ").includes("exceeds 16384 bytes"), "custom runner object recipe over 16384 bytes is rejected");
  rmSync(tmp, { recursive: true, force: true });
}

console.log("all cli checks passed");

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
