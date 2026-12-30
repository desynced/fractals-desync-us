/* Control panel markup for Hyperbolic H3 Modular Honeycomb (06).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
      <div class="brand"><strong>Controls</strong><span>06 / Hyperbolic H3 Modular Honeycomb</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>View</h2>
      <div class="lbl">Arithmetic Group</div>
      <div class="seg2" id="groupSeg" role="group" aria-label="Arithmetic group">
        <button type="button" data-group="0" aria-pressed="true">Picard PSL(2,Z[i])</button>
        <button type="button" data-group="1" aria-pressed="false">PSL(2,Z) Slice</button>
      </div>
      <div class="lbl" style="margin-top:6px">Camera Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="Camera preset">
        <button type="button" data-view="0" aria-pressed="true">Arch Nave</button>
        <button type="button" data-view="1" aria-pressed="false">Cusp Floor</button>
        <button type="button" data-view="2" aria-pressed="false">Infinity Vault</button>
        <button type="button" data-view="3" aria-pressed="false">Modular Slice</button>
        <button type="button" data-view="4" aria-pressed="false">Ford Field</button>
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions"><button class="btn wide" id="resetViewBtn" type="button">Reset View</button></div>
    </section>

    <section class="group">
      <h2>Honeycomb Geometry</h2>
      <div class="slider-row">
        <label for="thick">Geodesic Arch Thickness</label><span class="val" data-val="thick"></span>
        <input type="range" id="thick" data-range="thick" min="0.012" max="0.12" step="0.001">
      </div>
      <div class="slider-row">
        <label for="cusp">Ford / Horosphere Cusp</label><span class="val" data-val="cusp"></span>
        <input type="range" id="cusp" data-range="cusp" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="twist">Twist / Warp</label><span class="val" data-val="twist"></span>
        <input type="range" id="twist" data-range="twist" min="0" max="1.2" step="0.005">
      </div>
      <div class="slider-row">
        <label for="metric">Hyperbolic Metric Scale</label><span class="val" data-val="metric"></span>
        <input type="range" id="metric" data-range="metric" min="0.55" max="1.65" step="0.01">
      </div>
      <div class="slider-row">
        <label for="glow">Arch / Cusp Glow</label><span class="val" data-val="glow"></span>
        <input type="range" id="glow" data-range="glow" min="0" max="2.0" step="0.01">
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
      <div class="lbl" style="margin-top:6px">Lighting / Material</div>
      <div class="seg2" id="matSeg" role="group" aria-label="Material preset">
        <button type="button" data-mat="0" aria-pressed="true">Gilded Arch</button>
        <button type="button" data-mat="1" aria-pressed="false">Phosphor Stone</button>
        <button type="button" data-mat="2" aria-pressed="false">Ice Chrome</button>
        <button type="button" data-mat="3" aria-pressed="false">Matte Obsidian</button>
      </div>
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
      <p class="hint">
        <kbd>Space</kbd> play / pause / <kbd>R</kbd> reset / <kbd>H</kbd> hide /
        <kbd>F</kbd> fullscreen / <kbd>M</kbd> ART MATH DEBUG / <kbd>D</kbd> heatmap /
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
