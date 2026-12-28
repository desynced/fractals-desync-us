/* v2.7.0 Track 4 / P5 regression tests for /labs workbench honest replay projection,
 * strict allowlisted {mode, seed} share privacy, 4096-byte caps, duplicate payload rejection,
 * and deterministic reset.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import {
  projectHonestReplay, projectHonestReplayFrames, encodeSeedOnlyShareParam, decodeStrictShareParam,
  extractSingleChallengeParam, HONEST_REPLAY_MODEL_VERSION, MAX_STRICT_SHARE_DECODED_BYTES,
} from "../site/fractals/research/pqc-decrypt-core.js";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("projectHonestReplay returns exact deterministic shape for lwe-honest and hqc-honest", () => {
  for (const mode of ["lwe-honest", "hqc-honest"]) {
    const a = projectHonestReplay(mode, 7, "HI");
    const b = projectHonestReplay(mode, 7, "HI");
    assert.deepEqual(a, b);
    assert.equal(a.mode, mode);
    assert.equal(a.seed, 7);
    assert.equal(a.modelVersion, HONEST_REPLAY_MODEL_VERSION);
    assert.equal(a.roundTripOK, true);
    assert.ok(Number.isInteger(a.frameCount) && a.frameCount > 0);
  }
  assert.throws(() => projectHonestReplay("lwe-zero-noise", 7));
});

check("encodeSeedOnlyShareParam serializes strictly {mode, seed} and rejects plaintext/extra fields", () => {
  const param = encodeSeedOnlyShareParam({ mode: "lwe-honest", seed: 42 });
  const dec = decodeStrictShareParam(param);
  assert.equal(dec.ok, true);
  assert.deepEqual(dec.spec, { mode: "lwe-honest", seed: 42 });
  assert.equal("plaintext" in dec.spec, false);

  assert.throws(() => encodeSeedOnlyShareParam({ mode: "lwe-honest", seed: 42, plaintext: "SECRET" }));
  assert.throws(() => encodeSeedOnlyShareParam({ mode: "lwe-zero-noise", seed: 42, answer: "abc" }));
  assert.throws(() => encodeSeedOnlyShareParam({ mode: "unknown", seed: 1 }));
});

check("decodeStrictShareParam enforces 4096-byte cap, pre-decode cap, and rejects extra/invalid fields", () => {
  const oversized = "A".repeat(Math.ceil((MAX_STRICT_SHARE_DECODED_BYTES * 4) / 3) + 20);
  assert.equal(decodeStrictShareParam(oversized).ok, false);
  assert.equal(decodeStrictShareParam("").ok, false);
  assert.equal(decodeStrictShareParam("!!!bad!!!").ok, false);

  const withExtra = Buffer.from(JSON.stringify({ mode: "lwe-honest", seed: 7, plaintext: "NO" })).toString("base64url");
  assert.equal(decodeStrictShareParam(withExtra).ok, false);

  const badSeed = Buffer.from(JSON.stringify({ mode: "lwe-honest", seed: -1 })).toString("base64url");
  assert.equal(decodeStrictShareParam(badSeed).ok, false);
});

check("extractSingleChallengeParam rejects duplicate payloads across hash and query", () => {
  const single = extractSingleChallengeParam("#decryptWorkbench&challenge=abc", "");
  assert.equal(single.ok, true);
  assert.equal(single.param, "abc");
  assert.equal(single.source, "hash");

  assert.equal(extractSingleChallengeParam("#challenge=a&challenge=b", "").ok, false);
  assert.equal(extractSingleChallengeParam("#challenge=a", "?challenge=b").ok, false);
  assert.equal(extractSingleChallengeParam("", "?challenge=a&challenge=b").ok, false);
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

check("P2-04: projectHonestReplayFrames exposes per-frame expected/reconstructed educational data", () => {
  const lwe = projectHonestReplayFrames("lwe-honest", 7, "HI");
  assert.equal(lwe.roundTripOK, true);
  assert.equal(lwe.expectedText, "HI");
  assert.equal(lwe.recoveredText, "HI");
  assert.equal(lwe.frames.length, lwe.frameCount);
  assert.equal(lwe.frames[0].kind, "bit");
  assert.equal(lwe.frames[0].match, true);
  assert.ok(Number.isInteger(lwe.frames[0].noisyInner));

  const hqc = projectHonestReplayFrames("hqc-honest", 7, "HI");
  assert.equal(hqc.roundTripOK, true);
  assert.equal(hqc.expectedText, "HI");
  assert.equal(hqc.recoveredText, "HI");
  assert.equal(hqc.frames.length, hqc.frameCount);
  assert.equal(hqc.frames[0].kind, "char");
  assert.equal(hqc.frames[0].expectedChar, "H");
  assert.equal(hqc.frames[0].recoveredChar, "H");
  assert.equal(hqc.frames[0].match, true);
  assert.equal(typeof hqc.frames[0].syndrome, "string");

  assert.throws(() => projectHonestReplayFrames("lwe-zero-noise", 7));
});

check("P3-01: site/labs-decrypt.js never restores ?challenge= button label", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const src = fs.readFileSync(path.join(root, "site/labs-decrypt.js"), "utf8");
  assert.ok(!src.includes("[ Copy ?challenge= Link ]"), "stale ?challenge= button label found");
  assert.ok(src.includes("[ Copy #challenge= Seed Link ]"), "#challenge= seed link label missing");
});

console.log("PASS test_v27_labs (" + passed + " checks)");
