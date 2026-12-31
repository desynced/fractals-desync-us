/* Control panel markup for Tropical Polytope and p-adic Tree (18).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>18 / Tropical Polytope &amp; p-adic Tree</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Tropical &amp; Ultrametric</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Balanced Dual (p=3)</button>
        <button type="button" data-view="1" aria-pressed="false">Tropical Spine</button>
        <button type="button" data-view="2" aria-pressed="false">p=2 Dyadic Tree</button>
        <button type="button" data-view="3" aria-pressed="false">p=5 Pentadic Canopy</button>
        <button type="button" data-view="4" aria-pressed="false">ReLU Polytope Cut</button>
      </div>
      <div class="slider-row">
        <label for="primeIdx">Prime p (2 / 3 / 5)</label><span class="val" data-val="primeIdx"></span>
        <input type="range" id="primeIdx" data-range="primeIdx" min="0" max="2" step="1">
      </div>
      <div class="slider-row">
        <label for="bend">Tropical Bend</label><span class="val" data-val="bend"></span>
        <input type="range" id="bend" data-range="bend" min="-1.0" max="1.0" step="0.01">
      </div>
      <div class="slider-row">
        <label for="probeX">Probe X</label><span class="val" data-val="probeX"></span>
        <input type="range" id="probeX" min="-2" max="2" step="0.01" value="0.42">
      </div>
      <div class="slider-row">
        <label for="probeY">Probe Y</label><span class="val" data-val="probeY"></span>
        <input type="range" id="probeY" min="-2" max="2" step="0.01" value="-0.31">
      </div>
      <p class="math-note" id="probeReadout" aria-live="polite"></p>
      <details id="ridgeLesson">
        <summary>Find a ridge</summary>
        <p class="math-note">Set Bend to 0 and X to 0.30. Which Y makes the two highest planes tie? Try each sample and watch the gap.</p>
        <div class="actions" role="group" aria-label="Load Bend 0 and Probe X 0.30 with the selected Y">
          <button type="button" class="btn" data-ridge-y="0">Y = 0.00</button>
          <button type="button" class="btn" data-ridge-y="0.01">Y = 0.01</button>
          <button type="button" class="btn wide" data-ridge-y="0.02">Y = 0.02</button>
        </div>
        <p class="math-note" id="ridgeResult" aria-live="polite"></p>
      </details>
      <div class="slider-row">
        <label for="depth">Tree Depth</label><span class="val" data-val="depth"></span>
        <input type="range" id="depth" data-range="depth" min="2" max="6" step="1">
      </div>
      <div class="slider-row">
        <label for="blend">Tree / Polytope Blend</label><span class="val" data-val="blend"></span>
        <input type="range" id="blend" data-range="blend" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="actions">
        <button class="btn wide" id="resetViewBtn" type="button">Reset View</button>
      </div>
    </section>

    <section class="group">
      <h2>Motion</h2>
      <div class="actions"><button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button></div>
      <div class="slider-row">
        <label for="speed">Orbit Speed</label><span class="val" data-val="speed"></span>
        <input type="range" id="speed" data-range="speed" min="0" max="2.5" step="0.05">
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
      <p class="math-note">Interactive pairing of tropical max-plus polyhedral geometry (ridges where the winning affine term changes; related to the linear regions of piecewise-linear ReLU networks) with a schematic finite-depth folded canopy inspired by the (p+1)-regular ultrametric p-adic Bruhat-Tits tree where integer p-adic norms obey |x + y|_p <= max(|x|_p, |y|_p). Switch primes p in {2, 3, 5}, tune the tropical bend, and blend between the polyhedral amoeba spine and the ultrametric canopy.</p>
    </section>

    <section class="group">
      <h2>Export</h2>
      <div class="actions">
        <button class="btn" id="shotBtn" type="button">Save PNG</button>
        <button class="btn" id="copyBtn" type="button">Copy Link</button>
      </div>
      <div class="actions" style="margin-top:6px">
        <button class="btn wide" id="resetBtn" type="button">Reset All</button>
      </div>
    </section>
  </div>
</aside>`;
