/-
  Axiom audit for fractals.desync.us Lean 4 formal proofs.
  Compiled by .github/workflows/verify-lean.yml via `lake env lean AxiomAudit.lean`.
  Every printed theorem must depend ONLY on standard Lean 4 core axioms
  (propext, Quot.sound, Classical.choice) or no axioms at all.
  Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
-/
import FractalsProofs

-- 12 principal displayed theorems (Entries 07, 10, 11, 14)
#print axioms FractalsProofs.unimodular_shear2_det_one
#print axioms FractalsProofs.unimodular_shear2_preserves_det
#print axioms FractalsProofs.unimodular_shear3_preserves_det
#print axioms FractalsProofs.vieta_involution
#print axioms FractalsProofs.vieta_preserves_fricke
#print axioms FractalsProofs.trace_map_preserves_fricke
#print axioms FractalsProofs.gf2_xor_involution
#print axioms FractalsProofs.vecXor_involution
#print axioms FractalsProofs.gf2_dot_xor_linear
#print axioms FractalsProofs.gf2_syndrome_linear
#print axioms FractalsProofs.uov_oil_vanishes
#print axioms FractalsProofs.uov_oil_linear_in_oil

-- Remaining 4 public GF(2) helper theorems (16 public + 2 private = 18 total)
#print axioms FractalsProofs.gf2_xor_comm
#print axioms FractalsProofs.gf2_xor_assoc
#print axioms FractalsProofs.gf2_xor_self
#print axioms FractalsProofs.gf2_and_xor_distrib

-- 6 principal FINDING-04-002 theorems (Entry 04 quaternion Julia sandwich & step-3 onset)
#print axioms FractalsProofs.finding04_sandwich_upper
#print axioms FractalsProofs.finding04_volSq_eq
#print axioms FractalsProofs.finding04_sandwich_lower
#print axioms FractalsProofs.finding04_step2_full_stretch
#print axioms FractalsProofs.finding04_step3_onset
#print axioms FractalsProofs.finding04_step3_strict_witness

-- 4 Entry 08 cubic Hermite & causality identities (FractalsProofs.Hermite08)
#print axioms FractalsProofs.Hermite08.left_scaled
#print axioms FractalsProofs.Hermite08.right_scaled
#print axioms FractalsProofs.Hermite08.midpoint_scaled
#print axioms FractalsProofs.Hermite08.history_causal
