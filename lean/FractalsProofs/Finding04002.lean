/-
  FINDING-04-002 Lean 4 formalization: Quaternion Julia finite-step sandwich
  inequality and step-3 onset lemma over exact Int quaternions.
  Pure Lean 4 core (no Mathlib), complete proofs, standard core axioms only, plain ASCII.
  MIT, Copyright (c) 2026 Joseph Ball.
-/
namespace FractalsProofs
namespace Finding04002

local infix:50 " <> " => Ne

theorem sq_nonneg (a : Int) : 0 <= a * a := by
  cases Int.le_total 0 a with
  | inl h => exact Int.mul_nonneg h h
  | inr h =>
    have h' : 0 <= -a := by omega
    have := Int.mul_nonneg h' h'
    have e : (-a) * (-a) = a * a := by rw [Int.neg_mul, Int.mul_neg, Int.neg_neg]
    omega

theorem sq_eq_zero {a : Int} (h : a * a = 0) : a = 0 := by
  rcases Int.lt_trichotomy a 0 with h1 | h1 | h1
  . have : a * a > 0 := by
      have h2 : 0 < -a := by omega
      have := Int.mul_pos h2 h2
      have e : (-a) * (-a) = a * a := by rw [Int.neg_mul, Int.mul_neg, Int.neg_neg]
      omega
    omega
  . exact h1
  . have := Int.mul_pos h1 h1; omega

structure Quat where
  w : Int
  x : Int
  y : Int
  z : Int
  deriving DecidableEq

namespace Quat

def add (p q : Quat) : Quat := (Quat.mk (p.w + q.w) (p.x + q.x) (p.y + q.y) (p.z + q.z))
def smul (k : Int) (p : Quat) : Quat := (Quat.mk (k * p.w) (k * p.x) (k * p.y) (k * p.z))
def mul (p q : Quat) : Quat :=
  (Quat.mk (p.w * q.w - p.x * q.x - p.y * q.y - p.z * q.z) (p.w * q.x + p.x * q.w + p.y * q.z - p.z * q.y) (p.w * q.y - p.x * q.z + p.y * q.w + p.z * q.x) (p.w * q.z + p.x * q.y - p.y * q.x + p.z * q.w))
def conj (p : Quat) : Quat := (Quat.mk (p.w) (-p.x) (-p.y) (-p.z))
def ns (p : Quat) : Int := p.w * p.w + p.x * p.x + p.y * p.y + p.z * p.z
def dot (p q : Quat) : Int := p.w * q.w + p.x * q.x + p.y * q.y + p.z * q.z
/-- Left multiplication derivative of q |-> q^2: L_q h = q h + h q. -/
def L (q h : Quat) : Quat := add (mul q h) (mul h q)

def crossX (p q : Quat) : Int := p.y * q.z - p.z * q.y
def crossY (p q : Quat) : Int := p.z * q.x - p.x * q.z
def crossZ (p q : Quat) : Int := p.x * q.y - p.y * q.x
def crossNs (p q : Quat) : Int := crossX p q * crossX p q + crossY p q * crossY p q + crossZ p q * crossZ p q

theorem ns_nonneg (p : Quat) : 0 <= ns p := by
  have h1 := sq_nonneg p.w; have h2 := sq_nonneg p.x; have h3 := sq_nonneg p.y; have h4 := sq_nonneg p.z
  unfold ns; omega

theorem ns_eq_zero {p : Quat} (h : ns p = 0) : p = (Quat.mk (0) (0) (0) (0)) := by
  have h1 := sq_nonneg p.w; have h2 := sq_nonneg p.x; have h3 := sq_nonneg p.y; have h4 := sq_nonneg p.z
  unfold ns at h
  have e1 := sq_eq_zero (a := p.w) (by omega)
  have e2 := sq_eq_zero (a := p.x) (by omega)
  have e3 := sq_eq_zero (a := p.y) (by omega)
  have e4 := sq_eq_zero (a := p.z) (by omega)
  cases p; simp_all

theorem four_mul (t : Int) : 4 * t = t + t + t + t := by omega
theorem two_mul' (t : Int) : 2 * t = t + t := by omega

theorem L_stretch_identity (q h : Quat) :
    ns (L q h) = 4 * ns q * ns h - 4 * crossNs q h := by
  cases q; cases h
  simp only [ns, L, add, mul, crossNs, crossX, crossY, crossZ]
  simp only [four_mul, Int.add_mul, Int.mul_add]
  simp only [Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem L_conj (q : Quat) : L q (conj q) = (Quat.mk (2 * ns q) (0) (0) (0)) := by
  cases q
  simp only [L, add, mul, conj, ns]
  simp only [two_mul', Int.add_mul, Int.mul_add]
  simp only [Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  congr 1 <;> omega

end Quat
namespace Quat

theorem crossNs_nonneg (p q : Quat) : 0 <= crossNs p q := by
  have h1 := sq_nonneg (crossX p q); have h2 := sq_nonneg (crossY p q); have h3 := sq_nonneg (crossZ p q)
  unfold crossNs; omega

theorem L_upper (q h : Quat) : ns (L q h) <= 4 * ns q * ns h := by
  have hid := L_stretch_identity q h
  have hc := crossNs_nonneg q h
  omega

/-- Orbit of q |-> q^2 + c. -/
def orbit (c q0 : Quat) : Nat -> Quat
  | 0 => q0
  | n + 1 => add (mul (orbit c q0 n) (orbit c q0 n)) c

/-- Derivative product J_n applied to h. -/
def jac (c q0 : Quat) : Nat -> Quat -> Quat
  | 0, h => h
  | n + 1, h => L (orbit c q0 n) (jac c q0 n h)

/-- d_n^2 = product of 4 |q_j|^2. -/
def dsq (c q0 : Quat) : Nat -> Int
  | 0 => 1
  | n + 1 => dsq c q0 n * (4 * ns (orbit c q0 n))

/-- e_n^2 = product of 4 Re(q_j)^2. -/
def esq (c q0 : Quat) : Nat -> Int
  | 0 => 1
  | n + 1 => esq c q0 n * (4 * (orbit c q0 n).w * (orbit c q0 n).w)

theorem dsq_nonneg (c q0 : Quat) : forall n, 0 <= dsq c q0 n
  | 0 => by simp [dsq]
  | n + 1 => by
    simp only [dsq]
    exact Int.mul_nonneg (dsq_nonneg c q0 n) (Int.mul_nonneg (by omega) (ns_nonneg _))

theorem esq_nonneg (c q0 : Quat) : forall n, 0 <= esq c q0 n
  | 0 => by simp [esq]
  | n + 1 => by
    simp only [esq]
    have h1 := sq_nonneg (orbit c q0 n).w
    have h2 : 0 <= 4 * (orbit c q0 n).w * (orbit c q0 n).w := by
      have := Int.mul_nonneg (show (0:Int) <= 4 by omega) h1
      rw [<- Int.mul_assoc] at this
      exact this
    exact Int.mul_nonneg (esq_nonneg c q0 n) h2

/-- Upper half of the sandwich: |J_n h|^2 <= d_n^2 |h|^2 for every h. -/
theorem sandwich_upper (c q0 : Quat) : forall (n : Nat) (h : Quat),
    ns (jac c q0 n h) <= dsq c q0 n * ns h
  | 0, h => by simp [jac, dsq]
  | n + 1, h => by
    simp only [jac, dsq]
    have h1 := L_upper (orbit c q0 n) (jac c q0 n h)
    have h2 := sandwich_upper c q0 n h
    have hk : 0 <= 4 * ns (orbit c q0 n) := Int.mul_nonneg (by omega) (ns_nonneg _)
    have h3 := Int.mul_le_mul_of_nonneg_left h2 hk
    have e : 4 * ns (orbit c q0 n) * (dsq c q0 n * ns h) = dsq c q0 n * (4 * ns (orbit c q0 n)) * ns h := by
      simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega

end Quat
namespace Quat

/-- Gram determinant of three vectors in R^4 (squared 3-volume). -/
def gram3 (u v w : Quat) : Int :=
  let a := dot u u; let b := dot v v; let c := dot w w
  let p := dot u v; let q := dot u w; let r := dot v w
  a * b * c + 2 * p * q * r - a * r * r - b * q * q - c * p * p

theorem dot_self (u : Quat) : dot u u = ns u := rfl

theorem cauchy4 (u v : Quat) : dot u v * dot u v <= ns u * ns v := by
  cases u with | mk a1 a2 a3 a4 =>
  cases v with | mk b1 b2 b3 b4 =>
  simp only [dot, ns]
  have lag : (a1*a1 + a2*a2 + a3*a3 + a4*a4) * (b1*b1 + b2*b2 + b3*b3 + b4*b4) - (a1*b1 + a2*b2 + a3*b3 + a4*b4) * (a1*b1 + a2*b2 + a3*b3 + a4*b4)
    = (a1*b2 - a2*b1)*(a1*b2 - a2*b1) + (a1*b3 - a3*b1)*(a1*b3 - a3*b1) + (a1*b4 - a4*b1)*(a1*b4 - a4*b1)
    + (a2*b3 - a3*b2)*(a2*b3 - a3*b2) + (a2*b4 - a4*b2)*(a2*b4 - a4*b2) + (a3*b4 - a4*b3)*(a3*b4 - a4*b3) := by
    simp only [Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  have l1 := sq_nonneg (a1*b2 - a2*b1)
  have l2 := sq_nonneg (a1*b3 - a3*b1)
  have l3 := sq_nonneg (a1*b4 - a4*b1)
  have l4 := sq_nonneg (a2*b3 - a3*b2)
  have l5 := sq_nonneg (a2*b4 - a4*b2)
  have l6 := sq_nonneg (a3*b4 - a4*b3)
  omega

end Quat
namespace Quat

/-- Hadamard inequality for the Gram determinant. -/
theorem mul_two' (t : Int) : t * 2 = t + t := by omega

theorem had_key (A B C P Q R : Int) :
    A * (A * B * C - (A * B * C + 2 * P * Q * R - A * R * R - B * Q * Q - C * P * P))
      = (A * R - P * Q) * (A * R - P * Q) + Q * Q * (A * B - P * P) + P * P * (A * C - Q * Q)
        + P * P * (Q * Q) := by
  simp only [two_mul', mul_two', Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

/-- Hadamard inequality for the Gram determinant. -/
theorem gram3_hadamard (u v w : Quat) : gram3 u v w <= ns u * ns v * ns w := by
  have huv := cauchy4 u v
  have huw := cauchy4 u w
  have hu := ns_nonneg u
  cases u with | mk a1 a2 a3 a4 =>
  cases v with | mk b1 b2 b3 b4 =>
  cases w with | mk c1 c2 c3 c4 =>
  simp only [gram3, dot, ns] at *
  let A := a1*a1 + a2*a2 + a3*a3 + a4*a4
  let B := b1*b1 + b2*b2 + b3*b3 + b4*b4
  let C := c1*c1 + c2*c2 + c3*c3 + c4*c4
  let P := a1*b1 + a2*b2 + a3*b3 + a4*b4
  let Q := a1*c1 + a2*c2 + a3*c3 + a4*c4
  let R := b1*c1 + b2*c2 + b3*c3 + b4*c4
  show A * B * C + 2 * P * Q * R - A * R * R - B * Q * Q - C * P * P <= A * B * C
  have key := had_key A B C P Q R
  have s1 := sq_nonneg (A * R - P * Q)
  have s2 : 0 <= Q * Q * (A * B - P * P) := Int.mul_nonneg (sq_nonneg Q) (by simp only [A, B, P]; omega)
  have s3 : 0 <= P * P * (A * C - Q * Q) := Int.mul_nonneg (sq_nonneg P) (by simp only [A, C, Q]; omega)
  have s4 : 0 <= P * P * (Q * Q) := Int.mul_nonneg (sq_nonneg P) (sq_nonneg Q)
  rcases Int.lt_trichotomy 0 A with hpos | hzero | hneg
  . have hprod : 0 <= A * (A * B * C - (A * B * C + 2 * P * Q * R - A * R * R - B * Q * Q - C * P * P)) := by omega
    rcases Int.lt_trichotomy (A * B * C - (A * B * C + 2 * P * Q * R - A * R * R - B * Q * Q - C * P * P)) 0 with hneg | hz | hp
    . have hn : 0 < -(A * B * C - (A * B * C + 2 * P * Q * R - A * R * R - B * Q * Q - C * P * P)) := by omega
      have := Int.mul_pos hpos hn
      rw [Int.mul_neg] at this
      omega
    . omega
    . omega
  . have hA : A = 0 := hzero.symm
    have hP : P * P <= 0 := by simp only [A, P] at hA huv; rw [hA, Int.zero_mul] at huv; exact huv
    have hQ : Q * Q <= 0 := by simp only [A, Q] at hA huw; rw [hA, Int.zero_mul] at huw; exact huw
    have hP0 : P = 0 := by have := sq_nonneg P; exact sq_eq_zero (by omega)
    have hQ0 : Q = 0 := by have := sq_nonneg Q; exact sq_eq_zero (by omega)
    rw [hA, hP0, hQ0]
    simp only [Int.mul_zero, Int.zero_mul]
    omega
  . simp only [A] at hneg; omega

end Quat
def det3 (a b c d e f g h i : Int) : Int :=
  a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)

theorem det3_expand (a b c d e f g h i : Int) :
    det3 a b c d e f g h i = a*e*i - a*f*h - b*d*i + b*f*g + c*d*h - c*e*g := by
  unfold det3
  simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem det3_add_r1 (a b c a' b' c' d e f g h i : Int) :
    det3 (a+a') (b+b') (c+c') d e f g h i = det3 a b c d e f g h i + det3 a' b' c' d e f g h i := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem det3_add_r2 (a b c d e f d' e' f' g h i : Int) :
    det3 a b c (d+d') (e+e') (f+f') g h i = det3 a b c d e f g h i + det3 a b c d' e' f' g h i := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem det3_add_r3 (a b c d e f g h i g' h' i' : Int) :
    det3 a b c d e f (g+g') (h+h') (i+i') = det3 a b c d e f g h i + det3 a b c d e f g' h' i' := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem det3_smul_r1 (k a b c d e f g h i : Int) :
    det3 (k*a) (k*b) (k*c) d e f g h i = k * det3 a b c d e f g h i := by
  simp only [det3_expand, Int.mul_sub, Int.mul_add, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem det3_smul_r2 (k a b c d e f g h i : Int) :
    det3 a b c (k*d) (k*e) (k*f) g h i = k * det3 a b c d e f g h i := by
  simp only [det3_expand, Int.mul_sub, Int.mul_add, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem det3_smul_r3 (k a b c d e f g h i : Int) :
    det3 a b c d e f (k*g) (k*h) (k*i) = k * det3 a b c d e f g h i := by
  simp only [det3_expand, Int.mul_sub, Int.mul_add, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem det3_neg_r1 (a b c d e f g h i : Int) :
    det3 (-a) (-b) (-c) d e f g h i = - det3 a b c d e f g h i := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

/- Row decomposition for the k2 minor (components w, x, z). -/
-- LR row of h: (qw*hw - s, qw*hx + qx*hw, qw*hz + qz*hw), s = qx*hx + qy*hy + qz*hz
-- = qw * (hw, hx, hz) + hw * (0, qx, qz) + (-s) * (1, 0, 0)

theorem row_split_w (qw qx qy qz hw hx hy hz : Int) :
    qw * hw - (qx * hx + qy * hy + qz * hz) = qw * hw + (-(qx * hx + qy * hy + qz * hz)) + 0 := by omega

-- determinant of three decomposed rows
theorem det_decomp
    (qw qx qz : Int)
    (uw ux uz vw vx vz ww wx wz su sv sw : Int) :
    det3 (qw * uw + (-su) + 0) (qw * ux + 0 + qx * uw) (qw * uz + 0 + qz * uw)
         (qw * vw + (-sv) + 0) (qw * vx + 0 + qx * vw) (qw * vz + 0 + qz * vw)
         (qw * ww + (-sw) + 0) (qw * wx + 0 + qx * ww) (qw * wz + 0 + qz * ww)
    =
    qw * qw * qw * det3 uw ux uz vw vx vz ww wx wz
    + qw * qw * ww * det3 uw ux uz vw vx vz 0 qx qz
    + qw * qw * (-sw) * det3 uw ux uz vw vx vz 1 0 0
    + qw * vw * qw * det3 uw ux uz 0 qx qz ww wx wz
    + qw * vw * (-sw) * det3 uw ux uz 0 qx qz 1 0 0
    + qw * (-sv) * qw * det3 uw ux uz 1 0 0 ww wx wz
    + qw * (-sv) * ww * det3 uw ux uz 1 0 0 0 qx qz
    + uw * qw * qw * det3 0 qx qz vw vx vz ww wx wz
    + uw * qw * (-sw) * det3 0 qx qz vw vx vz 1 0 0
    + uw * (-sv) * qw * det3 0 qx qz 1 0 0 ww wx wz
    + (-su) * qw * qw * det3 1 0 0 vw vx vz ww wx wz
    + (-su) * qw * ww * det3 1 0 0 vw vx vz 0 qx qz
    + (-su) * vw * qw * det3 1 0 0 0 qx qz ww wx wz := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul, Int.add_zero, Int.zero_add,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

-- Evaluate the pattern determinants that appear in det_decomp.
theorem ev_RRQ (qx qz uw ux uz vw vx vz : Int) :
    det3 uw ux uz vw vx vz 0 qx qz = qx * (uz * vw - uw * vz) + qz * (uw * vx - ux * vw) := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_RRP (uw ux uz vw vx vz : Int) :
    det3 uw ux uz vw vx vz 1 0 0 = ux * vz - uz * vx := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_RQR (qx qz uw ux uz ww wx wz : Int) :
    det3 uw ux uz 0 qx qz ww wx wz = qx * (uw * wz - uz * ww) + qz * (ux * ww - uw * wx) := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_RQP (qx qz uw ux uz : Int) :
    det3 uw ux uz 0 qx qz 1 0 0 = qz * ux - qx * uz := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_RPR (uw ux uz ww wx wz : Int) :
    det3 uw ux uz 1 0 0 ww wx wz = uz * wx - ux * wz := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_RPQ (qx qz uw ux uz : Int) :
    det3 uw ux uz 1 0 0 0 qx qz = qx * uz - qz * ux := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_QRR (qx qz vw vx vz ww wx wz : Int) :
    det3 0 qx qz vw vx vz ww wx wz = qx * (vz * ww - vw * wz) + qz * (vw * wx - vx * ww) := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_QRP (qx qz vw vx vz : Int) :
    det3 0 qx qz vw vx vz 1 0 0 = qx * vz - qz * vx := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_QPR (qx qz ww wx wz : Int) :
    det3 0 qx qz 1 0 0 ww wx wz = qz * wx - qx * wz := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_PRR (vw vx vz ww wx wz : Int) :
    det3 1 0 0 vw vx vz ww wx wz = vx * wz - vz * wx := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_PRQ (qx qz vw vx vz : Int) :
    det3 1 0 0 vw vx vz 0 qx qz = qz * vx - qx * vz := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega

theorem ev_PQR (qx qz ww wx wz : Int) :
    det3 1 0 0 0 qx qz ww wx wz = qx * wz - qz * wx := by
  simp only [det3_expand, Int.mul_sub, Int.sub_mul, Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega


theorem pow2_eq (a : Int) : a ^ 2 = a * a := by simp [Int.pow_succ, Int.pow_zero, Int.one_mul]

theorem k2_cofactor
    (A B C qw qx qy qz : Int)
    (uw ux uy uz vw vx vy vz ww wx wy wz : Int) :
    A * (det3 (qw * uw + (-(qx * ux + qy * uy + qz * uz)) + 0) (qw * ux + 0 + qx * uw) (qw * uz + 0 + qz * uw)
         (qw * vw + (-(qx * vx + qy * vy + qz * vz)) + 0) (qw * vx + 0 + qx * vw) (qw * vz + 0 + qz * vw)
         (qw * ww + (-(qx * wx + qy * wy + qz * wz)) + 0) (qw * wx + 0 + qx * ww) (qw * wz + 0 + qz * ww)
       - qw * (qw*qw + qx*qx + qy*qy + qz*qz) * det3 uw ux uz vw vx vz ww wx wz)
    =
      (qw*qy*uw*vy*wz - qw*qy*uw*vz*wy - qw*qy*uy*vw*wz + qw*qy*uy*vz*ww + qw*qy*uz*vw*wy - qw*qy*uz*vy*ww) * (A*qx + B*qy + C*qz)
    + (qw*qw*qy*vy*wz - qw*qw*qy*vz*wy + qw*qy*qy*vw*wz - qw*qy*qy*vz*ww - qw*qy*qz*vw*wy + qw*qy*qz*vy*ww) * (A*ux + B*uy + C*uz)
    + (-(qw*qw*qy*uy*wz) + qw*qw*qy*uz*wy - qw*qy*qy*uw*wz + qw*qy*qy*uz*ww + qw*qy*qz*uw*wy - qw*qy*qz*uy*ww) * (A*vx + B*vy + C*vz)
    + (qw*qw*qy*uy*vz - qw*qw*qy*uz*vy + qw*qy*qy*uw*vz - qw*qy*qy*uz*vw - qw*qy*qz*uw*vy + qw*qy*qz*uy*vw) * (A*wx + B*wy + C*wz) := by
  rw [det_decomp qw qx qz uw ux uz vw vx vz ww wx wz (qx*ux + qy*uy + qz*uz) (qx*vx + qy*vy + qz*vz) (qx*wx + qy*wy + qz*wz)]
  rw [ev_RRQ, ev_RRP, ev_RQR, ev_RQP, ev_RPR, ev_RPQ, ev_QRR, ev_QRP, ev_QPR, ev_PRR, ev_PRQ, ev_PQR]
  simp only [det3_expand, pow2_eq, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem det3_scale2 (a b c d e f g h i : Int) :
    det3 (2*a) (2*b) (2*c) (2*d) (2*e) (2*f) (2*g) (2*h) (2*i) = 8 * det3 a b c d e f g h i := by
  have m8 : forall t : Int, t * 8 = t+t+t+t+t+t+t+t := by intro t; omega
  have m2 : forall t : Int, t * 2 = t + t := by intro t; omega
  simp only [det3_expand, m8, m2, Int.add_mul, Int.mul_add, Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

namespace Quat

theorem L_w (q h : Quat) : (L q h).w = 2 * (q.w * h.w - q.x * h.x - q.y * h.y - q.z * h.z) := by
  cases q; cases h
  simp only [L, add, mul]
  have m2 : forall t : Int, 2 * t = t + t := by intro t; omega
  simp only [m2, Int.mul_comm]
theorem L_x (q h : Quat) : (L q h).x = 2 * (q.w * h.x + q.x * h.w) := by
  cases q; cases h
  simp only [L, add, mul]
  have m2 : forall t : Int, 2 * t = t + t := by intro t; omega
  simp only [m2, Int.mul_comm, Int.mul_left_comm]
  omega

theorem L_y (q h : Quat) : (L q h).y = 2 * (q.w * h.y + q.y * h.w) := by
  cases q; cases h
  simp only [L, add, mul]
  have m2 : forall t : Int, 2 * t = t + t := by intro t; omega
  simp only [m2, Int.mul_comm, Int.mul_left_comm]
  omega

theorem L_z (q h : Quat) : (L q h).z = 2 * (q.w * h.z + q.z * h.w) := by
  cases q; cases h
  simp only [L, add, mul]
  have m2 : forall t : Int, 2 * t = t + t := by intro t; omega
  simp only [m2, Int.mul_comm, Int.mul_left_comm]
  omega

end Quat
namespace Quat

def k2 (u v w : Quat) : Int := det3 u.w u.x u.z v.w v.x v.z w.w w.x w.z

theorem k2_L_scale (q u v w : Quat) :
    k2 (L q u) (L q v) (L q w) =
      8 * det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.x + 0 + q.x * u.w) (q.w * u.z + 0 + q.z * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.x + 0 + q.x * v.w) (q.w * v.z + 0 + q.z * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.x + 0 + q.x * w.w) (q.w * w.z + 0 + q.z * w.w) := by
  unfold k2
  rw [L_w q u, L_x q u, L_z q u, L_w q v, L_x q v, L_z q v, L_w q w, L_x q w, L_z q w]
  rw [det3_scale2]
  congr 1 <;> simp only [Int.neg_add, Int.sub_eq_add_neg, Int.add_zero, Int.zero_add, Int.add_assoc]

end Quat
namespace Quat

def nperp (N p : Quat) : Int := N.x * p.x + N.y * p.y + N.z * p.z

theorem mul_eq_zero_of_left {a b : Int} (ha : a <> 0) (h : a * b = 0) : b = 0 := by
  rcases Int.mul_eq_zero.mp h with h1 | h1
  . exact absurd h1 ha
  . exact h1

theorem k2_scale_of_perp (N q u v w : Quat) (hA : N.x <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k2 (L q u) (L q v) (L q w) = 8 * q.w * ns q * k2 u v w := by
  have hc := k2_cofactor N.x N.y N.z q.w q.x q.y q.z u.w u.x u.y u.z v.w v.x v.y v.z w.w w.x w.y w.z
  unfold nperp at hq hu hv hw
  rw [hq, hu, hv, hw] at hc
  simp only [Int.mul_zero, Int.add_zero] at hc
  have hDL : det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.x + 0 + q.x * u.w) (q.w * u.z + 0 + q.z * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.x + 0 + q.x * v.w) (q.w * v.z + 0 + q.z * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.x + 0 + q.x * w.w) (q.w * w.z + 0 + q.z * w.w)
      = q.w * ns q * k2 u v w := by
    have hz := mul_eq_zero_of_left hA hc
    unfold ns k2
    simp only [Int.add_zero, Int.zero_add] at hz |-
    omega
  rw [k2_L_scale, hDL]
  simp only [Int.mul_assoc]

end Quat
namespace Quat

def k0 (u v w : Quat) : Int := det3 u.x u.y u.z v.x v.y v.z w.x w.y w.z

theorem k0_decomp (qw qx qy qz uw ux uy uz vw vx vy vz ww wx wy wz : Int) :
    det3 (qw * ux + qx * uw) (qw * uy + qy * uw) (qw * uz + qz * uw)
         (qw * vx + qx * vw) (qw * vy + qy * vw) (qw * vz + qz * vw)
         (qw * wx + qx * ww) (qw * wy + qy * ww) (qw * wz + qz * ww)
    =
    qw * qw * qw * det3 ux uy uz vx vy vz wx wy wz
    + qw * qw * ww * det3 ux uy uz vx vy vz qx qy qz
    + qw * vw * qw * det3 ux uy uz qx qy qz wx wy wz
    + uw * qw * qw * det3 qx qy qz vx vy vz wx wy wz := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

end Quat
namespace Quat

theorem nperp_L (N q h : Quat) (hq : nperp N q = 0) (hh : nperp N h = 0) :
    nperp N (L q h) = 0 := by
  unfold nperp at *
  rw [L_x, L_y, L_z]
  have e : N.x * (2 * (q.w * h.x + q.x * h.w)) + N.y * (2 * (q.w * h.y + q.y * h.w)) + N.z * (2 * (q.w * h.z + q.z * h.w))
      = 2 * q.w * (N.x * h.x + N.y * h.y + N.z * h.z) + 2 * h.w * (N.x * q.x + N.y * q.y + N.z * q.z) := by
    simp only [Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  rw [e, hh, hq]
  omega

-- A * k0 is a combination of the three constraints of u, v, w.
theorem k0_constraint (A B C : Int) (u v w : Quat) :
    A * k0 u v w =
      (v.y * w.z - v.z * w.y) * nperp (Quat.mk (0) (A) (B) (C)) u
      + (-(u.y * w.z - u.z * w.y)) * nperp (Quat.mk (0) (A) (B) (C)) v
      + (u.y * v.z - u.z * v.y) * nperp (Quat.mk (0) (A) (B) (C)) w := by
  cases u; cases v; cases w
  unfold k0 nperp
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

end Quat
namespace Quat

theorem swapXY_nperp (N p : Quat) :
    nperp (Quat.mk (N.w) (N.y) (N.x) (N.z)) (Quat.mk (p.w) (p.y) (p.x) (p.z)) = nperp N p := by
  unfold nperp
  simp only [Int.mul_comm N.y p.y, Int.mul_comm N.x p.x]
  omega

theorem k0_zero_of_perp (N u v w : Quat) (hA : N.x <> 0)
    (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k0 u v w = 0 := by
  have hc := k0_constraint N.x N.y N.z u v w
  have hu' : nperp (Quat.mk (0) (N.x) (N.y) (N.z)) u = 0 := hu
  have hv' : nperp (Quat.mk (0) (N.x) (N.y) (N.z)) v = 0 := hv
  have hw' : nperp (Quat.mk (0) (N.x) (N.y) (N.z)) w = 0 := hw
  rw [hu', hv', hw'] at hc
  simp only [Int.mul_zero, Int.add_zero] at hc
  exact mul_eq_zero_of_left hA hc

theorem k0_scale_of_perp (N q u v w : Quat) (hA : N.x <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k0 (L q u) (L q v) (L q w) = 8 * q.w * ns q * k0 u v w := by
  have hLu := nperp_L N q u hq hu
  have hLv := nperp_L N q v hq hv
  have hLw := nperp_L N q w hq hw
  rw [k0_zero_of_perp N (L q u) (L q v) (L q w) hA hLu hLv hLw,
      k0_zero_of_perp N u v w hA hu hv hw]
  omega

end Quat
namespace Quat

def swapXY (p : Quat) : Quat := (Quat.mk (p.w) (p.y) (p.x) (p.z))
def swapYZ (p : Quat) : Quat := (Quat.mk (p.w) (p.x) (p.z) (p.y))

def k1 (u v w : Quat) : Int := - det3 u.w u.y u.z v.w v.y v.z w.w w.y w.z
def k3 (u v w : Quat) : Int := - det3 u.w u.x u.y v.w v.x v.y w.w w.x w.y

theorem swapXY_L (q h : Quat) : L (swapXY q) (swapXY h) = swapXY (L q h) := by
  cases q; cases h
  simp only [L, add, mul, swapXY]
  congr 1 <;> (simp only [Int.mul_comm, Int.mul_left_comm]; omega)

theorem swapYZ_L (q h : Quat) : L (swapYZ q) (swapYZ h) = swapYZ (L q h) := by
  cases q; cases h
  simp only [L, add, mul, swapYZ]
  congr 1 <;> (simp only [Int.mul_comm, Int.mul_left_comm]; omega)

theorem swapXY_nperp' (N p : Quat) : nperp (swapXY N) (swapXY p) = nperp N p := by
  unfold nperp swapXY
  simp only [Int.mul_comm N.y p.y]
  omega

theorem swapYZ_nperp (N p : Quat) : nperp (swapYZ N) (swapYZ p) = nperp N p := by
  unfold nperp swapYZ
  simp only [Int.mul_comm N.z p.z]
  omega

theorem k2_swapXY (u v w : Quat) : k2 (swapXY u) (swapXY v) (swapXY w) = - k1 u v w := by
  unfold k2 k1 swapXY
  simp only [det3_expand, Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem k2_swapYZ (u v w : Quat) : k2 (swapYZ u) (swapYZ v) (swapYZ w) = - k3 u v w := by
  unfold k2 k3 swapYZ
  simp only [det3_expand, Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem swapXY_swapXY (p : Quat) : swapXY (swapXY p) = p := by cases p; rfl
theorem swapYZ_swapYZ (p : Quat) : swapYZ (swapYZ p) = p := by cases p; rfl

theorem ns_swapXY (p : Quat) : ns (swapXY p) = ns p := by
  unfold ns swapXY; simp only [Int.add_comm, Int.add_left_comm, Int.add_assoc]
theorem ns_swapYZ (p : Quat) : ns (swapYZ p) = ns p := by
  unfold ns swapYZ; simp only [Int.add_comm, Int.add_left_comm, Int.add_assoc]

end Quat
namespace Quat

theorem k1_scale_of_perp (N q u v w : Quat) (hB : N.y <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k1 (L q u) (L q v) (L q w) = 8 * q.w * ns q * k1 u v w := by
  have hA : (swapXY N).x <> 0 := hB
  have s := k2_scale_of_perp (swapXY N) (swapXY q) (swapXY u) (swapXY v) (swapXY w) hA
    (by rw [swapXY_nperp']; exact hq) (by rw [swapXY_nperp']; exact hu)
    (by rw [swapXY_nperp']; exact hv) (by rw [swapXY_nperp']; exact hw)
  rw [swapXY_L, swapXY_L, swapXY_L, k2_swapXY, k2_swapXY, ns_swapXY] at s
  have sw : (swapXY q).w = q.w := rfl
  rw [sw] at s
  simp only [Int.mul_neg] at s
  omega

end Quat

/- Row decomposition for the k3 minor (components w, x, y). -/
theorem det_decomp_xy
    (qw qx qy : Int)
    (uw ux uy vw vx vy ww wx wy su sv sw : Int) :
    det3 (qw * uw + (-su) + 0) (qw * ux + 0 + qx * uw) (qw * uy + 0 + qy * uw)
         (qw * vw + (-sv) + 0) (qw * vx + 0 + qx * vw) (qw * vy + 0 + qy * vw)
         (qw * ww + (-sw) + 0) (qw * wx + 0 + qx * ww) (qw * wy + 0 + qy * ww)
    =
    qw * qw * qw * det3 uw ux uy vw vx vy ww wx wy
    + qw * qw * ww * det3 uw ux uy vw vx vy 0 qx qy
    + qw * qw * (-sw) * det3 uw ux uy vw vx vy 1 0 0
    + qw * vw * qw * det3 uw ux uy 0 qx qy ww wx wy
    + qw * vw * (-sw) * det3 uw ux uy 0 qx qy 1 0 0
    + qw * (-sv) * qw * det3 uw ux uy 1 0 0 ww wx wy
    + qw * (-sv) * ww * det3 uw ux uy 1 0 0 0 qx qy
    + uw * qw * qw * det3 0 qx qy vw vx vy ww wx wy
    + uw * qw * (-sw) * det3 0 qx qy vw vx vy 1 0 0
    + uw * (-sv) * qw * det3 0 qx qy 1 0 0 ww wx wy
    + (-su) * qw * qw * det3 1 0 0 vw vx vy ww wx wy
    + (-su) * qw * ww * det3 1 0 0 vw vx vy 0 qx qy
    + (-su) * vw * qw * det3 1 0 0 0 qx qy ww wx wy := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul, Int.add_zero, Int.zero_add,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem k3_cofactor
    (A B C qw qx qy qz : Int)
    (uw ux uy uz vw vx vy vz ww wx wy wz : Int) :
    A * (det3 (qw * uw + (-(qx * ux + qy * uy + qz * uz)) + 0) (qw * ux + 0 + qx * uw) (qw * uy + 0 + qy * uw)
         (qw * vw + (-(qx * vx + qy * vy + qz * vz)) + 0) (qw * vx + 0 + qx * vw) (qw * vy + 0 + qy * vw)
         (qw * ww + (-(qx * wx + qy * wy + qz * wz)) + 0) (qw * wx + 0 + qx * ww) (qw * wy + 0 + qy * ww)
       - qw * (qw*qw + qx*qx + qy*qy + qz*qz) * det3 uw ux uy vw vx vy ww wx wy)
    =
      (-qw*qz*uw*vy*wz + qw*qz*uw*vz*wy + qw*qz*uy*vw*wz - qw*qz*uy*vz*ww - qw*qz*uz*vw*wy + qw*qz*uz*vy*ww) * (A*qx + B*qy + C*qz)
    + (-qw*qw*qz*vy*wz + qw*qw*qz*vz*wy - qw*qy*qz*vw*wz + qw*qy*qz*vz*ww + qw*qz*qz*vw*wy - qw*qz*qz*vy*ww) * (A*ux + B*uy + C*uz)
    + (qw*qw*qz*uy*wz - qw*qw*qz*uz*wy + qw*qy*qz*uw*wz - qw*qy*qz*uz*ww - qw*qz*qz*uw*wy + qw*qz*qz*uy*ww) * (A*vx + B*vy + C*vz)
    + (-qw*qw*qz*uy*vz + qw*qw*qz*uz*vy - qw*qy*qz*uw*vz + qw*qy*qz*uz*vw + qw*qz*qz*uw*vy - qw*qz*qz*uy*vw) * (A*wx + B*wy + C*wz) := by
  rw [det_decomp_xy qw qx qy uw ux uy vw vx vy ww wx wy (qx*ux + qy*uy + qz*uz) (qx*vx + qy*vy + qz*vz) (qx*wx + qy*wy + qz*wz)]
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

namespace Quat

theorem k3_L_scale (q u v w : Quat) :
    k3 (L q u) (L q v) (L q w) =
      - (8 * det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.x + 0 + q.x * u.w) (q.w * u.y + 0 + q.y * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.x + 0 + q.x * v.w) (q.w * v.y + 0 + q.y * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.x + 0 + q.x * w.w) (q.w * w.y + 0 + q.y * w.w)) := by
  unfold k3
  rw [L_w q u, L_x q u, L_y q u, L_w q v, L_x q v, L_y q v, L_w q w, L_x q w, L_y q w]
  rw [det3_scale2]
  congr 1
  congr 1 <;> simp only [Int.neg_add, Int.sub_eq_add_neg, Int.add_zero, Int.zero_add, Int.add_assoc]

theorem k3_scale_of_perp_x (N q u v w : Quat) (hA : N.x <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k3 (L q u) (L q v) (L q w) = 8 * q.w * ns q * k3 u v w := by
  have hc := k3_cofactor N.x N.y N.z q.w q.x q.y q.z u.w u.x u.y u.z v.w v.x v.y v.z w.w w.x w.y w.z
  unfold nperp at hq hu hv hw
  rw [hq, hu, hv, hw] at hc
  simp only [Int.mul_zero, Int.add_zero] at hc
  have hDL : det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.x + 0 + q.x * u.w) (q.w * u.y + 0 + q.y * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.x + 0 + q.x * v.w) (q.w * v.y + 0 + q.y * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.x + 0 + q.x * w.w) (q.w * w.y + 0 + q.y * w.w)
      = q.w * ns q * det3 u.w u.x u.y v.w v.x v.y w.w w.x w.y := by
    have hz := mul_eq_zero_of_left hA hc
    unfold ns
    simp only [Int.add_zero, Int.zero_add] at hz |-
    omega
  rw [k3_L_scale, hDL]
  unfold k3
  simp only [Int.mul_neg, Int.neg_mul, Int.mul_assoc, Int.mul_comm, Int.mul_left_comm]

end Quat

theorem det_decomp_yz
    (qw qy qz : Int)
    (uw uy uz vw vy vz ww wy wz su sv sw : Int) :
    det3 (qw * uw + (-su) + 0) (qw * uy + 0 + qy * uw) (qw * uz + 0 + qz * uw)
         (qw * vw + (-sv) + 0) (qw * vy + 0 + qy * vw) (qw * vz + 0 + qz * vw)
         (qw * ww + (-sw) + 0) (qw * wy + 0 + qy * ww) (qw * wz + 0 + qz * ww)
    =
    qw * qw * qw * det3 uw uy uz vw vy vz ww wy wz
    + qw * qw * ww * det3 uw uy uz vw vy vz 0 qy qz
    + qw * qw * (-sw) * det3 uw uy uz vw vy vz 1 0 0
    + qw * vw * qw * det3 uw uy uz 0 qy qz ww wy wz
    + qw * vw * (-sw) * det3 uw uy uz 0 qy qz 1 0 0
    + qw * (-sv) * qw * det3 uw uy uz 1 0 0 ww wy wz
    + qw * (-sv) * ww * det3 uw uy uz 1 0 0 0 qy qz
    + uw * qw * qw * det3 0 qy qz vw vy vz ww wy wz
    + uw * qw * (-sw) * det3 0 qy qz vw vy vz 1 0 0
    + uw * (-sv) * qw * det3 0 qy qz 1 0 0 ww wy wz
    + (-su) * qw * qw * det3 1 0 0 vw vy vz ww wy wz
    + (-su) * qw * ww * det3 1 0 0 vw vy vz 0 qy qz
    + (-su) * vw * qw * det3 1 0 0 0 qy qz ww wy wz := by
  simp only [det3_expand, Int.add_mul, Int.mul_add, Int.sub_mul, Int.mul_sub, Int.neg_mul, Int.mul_neg,
    Int.mul_zero, Int.zero_mul, Int.mul_one, Int.one_mul, Int.add_zero, Int.zero_add,
    Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem k1_cofactor
    (A B C qw qx qy qz : Int)
    (uw ux uy uz vw vx vy vz ww wx wy wz : Int) :
    A * A * (det3 (qw * uw + (-(qx * ux + qy * uy + qz * uz)) + 0) (qw * uy + 0 + qy * uw) (qw * uz + 0 + qz * uw)
         (qw * vw + (-(qx * vx + qy * vy + qz * vz)) + 0) (qw * vy + 0 + qy * vw) (qw * vz + 0 + qz * vw)
         (qw * ww + (-(qx * wx + qy * wy + qz * wz)) + 0) (qw * wy + 0 + qy * ww) (qw * wz + 0 + qz * ww)
       - qw * (qw*qw + qx*qx + qy*qy + qz*qz) * det3 uw uy uz vw vy vz ww wy wz)
    =
      (-A*qw*qw*ux*vy*wz + A*qw*qw*ux*vz*wy + A*qw*qw*uy*vx*wz - A*qw*qw*uy*vz*wx - A*qw*qw*uz*vx*wy + A*qw*qw*uz*vy*wx - A*qw*qx*uw*vy*wz + A*qw*qx*uw*vz*wy + A*qw*qx*uy*vw*wz - A*qw*qx*uy*vz*ww - A*qw*qx*uz*vw*wy + A*qw*qx*uz*vy*ww + A*qw*qy*uw*vx*wz - A*qw*qy*uw*vz*wx - A*qw*qy*ux*vw*wz + A*qw*qy*ux*vz*ww + A*qw*qy*uz*vw*wx - A*qw*qy*uz*vx*ww - A*qw*qz*uw*vx*wy + A*qw*qz*uw*vy*wx + A*qw*qz*ux*vw*wy - A*qw*qz*ux*vy*ww - A*qw*qz*uy*vw*wx + A*qw*qz*uy*vx*ww + B*qw*qy*uw*vy*wz - B*qw*qy*uw*vz*wy - B*qw*qy*uy*vw*wz + B*qw*qy*uy*vz*ww + B*qw*qy*uz*vw*wy - B*qw*qy*uz*vy*ww + C*qw*qz*uw*vy*wz - C*qw*qz*uw*vz*wy - C*qw*qz*uy*vw*wz + C*qw*qz*uy*vz*ww + C*qw*qz*uz*vw*wy - C*qw*qz*uz*vy*ww) * (A*qx + B*qy + C*qz)
    + (B*qw*qw*qy*vy*wz - B*qw*qw*qy*vz*wy + B*qw*qy*qy*vw*wz - B*qw*qy*qy*vz*ww - B*qw*qy*qz*vw*wy + B*qw*qy*qz*vy*ww + C*qw*qw*qz*vy*wz - C*qw*qw*qz*vz*wy + C*qw*qy*qz*vw*wz - C*qw*qy*qz*vz*ww - C*qw*qz*qz*vw*wy + C*qw*qz*qz*vy*ww) * (A*ux + B*uy + C*uz)
    + (-B*qw*qw*qy*uy*wz + B*qw*qw*qy*uz*wy - B*qw*qy*qy*uw*wz + B*qw*qy*qy*uz*ww + B*qw*qy*qz*uw*wy - B*qw*qy*qz*uy*ww - C*qw*qw*qz*uy*wz + C*qw*qw*qz*uz*wy - C*qw*qy*qz*uw*wz + C*qw*qy*qz*uz*ww + C*qw*qz*qz*uw*wy - C*qw*qz*qz*uy*ww) * (A*vx + B*vy + C*vz)
    + (B*qw*qw*qy*uy*vz - B*qw*qw*qy*uz*vy + B*qw*qy*qy*uw*vz - B*qw*qy*qy*uz*vw - B*qw*qy*qz*uw*vy + B*qw*qy*qz*uy*vw + C*qw*qw*qz*uy*vz - C*qw*qw*qz*uz*vy + C*qw*qy*qz*uw*vz - C*qw*qy*qz*uz*vw - C*qw*qz*qz*uw*vy + C*qw*qz*qz*uy*vw) * (A*wx + B*wy + C*wz) := by
  rw [det_decomp_yz qw qy qz uw uy uz vw vy vz ww wy wz (qx*ux + qy*uy + qz*uz) (qx*vx + qy*vy + qz*vz) (qx*wx + qy*wy + qz*wz)]
  rw [ev_RRQ, ev_RRP, ev_RQR, ev_RQP, ev_RPR, ev_RPQ, ev_QRR, ev_QRP, ev_QPR, ev_PRR, ev_PRQ, ev_PQR]
  simp only [det3_expand, Int.neg_mul, Int.mul_neg, Int.neg_neg]
  simp only [Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul, Int.sub_eq_add_neg]
  simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.neg_add]
  simp only [Int.mul_add, Int.add_mul]
  simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.neg_add]
  simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

namespace Quat

theorem k1_L_scale (q u v w : Quat) :
    k1 (L q u) (L q v) (L q w) =
      - (8 * det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.y + 0 + q.y * u.w) (q.w * u.z + 0 + q.z * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.y + 0 + q.y * v.w) (q.w * v.z + 0 + q.z * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.y + 0 + q.y * w.w) (q.w * w.z + 0 + q.z * w.w)) := by
  unfold k1
  rw [L_w q u, L_y q u, L_z q u, L_w q v, L_y q v, L_z q v, L_w q w, L_y q w, L_z q w]
  rw [det3_scale2]
  congr 1
  congr 1 <;> simp only [Int.neg_add, Int.sub_eq_add_neg, Int.add_zero, Int.zero_add, Int.add_assoc]

theorem k1_scale_of_perp_x (N q u v w : Quat) (hA : N.x <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    k1 (L q u) (L q v) (L q w) = 8 * q.w * ns q * k1 u v w := by
  have hc := k1_cofactor N.x N.y N.z q.w q.x q.y q.z u.w u.x u.y u.z v.w v.x v.y v.z w.w w.x w.y w.z
  unfold nperp at hq hu hv hw
  rw [hq, hu, hv, hw] at hc
  simp only [Int.mul_zero, Int.add_zero] at hc
  have hA2 : N.x * N.x <> 0 := by
    intro h
    rcases Int.mul_eq_zero.mp h with h1 | h1
    . exact hA h1
    . exact hA h1
  have hDL : det3
        (q.w * u.w + (-(q.x * u.x + q.y * u.y + q.z * u.z)) + 0) (q.w * u.y + 0 + q.y * u.w) (q.w * u.z + 0 + q.z * u.w)
        (q.w * v.w + (-(q.x * v.x + q.y * v.y + q.z * v.z)) + 0) (q.w * v.y + 0 + q.y * v.w) (q.w * v.z + 0 + q.z * v.w)
        (q.w * w.w + (-(q.x * w.x + q.y * w.y + q.z * w.z)) + 0) (q.w * w.y + 0 + q.y * w.w) (q.w * w.z + 0 + q.z * w.w)
      = q.w * ns q * det3 u.w u.y u.z v.w v.y v.z w.w w.y w.z := by
    have hz := mul_eq_zero_of_left hA2 hc
    unfold ns
    simp only [Int.add_zero, Int.zero_add] at hz |-
    omega
  rw [k1_L_scale, hDL]
  unfold k1
  simp only [Int.mul_neg, Int.neg_mul, Int.mul_assoc, Int.mul_comm, Int.mul_left_comm]

end Quat

namespace Quat

theorem gram3_cross (u v w : Quat) :
    gram3 u v w = k0 u v w * k0 u v w + k1 u v w * k1 u v w + k2 u v w * k2 u v w + k3 u v w * k3 u v w := by
  cases u; cases v; cases w
  simp only [gram3, dot, k0, k1, k2, k3, det3_expand, two_mul', Int.neg_mul, Int.mul_neg, Int.neg_neg]
  simp only [Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul, Int.sub_eq_add_neg]
  simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.neg_add]
  simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem gram3_scale_of_perp_x (N q u v w : Quat) (hA : N.x <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    gram3 (L q u) (L q v) (L q w) = (8 * q.w * ns q) * (8 * q.w * ns q) * gram3 u v w := by
  have h0 := k0_scale_of_perp N q u v w hA hq hu hv hw
  have h1 := k1_scale_of_perp_x N q u v w hA hq hu hv hw
  have h2 := k2_scale_of_perp N q u v w hA hq hu hv hw
  have h3 := k3_scale_of_perp_x N q u v w hA hq hu hv hw
  rw [gram3_cross, gram3_cross, h0, h1, h2, h3]
  simp only [Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

end Quat

namespace Quat

theorem dot_swapXY (p r : Quat) : dot (swapXY p) (swapXY r) = dot p r := by
  unfold dot swapXY
  simp only [Int.add_comm, Int.add_left_comm, Int.add_assoc]

theorem dot_swapYZ (p r : Quat) : dot (swapYZ p) (swapYZ r) = dot p r := by
  unfold dot swapYZ
  simp only [Int.add_comm, Int.add_left_comm, Int.add_assoc]

theorem gram3_swapXY (u v w : Quat) : gram3 (swapXY u) (swapXY v) (swapXY w) = gram3 u v w := by
  simp only [gram3, dot_swapXY]

theorem gram3_swapYZ (u v w : Quat) : gram3 (swapYZ u) (swapYZ v) (swapYZ w) = gram3 u v w := by
  simp only [gram3, dot_swapYZ]

theorem gram3_scale_of_perp_y (N q u v w : Quat) (hB : N.y <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    gram3 (L q u) (L q v) (L q w) = (8 * q.w * ns q) * (8 * q.w * ns q) * gram3 u v w := by
  have hA : (swapXY N).x <> 0 := hB
  have s := gram3_scale_of_perp_x (swapXY N) (swapXY q) (swapXY u) (swapXY v) (swapXY w) hA
    (by rw [swapXY_nperp']; exact hq) (by rw [swapXY_nperp']; exact hu)
    (by rw [swapXY_nperp']; exact hv) (by rw [swapXY_nperp']; exact hw)
  rw [swapXY_L, swapXY_L, swapXY_L, gram3_swapXY, gram3_swapXY, ns_swapXY] at s
  have sw : (swapXY q).w = q.w := rfl
  rw [sw] at s
  exact s

-- Cycle (x,y,z) -> (z,x,y): new x component is old z.
def swapZXY (p : Quat) : Quat := swapXY (swapYZ p)

theorem swapZXY_x (p : Quat) : (swapZXY p).x = p.z := rfl
theorem swapZXY_w (p : Quat) : (swapZXY p).w = p.w := rfl

theorem swapZXY_L (q h : Quat) : L (swapZXY q) (swapZXY h) = swapZXY (L q h) := by
  unfold swapZXY
  rw [swapXY_L, swapYZ_L]

theorem swapZXY_nperp (N p : Quat) : nperp (swapZXY N) (swapZXY p) = nperp N p := by
  unfold swapZXY
  rw [swapXY_nperp', swapYZ_nperp]

theorem ns_swapZXY (p : Quat) : ns (swapZXY p) = ns p := by
  unfold swapZXY
  rw [ns_swapXY, ns_swapYZ]

theorem gram3_swapZXY (u v w : Quat) : gram3 (swapZXY u) (swapZXY v) (swapZXY w) = gram3 u v w := by
  unfold swapZXY
  rw [gram3_swapXY, gram3_swapYZ]

theorem gram3_scale_of_perp_z (N q u v w : Quat) (hC : N.z <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    gram3 (L q u) (L q v) (L q w) = (8 * q.w * ns q) * (8 * q.w * ns q) * gram3 u v w := by
  have hA : (swapZXY N).x <> 0 := by rw [swapZXY_x]; exact hC
  have s := gram3_scale_of_perp_x (swapZXY N) (swapZXY q) (swapZXY u) (swapZXY v) (swapZXY w) hA
    (by rw [swapZXY_nperp]; exact hq) (by rw [swapZXY_nperp]; exact hu)
    (by rw [swapZXY_nperp]; exact hv) (by rw [swapZXY_nperp]; exact hw)
  rw [swapZXY_L, swapZXY_L, swapZXY_L, gram3_swapZXY, gram3_swapZXY, ns_swapZXY] at s
  rw [swapZXY_w] at s
  exact s

theorem gram3_scale_of_perp (N q u v w : Quat)
    (hN : N.x <> 0 \/ N.y <> 0 \/ N.z <> 0)
    (hq : nperp N q = 0) (hu : nperp N u = 0) (hv : nperp N v = 0) (hw : nperp N w = 0) :
    gram3 (L q u) (L q v) (L q w) = (8 * q.w * ns q) * (8 * q.w * ns q) * gram3 u v w := by
  rcases hN with h | h | h
  . exact gram3_scale_of_perp_x N q u v w h hq hu hv hw
  . exact gram3_scale_of_perp_y N q u v w h hq hu hv hw
  . exact gram3_scale_of_perp_z N q u v w h hq hu hv hw

end Quat

namespace Quat

def imCross (p q : Quat) : Quat := (Quat.mk (0) (crossX p q) (crossY p q) (crossZ p q))

def imNs (p : Quat) : Int := p.x * p.x + p.y * p.y + p.z * p.z

/-- A nonzero imaginary normal orthogonal to Im(q0) and Im(c). -/
def normal (q0 c : Quat) : Quat :=
  if imCross q0 c <> (Quat.mk (0) (0) (0) (0)) then imCross q0 c
  else if q0.x <> 0 \/ q0.y <> 0 then (Quat.mk (0) (-q0.y) (q0.x) (0))
  else if q0.z <> 0 then (Quat.mk (0) (1) (0) (0))
  else if c.x <> 0 \/ c.y <> 0 then (Quat.mk (0) (-c.y) (c.x) (0))
  else if c.z <> 0 then (Quat.mk (0) (1) (0) (0))
  else (Quat.mk (0) (1) (0) (0))

theorem normal_w (q0 c : Quat) : (normal q0 c).w = 0 := by
  unfold normal
  split
  . rfl
  . split
    . rfl
    . split
      . rfl
      . split
        . rfl
        . split <;> rfl

theorem cross_zero_parallel (u v n : Quat)
    (hc : crossX u v = 0 /\ crossY u v = 0 /\ crossZ u v = 0)
    (hu : imNs u <> 0) (hn : nperp n u = 0) : nperp n v = 0 := by
  have key : imNs u * nperp n v =
      (u.x * v.x + u.y * v.y + u.z * v.z) * nperp n u
      + n.x * (crossY u v * u.z - crossZ u v * u.y)
      + n.y * (crossZ u v * u.x - crossX u v * u.z)
      + n.z * (crossX u v * u.y - crossY u v * u.x) := by
    unfold imNs nperp crossX crossY crossZ
    simp only [Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  rw [hc.1, hc.2.1, hc.2.2, hn] at key
  simp only [Int.mul_zero, Int.sub_self, Int.add_zero, Int.zero_mul] at key
  exact mul_eq_zero_of_left hu key

theorem imNs_ne_zero_of_xy {p : Quat} (h : p.x <> 0 \/ p.y <> 0) : imNs p <> 0 := by
  intro hz
  have h1 := sq_nonneg p.x; have h2 := sq_nonneg p.y; have h3 := sq_nonneg p.z
  unfold imNs at hz
  have ex := sq_eq_zero (a := p.x) (by omega)
  have ey := sq_eq_zero (a := p.y) (by omega)
  rcases h with h | h
  . exact h ex
  . exact h ey

theorem imNs_ne_zero_of_z {p : Quat} (hx : Not  (p.x <> 0 \/ p.y <> 0)) (hz : p.z <> 0) : imNs p <> 0 := by
  intro h
  have h3 := sq_nonneg p.z
  have hx0 : p.x = 0 := by
    cases Classical.em (p.x = 0) with
    | inl h0 => exact h0
    | inr hne => exact False.elim (hx (Or.inl hne))
  have hy0 : p.y = 0 := by
    cases Classical.em (p.y = 0) with
    | inl h0 => exact h0
    | inr hne => exact False.elim (hx (Or.inr hne))
  unfold imNs at h
  rw [hx0, hy0] at h
  simp only [Int.mul_zero, Int.zero_add, Int.add_zero] at h
  exact hz (sq_eq_zero h)

end Quat

namespace Quat

theorem nperp_imCross_left (p q : Quat) : nperp (imCross p q) p = 0 := by
  unfold nperp imCross crossX crossY crossZ
  simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem nperp_imCross_right (p q : Quat) : nperp (imCross p q) q = 0 := by
  unfold nperp imCross crossX crossY crossZ
  simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem imCross_ne_zero_nonzero (p q : Quat) (h : imCross p q <> (Quat.mk (0) (0) (0) (0))) :
    (imCross p q).x <> 0 \/ (imCross p q).y <> 0 \/ (imCross p q).z <> 0 := by
  cases Classical.em ((imCross p q).x = 0) with
  | inr hx => exact Or.inl hx
  | inl hx =>
    cases Classical.em ((imCross p q).y = 0) with
    | inr hy => exact Or.inr (Or.inl hy)
    | inl hy =>
      cases Classical.em ((imCross p q).z = 0) with
      | inr hz => exact Or.inr (Or.inr hz)
      | inl hz =>
        exfalso
        apply h
        cases hp : imCross p q with
        | mk w x y z =>
          have hw : w = 0 := by
            have := congrArg Quat.w hp
            simpa [imCross] using this.symm
          simp [hp] at hx hy hz
          simp [hw, hx, hy, hz]

theorem eq_zero_of_neg_eq_zero {a : Int} (h : -a = 0) : a = 0 := by omega

theorem normal_nonzero (q0 c : Quat) :
    (normal q0 c).x <> 0 \/ (normal q0 c).y <> 0 \/ (normal q0 c).z <> 0 := by
  unfold normal
  split
  . rename_i h
    exact imCross_ne_zero_nonzero q0 c h
  . split
    . rename_i hxy
      rcases hxy with hx | hy
      . exact Or.inr (Or.inl hx)
      . exact Or.inl (fun h => hy (eq_zero_of_neg_eq_zero h))
    . split
      . exact Or.inl (by decide)
      . split
        . rename_i hxy
          rcases hxy with hx | hy
          . exact Or.inr (Or.inl hx)
          . exact Or.inl (fun h => hy (eq_zero_of_neg_eq_zero h))
        . split
          . exact Or.inl (by decide)
          . exact Or.inl (by decide)

theorem cross_components_zero (q0 c : Quat) (hcross : Not (imCross q0 c <> (Quat.mk (0) (0) (0) (0)))) :
    crossX q0 c = 0 /\ crossY q0 c = 0 /\ crossZ q0 c = 0 := by
  have he : imCross q0 c = (Quat.mk (0) (0) (0) (0)) := by
    cases Classical.em (imCross q0 c = (Quat.mk (0) (0) (0) (0))) with
    | inl h => exact h
    | inr h => exact False.elim (hcross h)
  unfold imCross at he
  injection he with _ hx hy hz
  exact And.intro hx (And.intro hy hz)

theorem imag_zero_of_not (p : Quat)
    (hxy : Not  (p.x <> 0 \/ p.y <> 0)) (hz : Not (p.z <> 0)) :
    p.x = 0 /\ p.y = 0 /\ p.z = 0 := by
  refine And.intro ?_ (And.intro ?_ ?_)
  . cases Classical.em (p.x = 0) with
    | inl h => exact h
    | inr h => exact False.elim (hxy (Or.inl h))
  . cases Classical.em (p.y = 0) with
    | inl h => exact h
    | inr h => exact False.elim (hxy (Or.inr h))
  . cases Classical.em (p.z = 0) with
    | inl h => exact h
    | inr h => exact False.elim (hz h)

theorem normal_perp_q0 (q0 c : Quat) : nperp (normal q0 c) q0 = 0 := by
  unfold normal
  split
  . exact nperp_imCross_left q0 c
  . rename_i hcross
    split
    . unfold nperp
      simp only [Int.neg_mul, Int.mul_neg, Int.mul_comm q0.y q0.x]
      omega
    . rename_i hxy
      split
      . rename_i hz
        have hx : q0.x = 0 := by
          cases Classical.em (q0.x = 0) with
          | inl h => exact h
          | inr h => exact False.elim (hxy (Or.inl h))
        have hy : q0.y = 0 := by
          cases Classical.em (q0.y = 0) with
          | inl h => exact h
          | inr h => exact False.elim (hxy (Or.inr h))
        unfold nperp
        rw [hx, hy]
        simp
      . rename_i hz
        split
        . have hi := imag_zero_of_not q0 hxy hz
          unfold nperp
          rw [hi.1, hi.2.1, hi.2.2]
          omega
        . rename_i hcxy
          split
          . have hi := imag_zero_of_not q0 hxy hz
            unfold nperp
            rw [hi.1, hi.2.1, hi.2.2]
            omega
          . have hi := imag_zero_of_not q0 hxy hz
            unfold nperp
            rw [hi.1, hi.2.1, hi.2.2]
            omega

theorem normal_perp_c (q0 c : Quat) : nperp (normal q0 c) c = 0 := by
  unfold normal
  split
  . exact nperp_imCross_right q0 c
  . rename_i hcross
    have hzc := cross_components_zero q0 c hcross
    split
    . rename_i hxy
      have hu : imNs q0 <> 0 := imNs_ne_zero_of_xy hxy
      have hn : nperp (Quat.mk (0) (-q0.y) (q0.x) (0)) q0 = 0 := by
        unfold nperp
        simp only [Int.neg_mul, Int.mul_neg, Int.mul_comm q0.y q0.x]
        omega
      exact cross_zero_parallel q0 c (Quat.mk (0) (-q0.y) (q0.x) (0)) hzc hu hn
    . rename_i hxy
      split
      . rename_i hz
        have hu : imNs q0 <> 0 := imNs_ne_zero_of_z hxy hz
        have hn : nperp (Quat.mk (0) (1) (0) (0)) q0 = 0 := by
          have hx : q0.x = 0 := by
            cases Classical.em (q0.x = 0) with
            | inl h => exact h
            | inr h => exact False.elim (hxy (Or.inl h))
          unfold nperp
          rw [hx]
          simp
        exact cross_zero_parallel q0 c (Quat.mk (0) (1) (0) (0)) hzc hu hn
      . rename_i hz
        have hq := imag_zero_of_not q0 hxy hz
        split
        . unfold nperp
          simp only [Int.neg_mul, Int.mul_neg, Int.mul_comm c.y c.x]
          omega
        . rename_i hcxy
          split
          . rename_i hcz
            have hx : c.x = 0 := by
              cases Classical.em (c.x = 0) with
              | inl h => exact h
              | inr h => exact False.elim (hcxy (Or.inl h))
            unfold nperp
            rw [hx]
            simp
          . have hc := imag_zero_of_not c hcxy (by assumption)
            unfold nperp
            rw [hc.1, hc.2.1, hc.2.2]
            omega

end Quat

namespace Quat

theorem orbit_imag_step (c q0 : Quat) (n : Nat) :
    (orbit c q0 (n+1)).x = 2 * (orbit c q0 n).w * (orbit c q0 n).x + c.x /\
    (orbit c q0 (n+1)).y = 2 * (orbit c q0 n).w * (orbit c q0 n).y + c.y /\
    (orbit c q0 (n+1)).z = 2 * (orbit c q0 n).w * (orbit c q0 n).z + c.z := by
  simp only [orbit, add, mul]
  refine And.intro ?_ (And.intro ?_ ?_) <;> (simp only [two_mul', Int.add_mul, Int.mul_add, Int.mul_comm, Int.mul_left_comm]; omega)

theorem nperp_orbit (c q0 : Quat) : forall n, nperp (normal q0 c) (orbit c q0 n) = 0
  | 0 => normal_perp_q0 q0 c
  | n + 1 => by
    have ih := nperp_orbit c q0 n
    have hc := normal_perp_c q0 c
    have hs := orbit_imag_step c q0 n
    unfold nperp at *
    rw [hs.1, hs.2.1, hs.2.2]
    have e :
        (normal q0 c).x * (2 * (orbit c q0 n).w * (orbit c q0 n).x + c.x)
        + (normal q0 c).y * (2 * (orbit c q0 n).w * (orbit c q0 n).y + c.y)
        + (normal q0 c).z * (2 * (orbit c q0 n).w * (orbit c q0 n).z + c.z)
      = 2 * (orbit c q0 n).w * ((normal q0 c).x * (orbit c q0 n).x + (normal q0 c).y * (orbit c q0 n).y + (normal q0 c).z * (orbit c q0 n).z)
        + ((normal q0 c).x * c.x + (normal q0 c).y * c.y + (normal q0 c).z * c.z) := by
      simp only [Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
      omega
    rw [e, ih, hc]
    omega

theorem nperp_jac (c q0 : Quat) (h : Quat) (hh : nperp (normal q0 c) h = 0) :
    forall n, nperp (normal q0 c) (jac c q0 n h) = 0
  | 0 => hh
  | n + 1 => by
    simp only [jac]
    exact nperp_L (normal q0 c) (orbit c q0 n) (jac c q0 n h) (nperp_orbit c q0 n) (nperp_jac c q0 h hh n)

end Quat

namespace Quat

def basis0 : Quat := (Quat.mk (1) (0) (0) (0))

def basis1 (N : Quat) : Quat :=
  if N.x <> 0 \/ N.y <> 0 then (Quat.mk (0) (-N.y) (N.x) (0)) else (Quat.mk (0) (1) (0) (0))

def basis2 (N : Quat) : Quat :=
  if N.x <> 0 \/ N.y <> 0 then (Quat.mk (0) (-(N.z * N.x)) (-(N.z * N.y)) (N.x * N.x + N.y * N.y)) else (Quat.mk (0) (0) (1) (0))

theorem basis0_perp (N : Quat) : nperp N basis0 = 0 := by
  unfold nperp basis0
  simp

theorem basis1_perp (N : Quat) : nperp N (basis1 N) = 0 := by
  unfold basis1
  split
  . unfold nperp
    simp only [Int.neg_mul, Int.mul_neg, Int.mul_comm N.y N.x]
    omega
  . rename_i h
    have hx : N.x = 0 := by
      cases Classical.em (N.x = 0) with
      | inl h0 => exact h0
      | inr hne => exact False.elim (h (Or.inl hne))
    unfold nperp
    rw [hx]
    simp

theorem basis2_perp (N : Quat) : nperp N (basis2 N) = 0 := by
  unfold basis2
  split
  . unfold nperp
    simp only [Int.neg_mul, Int.mul_neg, Int.mul_add, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  . rename_i h
    have hy : N.y = 0 := by
      cases Classical.em (N.y = 0) with
      | inl h0 => exact h0
      | inr hne => exact False.elim (h (Or.inr hne))
    unfold nperp
    rw [hy]
    simp

theorem dot_basis01 (N : Quat) : dot basis0 (basis1 N) = 0 := by
  unfold basis1
  split <;> (unfold dot basis0; simp)

theorem dot_basis02 (N : Quat) : dot basis0 (basis2 N) = 0 := by
  unfold basis2
  split <;> (unfold dot basis0; simp)

theorem dot_basis12 (N : Quat) : dot (basis1 N) (basis2 N) = 0 := by
  unfold basis1 basis2
  split
  . unfold dot
    simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  . unfold dot
    simp

theorem ns_basis0 : ns basis0 = 1 := by unfold ns basis0; simp

theorem basis1_nz (N : Quat) : ns (basis1 N) <> 0 := by
  unfold basis1
  split
  . rename_i hxy
    intro h
    unfold ns at h
    simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_zero, Int.zero_mul, Int.add_zero, Int.zero_add] at h
    have hx : N.x = 0 := sq_eq_zero (by have := sq_nonneg N.y; have := sq_nonneg N.x; omega)
    have hy : N.y = 0 := sq_eq_zero (by have := sq_nonneg N.x; have := sq_nonneg N.y; omega)
    rcases hxy with h1 | h1
    . exact h1 hx
    . exact h1 hy
  . intro h
    unfold ns at h
    simp at h

theorem basis2_nz (N : Quat) : ns (basis2 N) <> 0 := by
  unfold basis2
  split
  . rename_i hxy
    intro h
    unfold ns at h
    have hxypos : 0 < N.x * N.x + N.y * N.y := by
      have h1 := sq_nonneg N.x
      have h2 := sq_nonneg N.y
      rcases hxy with hx | hy
      . have : N.x * N.x <> 0 := by intro hz; exact hx (sq_eq_zero hz)
        omega
      . have : N.y * N.y <> 0 := by intro hz; exact hy (sq_eq_zero hz)
        omega
    have hs := sq_nonneg (-(N.z * N.x))
    have ht := sq_nonneg (-(N.z * N.y))
    have hu := sq_nonneg (N.x * N.x + N.y * N.y)
    simp only [Int.mul_zero, Int.zero_mul, Int.zero_add, Int.add_zero] at h
    have hz2 : (N.x * N.x + N.y * N.y) * (N.x * N.x + N.y * N.y) = 0 := by omega
    have hz1 : N.x * N.x + N.y * N.y = 0 := sq_eq_zero hz2
    omega
  . intro h
    unfold ns at h
    simp at h

end Quat

namespace Quat

theorem gram3_orthogonal (u v w : Quat)
    (huv : dot u v = 0) (huw : dot u w = 0) (hvw : dot v w = 0) :
    gram3 u v w = ns u * ns v * ns w := by
  simp only [gram3, dot_self]
  rw [huv, huw, hvw]
  simp only [Int.mul_zero, Int.zero_mul, Int.add_zero, Int.sub_zero]

theorem gram3_basis (N : Quat) :
    gram3 basis0 (basis1 N) (basis2 N) = ns basis0 * ns (basis1 N) * ns (basis2 N) :=
  gram3_orthogonal _ _ _ (dot_basis01 N) (dot_basis02 N) (dot_basis12 N)

def volSq (c q0 : Quat) : Nat -> Int
  | 0 => 1
  | n + 1 => volSq c q0 n * ((8 * (orbit c q0 n).w * ns (orbit c q0 n)) * (8 * (orbit c q0 n).w * ns (orbit c q0 n)))

theorem gram_jac_basis (c q0 : Quat) : forall n,
    gram3 (jac c q0 n basis0) (jac c q0 n (basis1 (normal q0 c))) (jac c q0 n (basis2 (normal q0 c)))
      = volSq c q0 n * gram3 basis0 (basis1 (normal q0 c)) (basis2 (normal q0 c))
  | 0 => by simp [jac, volSq]
  | n + 1 => by
    simp only [jac, volSq]
    have hN := normal_nonzero q0 c
    have hq := nperp_orbit c q0 n
    have h0 : nperp (normal q0 c) (jac c q0 n basis0) = 0 :=
      nperp_jac c q0 basis0 (basis0_perp (normal q0 c)) n
    have h1 : nperp (normal q0 c) (jac c q0 n (basis1 (normal q0 c))) = 0 :=
      nperp_jac c q0 (basis1 (normal q0 c)) (basis1_perp (normal q0 c)) n
    have h2 : nperp (normal q0 c) (jac c q0 n (basis2 (normal q0 c))) = 0 :=
      nperp_jac c q0 (basis2 (normal q0 c)) (basis2_perp (normal q0 c)) n
    have hs := gram3_scale_of_perp (normal q0 c) (orbit c q0 n)
      (jac c q0 n basis0) (jac c q0 n (basis1 (normal q0 c))) (jac c q0 n (basis2 (normal q0 c)))
      hN hq h0 h1 h2
    rw [hs, gram_jac_basis c q0 n]
    simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

end Quat

namespace Quat

theorem volSq_eq (c q0 : Quat) : forall n, volSq c q0 n = dsq c q0 n * dsq c q0 n * esq c q0 n
  | 0 => by simp [volSq, dsq, esq]
  | n + 1 => by
    simp only [volSq, dsq, esq]
    rw [volSq_eq c q0 n]
    have c8 : forall t : Int, 8 * t = t+t+t+t+t+t+t+t := by intro t; omega
    have c4 : forall t : Int, 4 * t = t+t+t+t := by intro t; omega
    simp only [c8, c4, Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega

end Quat


namespace Quat

theorem cube_mono {x y : Int} (hx : 0 <= x) (hxy : x <= y) : x * x * x <= y * y * y := by
  have hy : 0 <= y := by omega
  have h1 : x * x <= y * y := Int.mul_le_mul hxy hxy hx hy
  exact Int.mul_le_mul h1 hxy hx (Int.mul_nonneg hy hy)

theorem cube_mul (A B C : Int) :
    (A * B * C) * (A * B * C) * (A * B * C) = (A * A * A) * (B * B * B) * (C * C * C) := by
  simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem pred_prod_lt {m n p : Int} (hm : 1 <= m) (hn : 1 <= n) (hp : 1 <= p) :
    (m - 1) * (n - 1) * (p - 1) < m * n * p := by
  have hm0 : 0 <= m - 1 := by omega
  have hn0 : 0 <= n - 1 := by omega
  have hp0 : 0 <= p - 1 := by omega
  have hmn : 0 <= m * n := Int.mul_nonneg (by omega) (by omega)
  -- expand
  have e : m * n * p - (m - 1) * (n - 1) * (p - 1)
      = m * n + m * p + n * p - m - n - p + 1 := by
    simp only [Int.mul_sub, Int.sub_mul, Int.mul_one, Int.one_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    omega
  have hpos : 1 <= m * n + m * p + n * p - m - n - p + 1 := by
    have h1 : 0 <= (m - 1) * (n - 1) := Int.mul_nonneg hm0 hn0
    have h2 : 0 <= (m - 1) * (p - 1) := Int.mul_nonneg hm0 hp0
    have h3 : 0 <= (n - 1) * (p - 1) := Int.mul_nonneg hn0 hp0
    have e2 : (m - 1) * (n - 1) + (m - 1) * (p - 1) + (n - 1) * (p - 1) + (m - 1) + (n - 1) + (p - 1) + 1
        = m * n + m * p + n * p - m - n - p + 1 := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_one, Int.one_mul]
      omega
    omega
  omega

end Quat

namespace Quat

theorem exists_cube_witness {A B C a b c V : Int}
    (hA : 0 <= A) (hB : 0 <= B) (hC : 0 <= C)
    (ha : 0 <= a) (hb : 0 <= b) (hc : 0 <= c) (hV : 0 <= V)
    (hprod : V * (a * b * c) <= A * B * C) :
    V * (a * a * a) <= A * A * A \/ V * (b * b * b) <= B * B * B \/ V * (c * c * c) <= C * C * C := by
  by_cases h1 : V * (a * a * a) <= A * A * A
  . exact Or.inl h1
  . by_cases h2 : V * (b * b * b) <= B * B * B
    . exact Or.inr (Or.inl h2)
    . by_cases h3 : V * (c * c * c) <= C * C * C
      . exact Or.inr (Or.inr h3)
      . exfalso
        have h1' : A * A * A < V * (a * a * a) := by omega
        have h2' : B * B * B < V * (b * b * b) := by omega
        have h3' : C * C * C < V * (c * c * c) := by omega
        have hA3 : 0 <= A * A * A := Int.mul_nonneg (Int.mul_nonneg hA hA) hA
        have hB3 : 0 <= B * B * B := Int.mul_nonneg (Int.mul_nonneg hB hB) hB
        have hC3 : 0 <= C * C * C := Int.mul_nonneg (Int.mul_nonneg hC hC) hC
        have mpos : 1 <= V * (a * a * a) := by omega
        have npos : 1 <= V * (b * b * b) := by omega
        have ppos : 1 <= V * (c * c * c) := by omega
        have hAle : A * A * A <= V * (a * a * a) - 1 := by omega
        have hBle : B * B * B <= V * (b * b * b) - 1 := by omega
        have hCle : C * C * C <= V * (c * c * c) - 1 := by omega
        have hm0 : 0 <= V * (a * a * a) - 1 := by omega
        have hn0 : 0 <= V * (b * b * b) - 1 := by omega
        have hp0 : 0 <= V * (c * c * c) - 1 := by omega
        have step1 : (A * A * A) * (B * B * B) <= (V * (a * a * a) - 1) * (V * (b * b * b) - 1) :=
          Int.mul_le_mul hAle hBle hB3 hm0
        have step2 : (A * A * A) * (B * B * B) * (C * C * C)
            <= (V * (a * a * a) - 1) * (V * (b * b * b) - 1) * (V * (c * c * c) - 1) :=
          Int.mul_le_mul step1 hCle hC3 (Int.mul_nonneg hm0 hn0)
        have hlt := pred_prod_lt mpos npos ppos
        have hcubeL : (A * B * C) * (A * B * C) * (A * B * C) <
            (V * (a * a * a)) * (V * (b * b * b)) * (V * (c * c * c)) := by
          have hc := cube_mul A B C
          omega
        have hright : (V * (a * a * a)) * (V * (b * b * b)) * (V * (c * c * c))
            = (V * (a * b * c)) * (V * (a * b * c)) * (V * (a * b * c)) := by
          simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
        have hbase : 0 <= V * (a * b * c) :=
          Int.mul_nonneg hV (Int.mul_nonneg (Int.mul_nonneg ha hb) hc)
        have hmono := cube_mono hbase hprod
        have hc2 := cube_mul A B C
        omega

end Quat

namespace Quat

theorem volSq_nonneg (c q0 : Quat) : forall n, 0 <= volSq c q0 n
  | 0 => by simp [volSq]
  | n + 1 => by
    simp only [volSq]
    exact Int.mul_nonneg (volSq_nonneg c q0 n) (sq_nonneg _)

theorem ns_ne_zero_pos {p : Quat} (h : ns p <> 0) : 0 < ns p := by
  have := ns_nonneg p
  omega

/-- Lower sandwich in sixth-power form, over integer quaternions.
    There is a nonzero h with |J_n h|^6 >= (d_n^2 e_n)^2 |h|^6. -/
theorem sandwich_lower (c q0 : Quat) (n : Nat) :
    exists h : Quat, ns h <> 0 /\
      dsq c q0 n * dsq c q0 n * esq c q0 n * (ns h * ns h * ns h)
        <= ns (jac c q0 n h) * ns (jac c q0 n h) * ns (jac c q0 n h) := by
  let N := normal q0 c
  let b0 := basis0
  let b1 := basis1 N
  let b2 := basis2 N
  let A := ns (jac c q0 n b0)
  let B := ns (jac c q0 n b1)
  let C := ns (jac c q0 n b2)
  let a := ns b0
  let b := ns b1
  let d := ns b2
  let V := volSq c q0 n
  have hgram := gram_jac_basis c q0 n
  have hhad := gram3_hadamard (jac c q0 n b0) (jac c q0 n b1) (jac c q0 n b2)
  have hb := gram3_basis N
  have hprod : V * (a * b * d) <= A * B * C := by
    have heq : gram3 (jac c q0 n b0) (jac c q0 n b1) (jac c q0 n b2) = V * (a * b * d) := by
      rw [hgram, hb]
    dsimp [A, B, C, a, b, d] at *
    omega
  have hw := exists_cube_witness
    (A := A) (B := B) (C := C) (a := a) (b := b) (c := d) (V := V)
    (ns_nonneg _) (ns_nonneg _) (ns_nonneg _)
    (ns_nonneg _) (ns_nonneg _) (ns_nonneg _)
    (volSq_nonneg c q0 n) hprod
  have hv : V = dsq c q0 n * dsq c q0 n * esq c q0 n := volSq_eq c q0 n
  rcases hw with h | h | h
  . refine Exists.intro b0 (And.intro ?_ ?_)
    . intro hz
      have : ns basis0 = 1 := ns_basis0
      simp only [b0] at hz
      omega
    . rw [<- hv]
      simpa [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc] using h
  . refine Exists.intro b1 (And.intro ?_ ?_)
    . exact basis1_nz N
    . rw [<- hv]
      simpa [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc] using h
  . refine Exists.intro b2 (And.intro ?_ ?_)
    . exact basis2_nz N
    . rw [<- hv]
      simpa [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc] using h

end Quat

namespace Quat

theorem dsq_pos_factors (c q0 : Quat) : forall n, 0 < dsq c q0 n -> forall k, k < n -> 0 < ns (orbit c q0 k)
  | 0, h, k, hk => by omega
  | n + 1, h, k, hk => by
    simp only [dsq] at h
    have hd : 0 <= dsq c q0 n := dsq_nonneg c q0 n
    have hn : 0 <= 4 * ns (orbit c q0 n) := Int.mul_nonneg (by omega) (ns_nonneg _)
    have hdn : 0 < dsq c q0 n := by
      rcases Int.lt_trichotomy (dsq c q0 n) 0 with hlt | he | hg
      . omega
      . rw [he, Int.zero_mul] at h; omega
      . exact hg
    have hfac : 0 < ns (orbit c q0 n) := by
      have := ns_nonneg (orbit c q0 n)
      rcases Int.lt_trichotomy (ns (orbit c q0 n)) 0 with hlt | he | hg
      . omega
      . rw [he] at h; simp only [Int.mul_zero] at h; omega
      . exact hg
    by_cases hkn : k < n
    . exact dsq_pos_factors c q0 n hdn k hkn
    . have : k = n := by omega
      rw [this]
      exact hfac

theorem full_stretch_step (q h : Quat)
    (hfull : ns (L q h) = 4 * ns q * ns h) : crossNs q h = 0 := by
  have hid := L_stretch_identity q h
  omega

end Quat

namespace Quat

theorem eq_of_le_of_mul_eq {k x y : Int} (hk : 0 < k) (he : k * x = k * y) : x = y := by
  have hdiff : k * (y - x) = 0 := by
    rw [Int.mul_sub, he]
    omega
  rcases Int.mul_eq_zero.mp hdiff with h | h
  . omega
  . omega

theorem saturated_prefix (c q0 : Quat) (h : Quat) :
    forall n, 0 < dsq c q0 n -> ns (jac c q0 n h) = dsq c q0 n * ns h ->
      forall k, k < n -> ns (L (orbit c q0 k) (jac c q0 k h)) = 4 * ns (orbit c q0 k) * ns (jac c q0 k h)
  | 0, _, _, k, hk => by omega
  | n + 1, hd, hfull, k, hk => by
    have hfac := dsq_pos_factors c q0 (n+1) hd n (by omega)
    have hkpos : 0 < 4 * ns (orbit c q0 n) := by omega
    have hupper := sandwich_upper c q0 n h
    have hstep := L_upper (orbit c q0 n) (jac c q0 n h)
    simp [jac, dsq] at hfull
    have hle : (4 * ns (orbit c q0 n)) * ns (jac c q0 n h)
        <= (4 * ns (orbit c q0 n)) * (dsq c q0 n * ns h) :=
      Int.mul_le_mul_of_nonneg_left hupper (by omega)
    have hmul : (4 * ns (orbit c q0 n)) * ns (jac c q0 n h)
        = (4 * ns (orbit c q0 n)) * (dsq c q0 n * ns h) := by
      have e : dsq c q0 n * (4 * ns (orbit c q0 n)) * ns h
          = (4 * ns (orbit c q0 n)) * (dsq c q0 n * ns h) := by
        simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
      omega
    have hprev : ns (jac c q0 n h) = dsq c q0 n * ns h :=
      eq_of_le_of_mul_eq hkpos hmul
    have hlast : ns (L (orbit c q0 n) (jac c q0 n h))
        = 4 * ns (orbit c q0 n) * ns (jac c q0 n h) := by
      rw [hprev]
      have e : dsq c q0 n * (4 * ns (orbit c q0 n)) * ns h
          = 4 * ns (orbit c q0 n) * (dsq c q0 n * ns h) := by
        simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
      omega
    by_cases hkn : k < n
    . have hdn : 0 < dsq c q0 n := by
        have hdnn := dsq_nonneg c q0 n
        rcases Int.lt_trichotomy (dsq c q0 n) 0 with hlt | he | hg
        . omega
        . have : dsq c q0 (n+1) = 0 := by simp only [dsq, he, Int.zero_mul]
          omega
        . exact hg
      exact saturated_prefix c q0 h n hdn hprev k hkn
    . have : k = n := by omega
      rw [this]
      exact hlast

end Quat

namespace Quat

private theorem four_mul' (a : Int) : 4 * a = a + a + a + a := by omega
private theorem mul_four' (a : Int) : a * 4 = a + a + a + a := by omega

theorem ns_conj (q : Quat) : ns (conj q) = ns q := by
  unfold ns conj
  simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg]

theorem L_conj_eq (q : Quat) : L q (conj q) = Quat.mk (2 * ns q) 0 0 0 := by
  unfold L add mul conj ns
  congr 1
  . simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg]; omega
  . simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm]; omega
  . simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm]; omega
  . simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg, Int.mul_comm]; omega

theorem ns_L_real (q : Quat) (k : Int) :
    ns (L q (Quat.mk k 0 0 0)) = 4 * ns q * (k * k) := by
  unfold L add mul ns
  simp only [Int.mul_zero, Int.zero_mul, Int.add_zero, Int.zero_add, Int.sub_zero,
    four_mul', mul_four', Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
  omega

theorem step1_full_stretch (c q0 : Quat) :
    ns (jac c q0 1 (conj q0)) = dsq c q0 1 * ns (conj q0) := by
  simp only [jac, dsq, orbit, L_conj_eq, ns_conj, Int.one_mul]
  unfold ns
  simp only [Int.mul_zero, Int.add_zero]
  have h22 : (2 : Int) * 2 = 4 := rfl
  let s := q0.w * q0.w + q0.x * q0.x + q0.y * q0.y + q0.z * q0.z
  calc (2 * s) * (2 * s) = (2 * 2) * s * s := by
        simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
    _ = 4 * s * s := by rw [h22]

theorem step2_full_stretch (c q0 : Quat) :
    ns (jac c q0 2 (conj q0)) = dsq c q0 2 * ns (conj q0) := by
  simp only [jac, dsq, orbit, L_conj_eq, ns_L_real, ns_conj, Int.one_mul]
  have h4 : (2 * ns q0) * (2 * ns q0) = 4 * (ns q0 * ns q0) := by
    have h22 : (2 : Int) * 2 = 4 := rfl
    calc (2 * ns q0) * (2 * ns q0) = (2 * 2) * (ns q0 * ns q0) := by
          simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
      _ = 4 * (ns q0 * ns q0) := by rw [h22]
  rw [h4]
  simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]

theorem crossNs_eq_zero_iff (u v : Quat) :
    crossNs u v = 0 <-> (crossX u v = 0 /\ crossY u v = 0 /\ crossZ u v = 0) := by
  constructor
  . intro h
    unfold crossNs at h
    have hx := sq_nonneg (crossX u v)
    have hy := sq_nonneg (crossY u v)
    have hz := sq_nonneg (crossZ u v)
    exact And.intro (sq_eq_zero (by omega)) (And.intro (sq_eq_zero (by omega)) (sq_eq_zero (by omega)))
  . intro h
    unfold crossNs
    rw [h.1, h.2.1, h.2.2]
    simp

theorem im_vanish_of_two_cross (q0 c h1 : Quat)
    (hcx : crossX q0 h1 = 0) (hcy : crossY q0 h1 = 0) (hcz : crossZ q0 h1 = 0)
    (hdx : crossX c h1 = 0) (hdy : crossY c h1 = 0) (hdz : crossZ c h1 = 0)
    (hnc : crossNs q0 c <> 0) :
    h1.x = 0 /\ h1.y = 0 /\ h1.z = 0 := by
  unfold crossX at hcx hdx
  unfold crossY at hcy hdy
  unfold crossZ at hcz hdz
  have hxX : h1.x * crossX q0 c = 0 := by
    unfold crossX
    have e : h1.x * (q0.y * c.z - q0.z * c.y)
        = q0.y * (c.z * h1.x - c.x * h1.z)
        - q0.z * (c.y * h1.x - c.x * h1.y)
        + c.x * (q0.y * h1.z - q0.z * h1.y) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcx]
    have h1y : c.z * h1.x - c.x * h1.z = 0 := by omega
    have h1z : c.y * h1.x - c.x * h1.y = 0 := by omega
    rw [h1y, h1z]; simp
  have hxY : h1.x * crossY q0 c = 0 := by
    unfold crossY
    have e : h1.x * (q0.z * c.x - q0.x * c.z)
        = c.x * (q0.z * h1.x - q0.x * h1.z)
        - q0.x * (c.z * h1.x - c.x * h1.z) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcy, hdy]; simp
  have hxZ : h1.x * crossZ q0 c = 0 := by
    unfold crossZ
    have e : h1.x * (q0.x * c.y - q0.y * c.x)
        = q0.x * (c.y * h1.x - c.x * h1.y)
        - c.x * (q0.y * h1.x - q0.x * h1.y) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e]
    have h1z : c.y * h1.x - c.x * h1.y = 0 := by omega
    have h2z : q0.y * h1.x - q0.x * h1.y = 0 := by omega
    rw [h1z, h2z]; simp
  have hyX : h1.y * crossX q0 c = 0 := by
    unfold crossX
    have e : h1.y * (q0.y * c.z - q0.z * c.y)
        = q0.y * (c.z * h1.y - c.y * h1.z)
        - c.y * (q0.z * h1.y - q0.y * h1.z) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e]
    have h1x : c.z * h1.y - c.y * h1.z = 0 := by omega
    have h2x : q0.z * h1.y - q0.y * h1.z = 0 := by omega
    rw [h1x, h2x]; simp
  have hyY : h1.y * crossY q0 c = 0 := by
    unfold crossY
    have e : h1.y * (q0.z * c.x - q0.x * c.z)
        = q0.z * (c.x * h1.y - c.y * h1.x)
        - q0.x * (c.z * h1.y - c.y * h1.z)
        + c.y * (q0.z * h1.x - q0.x * h1.z) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcy, hdz]
    have h1x : c.z * h1.y - c.y * h1.z = 0 := by omega
    rw [h1x]; simp
  have hyZ : h1.y * crossZ q0 c = 0 := by
    unfold crossZ
    have e : h1.y * (q0.x * c.y - q0.y * c.x)
        = c.y * (q0.x * h1.y - q0.y * h1.x)
        - q0.y * (c.x * h1.y - c.y * h1.x) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcz, hdz]; simp
  have hzX : h1.z * crossX q0 c = 0 := by
    unfold crossX
    have e : h1.z * (q0.y * c.z - q0.z * c.y)
        = c.z * (q0.y * h1.z - q0.z * h1.y)
        - q0.z * (c.y * h1.z - c.z * h1.y) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcx, hdx]; simp
  have hzY : h1.z * crossY q0 c = 0 := by
    unfold crossY
    have e : h1.z * (q0.z * c.x - q0.x * c.z)
        = q0.z * (c.x * h1.z - c.z * h1.x)
        - c.z * (q0.x * h1.z - q0.z * h1.x) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e]
    have h1y : c.x * h1.z - c.z * h1.x = 0 := by omega
    have h2y : q0.x * h1.z - q0.z * h1.x = 0 := by omega
    rw [h1y, h2y]; simp
  have hzZ : h1.z * crossZ q0 c = 0 := by
    unfold crossZ
    have e : h1.z * (q0.x * c.y - q0.y * c.x)
        = q0.x * (c.y * h1.z - c.z * h1.y)
        - q0.y * (c.x * h1.z - c.z * h1.x)
        + c.z * (q0.x * h1.y - q0.y * h1.x) := by
      simp only [Int.mul_sub, Int.sub_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
    rw [e, hcz, hdx]
    have h1y : c.x * h1.z - c.z * h1.x = 0 := by omega
    rw [h1y]; simp
  have hprod : forall t : Int,
      t * crossX q0 c = 0 -> t * crossY q0 c = 0 -> t * crossZ q0 c = 0 -> t = 0 := by
    intro t tx ty tz
    have hm : t * t * crossNs q0 c = 0 := by
      unfold crossNs
      have e : t * t * (crossX q0 c * crossX q0 c + crossY q0 c * crossY q0 c + crossZ q0 c * crossZ q0 c)
          = (t * crossX q0 c) * (t * crossX q0 c)
          + (t * crossY q0 c) * (t * crossY q0 c)
          + (t * crossZ q0 c) * (t * crossZ q0 c) := by
        simp only [Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
      rw [e, tx, ty, tz]; simp
    rcases Int.mul_eq_zero.mp hm with ht2 | hcn
    . exact sq_eq_zero ht2
    . exact False.elim (hnc hcn)
  exact And.intro (hprod h1.x hxX hxY hxZ)
    (And.intro (hprod h1.y hyX hyY hyZ) (hprod h1.z hzX hzY hzZ))

private theorem cross_L_real_step (c q1 : Quat) (k : Int)
    (q2 : Quat)
    (hx : q2.x = 2 * q1.w * q1.x + c.x)
    (hy : q2.y = 2 * q1.w * q1.y + c.y)
    (hz : q2.z = 2 * q1.w * q1.z + c.z) :
    crossX q2 (L q1 (Quat.mk k 0 0 0)) = 2 * k * crossX c q1 /\
    crossY q2 (L q1 (Quat.mk k 0 0 0)) = 2 * k * crossY c q1 /\
    crossZ q2 (L q1 (Quat.mk k 0 0 0)) = 2 * k * crossZ c q1 := by
  unfold crossX crossY crossZ L add mul
  rw [hx, hy, hz]
  refine And.intro ?_ (And.intro ?_ ?_) <;>
    (simp only [Int.mul_zero, Int.zero_mul, Int.add_zero, Int.zero_add, Int.sub_zero,
      two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
      Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega)

private theorem cross_c_orbit1 (c q0 : Quat) :
    crossX c (orbit c q0 1) = -(2 * q0.w * crossX q0 c) /\
    crossY c (orbit c q0 1) = -(2 * q0.w * crossY q0 c) /\
    crossZ c (orbit c q0 1) = -(2 * q0.w * crossZ q0 c) := by
  have hs := orbit_imag_step c q0 0
  unfold crossX crossY crossZ
  rw [hs.1, hs.2.1, hs.2.2]
  simp only [orbit]
  refine And.intro ?_ (And.intro ?_ ?_) <;>
    (simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
      Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega)

theorem step3_onset (c q0 h : Quat)
    (hd : 0 < dsq c q0 3) (hh : ns h <> 0)
    (hfull : ns (jac c q0 3 h) = dsq c q0 3 * ns h) :
    q0.w = 0 \/ crossNs q0 c = 0 := by
  by_cases hnc : crossNs q0 c = 0
  . exact Or.inr hnc
  . left
    have hsat := saturated_prefix c q0 h 3 hd hfull
    have h0 : crossNs q0 h = 0 := full_stretch_step q0 h (hsat 0 (by omega))
    have h1 : crossNs (orbit c q0 1) (jac c q0 1 h) = 0 :=
      full_stretch_step _ _ (hsat 1 (by omega))
    have h2 : crossNs (orbit c q0 2) (jac c q0 2 h) = 0 :=
      full_stretch_step _ _ (hsat 2 (by omega))
    have h0c := (crossNs_eq_zero_iff q0 h).mp h0
    have h0x := h0c.1
    have h0y := h0c.2.1
    have h0z := h0c.2.2
    have h1c := (crossNs_eq_zero_iff (orbit c q0 1) (jac c q0 1 h)).mp h1
    have h1x := h1c.1
    have h1y := h1c.2.1
    have h1z := h1c.2.2
    let k1 := jac c q0 1 h
    have hq0k1x : crossX q0 k1 = 0 := by
      have e : crossX q0 k1 = 2 * q0.w * crossX q0 h := by
        simp only [k1, jac, orbit, L, add, mul, crossX]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, h0x]; simp
    have hq0k1y : crossY q0 k1 = 0 := by
      have e : crossY q0 k1 = 2 * q0.w * crossY q0 h := by
        simp only [k1, jac, orbit, L, add, mul, crossY]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, h0y]; simp
    have hq0k1z : crossZ q0 k1 = 0 := by
      have e : crossZ q0 k1 = 2 * q0.w * crossZ q0 h := by
        simp only [k1, jac, orbit, L, add, mul, crossZ]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, h0z]; simp
    have hck1x : crossX c k1 = 0 := by
      have e : crossX (orbit c q0 1) k1 = 2 * q0.w * crossX q0 k1 + crossX c k1 := by
        have hs := orbit_imag_step c q0 0
        unfold crossX; rw [hs.2.1, hs.2.2]; simp only [orbit]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, hq0k1x] at h1x; omega
    have hck1y : crossY c k1 = 0 := by
      have e : crossY (orbit c q0 1) k1 = 2 * q0.w * crossY q0 k1 + crossY c k1 := by
        have hs := orbit_imag_step c q0 0
        unfold crossY; rw [hs.1, hs.2.2]; simp only [orbit]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, hq0k1y] at h1y; omega
    have hck1z : crossZ c k1 = 0 := by
      have e : crossZ (orbit c q0 1) k1 = 2 * q0.w * crossZ q0 k1 + crossZ c k1 := by
        have hs := orbit_imag_step c q0 0
        unfold crossZ; rw [hs.1, hs.2.1]; simp only [orbit]
        simp only [two_mul', mul_two', Int.mul_add, Int.add_mul, Int.mul_sub, Int.sub_mul,
          Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]; omega
      rw [e, hq0k1z] at h1z; omega
    have hkvan := im_vanish_of_two_cross q0 c k1 hq0k1x hq0k1y hq0k1z hck1x hck1y hck1z hnc
    have kx := hkvan.1
    have ky := hkvan.2.1
    have kz := hkvan.2.2
    have hk1pos : 0 < ns k1 := by
      have hs0 := hsat 0 (by omega)
      have hq0pos := dsq_pos_factors c q0 3 hd 0 (by omega)
      simp only [orbit, jac] at hs0 hq0pos
      have hhpos := ns_ne_zero_pos hh
      have h4pos : 0 < 4 * ns q0 := by omega
      have hmulpos : 0 < 4 * ns q0 * ns h := Int.mul_pos h4pos hhpos
      change 0 < ns (L q0 h)
      omega
    have hkw : k1.w <> 0 := by
      intro h0w
      have : ns k1 = 0 := by unfold ns; rw [h0w, kx, ky, kz]; simp
      omega
    have hk1eq : k1 = Quat.mk k1.w 0 0 0 := by
      cases hk : k1 with
      | mk w x y z =>
        rw [hk] at kx ky kz
        simp only at kx ky kz
        rw [kx, ky, kz]
    have hcross2 : crossNs (orbit c q0 2) (jac c q0 2 h)
        = 16 * (k1.w * k1.w) * (q0.w * q0.w) * crossNs q0 c := by
      have hj2 : jac c q0 2 h = L (orbit c q0 1) (Quat.mk k1.w 0 0 0) := by
        change L (orbit c q0 1) k1 = L (orbit c q0 1) (Quat.mk k1.w 0 0 0)
        rw [<- hk1eq]
      rw [hj2]
      have hs2 := orbit_imag_step c q0 1
      have hstep := cross_L_real_step c (orbit c q0 1) k1.w (orbit c q0 2) hs2.1 hs2.2.1 hs2.2.2
      have hcc := cross_c_orbit1 c q0
      have hx2 : crossX (orbit c q0 2) (L (orbit c q0 1) (Quat.mk k1.w 0 0 0))
          = -(4 * k1.w * q0.w * crossX q0 c) := by
        rw [hstep.1, hcc.1]
        have h22 : (2 : Int) * 2 = 4 := rfl
        simp only [Int.mul_neg, Int.neg_mul]
        congr 1
        calc 2 * k1.w * (2 * q0.w * crossX q0 c)
            = (2 * 2) * k1.w * q0.w * crossX q0 c := by
              simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
          _ = 4 * k1.w * q0.w * crossX q0 c := by rw [h22]
      have hy2 : crossY (orbit c q0 2) (L (orbit c q0 1) (Quat.mk k1.w 0 0 0))
          = -(4 * k1.w * q0.w * crossY q0 c) := by
        rw [hstep.2.1, hcc.2.1]
        have h22 : (2 : Int) * 2 = 4 := rfl
        simp only [Int.mul_neg, Int.neg_mul]
        congr 1
        calc 2 * k1.w * (2 * q0.w * crossY q0 c)
            = (2 * 2) * k1.w * q0.w * crossY q0 c := by
              simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
          _ = 4 * k1.w * q0.w * crossY q0 c := by rw [h22]
      have hz2 : crossZ (orbit c q0 2) (L (orbit c q0 1) (Quat.mk k1.w 0 0 0))
          = -(4 * k1.w * q0.w * crossZ q0 c) := by
        rw [hstep.2.2, hcc.2.2]
        have h22 : (2 : Int) * 2 = 4 := rfl
        simp only [Int.mul_neg, Int.neg_mul]
        congr 1
        calc 2 * k1.w * (2 * q0.w * crossZ q0 c)
            = (2 * 2) * k1.w * q0.w * crossZ q0 c := by
              simp only [Int.mul_comm, Int.mul_left_comm, Int.mul_assoc]
          _ = 4 * k1.w * q0.w * crossZ q0 c := by rw [h22]
      unfold crossNs
      rw [hx2, hy2, hz2]
      have h16 : forall a : Int, 4 * (4 * a) = 16 * a := by intro a; omega
      simp only [Int.neg_mul, Int.mul_neg, Int.neg_neg,
        Int.mul_add, Int.add_mul, Int.mul_comm, Int.mul_left_comm, Int.mul_assoc, h16]
    rw [hcross2] at h2
    rcases Int.mul_eq_zero.mp h2 with h16kw | hcn
    . rcases Int.mul_eq_zero.mp h16kw with h16k | hq0w2
      . rcases Int.mul_eq_zero.mp h16k with h16 | hkw2
        . omega
        . exact False.elim (hkw (sq_eq_zero hkw2))
      . exact sq_eq_zero hq0w2
    . exact False.elim (hnc hcn)

theorem step3_strict_witness :
    let q0 := Quat.mk 1 1 0 0
    let c := Quat.mk 0 0 1 0
    forall h : Quat, ns h <> 0 -> ns (jac c q0 3 h) < dsq c q0 3 * ns h := by
  intro q0 c h hh
  have hup := sandwich_upper c q0 3 h
  have hne : ns (jac c q0 3 h) <> dsq c q0 3 * ns h := by
    intro heq
    have hd : 0 < dsq c q0 3 := by decide
    have honset := step3_onset c q0 h hd hh heq
    rcases honset with hqw | hcn
    . exact absurd hqw (by decide)
    . exact absurd hcn (by decide)
  omega

end Quat

end Finding04002
end FractalsProofs
