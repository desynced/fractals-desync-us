#!/usr/bin/env python3
"""Independent first-principles Python cross-check for EXP-14-001 (UOV and MAYO).
Uses exact Python arbitrary-precision integers (pow(a, -1, q)) and fractions.Fraction
for the real-slice U^T P_i U = 0 invariant, plus CLI report & strict rejection checks.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import hashlib
import json
import math
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from py_recipe_provenance import verify_report_provenance, run_provenance_negative_tests
from fractions import Fraction

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.path.join(ROOT, "cli", "fractals-cli.mjs")
FIXTURE = os.path.join(ROOT, "work", "fixtures", "exp14-reference-recipe.json")

checks = 0
def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        raise AssertionError("FAIL: " + msg)

def fq_inv(a, q):
    a %= q
    if a == 0:
        raise ZeroDivisionError("0 not invertible mod q")
    return pow(a, -1, q)

def fq_matmul(A, B, q):
    r, k, c = len(A), len(B), len(B[0])
    return [[sum(A[i][t] * B[t][j] for t in range(k)) % q for j in range(c)] for i in range(r)]

def fq_transpose(A):
    return [[A[i][j] for i in range(len(A))] for j in range(len(A[0]))]

def fq_matvec(A, x, q):
    return [sum(A[i][j] * x[j] for j in range(len(x))) % q for i in range(len(A))]

def fq_matinv(M, q):
    n = len(M)
    aug = [[M[i][j] % q for j in range(n)] + [1 if i == j else 0 for j in range(n)] for i in range(n)]
    for col in range(n):
        piv = next((r for r in range(col, n) if aug[r][col] != 0), -1)
        if piv < 0:
            return None
        aug[col], aug[piv] = aug[piv], aug[col]
        invp = fq_inv(aug[col][col], q)
        aug[col] = [(v * invp) % q for v in aug[col]]
        for r in range(n):
            if r != col and aug[r][col] != 0:
                f = aug[r][col]
                aug[r] = [(aug[r][j] - f * aug[col][j]) % q for j in range(2 * n)]
    return [row[n:] for row in aug]

def fq_solve(A, b, q):
    m, c = len(A), len(A[0])
    aug = [[A[i][j] % q for j in range(c)] + [b[i] % q] for i in range(m)]
    piv_cols = []
    row = 0
    for col in range(c):
        if row >= m:
            break
        piv = next((r for r in range(row, m) if aug[r][col] != 0), -1)
        if piv < 0:
            continue
        aug[row], aug[piv] = aug[piv], aug[row]
        invp = fq_inv(aug[row][col], q)
        aug[row] = [(v * invp) % q for v in aug[row]]
        for r in range(m):
            if r != row and aug[r][col] != 0:
                f = aug[r][col]
                aug[r] = [(aug[r][j] - f * aug[row][j]) % q for j in range(c + 1)]
        piv_cols.append(col)
        row += 1
    rank = len(piv_cols)
    for r in range(rank, m):
        if aug[r][c] != 0:
            return rank, False, None
    sol = [0] * c
    for idx, col in enumerate(piv_cols):
        sol[col] = aug[idx][c]
    return rank, True, sol

def eval_quad(M, x, q):
    n = len(x)
    return sum(x[i] * M[i][j] * x[j] for i in range(n) for j in range(n)) % q

def eval_polar(M, x, y, q):
    n = len(x)
    return sum(x[i] * (M[i][j] + M[j][i]) * y[j] for i in range(n) for j in range(n)) % q

def build_emulators(m, q):
    E11 = [[1 if i == j else 0 for j in range(m)] for i in range(m)]
    C = [[0] * m for _ in range(m)]
    for i in range(1, m):
        C[i][i - 1] = 1
    C[0][m - 1] = 1
    C[1][m - 1] = 1
    return E11, C, fq_matmul(C, C, q)

def wilson_95(k, n):
    z = 1.959963984540054
    p = k / n
    denom = 1.0 + z * z / n
    center = (p + z * z / (2.0 * n)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) + z * z / (4.0 * n)) / n)
    return max(0.0, center - half), min(1.0, center + half)

def verify_independent_math():
    # First-principles verification across all 4 supported primes q in {17, 31, 61, 127}
    for q in [17, 31, 61, 127]:
        for mode, v, o, m, k in [("uov", 5, 4, 4, 1), ("mayo", 5, 2, 4, 2)]:
            n = v + o
            # Deterministic synthetic central map F_i with M_OO = 0
            F = []
            for i in range(m):
                Fi = [[0] * n for _ in range(n)]
                for r in range(n):
                    for c in range(n):
                        if r >= v and c >= v:
                            Fi[r][c] = 0
                        else:
                            Fi[r][c] = (1 + (i + 1) * 3 + (r + 1) * 7 + (c + 1) * 11 + r * c) % q
                F.append(Fi)
            # Invertible unimodular twist T over Z (so invertible mod every prime q AND over Q)
            L = [[1 if i == j else (((i + j) % 3) - 1 if i > j else 0) for j in range(n)] for i in range(n)]
            R = [[1 if i == j else (((i + 2 * j) % 3) - 1 if i < j else 0) for j in range(n)] for i in range(n)]
            T = fq_matmul(L, R, q)
            Tinv = fq_matinv(T, q)
            check(Tinv is not None, f"T invertible mod {q} ({mode})")
            U = [[Tinv[r][v + c] for c in range(o)] for r in range(n)]
            Tt = fq_transpose(T)
            P = [fq_matmul(fq_matmul(Tt, Fi, q), T, q) for Fi in F]

            # 1. Exact U^T P_i U == 0 and Kipnis-Shamir U^T (P_i + P_i^T) U == 0 mod q
            Ut = fq_transpose(U)
            for i, Pi in enumerate(P):
                blk = fq_matmul(fq_matmul(Ut, Pi, q), U, q)
                check(all(blk[a][b] == 0 for a in range(o) for b in range(o)), f"U^T P_{i} U == 0 mod {q}")
                PiSym = [[(Pi[r][c] + Pi[c][r]) % q for c in range(n)] for r in range(n)]
                sblk = fq_matmul(fq_matmul(Ut, PiSym, q), U, q)
                check(all(sblk[a][b] == 0 for a in range(o) for b in range(o)), f"Kipnis-Shamir mod {q}")

            # 2. Exact rational Fraction real-slice U_R^T P_{R,i} U_R == 0 over Q
            TR_q = [[sum(Fraction(L[i][t]) * Fraction(R[t][j]) for t in range(n)) for j in range(n)] for i in range(n)]
            # Invert unit triangular L, R over Q
            Linv_q = [[Fraction(1 if i == j else 0) for j in range(n)] for i in range(n)]
            for i in range(1, n):
                for j in range(i):
                    Linv_q[i][j] = -sum(Fraction(L[i][t]) * Linv_q[t][j] for t in range(j, i))
            Rinv_q = [[Fraction(1 if i == j else 0) for j in range(n)] for i in range(n)]
            for i in range(n - 2, -1, -1):
                for j in range(i + 1, n):
                    Rinv_q[i][j] = -sum(Fraction(R[i][t]) * Rinv_q[t][j] for t in range(i + 1, j + 1))
            TRinv_q = [[sum(Rinv_q[i][t] * Linv_q[t][j] for t in range(n)) for j in range(n)] for i in range(n)]
            UR_q = [[TRinv_q[r][v + c] for c in range(o)] for r in range(n)]
            Fi_q = [[Fraction(F[0][r][c]) for c in range(n)] for r in range(n)]
            # PR = TR^T F_0 TR, then UR^T PR UR
            PR_q = [[sum(TR_q[a][r] * Fi_q[a][b] * TR_q[b][c] for a in range(n) for b in range(n)) for c in range(n)] for r in range(n)]
            real_blk = [[sum(UR_q[r][a] * PR_q[r][c] * UR_q[c][b] for r in range(n) for c in range(n)) for b in range(o)] for a in range(o)]
            check(all(real_blk[a][b] == 0 for a in range(o) for b in range(o)), f"Exact Q real-slice U^T P U == 0 ({mode}, q={q})")

            # 3. Verify independent signing & public P(s) == t (UOV) / P*(s1, s2) == t (MAYO)
            target = [(3 * i + 5) % q for i in range(m)]
            if mode == "uov":
                v_vec = [(r + 2) % q for r in range(v)]
                Lmat = [[sum(v_vec[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
                rhs = [(target[i] - sum(v_vec[r] * F[i][r][c] * v_vec[c] for r in range(v) for c in range(v))) % q for i in range(m)]
                rk, solv, o_vec = fq_solve(Lmat, rhs, q)
                if solv:
                    s = fq_matvec(Tinv, v_vec + o_vec, q)
                    pub = [eval_quad(P[i], s, q) for i in range(m)]
                    check(pub == target, f"UOV public P(s) == t mod {q}")
            else:
                E11, E12, E22 = build_emulators(m, q)
                v1 = [(r + 1) % q for r in range(v)]
                v2 = [(2 * r + 3) % q for r in range(v)]
                c1 = [sum(v1[r] * F[i][r][c] * v1[c] for r in range(v) for c in range(v)) % q for i in range(m)]
                c2 = [sum(v2[r] * F[i][r][c] * v2[c] for r in range(v) for c in range(v)) % q for i in range(m)]
                c12 = [sum(v1[r] * (F[i][r][c] + F[i][c][r]) * v2[c] for r in range(v) for c in range(v)) % q for i in range(m)]
                a1 = [[sum(v1[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
                a2 = [[sum(v2[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
                ct = [(fq_matvec(E11, c1, q)[r] + fq_matvec(E12, c12, q)[r] + fq_matvec(E22, c2, q)[r]) % q for r in range(m)]
                rhs = [(target[r] - ct[r]) % q for r in range(m)]
                Lmat = [[0] * (2 * o) for _ in range(m)]
                for row in range(m):
                    for j in range(o):
                        Lmat[row][j] = sum(E11[row][i] * a1[i][j] + E12[row][i] * a2[i][j] for i in range(m)) % q
                        Lmat[row][o + j] = sum(E12[row][i] * a1[i][j] + E22[row][i] * a2[i][j] for i in range(m)) % q
                rk, solv, o_both = fq_solve(Lmat, rhs, q)
                if solv:
                    s1 = fq_matvec(Tinv, v1 + o_both[:o], q)
                    s2 = fq_matvec(Tinv, v2 + o_both[o:], q)
                    p1 = [eval_quad(P[i], s1, q) for i in range(m)]
                    p2 = [eval_quad(P[i], s2, q) for i in range(m)]
                    p12 = [eval_polar(P[i], s1, s2, q) for i in range(m)]
                    pub = [(fq_matvec(E11, p1, q)[r] + fq_matvec(E12, p12, q)[r] + fq_matvec(E22, p2, q)[r]) % q for r in range(m)]
                    check(pub == target, f"MAYO whipped public P*(s1, s2) == t mod {q}")

MASK64 = (1 << 64) - 1
SPLITMIX_GAMMA = 0x9E3779B97F4A7C15
PCG_MULT = 6364136223846793005
TWO32 = 4294967296


def splitmix64_next(state: int) -> int:
    s = (state + SPLITMIX_GAMMA) & MASK64
    z = s
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
    z = z ^ (z >> 31)
    return z & MASK64


def derive_sample_seed_py(recipe_hash: str, sweep_tuple: list[int], rep: int) -> str:
    msg = (
        f"fractals-exp-sample-v1|recipe={recipe_hash}"
        f"|sweep={','.join(str(x) for x in sweep_tuple)}|rep={rep}"
    )
    digest = hashlib.sha256(msg.encode("utf-8")).hexdigest()
    mixed = splitmix64_next(int(digest[:16], 16))
    return f"{mixed:016x}"


class Pcg32Py:
    def __init__(self, seed_hex: str, stream: int = 1):
        seed64 = int(seed_hex, 16) & MASK64
        self.inc = ((stream << 1) | 1) & MASK64
        self.state = 0
        self._step()
        self.state = (self.state + seed64) & MASK64
        self._step()

    def _step(self) -> int:
        old = self.state
        self.state = (old * PCG_MULT + self.inc) & MASK64
        return old

    def next_uint32(self) -> int:
        old = self._step()
        xorshifted = (((old >> 18) ^ old) >> 27) & 0xFFFFFFFF
        rot = (old >> 59) & 31
        if rot == 0:
            return xorshifted
        return ((xorshifted >> rot) | ((xorshifted << (32 - rot)) & 0xFFFFFFFF)) & 0xFFFFFFFF

    def next_int(self, bound: int) -> int:
        if bound == TWO32:
            return self.next_uint32()
        thresh = TWO32 % bound
        while True:
            r = self.next_uint32()
            if r >= thresh:
                return r % bound


def f64_matmul(A, B):
    r, k, c = len(A), len(B), len(B[0])
    out = [[0.0] * c for _ in range(r)]
    for i in range(r):
        for j in range(c):
            acc = 0.0
            for t in range(k):
                acc += A[i][t] * B[t][j]
            out[i][j] = acc
    return out


def reproduce_exp14_sample_py(s: dict, exp_item: dict):
    rp = exp_item["resolvedParams"]
    expected_seed = exp_item["sampleSeed"]
    check(s["seed"] == expected_seed, f"sampleSeed matches independent derivation ({expected_seed})")
    prng = Pcg32Py(expected_seed)
    mode = rp["schemeMode"]
    q = rp["q"]
    if mode == "uov":
        v, o, m, k = 5, 4, 4, 1
    else:
        v, o, m, k = 5, 2, 4, 2
    n = v + o
    max_retries = rp.get("maxVinegarRetries", 6)
    check((s["v"], s["o"], s["m"], s["n"], s["k"]) == (v, o, m, n, k), "scheme dimensions match recipe mode")

    F = []
    for _ in range(m):
        Fi = [[0] * n for _ in range(n)]
        for r in range(v):
            for c in range(n):
                Fi[r][c] = prng.next_int(q)
        for r in range(v, n):
            for c in range(v):
                Fi[r][c] = prng.next_int(q)
        F.append(Fi)

    T = None
    Tinv = None
    for _ in range(64):
        cand = [[prng.next_int(q) for _ in range(n)] for _ in range(n)]
        inv = fq_matinv(cand, q)
        if inv is not None:
            T, Tinv = cand, inv
            break
    check(T is not None and Tinv is not None, "invertible T sampled")
    U = [[Tinv[r][v + c] for c in range(o)] for r in range(n)]
    Tt = [[T[c][r] for c in range(n)] for r in range(n)]
    P = [fq_matmul(fq_matmul(Tt, Fi, q), T, q) for Fi in F]
    Ut = [[U[r][c] for r in range(n)] for c in range(o)]
    for Fi_idx, Pi in enumerate(P):
        blk = fq_matmul(fq_matmul(Ut, Pi, q), U, q)
        check(all(blk[a][b] == 0 for a in range(o) for b in range(o)), f"CLI sample oil zero i={Fi_idx}")

    target = [prng.next_int(q) for _ in range(m)]
    v1_first = [prng.next_int(q) for _ in range(v)]

    def build_unwhipped(vvec):
        Lmat = [[sum(vvec[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
        rhs = [(target[i] - sum(vvec[r] * F[i][r][c] * vvec[c] for r in range(v) for c in range(v))) % q for i in range(m)]
        return Lmat, rhs

    u_L, u_rhs = build_unwhipped(v1_first)
    u_rk, u_solv, u_sol = fq_solve(u_L, u_rhs, q)
    check(s["unwhippedRank"] == u_rk, f"unwhippedRank {s['unwhippedRank']} == {u_rk}")
    check(s["unwhippedFullRank"] == (u_rk == m), "unwhippedFullRank matches")

    first_rk = 0
    first_full = False
    first_solv = False
    retry_solv = False
    attempts = 0
    pub_ok = False

    if mode == "uov":
        for att in range(1, max_retries + 1):
            vvec = v1_first if att == 1 else [prng.next_int(q) for _ in range(v)]
            rk, solv, sol = (u_rk, u_solv, u_sol) if att == 1 else fq_solve(*build_unwhipped(vvec), q)
            if att == 1:
                first_rk, first_full, first_solv = rk, (rk == m), solv
            if solv:
                attempts = att
                retry_solv = True
                sig = fq_matvec(Tinv, vvec + sol, q)
                pub_ok = all(eval_quad(P[i], sig, q) == target[i] for i in range(m))
                break
        if not retry_solv:
            attempts = max_retries
    else:
        E11, E12, E22 = build_emulators(m, q)
        for att in range(1, max_retries + 1):
            v1 = v1_first if att == 1 else [prng.next_int(q) for _ in range(v)]
            v2 = [prng.next_int(q) for _ in range(v)]
            c1 = [sum(v1[r] * F[i][r][c] * v1[c] for r in range(v) for c in range(v)) % q for i in range(m)]
            c2 = [sum(v2[r] * F[i][r][c] * v2[c] for r in range(v) for c in range(v)) % q for i in range(m)]
            c12 = [sum(v1[r] * (F[i][r][c] + F[i][c][r]) * v2[c] for r in range(v) for c in range(v)) % q for i in range(m)]
            a1 = [[sum(v1[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
            a2 = [[sum(v2[r] * (F[i][r][v + j] + F[i][v + j][r]) for r in range(v)) % q for j in range(o)] for i in range(m)]
            ct = [(fq_matvec(E11, c1, q)[r] + fq_matvec(E12, c12, q)[r] + fq_matvec(E22, c2, q)[r]) % q for r in range(m)]
            rhs = [(target[r] - ct[r]) % q for r in range(m)]
            Lmat = [[0] * (2 * o) for _ in range(m)]
            for row in range(m):
                for j in range(o):
                    Lmat[row][j] = sum(E11[row][i] * a1[i][j] + E12[row][i] * a2[i][j] for i in range(m)) % q
                    Lmat[row][o + j] = sum(E12[row][i] * a1[i][j] + E22[row][i] * a2[i][j] for i in range(m)) % q
            rk, solv, sol = fq_solve(Lmat, rhs, q)
            if att == 1:
                first_rk, first_full, first_solv = rk, (rk == m), solv
            if solv:
                attempts = att
                retry_solv = True
                s1 = fq_matvec(Tinv, v1 + sol[:o], q)
                s2 = fq_matvec(Tinv, v2 + sol[o:], q)
                p1 = [eval_quad(P[i], s1, q) for i in range(m)]
                p2 = [eval_quad(P[i], s2, q) for i in range(m)]
                p12 = [eval_polar(P[i], s1, s2, q) for i in range(m)]
                pub = [(fq_matvec(E11, p1, q)[r] + fq_matvec(E12, p12, q)[r] + fq_matvec(E22, p2, q)[r]) % q for r in range(m)]
                pub_ok = (pub == target)
                break
        if not retry_solv:
            attempts = max_retries

    check(s["firstTryRank"] == first_rk, "firstTryRank matches")
    check(s["firstTryFullRank"] == first_full, "firstTryFullRank matches")
    check(s["firstTrySolved"] == first_solv, "firstTrySolved matches")
    check(s["retrySolved"] == retry_solv, "retrySolved matches")
    check(s["attemptsUsed"] == attempts, "attemptsUsed matches")
    check(s["publicVerifyPass"] == pub_ok, "publicVerifyPass matches")

    Lm = [[1 if i == j else (prng.next_int(5) - 2 if i > j else 0) for j in range(n)] for i in range(n)]
    Rm = [[1 if i == j else (prng.next_int(5) - 2 if i < j else 0) for j in range(n)] for i in range(n)]
    TR = [[sum(Lm[i][t] * Rm[t][j] for t in range(n)) for j in range(n)] for i in range(n)]
    Linv = [[1 if i == j else 0 for j in range(n)] for i in range(n)]
    for i in range(1, n):
        for j in range(i):
            Linv[i][j] = -sum(Lm[i][t] * Linv[t][j] for t in range(j, i))
    Rinv = [[1 if i == j else 0 for j in range(n)] for i in range(n)]
    for i in range(n - 2, -1, -1):
        for j in range(i + 1, n):
            Rinv[i][j] = -sum(Rm[i][t] * Rinv[t][j] for t in range(i + 1, j + 1))
    TRinv = [[sum(Rinv[i][t] * Linv[t][j] for t in range(n)) for j in range(n)] for i in range(n)]
    UR = [[TRinv[r][v + c] for c in range(o)] for r in range(n)]
    alpha = 1.0 / 7.0
    TRf = [[float(TR[r][c]) * alpha for c in range(n)] for r in range(n)]
    TRft = [[TRf[c][r] for c in range(n)] for r in range(n)]
    URf = [[float(UR[r][c]) / alpha for c in range(o)] for r in range(n)]
    URft = [[URf[r][c] for r in range(n)] for c in range(o)]
    max_frob = 0.0
    for i in range(m):
        FRf = [[float(F[i][r][c]) for c in range(n)] for r in range(n)]
        PRf = f64_matmul(f64_matmul(TRft, FRf), TRf)
        blk = f64_matmul(f64_matmul(URft, PRf), URf)
        frob = math.sqrt(sum(blk[a][b] * blk[a][b] for a in range(o) for b in range(o)))
        if frob > max_frob:
            max_frob = frob
    check(abs(s["f64RealOilResidual"] - max_frob) < 1e-11, f"f64RealOilResidual {s['f64RealOilResidual']} vs {max_frob}")
    return {
        "key": f"mode={mode}|q={q}|v={v}|o={o}|m={m}",
        "unwhippedFullRank": u_rk == m,
        "firstTryFullRank": first_full,
        "firstTrySolved": first_solv,
        "retrySolved": retry_solv,
        "publicVerifyPass": pub_ok,
    }


def verify_cli_report_and_rejections():
    with tempfile.TemporaryDirectory() as tmp:
        out_json = os.path.join(tmp, "exp14.json")
        r = subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json],
                           capture_output=True, text=True, check=False)
        check(r.returncode == 0, "CLI run default EXP-14-001 recipe: " + r.stderr)
        original_recipe = json.load(open(FIXTURE, "r", encoding="utf-8"))
        rep = json.load(open(out_json, "r", encoding="utf-8"))
        check(rep["status"] == "PASS", "CLI status PASS")
        _computed_hash, expected_schedule = verify_report_provenance(original_recipe, rep)
        neg_passed = run_provenance_negative_tests(original_recipe, rep)
        check(neg_passed >= 6, f"provenance negative tests passed ({neg_passed})")
        check(rep["completedSamples"] == 24, "24 samples")
        inv = rep["summary"]["invariants"]
        check(inv["allOilZero"] and inv["allOilOraclePass"] and inv["allSolvedVerifyPublic"] and inv["allExactRealOilVanish"],
              "All mandatory invariants true")
        indep_rows = [reproduce_exp14_sample_py(s, exp_item) for exp_item, s in zip(expected_schedule, rep["results"])]
        by_cell = {}
        for row in indep_rows:
            by_cell.setdefault(row["key"], []).append(row)

        strat = rep["summary"]["stratified"]
        check(len(strat) == len(by_cell) == 4, "4 stratified cells")
        for cell in strat:
            rows = by_cell[cell["key"]]
            cn = len(rows)
            check(cell["n"] == cn == 6, f"cell {cell['key']} n == 6")
            for field in ["firstTryFullRank", "firstTrySolved", "retrySolved", "publicVerifyPass"]:
                cnt = sum(1 for r in rows if r[field])
                lo, hi = wilson_95(cnt, cn)
                check(cell[field]["count"] == cnt, f"count {cell['key']} {field}")
                check(abs(cell[field]["wilson95"]["low"] - lo) < 1e-12, f"wilson low {cell['key']} {field}")
                check(abs(cell[field]["wilson95"]["high"] - hi) < 1e-12, f"wilson high {cell['key']} {field}")
            for dkey, (fa, fb) in (
                ("firstTryVsRetry", ("firstTrySolved", "retrySolved")),
                ("unwhippedVsWhipped", ("unwhippedFullRank", "firstTryFullRank")),
            ):
                n00 = sum(1 for r in rows if (not r[fa]) and (not r[fb]))
                n01 = sum(1 for r in rows if (not r[fa]) and r[fb])
                n10 = sum(1 for r in rows if r[fa] and (not r[fb]))
                n11 = sum(1 for r in rows if r[fa] and r[fb])
                blk = cell["pairedDiscordance"][dkey]
                check((blk["n00"], blk["n01"], blk["n10"], blk["n11"]) == (n00, n01, n10, n11), f"paired {dkey}")
                check(abs(blk["pairedRateDiff"] - ((n10 - n01) / cn)) < 1e-15, f"pairedRateDiff {dkey}")
            if cell["schemeMode"] == "uov":
                check(cell["pairedDiscordance"]["unwhippedVsWhipped"]["applicable"] is False, "N13: UOV unwhippedVsWhipped applicable=False")
                check(cell["pairedDiscordance"]["unwhippedVsWhipped"]["role"] == "positive-control", "N13: UOV role=positive-control")
            else:
                check(cell["pairedDiscordance"]["unwhippedVsWhipped"]["applicable"] is True, "N13: MAYO unwhippedVsWhipped applicable=True")
                check(cell["pairedDiscordance"]["unwhippedVsWhipped"]["n01"] == cell["firstTryFullRank"]["count"],
                      "MAYO unwhipped always < full rank while whipped makes full rank attainable")

        pd = rep["summary"]["pooledDescriptive"]
        check(pd["firstTryFullRankCount"] == sum(1 for r in indep_rows if r["firstTryFullRank"]), "pooled firstTryFullRankCount")
        check(pd["firstTrySolvedCount"] == sum(1 for r in indep_rows if r["firstTrySolved"]), "pooled firstTrySolvedCount")
        check(pd["retrySolvedCount"] == sum(1 for r in indep_rows if r["retrySolved"]), "pooled retrySolvedCount")
        check(pd["publicVerifyPassCount"] == sum(1 for r in indep_rows if r["publicVerifyPass"]), "pooled publicVerifyPassCount")

        # 5 strict parameter / sweep rejections
        base = json.load(open(FIXTURE, "r", encoding="utf-8"))
        bad_cases = [
            ("non-prime q=15", lambda d: d["sweep"][1].__setitem__("values", [15])),
            ("unknown schemeMode", lambda d: d["sweep"][0].__setitem__("values", ["rainbow"])),
            ("non-canonical 7-decimal f64ResidualTol", lambda d: d["parameters"].__setitem__("f64ResidualTol", 0.0001234)),
            ("maxVinegarRetries=0", lambda d: d["parameters"].__setitem__("maxVinegarRetries", 0)),
            ("unknown sweep axis k", lambda d: d["sweep"].append({"name": "k", "values": [3]})),
        ]
        rejected = 0
        for label, mutate in bad_cases:
            bad = json.loads(json.dumps(base))
            mutate(bad)
            p = os.path.join(tmp, f"bad_{rejected}.json")
            json.dump(bad, open(p, "w", encoding="utf-8"))
            rr = subprocess.run(["node", CLI, "experiment", "run", "--recipe", p, "--out", os.path.join(tmp, "o.json")],
                                capture_output=True, text=True, check=False)
            check(rr.returncode != 0, f"strict rejection failed to reject {label}")
            rejected += 1
        return rejected

if __name__ == "__main__":
    verify_independent_math()
    rej = verify_cli_report_and_rejections()
    print(f"PASS test_exp14_cross_check.py ({checks} checks across q in [17, 31, 61, 127] + {rej} strict rejections)")

