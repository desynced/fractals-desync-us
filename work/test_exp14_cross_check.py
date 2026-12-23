#!/usr/bin/env python3
"""Independent first-principles Python cross-check for EXP-14-001 (UOV and MAYO).
Uses exact Python arbitrary-precision integers (pow(a, -1, q)) and fractions.Fraction
for the real-slice U^T P_i U = 0 invariant, plus CLI report & strict rejection checks.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""
import json
import math
import os
import subprocess
import sys
import tempfile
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

def verify_cli_report_and_rejections():
    with tempfile.TemporaryDirectory() as tmp:
        out_json = os.path.join(tmp, "exp14.json")
        r = subprocess.run(["node", CLI, "experiment", "run", "--recipe", FIXTURE, "--out", out_json],
                           capture_output=True, text=True, check=False)
        check(r.returncode == 0, "CLI run default EXP-14-001 recipe: " + r.stderr)
        rep = json.load(open(out_json, "r", encoding="utf-8"))
        check(rep["status"] == "PASS", "CLI status PASS")
        check(rep["completedSamples"] == 24, "24 samples")
        inv = rep["summary"]["invariants"]
        check(inv["allOilZero"] and inv["allOilOraclePass"] and inv["allSolvedVerifyPublic"] and inv["allExactRealOilVanish"],
              "All mandatory invariants true")
        strat = rep["summary"]["stratified"]
        check(len(strat) == 4, "4 stratified cells")
        for cell in strat:
            n = cell["n"]
            check(n == 6, f"cell {cell['key']} n == 6")
            for field in ["firstTryFullRank", "firstTrySolved", "retrySolved", "publicVerifyPass"]:
                lo, hi = wilson_95(cell[field]["count"], n)
                check(abs(cell[field]["wilson95"]["low"] - lo) < 1e-12, f"wilson low {cell['key']} {field}")
                check(abs(cell[field]["wilson95"]["high"] - hi) < 1e-12, f"wilson high {cell['key']} {field}")
            if cell["schemeMode"] == "mayo":
                check(cell["pairedDiscordance"]["unwhippedVsWhipped"]["n01"] == cell["firstTryFullRank"]["count"],
                      "MAYO unwhipped always < full rank while whipped reaches full rank")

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

