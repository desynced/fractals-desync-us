#!/usr/bin/env bash
# Extended repo-local checks (v1.7.1 hardening, H2).
# Runs the frozen baseline manifest check, the DATA-ATLAS-001 checksum check,
# all 14 independent Python experiment cross-checks, and the 3 Entry 04
# investigation checks. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ -n "${PYTHON:-}" ]; then
  PY="$PYTHON"
elif [ -x /workspace/entry04-pyenv/bin/python ]; then
  PY=/workspace/entry04-pyenv/bin/python
else
  PY="$(command -v python3)"
fi

echo "== frozen baseline manifest"
sha256sum -c work/frozen_baseline_manifest.sha256

echo "== DATA-ATLAS-001 checksums"
(cd site/research-data/data-atlas-001 && sha256sum -c SHA256SUMS.txt)

count=0
for f in work/test_exp*_cross_check.py; do
  echo "== $f"
  "$PY" "$f"
  count=$((count + 1))
done
if [ "$count" -ne 14 ]; then
  echo "FAIL: expected 14 cross-check scripts, found $count"
  exit 1
fi

for f in verify entry04_check orbit_check; do
  echo "== work/investigations/entry-04/$f.py"
  "$PY" "work/investigations/entry-04/$f.py"
done

echo "== work/check_dde08.py"
"$PY" "work/check_dde08.py"

echo "PASS run_extended_checks: frozen manifest, DATA-ATLAS-001, 14 cross-checks, 3 Entry 04 checks"
