/* Control panel markup for LWE Lattice Horizon (07). MIT, Copyright (c) 2026 Joseph Ball. */
export const PANEL_HTML = `
<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand">
      <strong>Controls</strong>
      <span>07 / LWE Lattice Horizon</span>
    </div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" aria-controls="panelBody" type="button" title="Collapse or expand controls" aria-expanded="true" aria-label="Collapse controls"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">
    <section class="group">
      <h2>Lattice &amp; View</h2>
      <div class="lbl">View Mode</div>
      <div class="seg2" id="viewModeSeg" role="group" aria-label="View mode">
        <button type="button" data-vmode="0">Lattice Space</button>
        <button type="button" data-vmode="1">Dual / Fourier</button>
      </div>
      <div class="slider-row">
        <label for="dualMix">Primal / Dual</label><span class="val" data-val="dualMix"></span>
        <input type="range" id="dualMix" data-range="dualMix" min="0" max="1" step="0.01">
      </div>
      <div class="lbl" style="margin-top:6px">Presets</div>
      <div class="seg2" id="presetSeg" role="group" aria-label="Scene presets">
        <button type="button" data-preset="0">Quantum Horizon</button>
        <button type="button" data-preset="1">Clean Rhythm (sigma=0)</button>
        <button type="button" data-preset="2">Bad Basis SVP</button>
        <button type="button" data-preset="3">Fourier Breakdown</button>
      </div>
      <div class="lbl" style="margin-top:6px">Flight Mode</div>
      <div class="seg2" id="modeSeg" role="group" aria-label="Flight mode">
        <button type="button" data-mode="0">Autopilot</button>
        <button type="button" data-mode="1">Free Look</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0.55" max="2.4" step="0.02">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Post-Quantum Math &amp; Optics</h2>
      <div class="slider-row">
        <label for="sigma">LWE Error (sigma)</label><span class="val" data-val="sigma"></span>
        <input type="range" id="sigma" data-range="sigma" min="0" max="1.0" step="0.01">
      </div>
      <div class="slider-row">
        <label for="skew">Basis Skew</label><span class="val" data-val="skew"></span>
        <input type="range" id="skew" data-range="skew" min="0" max="1.8" step="0.01">
      </div>
      <div class="slider-row">
        <label for="modQ">Modulus q Fold</label><span class="val" data-val="modQ"></span>
        <input type="range" id="modQ" data-range="modQ" min="0" max="1.5" step="0.01">
      </div>
      <div class="slider-row">
        <label for="bloom">Bloom &amp; DoF</label><span class="val" data-val="bloom"></span>
        <input type="range" id="bloom" data-range="bloom" min="0" max="2.0" step="0.01">
      </div>
      <div class="row"><label for="babai">Basis-Coordinate Rounding vs Nearest Site</label><label class="switch"><input type="checkbox" id="babai"><span class="track"></span></label></div>
      <div class="row"><label for="spectral">Spectral Reciprocal</label><label class="switch"><input type="checkbox" id="spectral"><span class="track"></span></label></div>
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
        <button class="btn" id="saveBtn" type="button">Save PNG</button>
        <button class="btn" id="shareBtn" type="button">[ copy link ]</button>
        <button class="btn wide" id="resetBtn" type="button">Reset All</button>
      </div>
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / <kbd>Esc</kbd> index /
        drag to look / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
