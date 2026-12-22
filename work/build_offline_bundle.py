#!/usr/bin/env python3
"""Package site/ into a self-contained offline-bundle.zip for air-gapped labs.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import argparse
import os
import sys
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
OUT = os.path.join(ROOT, "offline-bundle.zip")

README_OFFLINE = """fractals.desync.us offline classroom bundle
==========================================

This archive is a self-contained copy of the static site/.

On an air-gapped lab machine:

  1. Unzip offline-bundle.zip
  2. cd into the unzipped folder that contains index.html
  3. Run: python3 -m http.server 8000
  4. Open http://127.0.0.1:8000/ in a WebGL2 browser

Do not open index.html as a file:// URL. The viewers use ES modules and a
service worker, which need a local HTTP origin.

Zero telemetry. No third-party requests. Dual license: MIT for code
(LICENSE) and CC BY 4.0 for labs, math and scope prose, and Paper Mode
figures (LICENSE-CONTENT).
"""


def iter_site_files():
    for dirpath, dirnames, filenames in os.walk(SITE):
        dirnames[:] = [d for d in dirnames if d not in (".git", "__pycache__")]
        for name in filenames:
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, SITE).replace(os.sep, "/")
            yield path, rel


def build(dest):
    if not os.path.isdir(SITE):
        raise SystemExit("site/ is missing")
    count = 0
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("README-OFFLINE.txt", README_OFFLINE)
        for path, rel in iter_site_files():
            zf.write(path, rel)
            count += 1
        for extra in ("LICENSE", "LICENSE-CONTENT", "CITATION.cff"):
            extra_path = os.path.join(ROOT, extra)
            if os.path.isfile(extra_path):
                zf.write(extra_path, extra)
    return count


def check_zip(dest):
    with zipfile.ZipFile(dest, "r") as zf:
        names = set(zf.namelist())
        needed = [
            "README-OFFLINE.txt",
            "index.html",
            "verify.html",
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
            "doc-theme.css",
            "doc-theme.js",
            "notebooks/verify_isogenies.sage",
        ]
        missing = [n for n in needed if n not in names]
        if missing:
            raise SystemExit("offline bundle missing: " + ", ".join(missing))
        bad = zf.testzip()
        if bad:
            raise SystemExit("corrupt zip member: " + bad)
        return len(names)


def main():
    parser = argparse.ArgumentParser(description="Build the air-gapped classroom bundle")
    parser.add_argument("--check", action="store_true", help="build, verify, then delete the zip")
    parser.add_argument("--out", default=OUT, help="output zip path")
    args = parser.parse_args()
    dest = os.path.abspath(args.out)
    count = build(dest)
    n = check_zip(dest)
    print("bundled %d site files, %d zip members -> %s" % (count, n, dest))
    if args.check:
        os.remove(dest)
        print("check ok; removed temporary zip")
    return 0


if __name__ == "__main__":
    sys.exit(main())
