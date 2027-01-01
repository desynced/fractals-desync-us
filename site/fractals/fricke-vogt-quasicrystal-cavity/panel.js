/* Control panel markup for Fricke-Vogt / KKT Quasicrystal Cavity (10).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>10 / Fricke-Vogt Quasicrystal Cavity</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>View</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="Cavity preset">
        <button type="button" data-view="0" aria-pressed="true">Cayley Pinch (V = 0)</button>
        <button type="button" data-view="1" aria-pressed="false">Quasicrystal Cavity (V = 0.45)</button>
        <button type="button" data-view="2" aria-pressed="false">Closed Pillow (C = -0.22)</button>
        <button type="button" data-view="3" aria-pressed="false">Deep Throat Zoom</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Invariant Geometry</h2>
      <div class="slider-row">
        <label for="invC">Invariant C (V^2 for C &gt;= 0)</label><span class="val" data-val="invC"></span>
        <input type="range" id="invC" data-range="invC" min="-0.40" max="1.40" step="0.0025">
      </div>
      <p class="hint">The sensitivity score switches formulas at |C| = 0.04. A jump in the score there comes from the scoring rule.</p>
      <div class="slider-row">
        <label for="depth">Trace Depth</label><span class="val" data-val="depth"></span>
        <input type="range" id="depth" data-range="depth" min="4" max="24" step="1">
      </div>
      <div class="slider-row">
        <label for="clipR">Clip Radius</label><span class="val" data-val="clipR"></span>
        <input type="range" id="clipR" data-range="clipR" min="1.35" max="3.60" step="0.01">
      </div>
      <div class="slider-row">
        <label for="phase">Map Phase</label><span class="val" data-val="phase"></span>
        <input type="range" id="phase" data-range="phase" min="0" max="1" step="0.005">
      </div>
      <div class="slider-row">
        <label for="glass">Iridescence / Glass</label><span class="val" data-val="glass"></span>
        <input type="range" id="glass" data-range="glass" min="0" max="2.0" step="0.01">
      </div>
      <div class="row"><label for="singulToggle">Cayley Cones</label><label class="switch"><input type="checkbox" id="singulToggle"><span class="track"></span></label></div>
    </section>

    <section class="group">
      <h2>Motion</h2>
      <div class="actions"><button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button></div>
      <div class="slider-row">
        <label for="speed">Orbit Speed</label><span class="val" data-val="speed"></span>
        <input type="range" id="speed" data-range="speed" min="0" max="2.5" step="0.05">
      </div>
      <div class="row"><label for="breathToggle">V Breath</label><label class="switch"><input type="checkbox" id="breathToggle"><span class="track"></span></label></div>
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
      <h2>Export &amp; Share</h2>
      <div class="actions">
        <button class="btn primary" id="saveBtn" type="button">Save PNG</button>
        <button class="btn" id="linkBtn" type="button">[ copy link ]</button>
        <button class="btn wide" id="resetAllBtn" type="button">Reset All</button>
      </div>
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
