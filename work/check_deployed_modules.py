#!/usr/bin/env python3
"""Post-deploy module and page check for fractals.desync.us.

Fetches every .js, .mjs, .css and .json file under site/ (bare and with the
current ?v= asset query) with an "Origin: https://fractals.desync.us" request
header, and fails if any response is not HTTP 200, has an HTML content type,
or starts with "<". Plain curl without Origin missed an earlier fault where a
module was answered with the homepage HTML. Also requires HTTP 404 for a
missing script under /fractals/ and for an unknown path.

Then loads every sitemap.xml page in Chrome through Playwright and fails on a
non-200 document, a failed or HTML-typed script or stylesheet response, a
viewer page without a canvas, or a console error.

Usage:
  python3 work/check_deployed_modules.py --base-url https://fractals.desync.us
  python3 work/check_deployed_modules.py --base-url http://127.0.0.1:8897 --skip-browser

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
ORIGIN = "https://fractals.desync.us"
MODULE_EXT = {".js", ".mjs", ".css", ".json"}
SKIP_DIRS = {"experiments"}


def asset_version() -> str:
    sw = (SITE / "sw.js").read_text(encoding="ascii")
    versions = sorted(set(re.findall(r"\?v=(\d+)", sw)), key=int)
    return versions[-1] if versions else ""


def module_paths() -> list[str]:
    out = []
    for dirpath, dirnames, filenames in os.walk(SITE):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if pathlib.Path(name).suffix.lower() in MODULE_EXT:
                rel = pathlib.Path(dirpath, name).relative_to(SITE).as_posix()
                out.append("/" + rel)
    return sorted(out)


def fetch(url: str):
    req = urllib.request.Request(url, headers={
        "Origin": ORIGIN,
        "User-Agent": "fractals-desync-us-post-deploy-check",
        "Accept": "*/*",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.headers.get("content-type", ""), res.headers.get("cache-control", ""), res.read(4096)
    except urllib.error.HTTPError as err:
        return err.code, err.headers.get("content-type", "") if err.headers else "", err.headers.get("cache-control", "") if err.headers else "", err.read(4096)
    except Exception as err:  # network failure
        return 0, str(err), "", b""


def sitemap_routes(base: str) -> list[str]:
    status, _, _, _ = fetch(base + "/sitemap.xml")
    with urllib.request.urlopen(urllib.request.Request(base + "/sitemap.xml", headers={"User-Agent": "fractals-desync-us-post-deploy-check"}), timeout=30) as res:
        xml = res.read()
    root = ET.fromstring(xml)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    routes = []
    for loc in root.findall("sm:url/sm:loc", ns):
        text = (loc.text or "").strip()
        routes.append(re.sub(r"^https://fractals\.desync\.us", "", text) or "/")
    return routes


def check_modules(base: str) -> int:
    failures = 0
    version = asset_version()
    paths = module_paths()
    checked = 0
    for p in paths:
        variants = [p] + ([p + "?v=" + version] if version else [])
        for v in variants:
            status, ctype, cc, body = fetch(base + v)
            checked += 1
            problem = None
            if status != 200:
                problem = "status %s" % status
            elif "html" in ctype.lower():
                problem = "HTML content type %s" % ctype
            elif body.lstrip()[:1] == b"<":
                problem = "body starts with '<'"
            if problem:
                failures += 1
                print("FAIL %s: %s (cache-control: %s)" % (v, problem, cc))
    print("%s module fetch: %d files, %d requests with Origin header, %d failures" % ("PASS" if not failures else "FAIL", len(paths), checked, failures))

    for p in ["/fractals/tropical-padic-tree/__missing_module__.js?v=" + (version or "0"), "/__unknown_post_deploy_check_path__"]:
        status, ctype, cc, _ = fetch(base + p)
        if status != 404:
            failures += 1
            print("FAIL %s: expected 404, got %s %s (cache-control: %s)" % (p, status, ctype, cc))
        else:
            print("PASS %s returns 404 (%s, cache-control: %s)" % (p, ctype, cc))
    return failures


def check_browser(base: str, routes: list[str]) -> int:
    from playwright.sync_api import sync_playwright

    failures = 0
    viewer_slugs = set()
    registry = (SITE / "fractals" / "registry.js").read_text(encoding="ascii")
    for m in re.finditer(r'slug:\s*"([^"]+)"', registry):
        viewer_slugs.add("/" + m.group(1))

    with sync_playwright() as p:
        kwargs = {"headless": True, "args": ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
        if os.path.exists("/usr/bin/google-chrome"):
            kwargs["channel"] = "chrome"
        elif not os.path.exists(p.chromium.executable_path):
            pass
        browser = p.chromium.launch(**kwargs)
        for route in routes:
            context = browser.new_context(service_workers="block")
            page = context.new_page()
            errors = []
            bad = []
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: errors.append(str(err)))

            def on_response(res):
                try:
                    rtype = res.request.resource_type
                    if rtype in ("script", "stylesheet"):
                        ctype = (res.headers.get("content-type") or "").lower()
                        if res.status != 200 or "text/html" in ctype:
                            bad.append("%s %s %s" % (res.status, ctype, res.url))
                except Exception:
                    pass

            page.on("response", on_response)
            try:
                resp = page.goto(base + route, wait_until="load", timeout=45000)
                page.wait_for_timeout(1500)
                status = resp.status if resp else 0
                canvas_ok = True
                if route in viewer_slugs:
                    canvas_ok = page.locator("canvas").count() > 0
                problems = []
                if status != 200:
                    problems.append("document status %s" % status)
                if bad:
                    problems.append("bad script/style responses: " + "; ".join(bad[:5]))
                if not canvas_ok:
                    problems.append("no canvas")
                if errors:
                    problems.append("console errors: " + " | ".join(errors[:3]))
                if problems:
                    failures += 1
                    print("FAIL %s: %s" % (route, "; ".join(problems)))
                else:
                    print("PASS %s" % route)
            except Exception as err:
                failures += 1
                print("FAIL %s: %s" % (route, err))
            context.close()
        browser.close()
    print("%s browser page load: %d routes, %d failures" % ("PASS" if not failures else "FAIL", len(routes), failures))
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Post-deploy module and page check")
    parser.add_argument("--base-url", required=True)
    parser.add_argument("--skip-browser", action="store_true")
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    failures = check_modules(base)
    if not args.skip_browser:
        failures += check_browser(base, sitemap_routes(base))
    if failures:
        print("FAIL check_deployed_modules: %d failures" % failures)
        return 1
    print("PASS check_deployed_modules")
    return 0


if __name__ == "__main__":
    sys.exit(main())
