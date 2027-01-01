/* Control panel markup for Genus-2 Richelot / Humbert Slice (13).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>13 / Genus-2 Richelot Humbert</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Humbert Slice</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Humbert Wall Overview</button>
        <button type="button" data-view="1" aria-pressed="false">Splitting Bridge Dive</button>
        <button type="button" data-view="2" aria-pressed="false">SIKE Break Impulse</button>
        <button type="button" data-view="3" aria-pressed="false">Prime p = 11 (Compact)</button>
        <button type="button" data-view="4" aria-pressed="false">Top Igusa Slice</button>
      </div>
      <div class="lbl">Prime p</div>
      <div class="seg2" id="primeSeg" role="group" aria-label="Prime preset">
        <button type="button" data-prime="0" aria-pressed="false">p = 11</button>
        <button type="button" data-prime="1" aria-pressed="true">p = 19</button>
        <button type="button" data-prime="2" aria-pressed="false">p = 23</button>
        <button type="button" data-prime="3" aria-pressed="false">p = 31</button>
      </div>
      <div class="slider-row">
        <label for="opacity">Humbert Membrane Opacity</label><span class="val" data-val="opacity"></span>
        <input type="range" id="opacity" data-range="opacity" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="lazy">Lazy Walk Factor</label><span class="val" data-val="lazy"></span>
        <input type="range" id="lazy" data-range="lazy" min="0.00" max="0.85" step="0.01">
      </div>
      <div class="slider-row">
        <label for="stepRate">Walk Speed</label><span class="val" data-val="stepRate"></span>
        <input type="range" id="stepRate" data-range="stepRate" min="0.10" max="4.00" step="0.05">
      </div>
      <div class="slider-row">
        <label for="glow">Chord Glow</label><span class="val" data-val="glow"></span>
        <input type="range" id="glow" data-range="glow" min="0.00" max="2.00" step="0.01">
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="row"><label for="wallToggle">Show Humbert Wall</label><label class="switch"><input type="checkbox" id="wallToggle"><span class="track"></span></label></div>
      <div class="row"><label for="splitToggle">Highlight Splitting Edges</label><label class="switch"><input type="checkbox" id="splitToggle"><span class="track"></span></label></div>
      <div class="actions">
        <button class="btn primary" id="jacBtn" type="button">Inject at Jacobian</button>
        <button class="btn" id="splitBtn" type="button">Inject at H_1 Split</button>
        <button class="btn" id="stepBtn" type="button">Step</button>
        <button class="btn" id="playBtn" type="button" aria-pressed="true">|| Pause</button>
        <button class="btn wide" id="resetViewBtn" type="button">Reset View</button>
      </div>
    </section>

    <section class="group">
      <h2>Palette &amp; Quality</h2>
      <div class="pal-presets" id="palPresets" role="group" aria-label="Palette presets"></div>
      <div class="lbl" style="margin-top:6px">Quality</div>
      <div class="seg" id="qualSeg" role="group" aria-label="Render quality">
        <button type="button" data-qual="0" aria-pressed="true">Auto</button>
        <button type="button" data-qual="1" aria-pressed="false">Fast</button>
        <button type="button" data-qual="2" aria-pressed="false">High</button>
      </div>
    </section>

    <section class="group">
      <h2>Math Notes</h2>
      <p class="math-note">The translucent Humbert membrane is a schematic 3D embedding of the Humbert locus H_1. Elliptic-product vertices sit on that visual slice. The surface is not a literal Euclidean realization of the underlying moduli space of genus-2 curves. The drawn graph is the display graph: a superspecial Richelot (2,2)-isogeny graph whose edges are added from Jacobian vertices, with splitting edges leading to elliptic products. Edges that start at a product vertex are not enumerated, so the display graph is not the full Richelot correspondence.</p>
    </section>

    <section class="group">
      <h2>Export &amp; Share</h2>
      <div class="actions">
        <button class="btn primary" id="saveBtn" type="button">Save PNG</button>
        <button class="btn" id="linkBtn" type="button">[ copy link ]</button>
        <button class="btn wide" id="resetAllBtn" type="button">Reset All</button>
      </div>
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>I</kbd> impulse / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / click a vertex to drop a Dirac impulse /
        drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
