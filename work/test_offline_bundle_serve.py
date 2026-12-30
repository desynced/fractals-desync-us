#!/usr/bin/env python3
"""Verify offline-bundle.zip serve.py clean routes (every sitemap route, matched to the site pages), viewer links, and SW precache.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
sys.path.insert(0, os.path.join(ROOT, "work"))
import build_offline_bundle  # noqa: E402


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def fetch(url: str) -> tuple[int, str, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": "offline-bundle-test/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, "", exc.read()


def wait_for_server(base_url: str, proc: subprocess.Popen) -> None:
    deadline = time.time() + 10.0
    while time.time() < deadline:
        if proc.poll() is not None:
            out, err = proc.communicate(timeout=2)
            raise RuntimeError("serve.py exited early: %s %s" % (out, err))
        try:
            status, _, _ = fetch(base_url + "/")
            if status == 200:
                return
        except Exception:
            time.sleep(0.1)
    raise RuntimeError("serve.py did not become ready in time")


def main() -> int:
    sitemap_path = os.path.join(SITE, "sitemap.xml")
    tree = ET.parse(sitemap_path)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    sitemap_routes = []
    for loc in tree.findall(".//sm:loc", ns):
        parsed = urllib.parse.urlsplit((loc.text or "").strip())
        # Directory pages are served at their trailing-slash URL; compare without it.
        sitemap_routes.append((parsed.path or "/").rstrip("/") or "/")
    # Compare the sitemap with the real page set instead of a fixed count, so a
    # missing page is caught whatever the number of pages.
    page_routes = set()
    for dirpath, _, names in os.walk(SITE):
        for name in names:
            if not name.endswith(".html") or name == "404.html":
                continue  # 404.html is the not-found page, not a sitemap page
            rel = os.path.relpath(os.path.join(dirpath, name), SITE).replace(os.sep, "/")
            if rel == "index.html":
                page_routes.add("/")
            elif rel.endswith("/index.html"):
                page_routes.add("/" + rel[: -len("/index.html")])
            else:
                page_routes.add("/" + rel[: -len(".html")])
    assert sitemap_routes, "sitemap.xml lists no routes"
    assert len(set(sitemap_routes)) == len(sitemap_routes), "sitemap.xml lists a route twice"
    missing = sorted(page_routes - set(sitemap_routes))
    extra = sorted(set(sitemap_routes) - page_routes)
    assert not missing and not extra, "sitemap and site pages differ: missing from sitemap %s, without a page %s" % (missing, extra)

    with open(os.path.join(SITE, "sw.js"), "r", encoding="utf-8") as fh:
        sw_precache = build_offline_bundle.extract_sw_precache(fh.read())
    assert len(sw_precache) >= 70, "expected expanded SW precache list, got %d" % len(sw_precache)
    for item in sw_precache:
        rel = item.split("?", 1)[0].lstrip("/")
        if rel == "":
            rel = "index.html"
        disk_path = os.path.join(SITE, rel)
        # Directory routes (e.g. /learn/investigate/entry-04) resolve to <dir>/index.html.
        assert os.path.isfile(disk_path) or os.path.isfile(os.path.join(disk_path, "index.html")), (            "SW precache entry does not exist in site/: %s" % item)

    with tempfile.TemporaryDirectory(prefix="fractals-offline-test-") as tmp:
        zip_path = os.path.join(tmp, "offline-bundle.zip")
        extract_dir = os.path.join(tmp, "unzipped")
        build_offline_bundle.build(zip_path)
        n_members = build_offline_bundle.check_zip(zip_path)
        assert n_members > 0
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(extract_dir)

        serve_py = os.path.join(extract_dir, "serve.py")
        assert os.path.isfile(serve_py), "serve.py missing from extracted offline bundle"
        port = find_free_port()
        base_url = "http://127.0.0.1:%d" % port
        proc = subprocess.Popen(
            [sys.executable, serve_py, str(port), "--bind", "127.0.0.1", "--dir", extract_dir],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            wait_for_server(base_url, proc)

            # 1. Verify every sitemap route returns 200 OK with HTML content
            for route in sitemap_routes:
                status, ctype, body = fetch(base_url + route)
                assert status == 200, "sitemap route %s returned %d" % (route, status)
                assert "text/html" in ctype.lower(), "sitemap route %s wrong content-type: %s" % (route, ctype)
                text = body.decode("utf-8", errors="replace")
                assert "<!DOCTYPE html>" in text or "<!doctype html>" in text.lower(), (
                    "sitemap route %s missing doctype" % route
                )

            # 2. Verify direct viewer links + module assets load cleanly
            direct_checks = [
                "/mandelbox-cathedral",
                "/quaternion-julia-4d",
                "/research",
                "/findings",
                "/learn/pqc",
                "/learn/investigate/entry-04",
                "/learn/investigate/entry-04/index.html",
                "/teach",
                "/labs",
                "/verify",
                "/benchmarks",
            ]
            for route in direct_checks:
                status, _, body = fetch(base_url + route)
                assert status == 200, "direct route %s returned %d" % (route, status)
                html = body.decode("utf-8", errors="replace")
                # Verify linked local script tags resolve with 200 OK
                for src in re.findall(r'<script[^>]+src="(/[^"]+)"', html):
                    s_code, _, s_body = fetch(base_url + src)
                    assert s_code == 200 and len(s_body) > 0, "asset %s on %s returned %d" % (src, route, s_code)

            # 3. Verify 100% of sw.js PRECACHE URLs return 200 OK from serve.py
            for item in sw_precache:
                status, _, body = fetch(base_url + item)
                assert status == 200 and len(body) > 0, "SW precache URL %s returned %d" % (item, status)

            # 3b. Directory route must be served with 200 OK and no redirect.
            class _NoRedirect(urllib.request.HTTPRedirectHandler):
                def redirect_request(self, *a, **k):
                    return None
            opener = urllib.request.build_opener(_NoRedirect)
            try:
                with opener.open(base_url + "/learn/investigate/entry-04", timeout=5) as resp:
                    gd_status = resp.status
                    gd_body = resp.read().decode("utf-8", errors="replace")
            except urllib.error.HTTPError as exc:
                gd_status, gd_body = exc.code, ""
            assert gd_status == 200, "GET /learn/investigate/entry-04 returned %d (expected 200 without redirect)" % gd_status
            assert "Entry 04 Guided Discovery" in gd_body, "GET /learn/investigate/entry-04 did not serve the pilot page"

            # 4. Verify non-existent route still returns 404
            status404, _, _ = fetch(base_url + "/definitely-does-not-exist-route")
            assert status404 == 404, "expected 404 for unknown route, got %d" % status404
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    print(
        "PASS: offline serve.py verified (%d/%d sitemap routes 200 OK, %d/%d SW precache URLs 200 OK)"
        % (len(sitemap_routes), len(sitemap_routes), len(sw_precache), len(sw_precache))
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
