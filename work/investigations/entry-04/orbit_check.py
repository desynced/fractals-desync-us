"""Exact 40-factor and no-bailout supplement for the four Entry 04 witness points.

Investigation INV-04-002 (methodVersion 1.0.0), finding FINDING-04-002.
Standard library only. Run from the repository root:

    python3 -B work/investigations/entry-04/orbit_check.py

For each witness cos(theta) in {1/100, 0, -1/80, -1/25} this checks, in exact
Q(sqrt(2)) arithmetic, that the constrained two-cycle orbit keeps
real part -1/2 and constant |q|^2 = (7 + 5 sqrt(2))/4 < 16 (bailout radius 4)
through all 41 states, i.e. all 40 steps complete without bailout. It then
runs the exact certificate in entry04_check.py.
"""
import sys
from pathlib import Path
from fractions import Fraction as F

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from entry04_check import A, X, Q, angles, require, certify  # noqa: E402


def same(x, y):
    return (x - y).sign() == 0


def main():
    for letter, t in zip("ABCD", angles):
        # Work in the basis 1, u*i, v*j using exact squares.
        # q = a + b u i + c v j. The imaginary terms cancel cross products
        # under squaring. The coefficient of u*i in the Julia constant is 1.
        usq = X * ((1 + t) / 2)
        vsq = X * ((1 - t) / 2)
        require(usq.sign() == 1 and vsq.sign() == 1 and same(usq + vsq, X))
        real_c = (X - 3) * F(1, 4)
        a, b, c = Q(F(-1, 2)), Q(F(1, 2)), Q(F(1, 2))
        factors = 0
        for n in range(41):
            require(same(a, Q(F(-1, 2))) and same(b, Q(F(1, 2))) and same(c, Q(F((-1) ** n, 2))))
            radius2 = a * a + b * b * usq + c * c * vsq
            require(same(radius2, A ** 3 * F(1, 4)) and (16 - radius2).sign() == 1)
            if n < 40:
                a, b, c = a * a - b * b * usq - c * c * vsq + real_c, 2 * a * b + 1, 2 * a * c
                factors += 1
        require(factors == 40)
        print(letter, "cos(angle) =", t, "41 states, 40 steps, constant radius^2 = (7 + 5 sqrt(2))/4 < 16")
    certify()
    print("PASS orbit_check: 4/4 witnesses complete 40 steps inside the bailout radius; exact certificate passed")


if __name__ == "__main__":
    main()
