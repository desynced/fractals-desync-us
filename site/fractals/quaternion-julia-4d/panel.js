// Control panel markup for 4D Quaternion Julia Sculpture.
// MIT, Copyright (c) 2026 Joseph Ball.
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>04 / 4D Quaternion Julia Sculpture</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>View</h2>
      <div class="seg" id="viewSeg" role="group" aria-label="Framing preset">
        <button type="button" data-view="0">Hero Sculpture</button>
        <button type="button" data-view="1">Crystal Core</button>
        <button type="button" data-view="2">Side Crest</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Shape the 4D Sculpture</h2>
      <div class="slider-row">
        <label for="phase">4D Seed Phase</label><span class="val" data-val="phase"></span>
        <input type="range" id="phase" data-range="phase" min="0" max="6.283" step="0.01">
      </div>
      <div class="slider-row">
        <label for="wslice">Base W-Slice</label><span class="val" data-val="wslice"></span>
        <input type="range" id="wslice" data-range="wslice" min="-0.55" max="0.55" step="0.005">
      </div>
      <div class="slider-row">
        <label for="twist">Spatial Twist</label><span class="val" data-val="twist"></span>
        <input type="range" id="twist" data-range="twist" min="0" max="2.2" step="0.01">
      </div>
      <div class="slider-row">
        <label for="glass">Glass / Glow</label><span class="val" data-val="glass"></span>
        <input type="range" id="glass" data-range="glass" min="0" max="2.0" step="0.01">
      </div>
      <div class="slider-row">
        <label for="rotXW">Hyperplane XW</label><span class="val" data-val="rotXW"></span>
        <input type="range" id="rotXW" data-range="rotXW" min="-1.57" max="1.57" step="0.01">
      </div>
      <div class="slider-row">
        <label for="rotYW">Hyperplane YW</label><span class="val" data-val="rotYW"></span>
        <input type="range" id="rotYW" data-range="rotYW" min="-1.57" max="1.57" step="0.01">
      </div>
      <div class="slider-row">
        <label for="rotZW">Hyperplane ZW</label><span class="val" data-val="rotZW"></span>
        <input type="range" id="rotZW" data-range="rotZW" min="-1.57" max="1.57" step="0.01">
      </div>
      <div class="slider-row">
        <label for="absorb">Beer-Lambert Absorb</label><span class="val" data-val="absorb"></span>
        <input type="range" id="absorb" data-range="absorb" min="0" max="2.0" step="0.01">
      </div>
    </section>

    <section class="group">
      <h2>Motion</h2>
      <div class="actions"><button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button></div>
      <div class="slider-row">
        <label for="speed">Speed</label><span class="val" data-val="speed"></span>
        <input type="range" id="speed" data-range="speed" min="0" max="2.5" step="0.05">
      </div>
    </section>

    <section class="group">
      <h2>Palette &amp; Quality</h2>
      <div class="pal-presets" id="palPresets" role="group" aria-label="Palette presets"></div>
      <div class="lbl" style="margin-top:6px">Quality</div>
      <div class="seg" id="qualSeg" role="group" aria-label="Render quality">
        <button type="button" data-qual="0">Auto</button>
        <button type="button" data-qual="1">1x Fast</button>
        <button type="button" data-qual="2">High</button>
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
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / <kbd>Esc</kbd> index /
        drag to orbit / scroll / pinch to zoom
      </p>
    </section>
  </div>
</aside>`;
