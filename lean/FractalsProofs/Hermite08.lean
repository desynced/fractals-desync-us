/-
  Entry 08 (Mackey-Glass Cubic Hermite DDE) Lean 4 formalization.
  Integer-scaled cubic Hermite endpoint and midpoint identities plus the
  delayed-history index causality inequality over Nat.
  Pure Lean 4 core (Init only, no Mathlib), complete proofs, plain ASCII.
  MIT, Copyright (c) 2026 Joseph Daniel Ball.
-/
import Init

namespace FractalsProofs.Hermite08

/-- Integer-scaled cubic Hermite polynomial on [0, d] at numerator k:
    P(d, k) = (2*k^3 - 3*d*k^2 + d^3)*a + (k^3 - 2*d*k^2 + d^2*k)*u
            + (3*d*k^2 - 2*k^3)*b + (k^3 - d*k^2)*v. -/
def P (a b u v : Int) (d : Nat) (k : Int) : Int :=
  let di : Int := (d : Int)
  (2 * k ^ 3 - 3 * di * k ^ 2 + di ^ 3) * a
    + (k ^ 3 - 2 * di * k ^ 2 + di ^ 2 * k) * u
    + (3 * di * k ^ 2 - 2 * k ^ 3) * b
    + (k ^ 3 - di * k ^ 2) * v

theorem left_scaled (a b u v : Int) (d : Nat) :
    P a b u v d 0 = (d : Int) ^ 3 * a := by
  simp [P]

theorem right_scaled (a b u v : Int) (d : Nat) :
    P a b u v d (d : Int) = (d : Int) ^ 3 * b := by
  unfold P
  dsimp only
  have hpow2 : (d : Int) ^ 2 * (d : Int) = (d : Int) ^ 3 := by
    rfl
  have hpow : (d : Int) * (d : Int) ^ 2 = (d : Int) ^ 3 := by
    rw [Int.mul_comm]; exact hpow2
  have h1 : 2 * (d : Int) ^ 3 - 3 * (d : Int) * (d : Int) ^ 2 + (d : Int) ^ 3 = 0 := by
    rw [Int.mul_assoc 3 (d : Int) ((d : Int) ^ 2), hpow]
    omega
  have h2 : (d : Int) ^ 3 - 2 * (d : Int) * (d : Int) ^ 2 + (d : Int) ^ 2 * (d : Int) = 0 := by
    rw [Int.mul_assoc 2 (d : Int) ((d : Int) ^ 2), hpow, hpow2]
    omega
  have h3 : 3 * (d : Int) * (d : Int) ^ 2 - 2 * (d : Int) ^ 3 = (d : Int) ^ 3 := by
    rw [Int.mul_assoc 3 (d : Int) ((d : Int) ^ 2), hpow]
    omega
  have h4 : (d : Int) ^ 3 - (d : Int) * (d : Int) ^ 2 = 0 := by
    rw [hpow]
    omega
  rw [h1, h2, h3, h4]
  simp

theorem midpoint_scaled (a b u v : Int) :
    P a b u v 2 1 = 4 * (a + b) + u - v := by
  unfold P
  dsimp only
  omega

theorem history_causal (n L : Nat) (hL : 1 <= L) (hLn : L <= n) :
    n - L + 1 <= n := by
  omega

end FractalsProofs.Hermite08
