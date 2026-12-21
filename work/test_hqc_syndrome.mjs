/* Node math unit test for Entry 11 HQC / Quasi-Cyclic Syndrome Decoding.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  BLOCK_LENGTHS, TAP_WEIGHT, DEFAULT_SEED, CHAOS_SEED,
  buildCode, syndrome, hammingWeight, xorWeight, randomError,
  createDecoder, decodeUntil, verifySyndromeExact, degreesOk, isCodeword,
} from "../site/fractals/hqc-syndrome-decoding/code.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function encode(code, m) {
  const n = code.n;
  const v = new Uint8Array(2 * n);
  v.set(m, 0);
  v.set(syndrome(code, v), n);
  return v;
}

for (const n of BLOCK_LENGTHS) {
  const code = buildCode(n, TAP_WEIGHT);
  check(degreesOk(code), "degrees and tap weight n=" + n);
  check(isCodeword(code, new Uint8Array(2 * n)), "zero codeword n=" + n);
  const m = new Uint8Array(n);
  m[1] = 1; m[4] = 1; m[n - 2] = 1;
  const cw = encode(code, m);
  check(isCodeword(code, cw), "systematic encode n=" + n);
  check(verifySyndromeExact(code, cw), "dense H matches encode n=" + n);

  for (const t of [1, 6, 14, 28]) {
    const e = randomError(code, t, DEFAULT_SEED + n * 19 + t);
    check(hammingWeight(e) === t, "wt(e)==t n=" + n + " t=" + t);
    check(verifySyndromeExact(code, e), "H*e mod 2 exact n=" + n + " t=" + t);
    const s = syndrome(code, e);
    check((hammingWeight(s) === 0) === isCodeword(code, e), "s==0 iff codeword n=" + n + " t=" + t);
  }

  const eClean = randomError(code, 6, DEFAULT_SEED);
  check(hammingWeight(eClean) === 6, "Clean Decode wt=6 n=" + n);
  const bp = createDecoder(code, eClean, { decoder: 0, alpha: 0.80 });
  decodeUntil(bp, 32);
  check(hammingWeight(bp.sRes) === 0 && xorWeight(eClean, bp.eHat) === 0,
    "Clean Decode BP lock n=" + n + " iter=" + bp.iter);
  const bf = createDecoder(code, eClean, { decoder: 1, alpha: 0.80 });
  decodeUntil(bf, 48);
  check(hammingWeight(bf.sRes) === 0 && xorWeight(eClean, bf.eHat) === 0,
    "Clean Decode BF lock n=" + n + " iter=" + bf.iter);

  const eChaos = randomError(code, 28, CHAOS_SEED);
  const chaos = createDecoder(code, eChaos, { decoder: 0, alpha: 0.80 });
  decodeUntil(chaos, 32);
  check(hammingWeight(chaos.sRes) !== 0 || xorWeight(eChaos, chaos.eHat) !== 0,
    "Syndrome Chaos t=28 residual n=" + n + " sres=" + hammingWeight(chaos.sRes));
}

if (fail) {
  console.log("failures", fail);
  process.exit(1);
}
console.log("all math checks passed");
