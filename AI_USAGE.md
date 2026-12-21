# AI usage disclosure

This note is written for JOSE / JOSS review of fractals.desync.us.

## Human oversight

Joseph Ball is the author of record. He set the mathematical scope, the 14 instrument definitions, the classroom claims, and the verification standards. Architectural decisions, index copy, and the distinction between exact algebra and schematic rendering remain under that human oversight.

ORCID: https://orcid.org/0009-0007-3980-6895

## AI-assisted implementation

Implementation work, including viewer code, classroom pages, tests, and documentation, was produced with AI coding assistance. AI output was treated as draft material. It was reviewed against the live shaders, the shared invariant suite, and the independent verifiers before inclusion.

## Independent verification

Mathematical claims are checked in more than one language:

- Browser / Node: `site/fractals/invariants.js` and `node work/test_invariants.mjs`
- Python / SymPy when available: `notebooks/verify_reference.py`
- Independent `F_p^2` rebuild: `notebooks/fp2_isogeny_crosscheck.py`
- SageMath: `notebooks/verify_isogenies.sage`, pinned in CI to `sagemath/sagemath:10.10`

Passing these checks is reproducible verification of the stated identities and fixtures. It is not a formal proof of complete algorithmic correctness. Entry 13 3D Humbert rendering remains schematic.

## Contact

Mathematical corrections: https://github.com/desynced/fractals-desync-us/issues/new?template=mathematical-issue.yml
