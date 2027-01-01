/* Control panel markup for Delay-Differential Silk Attractor (08).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>08 / Delay-Differential Silk Attractor</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>View</h2>
      <div class="lbl">Attractor Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="Attractor preset">
        <button type="button" data-view="0" aria-pressed="true">Mackey-Glass Silk</button>
        <button type="button" data-view="1" aria-pressed="false">Ikeda Ribbon</button>
        <button type="button" data-view="2" aria-pressed="false">Sine-Delay Vortex</button>
        <button type="button" data-view="3" aria-pressed="false">Double-Scroll Filaments</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Delay Dynamics</h2>
      <div class="slider-row">
        <label for="tau">Control u (tau)</label><span class="val" data-val="tau"></span>
        <input type="range" id="tau" aria-describedby="lagReadout" data-range="tau" min="0.55" max="3.20" step="0.01">
      </div>
      <p id="lagReadout"></p>
      <p id="escapeNote" hidden></p>
      <p>Try Mackey-Glass Silk. If u goes from 1.85 to 1.95, how much will the delay change? Use 9 + 6.4u, then check Model delay.</p>
      <div class="slider-row">
        <label for="gain">Nonlinearity / Gain</label><span class="val" data-val="gain"></span>
        <input type="range" id="gain" data-range="gain" min="0.35" max="1.85" step="0.01">
      </div>
      <div class="slider-row">
        <label for="damp">Damping / Feedback</label><span class="val" data-val="damp"></span>
        <input type="range" id="damp" data-range="damp" min="0.25" max="1.80" step="0.01">
      </div>
      <div class="slider-row">
        <label for="density">Filament Density</label><span class="val" data-val="density"></span>
        <input type="range" id="density" data-range="density" min="0.20" max="1.00" step="0.01">
      </div>
      <div class="slider-row">
        <label for="splat">Splat Size</label><span class="val" data-val="splat"></span>
        <input type="range" id="splat" data-range="splat" min="1.20" max="7.50" step="0.05">
      </div>
      <div class="slider-row">
        <label for="exposure">Exposure</label><span class="val" data-val="exposure"></span>
        <input type="range" id="exposure" data-range="exposure" min="0.25" max="2.80" step="0.01">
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
        <button type="button" data-qual="0" aria-pressed="true">Auto</button>
        <button type="button" data-qual="1" aria-pressed="false">1x Fast</button>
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
      <p class="hint">A paused link restores the camera time and rebuilds the trail. Save a PNG to share a still.</p>
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
