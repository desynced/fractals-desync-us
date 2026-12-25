/* Fast Node unit check for deterministic lab CSV exports.
 * Entry 09 walk iterations, Entry 12 folding rounds, Entry 14 Oil readout.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  DEFAULT_SEED, DEFAULT_QUERY_SEED, DEFAULT_ALPHA_PHASE, DEFAULT_FRAUD_AMP,
  DEFAULT_FRAUD_INDEX, buildInstance, friCsv, friCsvRows, friModeName,
} from "../site/fractals/fri-polynomial-folding/fri.js";
import {
  PRIMES, buildGraph, isogenyWalkCsv, walkSeries,
} from "../site/fractals/supersingular-isogeny-expander/graph.js";
import {
  publicOilOilNorm, hiddenOilRestrictionNorm, uovCsv, telemetry,
} from "../site/fractals/multivariate-quadric-trapdoor/math.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function dataRows(csv) {
  return String(csv || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line.charAt(0) !== "#" && line.indexOf(",") >= 0);
}

function headerLine(csv) {
  const rows = dataRows(csv);
  return rows.length ? rows[0] : "";
}

function bodyRows(csv) {
  return dataRows(csv).slice(1);
}

/* ---- Entry 09: one row per walk iteration t = 0..k ---- */
{
  const p = PRIMES[1];
  const g = buildGraph(p);
  const steps = 40;
  const csv = isogenyWalkCsv({
    graph: g,
    p: p,
    lazy: 0.18,
    impulse: g.j1728,
    steps: steps,
  });
  check(csv.indexOf("automorphism-weighted stationary distribution pi") >= 0,
    "Entry 09 CSV notes automorphism-weighted pi");
  check(csv.indexOf("# version v1.8.0 / ?v=61") >= 0, "Entry 09 CSV stamps v1.4.0 / ?v=61");
  check(headerLine(csv) === "t,TV", "Entry 09 CSV header is t,TV");
  const rows = bodyRows(csv);
  check(rows.length === steps + 1, "Entry 09 CSV has t=0..k rows, got " + rows.length);
  let mono = true;
  let gaps = false;
  let dups = false;
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    const t = Number(rows[i].split(",")[0]);
    if (t !== i) mono = false;
    if (i > 0 && t !== Number(rows[i - 1].split(",")[0]) + 1) gaps = true;
    if (seen[t]) dups = true;
    seen[t] = 1;
  }
  check(mono, "Entry 09 CSV t is strictly monotonic 0..k");
  check(!gaps, "Entry 09 CSV has zero skipped steps");
  check(!dups, "Entry 09 CSV has zero duplicate steps");
  const series = walkSeries(g, 0.18, g.j1728, steps);
  check(series.length === steps + 1 && series[0].t === 0 && series[steps].t === steps,
    "Entry 09 walkSeries is t=0..k");
}

/* ---- Entry 12: one row per folding round 0..N ---- */
{
  const honest = buildInstance({
    N: 128, B: 4, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
    alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
  });
  const fraud = buildInstance({
    N: 128, B: 4, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
    alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false,
    frauds: [{ index: DEFAULT_FRAUD_INDEX, amp: DEFAULT_FRAUD_AMP }],
  });
  check(friModeName(honest) === "honest", "Entry 12 honest mode label");
  check(friModeName(fraud) === "fraud", "Entry 12 fraud mode label");

  const csv = friCsv(fraud);
  check(csv.indexOf("# seed " + fraud.seed) >= 0, "Entry 12 CSV header seed");
  check(csv.indexOf("# mode fraud") >= 0, "Entry 12 CSV header mode");
  check(csv.indexOf("# domain " + fraud.N) >= 0, "Entry 12 CSV header domain");
  check(csv.indexOf("# degree " + fraud.D) >= 0, "Entry 12 CSV header degree");
  check(csv.indexOf("# blowup " + fraud.B) >= 0, "Entry 12 CSV header blowup");
  check(csv.indexOf("# version v1.8.0 / ?v=61") >= 0, "Entry 12 CSV header version");
  check(csv.indexOf("# alpha_phase " + fraud.alphaPhase) >= 0, "Entry 12 CSV header alpha_phase");
  check(csv.indexOf("# query_seed " + fraud.querySeed) >= 0, "Entry 12 CSV header query_seed");
  check(csv.indexOf("# queries " + fraud.queries.join(",")) >= 0, "Entry 12 CSV header queries");
  check(csv.indexOf("# fraud_on 1") >= 0, "Entry 12 CSV header fraud_on");
  check(csv.indexOf("# fraud_index " + DEFAULT_FRAUD_INDEX) >= 0, "Entry 12 CSV header fraud_index");
  check(csv.indexOf("# fraud_amp " + DEFAULT_FRAUD_AMP) >= 0, "Entry 12 CSV header fraud_amp");
  check(csv.indexOf("oracle-reference teaching diagnostic") >= 0, "Entry 12 CSV notes oracle-reference discrepancy");
  check(headerLine(csv) === "round,discrepancy,residual,std,apex_std,status",
    "Entry 12 CSV column header");

  const rows = bodyRows(csv);
  const expect = fraud.R + 1;
  check(rows.length === expect, "Entry 12 CSV has one row per round 0.." + fraud.R + ", got " + rows.length);
  const seen = {};
  let repeated = false;
  let ordered = true;
  for (let i = 0; i < rows.length; i++) {
    const round = Number(rows[i].split(",")[0]);
    if (round !== i) ordered = false;
    if (seen[round]) repeated = true;
    seen[round] = 1;
  }
  check(ordered, "Entry 12 CSV rounds are 0..N in order");
  check(!repeated, "Entry 12 CSV has no repeated rounds");
  const helperRows = friCsvRows(fraud);
  check(helperRows.length === expect, "Entry 12 friCsvRows length matches R+1");

  const honestCsv = friCsv(honest);
  check(bodyRows(honestCsv).length === honest.R + 1, "Entry 12 honest CSV one row per round");
  const again = friCsv(fraud);
  check(again === csv, "Entry 12 CSV is deterministic across repeated exports");
}

/* ---- Entry 14: hidden restriction stays 0, public |M_OO| leaves 0 ---- */
{
  const twist0 = 0;
  const twist1 = 1.08;
  const whip = 0;
  const pub0 = publicOilOilNorm(twist0, whip);
  const hid0 = hiddenOilRestrictionNorm(twist0, whip);
  const pub1 = publicOilOilNorm(twist1, whip);
  const hid1 = hiddenOilRestrictionNorm(twist1, whip);
  check(pub0 < 1e-12, "Entry 14 public |M_OO| ~ 0 at twist 0, got " + pub0);
  check(hid0 < 1e-12, "Entry 14 ||U^T M_pub U|| ~ 0 at twist 0, got " + hid0);
  check(pub1 > 1e-4, "Entry 14 public |M_OO| > 0 under twist, got " + pub1);
  check(hid1 < 1e-10, "Entry 14 ||U^T M_pub U|| stays 0 under twist, got " + hid1);

  const tel = telemetry(twist1, whip, [0, 0]);
  check(tel.hiddenMOO < 1e-10, "Entry 14 telemetry hiddenMOO stays 0 under twist");
  check(tel.publicMOO > 1e-4, "Entry 14 telemetry publicMOO leaves 0 under twist");

  const csvA = uovCsv({ twist: twist1, whip: whip, vinegar: [0, 0] });
  const csvB = uovCsv({ twist: twist1, whip: whip, vinegar: [0, 0] });
  check(csvA === csvB, "Entry 14 CSV export is deterministic");
  check(csvA.indexOf("U_Mpub_U") >= 0, "Entry 14 CSV includes U_Mpub_U column");
  check(csvA.indexOf("M_OO_public") >= 0, "Entry 14 CSV includes public M_OO column");
  check(csvA.indexOf("schematic_oil_width") >= 0, "Entry 14 CSV includes schematic Oil width");
  check(csvA.indexOf("dim_O") >= 0, "Entry 14 CSV includes integer dim(O)");
  check(csvA.indexOf("# version v1.8.0 / ?v=61") >= 0, "Entry 14 CSV stamps version");
  const rows = bodyRows(csvA);
  check(rows.length === 1, "Entry 14 CSV is a deterministic snapshot row");
  const cols = rows[0].split(",");
  const publicMOO = Number(cols[3]);
  const hidden = Number(cols[4]);
  check(publicMOO > 1e-4, "Entry 14 CSV public |M_OO| > 0 under twist");
  check(hidden < 1e-10, "Entry 14 CSV ||U^T M_pub U|| stays 0 under twist");
}

if (fail) {
  console.log("FAIL " + fail);
  process.exit(1);
}
console.log("PASS lab CSV checks");
