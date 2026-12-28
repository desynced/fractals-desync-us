"""Independent 60-digit Decimal reference cross-check for Entry 08 MG-HERMITE-08-v2.
Verifies:
  1. Hermite basis equivalence between expanded and factored integer-scaled polynomials.
  2. Exact unrounded binary64 initial values passed as integer ratios (float.as_integer_ratio)
     compared node-by-node against JS integrateMG within 1e-11 * (1 + |ref|).
  3. Exact analytical first-interval solution on [0, D]:
     x(t) = C / gamma + (x0 - C / gamma) * exp(-gamma * t), C = beta * x0 / (1 + x0^10),
     checking step-halving truncation error across r = 1, 2, 4.
  4. Fine reference r = 32 and r = 64 in Python on a short smooth fixture.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
"""

from decimal import Decimal, getcontext
import json
import pathlib
import subprocess
import sys

getcontext().prec = 60

ROOT = pathlib.Path(__file__).resolve().parent.parent


def dec_from_float_exact(val: float) -> Decimal:
    num, den = val.as_integer_ratio()
    return Decimal(num) / Decimal(den)


def mg_rhs_dec(beta: Decimal, gamma: Decimal, x: Decimal, d: Decimal) -> Decimal:
    return (beta * d) / (Decimal(1) + d ** 10) - gamma * x


def hermite_eval_poly_dec(a: Decimal, b: Decimal, fa: Decimal, fb: Decimal, h: Decimal, s: Decimal) -> Decimal:
    """Evaluate cubic Hermite polynomial on [0, h] at dimensionless s in [0, 1]
    using explicit polynomial coefficients c0 + c1*s + c2*s^2 + c3*s^3."""
    u = h * fa
    v = h * fb
    c0 = a
    c1 = u
    c2 = Decimal(3) * (b - a) - Decimal(2) * u - v
    c3 = Decimal(2) * (a - b) + u + v
    return ((c3 * s + c2) * s + c1) * s + c0


def integrate_mg_decimal(beta_f: float, gamma_f: float, tau: int, steps: int, r: int, x0_f: float):
    beta = dec_from_float_exact(beta_f)
    gamma = dec_from_float_exact(gamma_f)
    x0 = dec_from_float_exact(x0_f)
    H = Decimal("0.025")
    h = H / Decimal(r)
    L = (tau - 1) * r
    N = steps * r
    xs = [x0]
    fs = [mg_rhs_dec(beta, gamma, x0, x0)]
    half = Decimal("0.5")
    six = Decimal(6)

    for n in range(N):
        j = n - L
        if j < 0:
            d0 = x0
            dm = x0
            d1 = x0
        else:
            a, fa = xs[j], fs[j]
            b, fb = xs[j + 1], fs[j + 1]
            d0 = a
            dm = hermite_eval_poly_dec(a, b, fa, fb, h, half)
            d1 = b
        x = xs[n]
        k1 = mg_rhs_dec(beta, gamma, x, d0)
        k2 = mg_rhs_dec(beta, gamma, x + half * h * k1, dm)
        k3 = mg_rhs_dec(beta, gamma, x + half * h * k2, dm)
        k4 = mg_rhs_dec(beta, gamma, x + h * k3, d1)
        y = x + (h / six) * (k1 + Decimal(2) * k2 + Decimal(2) * k3 + k4)
        f_acc = mg_rhs_dec(beta, gamma, y, d1)
        xs.append(y)
        fs.append(f_acc)
    obs = [xs[i] for i in range(0, N + 1, r)]
    return xs, fs, obs


def check_basis_equivalence():
    """Verify expanded vs factored integer-scaled Hermite basis over test tuples."""
    for d in (1, 2, 3, 4):
        for k in range(-1, d + 2):
            for a, b, u, v in ((3, -5, 7, -11), (0, 1, -2, 4), (13, 17, 19, 23)):
                p_exp = (
                    (2 * k**3 - 3 * d * k**2 + d**3) * a
                    + (k**3 - 2 * d * k**2 + d**2 * k) * u
                    + (3 * d * k**2 - 2 * k**3) * b
                    + (k**3 - d * k**2) * v
                )
                p_fac = (
                    (d + 2 * k) * (d - k) ** 2 * a
                    + k * (d - k) ** 2 * u
                    + k**2 * (3 * d - 2 * k) * b
                    - k**2 * (d - k) * v
                )
                assert p_exp == p_fac, f"basis mismatch d={d} k={k}: {p_exp} vs {p_fac}"
    print("ok   Hermite expanded vs factored integer-scaled basis equivalence")


def run_js_fixtures():
    script = """
import { integrateMG } from "./site/fractals/research/mackey-glass-v2.js";
import { createPrng } from "./site/fractals/experiments/prng.js";
const rng = createPrng(7, 8);
const x0_a = 0.5 + rng.nextFloat() * 0.8;
const x0_b = 0.5 + rng.nextFloat() * 0.8;
const cases = [
  { name: "default-r1", params: { beta: 2, gamma: 1, tau: 10, steps: 24, refinement: 1 }, x0: x0_a },
  { name: "default-r2", params: { beta: 2, gamma: 1, tau: 10, steps: 24, refinement: 2 }, x0: x0_a },
  { name: "default-r4", params: { beta: 2, gamma: 1, tau: 10, steps: 24, refinement: 4 }, x0: x0_a },
  { name: "tau2-r2",    params: { beta: 2.5, gamma: 1.2, tau: 2, steps: 16, refinement: 2 }, x0: x0_b },
  { name: "equil-r1",   params: { beta: 2, gamma: 1, tau: 6, steps: 16, refinement: 1 }, x0: 1.0 },
];
const out = cases.map(c => {
  const res = integrateMG(c.params, c.x0, { recordTrace: true });
  return { name: c.name, params: c.params, x0: c.x0, ok: res.ok, obsX: res.obsX, finalX: res.finalX, span: res.span };
});
process.stdout.write(JSON.stringify(out));
"""
    proc = subprocess.run(["node", "--input-type=module", "-e", script], cwd=str(ROOT), capture_output=True, text=True, check=True)
    return json.loads(proc.stdout)


def main():
    check_basis_equivalence()
    js_cases = run_js_fixtures()
    max_rel = Decimal(0)
    for c in js_cases:
        assert c["ok"], f"JS integrateMG failed for {c['name']}"
        p = c["params"]
        _, _, obs_ref = integrate_mg_decimal(p["beta"], p["gamma"], p["tau"], p["steps"], p["refinement"], c["x0"])
        assert len(obs_ref) == len(c["obsX"]), f"obs length mismatch for {c['name']}"
        for idx, (js_val, ref_val) in enumerate(zip(c["obsX"], obs_ref)):
            err = abs(dec_from_float_exact(js_val) - ref_val)
            tol = Decimal("1e-11") * (Decimal(1) + abs(ref_val))
            if err > max_rel:
                max_rel = err
            assert err <= tol, f"{c['name']} node {idx}: err={err} > tol={tol}"
        print(f"ok   60-digit Decimal node match: {c['name']} ({len(obs_ref)} nodes)")

    # Exact first-interval analytical check on [0, D] for tau=10 (D=0.225), steps=9 (T=0.225)
    x0_val = js_cases[0]["x0"]
    beta_d, gamma_d, x0_d = Decimal(2), Decimal(1), dec_from_float_exact(x0_val)
    C = (beta_d * x0_d) / (Decimal(1) + x0_d ** 10)
    D = Decimal("0.225")
    exact_at_D = C / gamma_d + (x0_d - C / gamma_d) * ((-gamma_d * D).exp())
    errs_first = []
    for r in (1, 2, 4):
        _, _, obs = integrate_mg_decimal(2.0, 1.0, 10, 9, r, x0_val)
        errs_first.append(abs(obs[-1] - exact_at_D))
    assert errs_first[1] < errs_first[0] and errs_first[2] < errs_first[1], f"First-interval step halving did not reduce error: {errs_first}"
    # RK4 on smooth constant-delay first interval has O(h^4) -> ratio ~16
    ratio_12 = errs_first[0] / errs_first[1]
    ratio_24 = errs_first[1] / errs_first[2]
    assert Decimal(14) < ratio_12 < Decimal(18) and Decimal(14) < ratio_24 < Decimal(18), f"Unexpected RK4 first-interval ratios: {ratio_12}, {ratio_24}"
    print(f"ok   Exact first-interval analytical check at t=D: r1/r2={ratio_12:.2f}, r2/r4={ratio_24:.2f}")

    # Fine reference r = 32 and r = 64 in Python on a short smooth fixture (tau=4, steps=12, T=0.30)
    _, _, obs32 = integrate_mg_decimal(2.0, 1.0, 4, 12, 32, x0_val)
    _, _, obs64 = integrate_mg_decimal(2.0, 1.0, 4, 12, 64, x0_val)
    diff_32_64 = abs(obs32[-1] - obs64[-1])
    _, _, obs4 = integrate_mg_decimal(2.0, 1.0, 4, 12, 4, x0_val)
    diff_4_64 = abs(obs4[-1] - obs64[-1])
    assert diff_32_64 < Decimal("1e-9"), f"Fine reference drift too large: {diff_32_64}"
    assert diff_32_64 < diff_4_64, f"Fine reference r=32 not closer to r=64 than r=4: {diff_32_64} vs {diff_4_64}"
    print(f"ok   Fine reference smooth fixture: |X32-X64|={diff_32_64:.3e}, |X4-X64|={diff_4_64:.3e}, max JS/Decimal err={max_rel:.3e}")
    print("PASS check_dde08.py")


if __name__ == "__main__":
    main()
