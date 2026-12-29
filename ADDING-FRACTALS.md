# Adding a fractal to fractals.desync.us

The directory is a static site in `site/`. Adding a fractal takes three required
steps, then a fourth Open Graph / per-route HTML step.

## 1. Create the fractal folder

```
site/fractals/<slug>/
  index.js      viewer module (required interface below)
  thumb.webp    preview image, 16:10 (1440x900 recommended), from the real render
  thumb.png     PNG fallback of the same preview
  ...           any shaders / panel markup / CSS the fractal needs
```

`<slug>` is lowercase, hyphenated, and becomes the URL: `fractals.desync.us/<slug>`.

## 2. Implement the viewer module interface (`index.js`)

```js
export const defaults = { /* default parameter values */ };
export const presets  = { /* named presets, optional */ };
export const controls = [ /* names of the controls, for documentation */ ];

// Called by the router when the fractal opens. `host` is the full-screen stage element.
// Build your DOM inside host, start rendering, and return an instance.
export function mount(host, opts) {
  // opts.onBack() -- call it from your own "back" button if you add one.
  return {
    canvas,            // optional: the WebGL canvas (used for the reverse transition snapshot)
    unmount() {        // required: stop animation loops, remove listeners, free the GL context, remove DOM
    },
  };
}
export function unmount(instance) { instance && instance.unmount(); }
```

The router draws its own `<- index` / breadcrumb bar only if the module doesn't; the
Twin-Spiral module includes its own `.viewer-bar` with `.back-btn`. Simplest path: copy
`site/fractals/twin-spiral-kleinian-column/` and replace the shader, panel and metadata.
Scope every DOM lookup to `host` and register listeners with an AbortController so
`unmount()` leaves nothing running (keeps the index at 60fps).

If the fractal has its own stylesheet, add a `<link>` for it in `site/index.html`
(or import styles from the module).

## 3. Register it

Append an entry to `site/fractals/registry.js`:

```js
{
  id: "my-fractal",
  index: "15",                 // next number in order
  track: "geometry",           // "geometry" or "pqzk"
  slug: "my-fractal",
  title: "My Fractal",
  subtitle: "Short one-line description",
  year: 2026,
  author: "Joseph Ball",
  family: "Mandelbulb / ...",
  tags: ["webgl2", "interactive"],
  summary: "A sentence or two shown on the card.",
  thumbnail: "/fractals/my-fractal/thumb.webp",
  thumbnailFallback: "/fractals/my-fractal/thumb.png",
  load: () => import("./my-fractal/index.js"),
},
```

The index count (`15 indexed`), keyboard navigation, transitions and the
`/<slug>` route (Cloudflare Pages SPA fallback via `site/_redirects`) all update
automatically. Only list real fractals -- no placeholder cards.

## Deploy

```
npx wrangler pages deploy site --project-name fractals-desync-us --branch main
```
(uses `CF_DEPLOY_TOKEN`; never `wrangler login`).

## 4. Link preview (Open Graph card) and per-route HTML

Social crawlers (iMessage, Slack, X, Discord) do not run JavaScript, so each fractal
needs its own static HTML with its own preview tags. This is the fourth step after
the three required implementation steps above.

1. Make a 1200x630 preview card `site/og/<slug>.png` in the desync.us terminal style
   (`work/make_og.py` builds them from the real 1440x900 render thumbnail).
2. Create `site/<slug>.html`: copy `site/index.html` and replace the title, description,
   canonical URL, `og:*` and `twitter:*` tags with the fractal's own, pointing
   `og:image` / `twitter:image` at `https://fractals.desync.us/og/<slug>.png`.
   (`work/make_meta.py` regenerates `index.html` and `<slug>.html` for every entry in
   `site/fractals/registry.js` from one shared shell, using the current `ASSET_V`.
   Add the new entry's metadata to `ENTRIES` there first; `--check` reports drift.)
   Cloudflare Pages serves `/<slug>` from `<slug>.html` with HTTP 200, and the SPA
   router inside opens the fractal from the path.
3. When adding a fractal, also refresh `site/og/index.png` so the directory preview
   shows every entry, and bump the `?v=` asset query strings.
4. After deploying, check: `curl -s https://fractals.desync.us/<slug> | grep og:image`.
