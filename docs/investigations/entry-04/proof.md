# A sharp stretch bound for a quaternion quadratic iteration

Investigation: `INV-04-002` (methodVersion `1.0.0`). Finding: `FINDING-04-002`.

Evidence classification: **derived proposition awaiting review**.

- `formalProofStatus`: `partial-integer-domain`
- `leanStatus`: Lean checks six exact statements over integer quaternions for FINDING-04-002. The real-valued derivation, cycle certificates and floating-point implementation have separate evidence. External review remains open.
- `symbolicCheck`: paper proof + SymPy / exact rational arithmetic
- `peerReviewStatus`: external review and a comprehensive prior-art search remain open

Lean checks six exact statements over integer quaternions for FINDING-04-002. The real-valued derivation, cycle certificates and floating-point implementation have separate evidence. External review remains open. The historical `FINDING-04-001` fixture is separate and has no blanket Lean certificate. The statements
below are a paper derivation supported by the reproducible checks in
`work/investigations/entry-04/` (`verify.py`, `orbit_check.py`,
`entry04_check.py`, `free_run.mjs`). This investigation has its own method
identity and does not reuse any `EXP-04-001` report hash as its identity.

## Definitions

Let F(q) = q^2 + c on Hamilton's quaternions with c fixed within a run.
Use coordinates (real, i, j, k) and the ordinary Euclidean norm on R^4.
Write q_j = F^j(q_0), J_n = D(F^n)(q_0) with real derivative in all four
initial coordinates, J_0 = I. Define

    d_n = product over 0 <= j < n of 2 |q_j|
    e_n = product over 0 <= j < n of 2 |Re(q_j)|
    R_n = d_n / ||J_n||_2

Here ||.||_2 is the operator norm (largest singular value). We use the
ratio only when the denominator is nonzero. A zero orbit factor makes
both d_n and J_n zero, so R_n is undefined when d_n = 0 (and whenever
||J_n||_2 = 0). Every statement about R_n below assumes d_n > 0. The quantity R_n measures slack in a bound.
An individual directional derivative can be much smaller than the norm.

## 1. Sharp upper bound

Write q = a + v, h = t + w with v,w imaginary vectors. Then

    L_q h = D F(q)[h] = qh + hq = 2(at - v.w, a w + t v)
    |L_q h|^2 = 4 |q|^2 |h|^2 - 4 |v cross w|^2.

Thus ||L_q||_2 = 2|q| and equality holds exactly when h commutes with q.
The maximizing plane for a non-real q is span{1,v}.

All imaginary orbit vectors belong to the same plane in R^3 containing
Im(q_0) and Im(c), since Im(q_{j+1}) = 2 Re(q_j) Im(q_j) + Im(c).
Choose any such plane if these initial vectors are collinear. Adjoin
the real axis to form a three-space W. Every L_q in the orbit preserves
W and its perpendicular line. On W the three singular values are
2|q|, 2|q| and 2|a|. On the perpendicular line L_q acts by 2a.

By multiplicativity of determinants on W,

    |det(J_n restricted to W)| = d_n^2 e_n.

The largest singular value on W is at least the geometric mean of the
three singular values. Submultiplicativity gives the other inequality.

    (d_n^2 e_n)^(1/3) <= ||J_n||_2 <= d_n.
    For e_n > 0,  1 <= R_n <= (d_n/e_n)^(1/3).

For e_n=0 the determinant lower bound is trivial. The example below
has e_n=1 at every step. The lower bound on the norm is attained at
every positive multiple of eight. This proves sharpness for those depths.

## 2. A saturating two-cycle with no singular factors

Set A = 1 + sqrt(2), B = sqrt(3 A). Use the two points and parameter

    q_+ = (-1 + A i + B j) / 2
    q_- = (-1 + A i - B j) / 2
    c   = (5 A - 2) / 4 + A i.

Using A^2 = 2 A + 1 gives F(q_+) = q_- and F(q_-) = q_+.
Both have real part -1/2. Since 1 + A^2 + B^2 = A^3, d_n = A^(3n/2)
and e_n = 1. The norm of the orbit is constant.

Here W = span{1,i,j}. On W take the nonorthogonal basis (1,U,V) with
U = A i + B j and V = A i - B j. Let X = A^2 + B^2, G = A^2 - B^2.
In this basis the two derivatives are

             [ -1 -X -G ]                [ -1 -G -X ]
    L_plus = [  1 -1  0 ]      L_minus = [  0 -1  0 ]
             [  0  0 -1 ]                [  1  0 -1 ].

M = L_minus L_plus has characteristic polynomial

    (t - A^2)(t^2 + A^4).

It divides t^4 - A^8. Cayley-Hamilton implies M^4 = A^8 I_3.
This scalar identity is basis independent. The perpendicular k direction
acquires a factor -1 per step. In the ORIGINAL orthonormal coordinates

    J_8 = diag(A^8, A^8, A^8, 1).
    R_8 = A^12 / A^8 = A^4 = 17 + 12 sqrt(2) = 33.970562748477...
    R_(8m) = (17 + 12 sqrt(2))^m,  m = 1,2,...

This is exact growth along a bounded orbit. The finite-difference
diagnostic need not remain accurate at large depth. Numerical tests of
the constructed orbit stop at step eight. Larger multiples are a direct
algebraic consequence of periodicity, not long floating-point runs.

### Prior art for the two-cycle family

The general quaternionic two-cycle family used here is due to Shizuo Nakane,
"Dynamics of a family of quadratic maps in the quaternion space",
Academic Reports, Faculty of Engineering, Tokyo Institute of Polytechnics
25(1), 1-5 (2002), https://www.t-kougei.ac.jp/research/pdf/vol1-25-01.pdf
(see p. 4, the calculation before Lemma 4.4, for the explicit non-slice
period-two family and its existence condition; a longer article with the
same title appeared in Internat. J. Bifur. Chaos 15(8), 2535-2543 (2005),
https://doi.org/10.1142/S0218127405013460). Nakane also treats the real
derivative matrix, the invariant planes, and transverse multipliers of
periodic points outside the complex slice (Lemmas 2.1, 3.1, 4.1, 4.2, 4.5).

In the notation of that construction, c = s + b with b imaginary and
b nonzero gives q+ and q- with real part -1/2 and imaginary parts
b/2 +/- a, where a is perpendicular to b and
|a|^2 = 3/4 + s - |b|^2/4. Substituting b = u i, a = v j/2, and
s = (u^2 + v^2 - 3)/4 gives exactly the pair and parameter in Section 2
and the one-parameter family in Section 3. The family itself is therefore
not claimed as new. The candidate contributions of this note are narrower:
the sandwich bound for the finite-time maximum stretch, the third-step
strictness criterion, the saturation R_(8m) = (17 + 12 sqrt(2))^m on the
constructed orbit, and the fixed-depth non-unimodality certificate. A
comprehensive prior-art search, including the full text of the 2005
article, remains open. All statements stay classified as a derived
proposition awaiting review.

## 3. A one-parameter experiment

Fix X as above. Set u = sqrt(X) cos(theta/2), v = sqrt(X) sin(theta/2).
Replace the two points by (-1 + u i +/- v j)/2 and c by (X-3)/4 + u i.
This preserves the two-cycle equation, the norms, d_n and e_n. At angle
zero the cycle degenerates to a fixed point. The other endpoint has real c.
Both endpoints saturate the scalar bound, R_8=1. At the constructed angle

    cos(theta) = (A^2 - B^2) / X,  theta = 96.2112288394... degrees,

R_8 reaches its upper bound from Section 1. The proof gives a global
maximizer in this family without relying on a grid search or uniqueness.
The best grid point in pilot.csv is 96.25 degrees with R_8 about 33.828.

For a simpler binary-exact two-cycle, take q_0 = (-1+i)/2 and
c = (-1+i+j)/2. The other point is (-1+j)/2. Entry 04 gives R_28
about 12.3031512. This second example is outside the fixed-X family.

## 4. Why the first two steps can hide the effect

Assume d_n > 0. At n=1,2, R_n always equals 1. The unit input
h = conjugate(q_0) / |q_0| is maximally stretched at step one and
emerges real, so step two is maximally stretched as well.

For n >= 3 the equality R_n = 1 holds exactly if Re(q_0) = 0 or q_0
commutes with c. In either case a direction attaining the norm exists,
so the ratio is defined. Otherwise ||J_n||_2 < d_n.

Proof. If q_0 commutes with c, a common complex plane carries the full
stretch throughout. If q_0 is pure imaginary, q_1 = c - |q_0|^2 and all
subsequent iterates belong to a common complex plane. Use the initial h
above, whose image is real. This proves both sufficient conditions.

For the converse write a_j = Re(q_j), v_j = Im(q_j), b = Im(c). Suppose
a_0 is nonzero and v_0 cross b is nonzero. Note that a_0 != 0 together
with q_0 not commuting with c implies that q_0 is non-real: a real q_0
has v_0 = 0 and therefore commutes with every quaternion. So the
hypothesis excludes both listed exceptions. Then v_0 cross v_1 = v_0 cross b.
The two maximizing planes at steps one and two intersect only on the
real line. The first derivative maps its maximizing plane onto itself,
so any direction achieving full stretch twice must be real AFTER the
first step. Its image after the second is a nonzero real multiple of q_1.
But v_1 cross v_2 = v_1 cross b = 2 a_0 (v_0 cross b) is nonzero.
That direction cannot maximize step three. The norm is attained in finite
dimension, hence the inequality is strict. Submultiplicativity preserves
strictness at later depths as long as d_n remains positive.

In the 24 reference probes, sample 2 has imaginary part (-.45,-.15,0)
parallel to the classic parameter's (.6,.2,0). Sample 11 has real part
zero. These are the only two exceptions at depth three and five on the
original decimal grid. The other 22 excess ratios are already visible at
depth three. For these tests the numerical equality tolerance is 1e-10.

## 5. The 40-step secondary feature and the four calculation paths

For the one-parameter family of Section 3 at depth N = 40, define the
normalized score S = R_40 / A^20. At the four witnesses
cos(theta) in {1/100, 0, -1/80, -1/25}, ordered by increasing angle, the
exact Q(sqrt(2)) sign test in `entry04_check.py` gives S < 19/100,
S > 19/100, S < 19/100, S > 19/100. By continuity this certifies a
secondary feature (an interior local maximum followed by an interior
local minimum). It does not locate the turning points or prove uniqueness.

`orbit_check.py` checks in exact arithmetic that all four witnesses keep
|q|^2 = (7 + 5 sqrt(2))/4 < 16 through all 40 steps, so none bails out
(bailout radius 4). Completing 40 steps is not the same as staying on the
exact two-cycle in floating point. Four calculation paths are therefore
reported separately by `free_run.mjs` and the Python checks:

1. Free-running Float64 orbit (environment dependent; an observation, not a fixture)
2. Constrained exact-cycle Float64 (derivative products on the known alternating pair)
3. High-precision reference (mpmath, 115 decimal digits, direct SVD)
4. Exact Q(sqrt(2)) certificate (rational sign tests)

## Reproduction

From the repository root:

    node work/investigations/entry-04/generate_pilot.mjs --check
    python3 -B work/investigations/entry-04/verify.py
    python3 -B work/investigations/entry-04/orbit_check.py
    python3 -B work/investigations/entry-04/entry04_check.py
    node work/investigations/entry-04/free_run.mjs

`verify.py` needs SymPy and NumPy. `entry04_check.py --svd` optionally
needs mpmath. The other checks use only the Python standard library or Node.
