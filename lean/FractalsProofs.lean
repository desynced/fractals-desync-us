import FractalsProofs.Finding04002
import FractalsProofs.Hermite08

/-
  Pure Lean 4 core formal proofs of core algebraic identities for
  fractals.desync.us (Entries 04, 07, 08, 10, 11, and 14).
  18 principal displayed theorems (24 theorem declarations in FractalsProofs.lean
  plus helper module FractalsProofs.Finding04002 for Entry 04 integer quaternions).
  AxiomAudit.lean prints axioms for 26 theorems: the 12 principal theorems of
  Entries 07, 10, 11 and 14, 4 helper theorems, 6 finding04 theorems in
  FractalsProofs.Finding04002, and 4 Entry 08 theorems in FractalsProofs.Hermite08.
  Domains: Int (Entries 04, 07, 08, 10, 14) and Bool / List Bool (Entry 11).
  Zero external dependencies (no Mathlib), complete machine-checked proofs.
  Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
-/

namespace FractalsProofs

/- ==========================================================================
   Entry 07: LWE Lattice Horizon
   Unimodular shear matrices preserve determinant identically over Int.
   ========================================================================== -/

def det2 (a b c d : Int) : Int :=
  a * d - b * c

theorem unimodular_shear2_det_one (k : Int) :
    det2 1 k 0 1 = 1 := by
  simp [det2]

theorem unimodular_shear2_preserves_det (k a b c d : Int) :
    det2 (a + k * c) (b + k * d) c d = det2 a b c d := by
  unfold det2
  have h1 : (a + k * c) * d = a * d + k * (c * d) := by
    rw [Int.add_mul, Int.mul_assoc]
  have h2 : (b + k * d) * c = b * c + k * (c * d) := by
    rw [Int.add_mul, Int.mul_assoc, Int.mul_comm d c]
  omega

def det3 (a b c d e f g h i : Int) : Int :=
  a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)

private theorem det3_dup_rows (d e f g h i : Int) :
    det3 d e f d e f g h i = 0 := by
  unfold det3
  have h1 : d * (e * i - f * h) = d * (e * i) - d * (f * h) := Int.mul_sub d (e * i) (f * h)
  have h2 : e * (d * i - f * g) = d * (e * i) - e * (f * g) := by
    rw [Int.mul_sub, Int.mul_left_comm e d i]
  have h3 : f * (d * h - e * g) = d * (f * h) - e * (f * g) := by
    rw [Int.mul_sub, Int.mul_left_comm f d h, Int.mul_left_comm f e g]
  omega

theorem unimodular_shear3_preserves_det (k a b c d e f g h i : Int) :
    det3 (a + k * d) (b + k * e) (c + k * f) d e f g h i =
    det3 a b c d e f g h i := by
  have hdup := det3_dup_rows d e f g h i
  unfold det3 at hdup |-
  have h1 : (a + k * d) * (e * i - f * h) = a * (e * i - f * h) + k * (d * (e * i - f * h)) := by
    rw [Int.add_mul, Int.mul_assoc]
  have h2 : (b + k * e) * (d * i - f * g) = b * (d * i - f * g) + k * (e * (d * i - f * g)) := by
    rw [Int.add_mul, Int.mul_assoc]
  have h3 : (c + k * f) * (d * h - e * g) = c * (d * h - e * g) + k * (f * (d * h - e * g)) := by
    rw [Int.add_mul, Int.mul_assoc]
  have hsum :
      k * (d * (e * i - f * h)) - k * (e * (d * i - f * g)) + k * (f * (d * h - e * g)) =
      k * (d * (e * i - f * h) - e * (d * i - f * g) + f * (d * h - e * g)) := by
    rw [Int.mul_add k, Int.mul_sub k]
  rw [hdup, Int.mul_zero] at hsum
  omega

/- ==========================================================================
   Entry 10: Fricke-Vogt / KKT Quasicrystal Cavity
   Vieta involution (x, y, z) -> (2*y*z - x, y, z) and cyclic trace map
   T(x, y, z) = (y, z, 2*y*z - x) preserve x^2 + y^2 + z^2 - 2*x*y*z.
   ========================================================================== -/

structure Vec3 where
  x : Int
  y : Int
  z : Int
  deriving DecidableEq

def frickePoly (x y z : Int) : Int :=
  x * x + y * y + z * z - 2 * x * y * z

def vietaX (v : Vec3) : Vec3 :=
  { x := 2 * v.y * v.z - v.x, y := v.y, z := v.z }

def traceMap (v : Vec3) : Vec3 :=
  { x := v.y, y := v.z, z := 2 * v.y * v.z - v.x }

theorem vieta_involution (v : Vec3) :
    vietaX (vietaX v) = v := by
  cases v with
  | mk x y z =>
      simp only [vietaX]
      have hx : 2 * y * z - (2 * y * z - x) = x := by omega
      rw [hx]

private theorem quad_vieta_identity (a x : Int) :
    (a - x) * (a - x) - a * (a - x) = x * x - a * x := by
  have h1 : (a - x) * (a - x) = a * (a - x) - x * (a - x) := Int.sub_mul a x (a - x)
  have h2 : x * (a - x) = x * a - x * x := Int.mul_sub x a x
  have h3 : x * a = a * x := Int.mul_comm x a
  omega

theorem vieta_preserves_fricke (x y z : Int) :
    frickePoly (2 * y * z - x) y z = frickePoly x y z := by
  unfold frickePoly
  have hprod1 : 2 * (2 * y * z - x) * y * z = (2 * y * z) * (2 * y * z - x) := by
    rw [Int.mul_assoc 2 (2 * y * z - x) y, Int.mul_assoc 2 ((2 * y * z - x) * y) z]
    rw [Int.mul_comm (2 * y * z - x) y, Int.mul_assoc y (2 * y * z - x) z]
    rw [Int.mul_comm (2 * y * z - x) z]
    rw [<- Int.mul_assoc y z (2 * y * z - x), <- Int.mul_assoc 2 (y * z) (2 * y * z - x)]
    rw [<- Int.mul_assoc 2 y z]
  have hprod2 : 2 * x * y * z = (2 * y * z) * x := by
    rw [Int.mul_assoc 2 x y, Int.mul_comm x y, <- Int.mul_assoc 2 y x]
    rw [Int.mul_assoc (2 * y) x z, Int.mul_comm x z, <- Int.mul_assoc (2 * y) z x]
  have hq := quad_vieta_identity (2 * y * z) x
  omega

theorem trace_map_preserves_fricke (v : Vec3) :
    let v1 := traceMap v
    frickePoly v1.x v1.y v1.z = frickePoly v.x v.y v.z := by
  cases v with
  | mk x y z =>
      simp only [traceMap]
      have hsym : frickePoly y z (2 * y * z - x) = frickePoly (2 * y * z - x) y z := by
        unfold frickePoly
        have hp : 2 * y * z * (2 * y * z - x) = 2 * (2 * y * z - x) * y * z := by
          rw [Int.mul_assoc 2 (2 * y * z - x) y, Int.mul_assoc 2 ((2 * y * z - x) * y) z]
          rw [Int.mul_comm (2 * y * z - x) y, Int.mul_assoc y (2 * y * z - x) z]
          rw [Int.mul_comm (2 * y * z - x) z]
          rw [<- Int.mul_assoc y z (2 * y * z - x), <- Int.mul_assoc 2 (y * z) (2 * y * z - x)]
          rw [<- Int.mul_assoc 2 y z]
        omega
      rw [hsym]
      exact vieta_preserves_fricke x y z

/- ==========================================================================
   Entry 11: HQC / Binary Linear Codes over GF(2)
   XOR involution, bit-vector linearity, and syndrome linearity.
   ========================================================================== -/

theorem gf2_xor_involution (a b : Bool) :
    xor (xor a b) b = a := by
  cases a <;> cases b <;> rfl

theorem gf2_xor_comm (a b : Bool) :
    xor a b = xor b a := by
  cases a <;> cases b <;> rfl

theorem gf2_xor_assoc (a b c : Bool) :
    xor (xor a b) c = xor a (xor b c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem gf2_xor_self (a : Bool) :
    xor a a = false := by
  cases a <;> rfl

theorem gf2_and_xor_distrib (h a b : Bool) :
    (h && xor a b) = xor (h && a) (h && b) := by
  cases h <;> cases a <;> cases b <;> rfl

def vecXor : List Bool -> List Bool -> List Bool
  | [], _ => []
  | _, [] => []
  | a :: as, b :: bs => xor a b :: vecXor as bs

def gf2Dot : List Bool -> List Bool -> Bool
  | [], _ => false
  | _, [] => false
  | h :: hs, e :: es => xor (h && e) (gf2Dot hs es)

def gf2Syndrome (H : List (List Bool)) (e : List Bool) : List Bool :=
  H.map (fun row => gf2Dot row e)

theorem vecXor_involution :
    forall (u v : List Bool), u.length = v.length -> vecXor (vecXor u v) v = u
  | [], [], _ => rfl
  | a :: as, b :: bs, hlen => by
      simp only [vecXor, gf2_xor_involution]
      have htail : as.length = bs.length := by
        simp only [List.length_cons] at hlen
        omega
      rw [vecXor_involution as bs htail]

theorem gf2_dot_xor_linear :
    forall (row e1 e2 : List Bool),
      e1.length = e2.length ->
      gf2Dot row (vecXor e1 e2) = xor (gf2Dot row e1) (gf2Dot row e2)
  | [], _, _, _ => by simp [gf2Dot]
  | _ :: _, [], [], _ => by simp [gf2Dot]
  | h :: hs, a :: as, b :: bs, hlen => by
      have htail : as.length = bs.length := by
        simp only [List.length_cons] at hlen
        omega
      simp only [vecXor, gf2Dot]
      rw [gf2_dot_xor_linear hs as bs htail]
      rw [gf2_and_xor_distrib h a b]
      cases (h && a) <;> cases (h && b) <;> cases (gf2Dot hs as) <;> cases (gf2Dot hs bs) <;> rfl

theorem gf2_syndrome_linear (H : List (List Bool)) (e1 e2 : List Bool)
    (hlen : e1.length = e2.length) :
    gf2Syndrome H (vecXor e1 e2) = vecXor (gf2Syndrome H e1) (gf2Syndrome H e2) := by
  induction H with
  | nil => rfl
  | cons row rows ih =>
      unfold gf2Syndrome at ih
      simp only [gf2Syndrome, List.map_cons, vecXor]
      rw [gf2_dot_xor_linear row e1 e2 hlen, ih]

/- ==========================================================================
   Entry 14: UOV / MAYO Multivariate Quadric Trapdoor
   Over Int, the quadratic form with zero Oil-Oil block vanishes identically
   on the Oil subspace (v = 0) and exhibits fixed-Vinegar affine dependence
   on Oil variables (the centered map o -> Q(v, o) - Q(v, 0) is additive).
   ========================================================================== -/

def uovQuad (a00 a01 a02 a03 a11 a12 a13 : Int) (v1 v2 o1 o2 : Int) : Int :=
  a00 * v1 * v1 + a01 * v1 * v2 + a02 * v1 * o1 + a03 * v1 * o2 +
  a11 * v2 * v2 + a12 * v2 * o1 + a13 * v2 * o2

theorem uov_oil_vanishes (a00 a01 a02 a03 a11 a12 a13 o1 o2 : Int) :
    uovQuad a00 a01 a02 a03 a11 a12 a13 0 0 o1 o2 = 0 := by
  simp [uovQuad]

theorem uov_oil_linear_in_oil
    (a00 a01 a02 a03 a11 a12 a13 v1 v2 o1 o2 p1 p2 : Int) :
    let Q := uovQuad a00 a01 a02 a03 a11 a12 a13
    Q v1 v2 (o1 + p1) (o2 + p2) - Q v1 v2 0 0 =
    (Q v1 v2 o1 o2 - Q v1 v2 0 0) + (Q v1 v2 p1 p2 - Q v1 v2 0 0) := by
  dsimp only [uovQuad]
  have h1 : a02 * v1 * (o1 + p1) = a02 * v1 * o1 + a02 * v1 * p1 := Int.mul_add (a02 * v1) o1 p1
  have h2 : a03 * v1 * (o2 + p2) = a03 * v1 * o2 + a03 * v1 * p2 := Int.mul_add (a03 * v1) o2 p2
  have h3 : a12 * v2 * (o1 + p1) = a12 * v2 * o1 + a12 * v2 * p1 := Int.mul_add (a12 * v2) o1 p1
  have h4 : a13 * v2 * (o2 + p2) = a13 * v2 * o2 + a13 * v2 * p2 := Int.mul_add (a13 * v2) o2 p2
  have z1 : a02 * v1 * 0 = 0 := Int.mul_zero (a02 * v1)
  have z2 : a03 * v1 * 0 = 0 := Int.mul_zero (a03 * v1)
  have z3 : a12 * v2 * 0 = 0 := Int.mul_zero (a12 * v2)
  have z4 : a13 * v2 * 0 = 0 := Int.mul_zero (a13 * v2)
  omega


-- =============================================================================
-- 5. Entry 04 (FINDING-04-002): Quaternion Julia Finite-Step Sandwich & Onset
-- =============================================================================

/-- Finite-step sandwich upper bound: for every quaternion orbit q_{k+1} = q_k^2 + c,
    step n, and tangent vector h, ||J_n h||^2 <= D_n^2 ||h||^2. -/
theorem finding04_sandwich_upper
    (c q0 : Finding04002.Quat) (n : Nat) (h : Finding04002.Quat) :
    Finding04002.Quat.ns (Finding04002.Quat.jac c q0 n h)
      <= Finding04002.Quat.dsq c q0 n * Finding04002.Quat.ns h :=
  Finding04002.Quat.sandwich_upper c q0 n h

/-- 3D invariant subspace volume-squared identity: volSq(n) = D_n^4 * E_n^2. -/
theorem finding04_volSq_eq (c q0 : Finding04002.Quat) (n : Nat) :
    Finding04002.Quat.volSq c q0 n
      = Finding04002.Quat.dsq c q0 n * Finding04002.Quat.dsq c q0 n
        * Finding04002.Quat.esq c q0 n :=
  Finding04002.Quat.volSq_eq c q0 n

/-- Finite-step sandwich lower bound: there exists a nonzero tangent vector h with
    D_n^4 * E_n^2 * ||h||^6 <= ||J_n h||^6, i.e., D_n^(2/3) * E_n^(1/3) <= sigma_max(J_n). -/
theorem finding04_sandwich_lower (c q0 : Finding04002.Quat) (n : Nat) :
    exists h : Finding04002.Quat,
      Not (Finding04002.Quat.ns h = 0) /\
      Finding04002.Quat.dsq c q0 n * Finding04002.Quat.dsq c q0 n
        * Finding04002.Quat.esq c q0 n
        * (Finding04002.Quat.ns h * Finding04002.Quat.ns h * Finding04002.Quat.ns h)
      <= Finding04002.Quat.ns (Finding04002.Quat.jac c q0 n h)
        * Finding04002.Quat.ns (Finding04002.Quat.jac c q0 n h)
        * Finding04002.Quat.ns (Finding04002.Quat.jac c q0 n h) :=
  Finding04002.Quat.sandwich_lower c q0 n

/-- Step-2 exact saturation: h = conj(q0) always achieves full scalar stretch at n = 2. -/
theorem finding04_step2_full_stretch (c q0 : Finding04002.Quat) :
    Finding04002.Quat.ns (Finding04002.Quat.jac c q0 2 (Finding04002.Quat.conj q0))
      = Finding04002.Quat.dsq c q0 2 * Finding04002.Quat.ns (Finding04002.Quat.conj q0) :=
  Finding04002.Quat.step2_full_stretch c q0

/-- Step-3 onset lemma: if any nonzero tangent h achieves full scalar stretch at n = 3
    (with dsq(3) > 0), then either Re(q0) = 0 or Im(q0) x Im(c) = 0 (q0 and c commute). -/
theorem finding04_step3_onset (c q0 h : Finding04002.Quat)
    (hd : 0 < Finding04002.Quat.dsq c q0 3)
    (hh : Not (Finding04002.Quat.ns h = 0))
    (hfull : Finding04002.Quat.ns (Finding04002.Quat.jac c q0 3 h)
      = Finding04002.Quat.dsq c q0 3 * Finding04002.Quat.ns h) :
    q0.w = 0 \/ Finding04002.Quat.crossNs q0 c = 0 :=
  Finding04002.Quat.step3_onset c q0 h hd hh hfull

/-- Explicit step-3 strict inequality witness: for q0 = (1,1,0,0), c = (0,0,1,0),
    every nonzero tangent vector h satisfies ||J_3 h||^2 < D_3^2 ||h||^2 (R_3 > 1). -/
theorem finding04_step3_strict_witness :
    let q0 := Finding04002.Quat.mk 1 1 0 0
    let c := Finding04002.Quat.mk 0 0 1 0
    forall h : Finding04002.Quat,
      Not (Finding04002.Quat.ns h = 0) ->
      Finding04002.Quat.ns (Finding04002.Quat.jac c q0 3 h)
        < Finding04002.Quat.dsq c q0 3 * Finding04002.Quat.ns h :=
  Finding04002.Quat.step3_strict_witness

end FractalsProofs
