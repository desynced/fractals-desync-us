/* Control panel markup for Apollonian Crystal Tunnel (05). MIT, Copyright (c) 2026 Joseph Ball. */
export const PANEL_HTML = `
<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand">
      <strong>Controls</strong>
      <span>05 / Apollonian Crystal Tunnel</span>
    </div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" aria-controls="panelBody" type="button" title="Collapse or expand controls" aria-expanded="true" aria-label="Collapse controls"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">
    <section class="group">
      <h2>Flight &amp; Framing</h2>
      <div class="lbl">Flight Mode</div>
      <div class="seg2" id="modeSeg" role="group" aria-label="Flight mode">
        <button type="button" data-mode="0">Autopilot</button>
        <button type="button" data-mode="1">Free Look</button>
      </div>
      <div class="lbl" style="margin-top:6px">Framing Presets</div>
      <div class="seg" id="viewSeg" role="group" aria-label="Framing presets">
        <button type="button" data-view="0">Infinite Nave</button>
        <button type="button" data-view="1">Prism Vault</button>
        <button type="button" data-view="2">Deep Singularity</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0.55" max="2.4" step="0.02">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Geometry &amp; Optics</h2>
      <div class="slider-row">
        <label for="invScale">Inversion Scale</label><span class="val" data-val="invScale"></span>
        <input type="range" id="invScale" data-range="invScale" min="1.05" max="1.55" step="0.005">
      </div>
      <div class="slider-row">
        <label for="twist">Tunnel Twist</label><span class="val" data-val="twist"></span>
        <input type="range" id="twist" data-range="twist" min="0" max="1.2" step="0.01">
      </div>
      <div class="slider-row">
        <label for="dispersion">Dispersion</label><span class="val" data-val="dispersion"></span>
        <input type="range" id="dispersion" data-range="dispersion" min="0" max="2.0" step="0.02">
      </div>
      <div class="slider-row">
        <label for="bloom">Bloom</label><span class="val" data-val="bloom"></span>
        <input type="range" id="bloom" data-range="bloom" min="0" max="2.0" step="0.02">
      </div>
      <div class="slider-row">
        <label for="aperture">Aperture</label><span class="val" data-val="aperture"></span>
        <input type="range" id="aperture" data-range="aperture" min="0" max="1.5" step="0.01">
      </div>
      <div class="slider-row">
        <label for="focusDist">Focus Distance</label><span class="val" data-val="focusDist"></span>
        <input type="range" id="focusDist" data-range="focusDist" min="0.6" max="6.0" step="0.01">
      </div>
    </section>

    <section class="group">
      <h2>Motion &amp; Refinement</h2>
      <div class="actions"><button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button></div>
      <div class="refine-row" id="refineStatus" aria-live="polite">
        <span>Optics</span><span id="refineLabel">Live Flight</span>
      </div>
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
        drag to look / scroll / pinch to zoom
      </p>
    </section>
  </div>
</aside>`;
