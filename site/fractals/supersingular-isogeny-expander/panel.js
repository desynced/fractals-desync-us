/* Control panel markup for Supersingular Isogeny Expander (09).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>09 / Supersingular Isogeny Expander</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Graph</h2>
      <div class="lbl">Prime p</div>
      <div class="seg2" id="primeSeg" role="group" aria-label="Prime preset">
        <button type="button" data-prime="0" aria-pressed="false">p = 419</button>
        <button type="button" data-prime="1" aria-pressed="true">p = 1019</button>
        <button type="button" data-prime="2" aria-pressed="false">p = 1787</button>
        <button type="button" data-prime="3" aria-pressed="false">p = 2531</button>
      </div>
      <div class="lbl">Camera</div>
      <div class="seg2" id="camSeg" role="group" aria-label="Camera preset">
        <button type="button" data-cam="0" aria-pressed="true">Constellation</button>
        <button type="button" data-cam="1" aria-pressed="false">F_p Spine Axis</button>
        <button type="button" data-cam="2" aria-pressed="false">Polar Expander</button>
        <button type="button" data-cam="3" aria-pressed="false">Close Orbit</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Random Walk</h2>
      <div class="slider-row">
        <label for="stepRate">Step Rate</label><span class="val" data-val="stepRate"></span>
        <input type="range" id="stepRate" data-range="stepRate" min="0.10" max="4.00" step="0.05">
      </div>
      <div class="slider-row">
        <label for="lazy">Lazy Walk</label><span class="val" data-val="lazy"></span>
        <input type="range" id="lazy" data-range="lazy" min="0.00" max="0.85" step="0.01">
      </div>
      <div class="slider-row">
        <label for="curve">Arc Curvature</label><span class="val" data-val="curve"></span>
        <input type="range" id="curve" data-range="curve" min="0.00" max="1.00" step="0.01">
      </div>
      <div class="slider-row">
        <label for="glow">Glow / Pulse</label><span class="val" data-val="glow"></span>
        <input type="range" id="glow" data-range="glow" min="0.00" max="2.00" step="0.01">
      </div>
      <div class="row"><label for="spineToggle">F_p-Rational Spine</label><label class="switch"><input type="checkbox" id="spineToggle"><span class="track"></span></label></div>
      <div class="row"><label for="autoToggle">Auto-Impulse Loop</label><label class="switch"><input type="checkbox" id="autoToggle"><span class="track"></span></label></div>
      <div class="actions">
        <button class="btn primary" id="impulseBtn" type="button">Drop Impulse</button>
        <button class="btn" id="stepBtn" type="button">Step +1</button>
        <button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button>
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
      <h2>Export &amp; Share</h2>
      <div class="actions">
        <button class="btn primary" id="saveBtn" type="button">Save PNG</button>
        <button class="btn" id="linkBtn" type="button">[ copy link ]</button>
        <button class="btn wide" id="resetAllBtn" type="button">Reset All</button>
      </div>
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>I</kbd> impulse / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / <kbd>I</kbd> drop impulse /
        click a node to drop a Dirac impulse / drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
