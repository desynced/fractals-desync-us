// Control panel markup for Henon-Atanh Bifolium Totem.
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>02 / Henon-Atanh Bifolium Totem</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>View</h2>
      <div class="seg2" id="viewSeg" role="group" aria-label="Framing preset">
        <button type="button" data-view="0">Full Totem</button>
        <button type="button" data-view="1">Heart Core</button>
        <button type="button" data-view="2">Left Rosette</button>
        <button type="button" data-view="3">Lyapunov Warp</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Shape the Fractal</h2>
      <div class="slider-row">
        <label for="morph">Morph / Seed</label><span class="val" data-val="morph"></span>
        <input type="range" id="morph" data-range="morph" min="0" max="6.283" step="0.01">
      </div>
      <div class="slider-row">
        <label for="warp">Henon Warp</label><span class="val" data-val="warp"></span>
        <input type="range" id="warp" data-range="warp" min="0" max="1.4" step="0.005">
      </div>
      <div class="slider-row">
        <label for="gain">Atanh Gain</label><span class="val" data-val="gain"></span>
        <input type="range" id="gain" data-range="gain" min="0.4" max="1.8" step="0.005">
      </div>
      <div class="slider-row">
        <label for="trap">Bifolium Trap</label><span class="val" data-val="trap"></span>
        <input type="range" id="trap" data-range="trap" min="0" max="2" step="0.01">
      </div>
      <div class="lbl" style="margin-top:6px">Exterior Mode</div>
      <div class="seg2" id="vizSeg" role="group" aria-label="Exterior visualization">
        <button type="button" data-viz="0">Bifolium Trap</button>
        <button type="button" data-viz="1">Lyapunov Stretch</button>
      </div>
      <div class="row"><label for="cuts">Atanh cut x guides</label><label class="switch"><input type="checkbox" id="cuts" checked><span class="track"></span></label></div>
      <div class="lbl" style="margin-top:6px">Symmetry</div>
      <div class="seg" id="symSeg" role="group" aria-label="Symmetry">
        <button type="button" data-sym="0">None</button>
        <button type="button" data-sym="1">Mirror</button>
        <button type="button" data-sym="2">Quad</button>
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
      <h2>Palette</h2>
      <div class="pal-presets" id="palPresets" role="group" aria-label="Palette presets"></div>
      <div class="slider-row">
        <label for="palShift">Palette Shift</label><span class="val" data-val="palShift"></span>
        <input type="range" id="palShift" data-range="palShift" min="0" max="1" step="0.005">
      </div>
      <div class="lbl" style="margin-top:6px">Supersampling</div>
      <div class="seg" id="ssSeg" role="group" aria-label="Supersampling">
        <button type="button" data-ss="0">Auto</button>
        <button type="button" data-ss="1">1x Fast</button>
        <button type="button" data-ss="4">2x2 Crisp</button>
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
        drag to pan / scroll / pinch to zoom
      </p>
    </section>
  </div>
</aside>`;
