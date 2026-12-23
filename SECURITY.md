# Security and Scientific Integrity Policy

This policy covers security reports and scientific-integrity reports for the public fractals.desync.us repository (`desynced/fractals-desync-us`).

All text is plain ASCII.

## Security posture

- Static only: `site/` is a static site served by Cloudflare Pages. There is no application backend, no authentication, no user accounts, and no server-side processing of user input.
- Zero user-data storage: the site does not use cookies, `localStorage`, `sessionStorage`, IndexedDB, or analytics for user data. Static site assets are cached by the browser-managed Cache Storage API in `site/sw.js` for offline classroom use.
- Zero telemetry: the site sends no analytics or tracking. Its only network requests load same-origin files such as `/build-meta.json`.
- Headers: `site/_headers` sets a Content-Security-Policy (`default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `form-action 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- Exports (JSON, CSV, LaTeX, PNG) are local downloads produced in the browser.

## What to report

Security issues, for example:

- Cross-site scripting (XSS) or HTML / script injection through URL parameters, URL hashes, imported recipe JSON, or imported files.
- Content-Security-Policy or other header weaknesses, or unexpected cross-origin requests.
- Service worker (`site/sw.js`) caching problems that serve stale or unintended content.
- Supply-chain issues: compromised or unpinned dependencies in CI workflows, build scripts, or the offline bundle.
- Secrets or credentials committed to the repository.

Scientific-integrity issues, for example:

- Mathematical errors in formulas, invariants, derivations, or reference verifiers.
- Formal proof scope overstated relative to `lean/`, or SageMath / Python cross-check claims that exceed what the scripts check.
- Forged, broken, or inconsistent report hashes (`recipeHash`, `resultHash`), or reports that pass validation while violating their stated invariants.
- Misleading claims in the UI, documentation, cards, or metadata, including presenting `NOT_IMPLEMENTED`, `INCOMPLETE`, or schematic output as a completed or exact result.
- Numerical instability, overflow, or non-finite results reported as valid.
- Provenance problems: wrong commit, version, or DOI attribution.

## How to report

- Preferred for security issues: GitHub private vulnerability reporting (Security Advisories) on the public repository `desynced/fractals-desync-us`, if enabled.
- For scientific-integrity issues, or if private reporting is unavailable: open a GitHub issue on `desynced/fractals-desync-us`. Mathematical issues can use the mathematical-issue form: https://github.com/desynced/fractals-desync-us/issues/new?template=mathematical-issue.yml
- Please do not include secrets or personal data in a public issue.

Include when possible: the affected page or file, the commit SHA or version (see `/build-meta.json`), browser and operating system for browser issues, steps to reproduce, observed versus expected behavior, and a recipe JSON or URL hash for viewer or experiment issues.

## Scope

In scope:

- The static site in `site/`, including all 14 viewers, `/verify`, `/benchmarks`, `/labs`, `/teach`, and `/research`.
- The Node CLI in `cli/`, the experiment engine in `site/fractals/experiments/`, and the offline classroom bundle.
- Verification assets: `work/` test suites, `notebooks/`, `lean/`, and CI workflows.
- Documentation and metadata, including `docs/`, `README.md`, `CITATION.cff`, and `CHANGELOG.md`.

Out of scope:

- Cloudflare infrastructure, DNS, or account configuration beyond the headers shipped in `site/_headers`.
- Third-party services such as GitHub or Zenodo themselves.
- Denial-of-service or volumetric testing, social engineering, and physical attacks.
- Reports from automated scanners without a demonstrated issue.
- Mathematical limitations that are already documented as schematic, numerical, or `NOT_IMPLEMENTED`.

The repository does not offer a bug bounty.

## Disclosure expectations

- Please allow time to investigate and fix an issue before public disclosure.
- Confirmed issues are fixed on a branch, verified with the relevant test suites, and released only with the maintainer's approval.
- Corrections to published scientific claims are recorded in `CHANGELOG.md` where applicable.
