#!/usr/bin/env python3
"""Package site/ into a self-contained offline-bundle.zip for air-gapped labs.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import json
import subprocess
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
OUT = os.path.join(ROOT, "offline-bundle.zip")

SERVE_PY = """#!/usr/bin/env python3
\"\"\"Zero-dependency stdlib HTTP server for the fractals.desync.us offline bundle.

Resolves clean routes (/teach -> /teach.html, /mandelbox-cathedral ->
/mandelbox-cathedral.html, directory -> index.html) so every internal link and
sitemap route works identically to Cloudflare Pages without external packages.

Usage:
  python3 serve.py [port] [--bind 127.0.0.1] [--dir .]

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
\"\"\"
from __future__ import annotations

import argparse
import http.server
import os
import urllib.parse


class CleanRouteHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".ipynb": "application/json; charset=utf-8",
        ".sage": "text/plain; charset=utf-8",
    }

    def _resolve_clean_path(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        raw_path = urllib.parse.unquote(parsed.path or "/")
        if raw_path == "/":
            return
        rel = raw_path.lstrip("/")
        base_dir = os.path.abspath(self.directory or os.getcwd())
        target = os.path.abspath(os.path.join(base_dir, rel))
        if not (target == base_dir or target.startswith(base_dir + os.sep)):
            return
        if os.path.isfile(target):
            return
        if os.path.isdir(target) and os.path.isfile(os.path.join(target, "index.html")):
            # Directory route without a trailing slash (e.g.
            # /learn/investigate/entry-04): serve <dir>/index.html directly
            # with HTTP 200 instead of the default 301 to the trailing slash.
            if not raw_path.endswith("/"):
                new_path = urllib.parse.quote(raw_path + "/index.html")
                if parsed.query:
                    new_path += "?" + parsed.query
                self.path = new_path
            return
        trimmed = raw_path.rstrip("/")
        if trimmed and "." not in os.path.basename(trimmed):
            html_target = os.path.abspath(os.path.join(base_dir, trimmed.lstrip("/") + ".html"))
            if html_target.startswith(base_dir + os.sep) and os.path.isfile(html_target):
                new_path = urllib.parse.quote(trimmed + ".html")
                if parsed.query:
                    new_path += "?" + parsed.query
                self.path = new_path

    def do_GET(self) -> None:
        self._resolve_clean_path()
        super().do_GET()

    def do_HEAD(self) -> None:
        self._resolve_clean_path()
        super().do_HEAD()


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve fractals.desync.us offline bundle with clean routes")
    parser.add_argument("port", nargs="?", type=int, default=8000, help="TCP port (default: 8000)")
    parser.add_argument("--bind", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--dir", default=os.path.dirname(os.path.abspath(__file__)), help="Site root directory")
    args = parser.parse_args()

    root = os.path.abspath(args.dir)
    handler = lambda *h_args, **h_kwargs: CleanRouteHandler(*h_args, directory=root, **h_kwargs)
    httpd = http.server.ThreadingHTTPServer((args.bind, args.port), handler)
    host, actual_port = httpd.server_address[:2]
    print("Serving fractals.desync.us offline bundle at http://%s:%d/ (dir=%s)" % (host, actual_port, root), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
"""

README_OFFLINE = """fractals.desync.us offline classroom bundle
==========================================

This archive is a self-contained copy of the static site/ plus serve.py.

On an air-gapped lab machine:

  1. Unzip offline-bundle.zip
  2. cd into the unzipped folder that contains index.html and serve.py
  3. Run: python3 serve.py 8000
  4. Open http://127.0.0.1:8000/ in a WebGL2 browser

Why serve.py instead of python3 -m http.server:
  serve.py uses only the Python standard library and resolves clean routes
  (/teach -> /teach.html, /labs -> /labs.html, /research -> /research.html, /learn/pqc -> /learn/pqc.html,
  /learn/investigate/entry-04 -> /learn/investigate/entry-04/index.html,
  /verify -> /verify.html, /benchmarks -> /benchmarks.html, and all 18 viewer
  slugs such as /mandelbox-cathedral -> /mandelbox-cathedral.html).

Do not open index.html as a file:// URL. The viewers use ES modules and a
service worker, which need a local HTTP origin.

Zero telemetry. No third-party requests. Dual license: MIT for code
(LICENSE) and CC BY 4.0 for labs, math and scope prose, and Paper Mode
figures (LICENSE-CONTENT).
"""


AIRGAPPED_README = """fractals.desync.us air-gapped launch notes
=========================================

1. Verify the archive before unzipping (run in the folder that holds
   offline-bundle.zip and SHA256SUMS.txt):

     sha256sum -c SHA256SUMS.txt

   Expected output: offline-bundle.zip: OK

2. Unzip and serve. Either launcher works:

     unzip offline-bundle.zip -d fractals-offline
     cd fractals-offline
     python3 -m http.server 8000 --bind 127.0.0.1

   or, for clean routes such as /learn/pqc and /research:

     python3 serve.py 8000

3. Open http://127.0.0.1:8000/ in a WebGL2 browser.

Note: python3 -m http.server serves files by their exact names, so use the
.html suffix for pages (for example /learn/pqc.html). serve.py also resolves
the clean routes used on the live site.

Do not open index.html as a file:// URL. Zero telemetry, no third-party requests.
"""

def iter_site_files():
    for dirpath, dirnames, filenames in os.walk(SITE):
        dirnames[:] = [d for d in dirnames if d not in (".git", "__pycache__")]
        for name in filenames:
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, SITE).replace(os.sep, "/")
            yield path, rel


def extract_sw_precache(sw_text: str) -> list[str]:
    m = re.search(r"const\s+PRECACHE\s*=\s*\[(.*?)\];", sw_text, re.S)
    if not m:
        raise SystemExit("sw.js PRECACHE array not found")
    return re.findall(r'"(/[^"]+)"', m.group(1))


def build_release_meta(branch="main", commit=None, version_doi=None):
    cmd = ["node", os.path.join(ROOT, "work", "stamp_build_meta.mjs"), "--stamp", "--dry-run", "--release-status", "release"]
    if commit:
        cmd.extend(["--commit", commit])
    if version_doi:
        cmd.extend(["--version-doi", version_doi])
    proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit("stamp_build_meta.mjs failed: " + (proc.stdout + proc.stderr).strip())
    meta = json.loads(proc.stdout.strip())
    if branch:
        meta["branch"] = branch
    return meta


def build(dest, release=False, branch="main", commit=None, version_doi=None):
    if not os.path.isdir(SITE):
        raise SystemExit("site/ is missing")
    release_meta = build_release_meta(branch=branch, commit=commit, version_doi=version_doi) if release else None
    count = 0
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("README-OFFLINE.txt", README_OFFLINE)
        zf.writestr("AIRGAPPED-README.txt", AIRGAPPED_README)
        zi = zipfile.ZipInfo("serve.py")
        zi.external_attr = 0o755 << 16
        zf.writestr(zi, SERVE_PY)
        for path, rel in iter_site_files():
            if release_meta is not None and rel == "build-meta.json":
                zf.writestr(rel, json.dumps(release_meta, indent=2) + "\n")
            else:
                zf.write(path, rel)
            count += 1
        for extra in ("LICENSE", "LICENSE-CONTENT", "CITATION.cff"):
            extra_path = os.path.join(ROOT, extra)
            if os.path.isfile(extra_path):
                zf.write(extra_path, extra)
    return count


def check_zip(dest, require_release=False, expected_commit=None, expected_branch=None):
    with zipfile.ZipFile(dest, "r") as zf:
        names = set(zf.namelist())
        needed = [
            "README-OFFLINE.txt",
            "serve.py",
            "index.html",
            "verify.html",
            "benchmarks.html",
            "research.html",
            "findings.html",
            "corrections.html",
            "learn/pqc.html",
            "learn/pqc.js",
            "learn/investigate/entry-04/index.html",
            "learn/investigate/entry-04/entry-04.js",
            "fractals/lessons/lesson-engine.js",
            "learn/pqc-curriculum.js",
            "learn/pqc.css",
            "research-data/data-atlas-001/atlas-v1.0.0.json",
            "research-data/data-atlas-001/atlas-v1.0.0.csv",
            "research-data/data-atlas-001/SHA256SUMS.txt",
            "research-data/data-atlas-001/zenodo-dataset-metadata.json",
            "findings.js",
            "findings.css",
            "fractals/research/atlas-graph.js",
            "research-data/research-index.json",
            "research-data/finding-registry.json",
            "research-data/relationship-graph.json",
            "labs.html",
            "teach.html",
            "robots.txt",
            "sitemap.xml",
            "notebooks/verify_reference.ipynb",
            "sw.js",
            "app.js",
            "fractals/engine.js",
            "fractals/a11y.js",
            "fractals/tour-engine.js",
            "fractals/tours-data.js",
            "fractals/experiments/canonical_grid.js",
            "fractals/experiments/format.js",
            "doc-theme.css",
            "doc-theme.js",
            "notebooks/verify_isogenies.sage",
        ]
        if "AIRGAPPED-README.txt" not in names:
            raise SystemExit("offline bundle missing: AIRGAPPED-README.txt")
        air = zf.read("AIRGAPPED-README.txt").decode("utf-8")
        for needle in ("sha256sum -c SHA256SUMS.txt", "python3 -m http.server"):
            if needle not in air:
                raise SystemExit("AIRGAPPED-README.txt missing: " + needle)
        missing = [n for n in needed if n not in names]
        if missing:
            raise SystemExit("offline bundle missing: " + ", ".join(missing))
        sw_text = zf.read("sw.js").decode("utf-8")
        precache = extract_sw_precache(sw_text)
        missing_sw = []
        for entry in precache:
            rel = entry.split("?", 1)[0].lstrip("/")
            if rel == "":
                rel = "index.html"
            if rel not in names and (rel.rstrip("/") + "/index.html") not in names:
                missing_sw.append(entry)
        if missing_sw:
            raise SystemExit("sw.js PRECACHE entries missing from bundle: " + ", ".join(missing_sw))
        if require_release:
            if "build-meta.json" not in names:
                raise SystemExit("offline bundle missing: build-meta.json")
            meta = json.loads(zf.read("build-meta.json").decode("utf-8"))
            disk_meta = json.loads(open(os.path.join(SITE, "build-meta.json"), "r", encoding="utf-8").read())
            if meta.get("releaseStatus") != "release":
                raise SystemExit("release bundle build-meta releaseStatus must be release, got " + str(meta.get("releaseStatus")))
            c = meta.get("commit")
            if not isinstance(c, str) or not re.fullmatch(r"[0-9a-f]{40}", c) or meta.get("gitCommit") != c:
                raise SystemExit("release bundle build-meta commit must be a 40-char hex SHA, got " + str(c))
            if expected_commit and c.lower() != expected_commit.lower():
                raise SystemExit("release bundle build-meta commit mismatch: " + c + " != " + expected_commit)
            if meta.get("version") != disk_meta.get("version"):
                raise SystemExit("release bundle build-meta version mismatch: " + str(meta.get("version")))
            if meta.get("assetVersion") != disk_meta.get("assetVersion"):
                raise SystemExit("release bundle build-meta assetVersion mismatch: " + str(meta.get("assetVersion")))
            if expected_branch and meta.get("branch") != expected_branch:
                raise SystemExit("release bundle build-meta branch mismatch: " + str(meta.get("branch")))
        bad = zf.testzip()
        if bad:
            raise SystemExit("corrupt zip member: " + bad)
        return len(names)


def write_checksums(dest):
    """Write SHA256SUMS.txt and AIRGAPPED-README.txt beside the zip."""
    folder = os.path.dirname(dest)
    name = os.path.basename(dest)
    h = hashlib.sha256()
    with open(dest, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    sums = os.path.join(folder, "SHA256SUMS.txt")
    with open(sums, "w", encoding="ascii", newline="\n") as fh:
        fh.write(h.hexdigest() + "  " + name + "\n")
    readme = os.path.join(folder, "AIRGAPPED-README.txt")
    with open(readme, "w", encoding="ascii", newline="\n") as fh:
        fh.write(AIRGAPPED_README)
    return sums, readme


def check_checksums(dest, sums):
    with open(sums, "r", encoding="ascii") as fh:
        line = fh.read().strip()
    digest, _, name = line.partition("  ")
    h = hashlib.sha256()
    with open(dest, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    if name != os.path.basename(dest) or digest != h.hexdigest():
        raise SystemExit("SHA256SUMS.txt does not match " + dest)


def main():
    parser = argparse.ArgumentParser(description="Build the air-gapped classroom bundle")
    parser.add_argument("--check", action="store_true", help="build, verify, then delete the zip")
    parser.add_argument("--out", default=OUT, help="output zip path")
    parser.add_argument("--release", action="store_true", help="stamp build-meta.json as release inside the zip without modifying site/")
    parser.add_argument("--branch", default="main", help="branch name when stamping a detached HEAD release bundle")
    parser.add_argument("--commit", default=None, help="explicit 40-char commit SHA override for dry-run release bundle stamping")
    parser.add_argument("--version-doi", default=None, help="optional --version-doi value forwarded to stamp_build_meta.mjs")
    args = parser.parse_args()
    dest = os.path.abspath(args.out)
    count = build(dest, release=args.release, branch=args.branch, commit=args.commit, version_doi=args.version_doi)
    n = check_zip(dest, require_release=args.release, expected_commit=args.commit, expected_branch=(args.branch if args.release and args.commit else None))
    sums, readme = write_checksums(dest)
    check_checksums(dest, sums)
    print("bundled %d site files, %d zip members -> %s" % (count, n, dest))
    print("wrote %s and %s" % (sums, readme))
    if args.check:
        os.remove(dest)
        os.remove(sums)
        os.remove(readme)
        print("check ok (removed temporary zip)")


if __name__ == "__main__":
    main()
