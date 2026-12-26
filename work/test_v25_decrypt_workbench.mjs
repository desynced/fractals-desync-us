/* v2.5.0 static + mathematical unit suite: Interactive PQC Decryption Workbench.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as C from "../site/fractals/research/pqc-decrypt-core.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log("ok - " + name);
}

await check("constants and compress1 boundary at xr = 833", () => {
  assert.equal(C.DECRYPT_CORE_VERSION, "1.0.0");
  assert.equal(C.MAX_CHALLENGE_BYTES, 4096);
  assert.equal(C.MAX_PLAINTEXT_CHARS, 8);
  assert.equal(C.Q, 3329);
  assert.equal(C.LWE_N, 4);
  assert.equal(C.HALF_Q, 1665);
  assert.equal(C.QUARTER_Q, 832);
  assert.equal(C.compress1(832), 0);
  assert.equal(C.compress1(833), 1);
  assert.equal(C.compress1(2496), 1);
  assert.equal(C.compress1(2497), 0);
  assert.equal(C.compress1(-1), 0);
  assert.equal(C.WORDLIST.length, 32);
  assert.equal(new Set(C.WORDLIST).size, 32);
  for (const w of C.WORDLIST) assert.ok(/^[A-Z]{4,8}$/.test(w), "wordlist word " + w);
});

await check("asciiToBits / bitsToAscii round-trip (8-bit LWE, 7-bit HQC)", () => {
  for (const s of ["PQC!", "A", "~abc 09", "Hello123"]) {
    assert.equal(C.bitsToAscii(C.asciiToBits(s, 8), 8), s);
    assert.equal(C.asciiToBits(s, 8).length, s.length * 8);
    assert.equal(C.bitsToAscii(C.asciiToBits(s, 7), 7), s);
    assert.equal(C.asciiToBits(s, 7).length, s.length * 7);
  }
  assert.deepEqual(C.asciiToBits("A", 8), [0, 1, 0, 0, 0, 0, 0, 1]);
});

await check("lweHonest round-trips printable ASCII with 0 bit errors; noise > 832 overflows; tamper triggers FO reject", () => {
  const samples = ["PQC!", "A", "Hello123", "~abc 09", "Zz09!@#$", "        "];
  for (let seed = 0; seed < 12; seed++) {
    for (const pt of samples) {
      const st = C.generateLweHonest({ seed, plaintext: pt });
      const d = C.decryptLweAll(st);
      assert.equal(d.recoveredText, pt, "round trip seed " + seed);
      assert.equal(d.bitErrors, 0);
      assert.equal(d.exactMatch, true);
      assert.equal(d.foAccepted, true);
      for (const s of d.steps) assert.ok(Math.abs(s.noiseTotal) <= 18, "noise bound");
    }
  }
  const st = C.generateLweHonest({ seed: 7, plaintext: "PQC!" });
  const noisy = C.decryptLweAll(st, { injectedNoise: 833 });
  assert.ok(noisy.bitErrors > 0, "injectedNoise > 832 flips bits");
  assert.equal(noisy.exactMatch, false);
  const step = C.decryptLweStep({ state: st, bitIndex: 0, tamperDelta: 5, foCheck: true });
  assert.equal(step.foAccepted, false);
  assert.equal(step.foStatus, "implicit-reject");
  assert.ok(/^[0-9a-f]{16}$/.test(step.implicitRejectTag));
  const noFo = C.decryptLweStep({ state: st, bitIndex: 0, tamperDelta: 5, foCheck: false });
  assert.equal(noFo.foAccepted, null);
  const again = C.generateLweHonest({ seed: 7, plaintext: "PQC!" });
  assert.deepEqual(again.blocks, st.blocks, "deterministic");
  assert.throws(() => C.generateLweHonest({ seed: 1, plaintext: "123456789" }));
  assert.throws(() => C.generateLweHonest({ seed: 1, plaintext: "caf\u00e9" }));
});

await check("hqcHonest [15, 7] BCH: every weight <= 2 pattern decodes exactly; weight 3 flags the cliff", () => {
  assert.equal(C.BCH_GENERATOR, "g(x) = x^8 + x^7 + x^6 + x^4 + 1");
  // GH^T = 0 and d_min = 5
  for (const g of C.HQC_G) for (const h of C.HQC_H) {
    let s = 0;
    for (let i = 0; i < 15; i++) s ^= g[i] & h[i];
    assert.equal(s, 0);
  }
  let dmin = 15;
  for (let m = 1; m < 128; m++) dmin = Math.min(dmin, C.hqcEncode(m).reduce((a, b) => a + b, 0));
  assert.equal(dmin, 5);
  for (let m = 0; m < 128; m++) {
    const c0 = C.hqcEncode(m);
    assert.equal(C.hqcDecode(c0).charCode, m);
    assert.equal(C.hqcDecode(c0).zeroSyndrome, true);
    for (let i = 0; i < 15; i++) {
      const c = c0.slice(); c[i] ^= 1;
      assert.equal(C.hqcDecode(c).charCode, m, "weight 1");
      for (let j = i + 1; j < 15; j++) {
        const c2 = c0.slice(); c2[i] ^= 1; c2[j] ^= 1;
        assert.equal(C.hqcDecode(c2).charCode, m, "weight 2");
      }
    }
  }
  for (let w = 0; w <= 2; w++) {
    for (let seed = 1; seed <= 6; seed++) {
      const h = C.generateHqcHonest({ seed, plaintext: "PQC!xyz", errorWeight: w });
      for (const b of h.blocks) {
        assert.equal(b.e.reduce((a, x) => a + x, 0), w);
        const r = C.applyHqcFlips(b, []);
        assert.equal(r.decodedChar, b.char);
        assert.equal(r.correct, true);
        assert.equal(r.cliff, false);
        const fixed = C.applyHqcFlips(b, b.errorPositions);
        assert.equal(fixed.zeroSyndrome, true, "undoing errors zeroes the syndrome");
      }
    }
  }
  let cliffSeen = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const h = C.generateHqcHonest({ seed, plaintext: "PQC!xyz", errorWeight: 3 });
    for (const b of h.blocks) {
      const r = C.applyHqcFlips(b, []);
      assert.equal(r.cliff, true, "weight 3 flagged");
      if (!r.correct) cliffSeen++;
    }
  }
  assert.ok(cliffSeen > 0, "weight 3 misdecodes");
  // linearity: syndrome(e1 + e2) = syndrome(e1) + syndrome(e2)
  const e1 = [1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1];
  const e2 = [0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0];
  const s1 = C.gf2Syndrome(C.HQC_H, e1), s2 = C.gf2Syndrome(C.HQC_H, e2);
  assert.deepEqual(C.gf2Syndrome(C.HQC_H, e1.map((x, i) => x ^ e2[i])), s1.map((x, i) => x ^ s2[i]));
});

await check("Challenge 1 lwe-zero-noise: invertible A, pivot steps recover exact s and decrypt target word", () => {
  for (let seed = 0; seed < 40; seed++) {
    const z = C.generateLweZeroNoise({ seed });
    assert.equal(C.isInvertibleModQ(z.A), true);
    assert.equal(z.target, C.wordlistWordForSeed(seed));
    let M = z.augmented;
    for (let c = 0; c < 4; c++) {
      const st = C.gaussStepModQ(M, c);
      assert.equal(st.singular, false);
      M = st.matrix;
    }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) assert.equal(M[r][c], r === c ? 1 : 0);
    const s = M.map((row) => row[4]);
    assert.deepEqual(s.map((x) => C.centered(x)), z.secret);
    const d = C.decryptWithSecret(z, s);
    assert.equal(d.recoveredText, z.target);
    assert.equal(d.exactMatch, true);
    assert.deepEqual(C.solveLinearModQ(z.A, z.b).map((x) => C.centered(x)), z.secret);
  }
});

await check("Challenge 2 lwe-oracle-leak: binary search finds xr = 833 boundary, recovers s_k = -(833 - delta+), decrypts", () => {
  for (let seed = 0; seed < 40; seed++) {
    const o = C.generateLweOracleLeak({ seed });
    const rec = [];
    for (let k = 0; k < 4; k++) {
      assert.equal(C.queryLweOracle(o, k, 0).result, "ACCEPT");
      const r = C.binarySearchOracleBoundary(o, k);
      assert.equal(C.queryLweOracle(o, k, r.deltaPlus).result, "REJECT");
      assert.equal(C.queryLweOracle(o, k, r.deltaPlus - 1).result, "ACCEPT");
      assert.equal(r.eTot, C.ORACLE_FLIP_XR - r.deltaPlus);
      assert.equal(r.recoveredSk, r.deltaPlus - C.ORACLE_FLIP_XR);
      assert.equal(r.recoveredSk, o.secret[k]);
      assert.ok(r.deltaPlus >= 831 && r.deltaPlus <= 835);
      assert.ok(r.queries <= 11);
      rec.push(r.recoveredSk);
    }
    const d = C.decryptWithSecret(o, rec);
    assert.equal(d.recoveredText, o.target);
    assert.equal(d.exactMatch, true);
  }
});

await check("Challenge 3 hqc-timing-oracle: cycles drop when flipping true error positions; 24 on early exit", () => {
  for (let seed = 0; seed < 20; seed++) {
    const t = C.generateHqcTiming({ seed });
    t.blocks.forEach((b, i) => {
      assert.equal(b.errorPositions.length, 2);
      const base = C.queryHqcTimingOracle(t, i, []);
      const one = C.queryHqcTimingOracle(t, i, [b.errorPositions[0]]);
      const both = C.queryHqcTimingOracle(t, i, b.errorPositions);
      assert.equal(base.cycles, 76);
      assert.equal(one.cycles, 58);
      assert.ok(one.cycles < base.cycles);
      assert.equal(both.cycles, 24);
      assert.equal(both.earlyExit, true);
      assert.equal(both.decodedChar, b.char);
      assert.equal(both.correct, true);
      const wrong = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].find((p) => b.errorPositions.indexOf(p) < 0);
      assert.ok(C.queryHqcTimingOracle(t, i, [wrong]).cycles > base.cycles, "flipping a clean bit raises cycles");
    });
  }
});

await check("?challenge= encode/decode: Mode A plaintext round-trips; Mode B only { mode, seed } and never leaks the word", () => {
  for (const mode of C.MODE_A) {
    for (const pt of ["PQC!", "A", "Hello 12", "~!@#$%^&"]) {
      const p = C.encodeChallengeToUrlParam({ mode, seed: 99, plaintext: pt });
      assert.ok(/^[A-Za-z0-9_-]+$/.test(p));
      const d = C.decodeChallengeFromUrlParam(p);
      assert.equal(d.ok, true);
      assert.deepEqual(d.spec, { mode, seed: 99, plaintext: pt });
    }
  }
  const b64 = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
  for (const mode of C.MODE_B) {
    for (let seed = 0; seed < 32; seed++) {
      const p = C.encodeChallengeToUrlParam({ mode, seed });
      const json = Buffer.from(p, "base64url").toString("utf8");
      assert.deepEqual(Object.keys(JSON.parse(json)).sort(), ["mode", "seed"]);
      const word = C.wordlistWordForSeed(seed);
      assert.ok(!json.includes(word), "Mode B payload never contains the target word");
      assert.ok(!p.includes(Buffer.from(word).toString("base64url")));
      const d = C.decodeChallengeFromUrlParam(p);
      assert.equal(d.ok, true);
      assert.deepEqual(d.spec, { mode, seed });
      assert.throws(() => C.encodeChallengeToUrlParam({ mode, seed, plaintext: "X" }));
      assert.equal(C.decodeChallengeFromUrlParam(b64({ mode, seed, plaintext: "X" })).ok, false, "embedded plaintext rejected");
    }
    assert.equal(C.decodeChallengeFromUrlParam(b64({ mode, seed: 1, tag: "abc" })).ok, false);
  }
  assert.equal(C.decodeChallengeFromUrlParam("").ok, false);
  assert.equal(C.decodeChallengeFromUrlParam("!!!not-base64!!!").ok, false);
  assert.equal(C.decodeChallengeFromUrlParam(b64({ mode: "nope", seed: 1 })).ok, false);
  assert.equal(C.decodeChallengeFromUrlParam(b64({ mode: "lwe-honest", seed: -1 })).ok, false);
  assert.equal(C.decodeChallengeFromUrlParam(b64({ mode: "lwe-honest", seed: 1.5 })).ok, false);
  assert.equal(C.decodeChallengeFromUrlParam(b64([1, 2])).ok, false);
  assert.equal(C.decodeChallengeFromUrlParam("A".repeat(6000)).ok, false, "oversized rejected");
  assert.equal(C.decodeChallengeFromUrlParam(Buffer.from('{"mode":"lwe-honest","seed":1,"plaintext":"caf\u00e9"}', "utf8").toString("base64url")).ok, false, "non-ASCII rejected");
  assert.equal(C.decodeChallengeFromUrlParam("{not json").ok, false);
  assert.equal(C.decodeChallengeFromUrlParam('{"mode":"lwe-zero-noise","seed":3,"plaintext":"Q"}').ok, false);
});

await check("verifySolutionReceipt is deterministic and verifies against the hidden target", () => {
  for (const mode of C.MODE_B) {
    const spec = { mode, seed: 7 };
    const word = C.wordlistWordForSeed(7);
    const r1 = C.verifySolutionReceipt(spec, word);
    const r2 = C.verifySolutionReceipt(spec, word);
    assert.deepEqual(r1, r2);
    assert.equal(r1.verified, true);
    assert.equal(r1.mode, mode);
    assert.equal(r1.seed, 7);
    assert.ok(/^[0-9a-f]{16}$/.test(r1.challengeId));
    assert.ok(/^[0-9a-f]{64}$/.test(r1.solutionHash));
    assert.equal(C.verifySolutionReceipt(spec, "WRONG").verified, false);
  }
  const a = C.verifySolutionReceipt({ mode: "lwe-honest", seed: 3, plaintext: "Hi!" }, "Hi!");
  assert.equal(a.verified, true);
});

await check("v2.4.1 fixes remain intact (print chrome, vector drawer auto-open, receipt size cap)", () => {
  const css = read("site/hub-console.css");
  assert.ok(/@media print[\s\S]*\.hub-opener, \.hub-level-bar/.test(css));
  assert.ok(read("site/labs-audit-kit.js").includes('closest("details.advanced-drawer")'));
  assert.ok(read("cli/fractals-cli.mjs").includes("size > MAX_RECIPE_BYTES * 64"));
});

await check("workbench markup, scripts, progressive disclosure, and print rule on /labs", () => {
  const html = read("site/labs.html");
  assert.ok(html.includes('id="decryptWorkbench"'));
  assert.ok(html.includes('src="/labs-decrypt.js?v=67"'));
  assert.ok(html.indexOf('src="/labs-decrypt.js?v=67"') < html.indexOf('src="/hub-console.js?v=67"'), "workbench mounts before hub console");
  assert.ok(/body\[data-print-only\] #decryptWorkbench/.test(html));
  const ui = read("site/labs-decrypt.js");
  for (const label of ["Honest: Toy ML-KEM / LWE", "Honest: Toy HQC Syndrome", "Challenge 1: Zero-Noise LWE", "Challenge 2: Leaky FO Oracle", "Challenge 3: HQC Timing Oracle",
    "1. Inner Product s^T u", "2. Subtract v - s^T u", "3. Compress_1 Threshold", "[ Copy ?challenge= Link ]",
    "Locked (Toy)", "Decrypted (Toy)", "Noise Overflow (Toy)", "FO Implicit Reject (Toy)", "Key Recovered (Toy)",
    "Reduced-parameter toy model (n=4, q=3329 / BCH[15,7]); Mode B succeeds only because a specific implementation flaw is injected."]) {
    assert.ok(ui.includes(label), "UI label " + label);
  }
  assert.ok(ui.includes("[ Verify Solution & Show SHA-256 ") && ui.includes('"Receipt ]"'), "UI label [ Verify Solution & Show SHA-256 Receipt ]");
  assert.ok(ui.includes('setAttribute("data-drawer", "practitioner")'));
  assert.ok(ui.includes('setAttribute("data-drawer", "research")'));
  assert.ok(ui.includes("gf2_syndrome_linear"));
});

await check("hygiene: 0 non-ASCII bytes, 0 innerHTML, 0 storage, SW precache, single 2.5.0 / v67 / desync-v69 stamp", () => {
  const files = ["site/fractals/research/pqc-decrypt-core.js", "site/labs-decrypt.js", "site/labs.html", "site/sw.js", "CHANGELOG.md", "work/test_v25_decrypt_workbench.mjs", "work/test_v25_browser.py"];
  for (const f of files) {
    const buf = readFileSync(join(ROOT, f));
    for (const byte of buf) assert.ok(byte < 128, f + " has non-ASCII byte");
  }
  for (const f of ["site/fractals/research/pqc-decrypt-core.js", "site/labs-decrypt.js"]) {
    const t = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/\.innerHTML\b|insertAdjacentHTML|\beval\(|Math\.random\(/.test(t), f + " unsafe or nondeterministic");
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(t), f + " uses storage");
  }
  const core = read("site/fractals/research/pqc-decrypt-core.js");
  assert.ok(!/document\.|window\./.test(core), "core is DOM-free");
  const sw = read("site/sw.js");
  assert.ok(sw.includes('const CACHE_NAME = "desync-v69";'));
  for (const p of ['"/labs-decrypt.js?v=67"', '"/fractals/research/pqc-decrypt-core.js?v=67"', '"/fractals/research/pqc-decrypt-core.js"']) assert.ok(sw.includes(p), "precache missing " + p);
  const meta = JSON.parse(read("site/build-meta.json"));
  assert.equal(meta.version, "2.5.0");
  assert.equal(meta.assetVersion, "v67");
  assert.equal(meta.releaseStatus, "preview");
  assert.equal(meta.commit, "stamped-at-deploy");
  assert.equal(JSON.parse(read("package.json")).version, "2.5.0");
  assert.ok(read("CITATION.cff").includes('version: "2.5.0"'));
  assert.ok(read("CHANGELOG.md").includes("## [2.5.0] - (preview)"));
  assert.ok(existsSync(join(ROOT, "work/test_v25_browser.py")));
  assert.ok(read("work/test_browser_acceptance.py").includes("test_v25_browser.py"));
});

await check("zero third-party brand names in new v2.5.0 files", () => {
  const banned = new RegExp("\b" + ["uni", "fi"].join("") + "\b", "i");
  for (const f of ["site/fractals/research/pqc-decrypt-core.js", "site/labs-decrypt.js", "site/labs.html", "CHANGELOG.md", "work/test_v25_decrypt_workbench.mjs", "work/test_v25_browser.py"]) {
    assert.ok(!banned.test(read(f)), f + " mentions a third-party brand");
  }
});

console.log("v2.5.0 decrypt workbench checks passed: " + passed);
