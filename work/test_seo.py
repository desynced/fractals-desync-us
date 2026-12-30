#!/usr/bin/env python3
"""Lean technical SEO and ASCII checks for fractals.desync.us.

Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
from __future__ import annotations

import json
import os
import re
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = os.path.join(ROOT, "site")
ORIGIN = "https://fractals.desync.us"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
BINARY_EXT = {".png", ".webp", ".jpg", ".jpeg", ".gif", ".ico", ".zip", ".woff", ".woff2"}
TEXT_ROOTS = [
    os.path.join(ROOT, "site"),
    os.path.join(ROOT, "work"),
    os.path.join(ROOT, "notebooks"),
    os.path.join(ROOT, "cli"),
]
TEXT_FILES = [
    os.path.join(ROOT, "README.md"),
    os.path.join(ROOT, "CITATION.cff"),
    os.path.join(ROOT, "ADDING-FRACTALS.md"),
]


def fail(msg):
    print("FAIL " + msg)
    return 1


NESTED_HTML_PAGES = ["learn/pqc.html", "learn/investigate/entry-04/index.html", "learn/investigate/entry-08/index.html"]


def html_pages():
    # 404.html is the not-found page served with HTTP 404, not a sitemap page.
    names = sorted(n for n in os.listdir(SITE) if n.endswith(".html") and n != "404.html")
    return [os.path.join(SITE, n) for n in names] + [os.path.join(SITE, n) for n in NESTED_HTML_PAGES]


def attr(html, pattern):
    m = re.search(pattern, html)
    return m.group(1) if m else None


def is_absolute(url):
    return url.startswith(ORIGIN + "/") or url == ORIGIN + "/"


def local_from_abs(url):
    if url == ORIGIN + "/":
        return os.path.join(SITE, "index.html")
    if not url.startswith(ORIGIN + "/"):
        return None
    rel = url[len(ORIGIN) + 1 :]
    direct = os.path.join(SITE, rel)
    html = os.path.join(SITE, rel + ".html")
    if os.path.isfile(direct):
        return direct
    if os.path.isfile(html):
        return html
    index = os.path.join(SITE, rel, "index.html")
    if os.path.isfile(index):
        return index
    return None


def check_ascii():
    bad = []
    paths = list(TEXT_FILES)
    for root in TEXT_ROOTS:
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in (".git", "__pycache__")]
            for name in filenames:
                paths.append(os.path.join(dirpath, name))
    for path in paths:
        ext = os.path.splitext(path)[1].lower()
        if ext in BINARY_EXT:
            continue
        data = open(path, "rb").read()
        for i, b in enumerate(data):
            if b > 127:
                bad.append("%s byte %d 0x%02x" % (os.path.relpath(path, ROOT), i, b))
                break
    return bad


def walk_urls(node, found):
    if isinstance(node, dict):
        for k, v in node.items():
            if k in ("url", "@id", "image") and isinstance(v, str):
                found.append(v)
            else:
                walk_urls(v, found)
    elif isinstance(node, list):
        for item in node:
            walk_urls(item, found)


def main():
    errors = 0
    robots = os.path.join(SITE, "robots.txt")
    sitemap = os.path.join(SITE, "sitemap.xml")
    if not os.path.isfile(robots):
        errors += fail("site/robots.txt is missing")
        robots_txt = ""
    else:
        robots_txt = open(robots, encoding="ascii").read()
        if "User-agent: *" not in robots_txt or "Allow: /" not in robots_txt:
            errors += fail("robots.txt must allow all crawlers")
        if "Sitemap: https://fractals.desync.us/sitemap.xml" not in robots_txt:
            errors += fail("robots.txt must reference https://fractals.desync.us/sitemap.xml")
        else:
            print("PASS robots.txt references sitemap")

    if not os.path.isfile(sitemap):
        errors += fail("site/sitemap.xml is missing")
        locs = []
    else:
        try:
            tree = ET.parse(sitemap)
            root = tree.getroot()
            locs = [el.text.strip() for el in root.findall("sm:url/sm:loc", NS)]
            lastmods = [el.text.strip() for el in root.findall("sm:url/sm:lastmod", NS)]
            print("PASS sitemap.xml parses as XML with %d loc entries" % len(locs))
        except ET.ParseError as exc:
            errors += fail("sitemap.xml is not valid XML: %s" % exc)
            locs = []
            lastmods = []
        if lastmods and any(not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) for v in lastmods):
            errors += fail("sitemap lastmod values must be valid YYYY-MM-DD dates")
        if any("/methods" in loc for loc in locs):
            errors += fail("sitemap must not include /methods redirects")

    pages = html_pages()
    if len(pages) != 28:
        errors += fail("expected 28 HTML pages, found %d" % len(pages))

    canonicals = []
    rel_hits = 0
    from make_meta import read_registry
    titles = {e["slug"]: e["title"] for e in read_registry()}
    subjects = {}
    jsonld_ok = 0
    for path in pages:
        html = open(path, encoding="ascii").read()
        name = os.path.basename(path)
        title = attr(html, r"<title>(.*?)</title>")
        desc = attr(html, r'<meta name="description" content="(.*?)">')
        canonical = attr(html, r'<link rel="canonical" href="(.*?)">')
        og_url = attr(html, r'<meta property="og:url" content="(.*?)">')
        og_image = attr(html, r'<meta property="og:image" content="(.*?)">')
        tw_image = attr(html, r'<meta name="twitter:image" content="(.*?)">')
        og_title = attr(html, r'<meta property="og:title" content="(.*?)">')
        og_desc = attr(html, r'<meta property="og:description" content="(.*?)">')
        tw_title = attr(html, r'<meta name="twitter:title" content="(.*?)">')
        tw_desc = attr(html, r'<meta name="twitter:description" content="(.*?)">')

        if not canonical:
            errors += fail("%s missing canonical" % name)
        else:
            canonicals.append(canonical)
            if not is_absolute(canonical):
                rel_hits += 1
                errors += fail("%s canonical is not absolute: %s" % (name, canonical))
            target = local_from_abs(canonical)
            if not target:
                errors += fail("%s canonical target missing: %s" % (name, canonical))

        for label, value in (
            ("og:url", og_url),
            ("og:image", og_image),
            ("twitter:image", tw_image),
        ):
            if not value:
                errors += fail("%s missing %s" % (name, label))
                continue
            if not is_absolute(value):
                rel_hits += 1
                errors += fail("%s %s is relative: %s" % (name, label, value))
            if label.endswith("image"):
                img = local_from_abs(value)
                if not img or not os.path.isfile(img):
                    errors += fail("%s %s file missing: %s" % (name, label, value))

        if og_url and canonical and og_url != canonical:
            errors += fail("%s og:url does not match canonical" % name)
        if title and (og_title != title or tw_title != title):
            errors += fail("%s og/twitter title mismatch" % name)
        if desc and (og_desc != desc or tw_desc != desc):
            errors += fail("%s og/twitter description mismatch" % name)
        if title and not (50 <= len(title) <= 65):
            errors += fail("%s title length %d not in 50-65" % (name, len(title)))
        if desc and not (135 <= len(desc) <= 160):
            errors += fail("%s description length %d not in 135-160" % (name, len(desc)))

        blocks = re.findall(
            r'<script type="application/ld\+json">\s*(.*?)\s*</script>',
            html,
            flags=re.S,
        )
        if not blocks:
            errors += fail("%s missing JSON-LD" % name)
        for block in blocks:
            try:
                payload = json.loads(block)
            except json.JSONDecodeError as exc:
                errors += fail("%s JSON-LD is invalid: %s" % (name, exc))
                continue
            jsonld_ok += 1
            slug = name.removesuffix(".html")
            if slug in titles and payload.get("@type") == "LearningResource":
                if payload.get("name") != titles[slug]:
                    errors += fail(name + " JSON-LD name differs from registry")
                subject = str(payload.get("teaches") or "").strip()
                if not subject or subject in subjects:
                    errors += fail(name + " missing or repeated learning objective")
                subjects[subject] = slug
            urls = []
            walk_urls(payload, urls)
            for url in urls:
                if url.startswith("http") and not (
                    url.startswith("https://fractals.desync.us")
                    or url.startswith("https://schema.org")
                    or url.startswith("https://opensource.org/")
                    or url.startswith("https://creativecommons.org/")
                ):
                    errors += fail("%s JSON-LD unexpected URL %s" % (name, url))
                if url.startswith("/") or url.startswith("./"):
                    errors += fail("%s JSON-LD relative URL %s" % (name, url))
            if canonical and payload.get("url") and payload.get("url") != canonical:
                errors += fail("%s JSON-LD url does not match canonical" % name)

    if rel_hits == 0:
        print("PASS 0 relative og:image, twitter:image, og:url, or canonical URLs")
    if set(subjects.values()) != set(titles):
        errors += fail("Missing viewer LearningResource or duplicate objective")
    print("PASS parsed %d JSON-LD blocks" % jsonld_ok)

    pqc_page = os.path.join(SITE, "learn", "pqc.html")
    if not os.path.isfile(pqc_page):
        errors += fail("site/learn/pqc.html (/learn/pqc) is missing")
    else:
        pqc_html = open(pqc_page, encoding="ascii").read()
        if '<link rel="canonical" href="https://fractals.desync.us/learn/pqc">' not in pqc_html:
            errors += fail("learn/pqc.html canonical must be https://fractals.desync.us/learn/pqc")
        pqc_types = []
        for block in re.findall(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', pqc_html, flags=re.S):
            try:
                payload = json.loads(block)
            except json.JSONDecodeError:
                continue
            nodes = payload.get("@graph", [payload]) if isinstance(payload, dict) else payload
            for node in nodes:
                if isinstance(node, dict) and "@type" in node:
                    pqc_types.append(node["@type"])
        for needed_type in ("Course", "BreadcrumbList"):
            if needed_type not in pqc_types:
                errors += fail("learn/pqc.html JSON-LD missing %s" % needed_type)
        for asset in re.findall(r'(?:href|src)="([^"]+)"', pqc_html):
            if not (asset.startswith("/") or asset.startswith("https://") or asset.startswith("#")):
                errors += fail("learn/pqc.html uses non-root-absolute asset path %s" % asset)
        if ORIGIN + "/learn/pqc" not in locs:
            errors += fail("sitemap.xml missing https://fractals.desync.us/learn/pqc")
        else:
            print("PASS /learn/pqc page: canonical, Course + BreadcrumbList JSON-LD, root-absolute assets, sitemap coverage")

    gd_page = os.path.join(SITE, "learn", "investigate", "entry-04", "index.html")
    if not os.path.isfile(gd_page):
        errors += fail("site/learn/investigate/entry-04/index.html (/learn/investigate/entry-04) is missing")
    else:
        gd_html = open(gd_page, encoding="ascii").read()
        if '<link rel="canonical" href="https://fractals.desync.us/learn/investigate/entry-04/">' not in gd_html:
            errors += fail("entry-04 index.html canonical must be https://fractals.desync.us/learn/investigate/entry-04/")
        gd_types = []
        gd_blocks = re.findall(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', gd_html, flags=re.S)
        if not gd_blocks:
            errors += fail("entry-04 index.html must carry an inline JSON-LD data block")
        for block_text in gd_blocks:
            try:
                payload = json.loads(block_text)
            except json.JSONDecodeError:
                continue
            nodes = payload.get("@graph", [payload]) if isinstance(payload, dict) else payload
            for node in nodes:
                if isinstance(node, dict) and "@type" in node:
                    gd_types.append(node["@type"])
        for needed_type in ("LearningResource", "BreadcrumbList"):
            if needed_type not in gd_types:
                errors += fail("entry-04 index.html JSON-LD missing %s" % needed_type)
        for asset in re.findall(r'(?:href|src)="([^"]+)"', gd_html):
            if not (asset.startswith("/") or asset.startswith("https://") or asset.startswith("#")):
                errors += fail("entry-04 index.html uses non-root-absolute asset path %s" % asset)
        if os.path.exists(os.path.join(SITE, "learn", "investigate", "entry-04", "entry-04.jsonld")):
            errors += fail("entry-04 JSON-LD must not be duplicated in an external .jsonld file")
        if ORIGIN + "/learn/investigate/entry-04/" not in locs:
            errors += fail("sitemap.xml missing https://fractals.desync.us/learn/investigate/entry-04/")
        else:
            print("PASS /learn/investigate/entry-04 page: canonical, inline LearningResource + BreadcrumbList JSON-LD, root-absolute assets, sitemap coverage")

    if locs:
        if sorted(locs) != sorted(canonicals):
            errors += fail("sitemap loc set does not match HTML canonicals")
            missing = sorted(set(canonicals) - set(locs))
            extra = sorted(set(locs) - set(canonicals))
            if missing:
                print("  missing from sitemap: " + ", ".join(missing))
            if extra:
                print("  extra in sitemap: " + ", ".join(extra))
        else:
            print("PASS sitemap loc set matches all %d canonical URLs" % len(canonicals))

    ascii_bad = check_ascii()
    if ascii_bad:
        errors += fail("non-ASCII bytes in text files")
        for item in ascii_bad:
            print("  " + item)
    else:
        print("PASS 0 non-ASCII bytes in site/, work/, notebooks/, README.md, CITATION.cff, ADDING-FRACTALS.md text files")

    redirects = open(os.path.join(SITE, "_redirects"), encoding="ascii").read().splitlines()
    splat = None
    spa_rewrites = []
    self_redirects = []
    for i, line in enumerate(redirects):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("/*"):
            splat = i
        parts_rw = stripped.split()
        if len(parts_rw) >= 3 and parts_rw[2] == "200":
            spa_rewrites.append(stripped)
        parts = stripped.split()
        if len(parts) >= 2 and parts[0] == parts[1] and parts[0] in ("/robots.txt", "/sitemap.xml"):
            self_redirects.append(stripped)
    if not os.path.isfile(os.path.join(SITE, "robots.txt")) or not os.path.isfile(os.path.join(SITE, "sitemap.xml")):
        errors += fail("site/robots.txt and site/sitemap.xml must exist as static files")
    elif self_redirects:
        errors += fail("_redirects must not contain self-referencing robots.txt or sitemap.xml rules")
    elif spa_rewrites:
        errors += fail("_redirects must not rewrite unmatched paths to a page with status 200: " + "; ".join(spa_rewrites))
    elif not os.path.isfile(os.path.join(SITE, "404.html")):
        errors += fail("site/404.html must exist so missing files and unknown paths return HTTP 404")
    else:
        print("PASS static robots.txt and sitemap.xml are present without self-redirect rules")
        print("PASS _redirects has no 200 rewrite fallback and site/404.html exists")

    if errors:
        print("FAIL %d SEO checks" % errors)
        return 1
    print("PASS SEO audit")
    return 0


if __name__ == "__main__":
    sys.exit(main())
