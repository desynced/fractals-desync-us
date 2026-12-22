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
check(listJson.status === 0 && Array.isArray(catalog) && catalog.length === 14, "list --json returns 14 entries");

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

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("all cli checks passed");
