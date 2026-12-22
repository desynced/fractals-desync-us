# Contributing to fractals.desync.us

Public contribution notes for the static WebGL2 directory.

## Local development

```bash
python3 -m http.server 8000 --directory site
```

Open `http://127.0.0.1:8000/`. Asset URLs use `?v=42`.

## Verifiers

```bash
node work/test_invariants.mjs
python3 notebooks/verify_reference.py
python3 notebooks/fp2_isogeny_crosscheck.py
node work/test_recipe_tour.mjs
node work/test_lab_csv.mjs
python3 work/build_offline_bundle.py --check
```

SageMath cross-check, when Sage is installed:

```bash
sage notebooks/verify_isogenies.sage
```

CI pins `sagemath/sagemath:10.10` in `.github/workflows/verify-sagemath.yml`.

## Mathematical issues

Open a GitHub issue with the mathematical-issue form:

https://github.com/desynced/fractals-desync-us/issues/new?template=mathematical-issue.yml

Include the entry number, software version or commit SHA, a `[ copy recipe ]` JSON blob or URL hash, observed versus expected behavior, and a literature reference or proof sketch when you have one.

## ASCII rule

Use plain ASCII punctuation only in `site/`, `work/`, `notebooks/`, `.github/`, `README.md`, `HANDOFF.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `AI_USAGE.md`, and `CITATION.cff`. Use hyphens, colons, straight quotes, and standard dots. Write `->` rather than a Unicode arrow.

## Pull requests

- Target `main` directly.
- Keep all 14 entries and URL slugs intact.
- Keep verification lean: Node, Python, SageMath, and static checks. Do not rely on slow headless Chrome retry loops.
- Bump `?v=` asset query strings together, including `site/sw.js`.
- Do not put theme, tour step, or Presenter Mode metadata into mathematical recipes, JSON verification reports, or CSV exports.

## License

Code is MIT (`LICENSE`). Labs worksheets, math and scope prose, and Paper Mode figures are CC BY 4.0 (`LICENSE-CONTENT`).
