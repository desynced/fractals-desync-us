/* Control panel markup for SLH-DSA / SPHINCS+ Hypertree (15).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>15 / SLH-DSA Hypertree (FIPS 205)</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Hypertree Parameters</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Intact Hypertree</button>
        <button type="button" data-view="1" aria-pressed="false">FORS Reuse Leak</button>
        <button type="button" data-view="2" aria-pressed="false">WOTS+ Hash Chains</button>
        <button type="button" data-view="3" aria-pressed="false">Avalanche Canopy</button>
        <button type="button" data-view="4" aria-pressed="false">Root Auth Path</button>
      </div>
      <div class="slider-row">
        <label for="depth">Tree Depth d</label><span class="val" data-val="depth"></span>
        <input type="range" id="depth" data-range="depth" min="2" max="6" step="1">
      </div>
      <div class="slider-row">
        <label for="forsReuse">FORS Reuse</label><span class="val" data-val="forsReuse"></span>
        <input type="range" id="forsReuse" data-range="forsReuse" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="avalanche">Avalanche Contrast</label><span class="val" data-val="avalanche"></span>
        <input type="range" id="avalanche" data-range="avalanche" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="spread">Branch Spread</label><span class="val" data-val="spread"></span>
        <input type="range" id="spread" data-range="spread" min="0.45" max="1.45" step="0.01">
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
      <p class="math-note">Educational toy visualization of a NIST FIPS 205 (SLH-DSA / SPHINCS+) stateless hash-based signature hypertree. Clean Merkle/XMSS branching symmetry converges to a single public root while WOTS+ hash chains and FORS few-time leaf subsets inject cryptographic avalanche diffusion. Increasing FORS Reuse highlights how reusing a few-time leaf subset exposes authentication paths in a toy tree; real FIPS 205 parameters use randomized indexing over enormous trees. Toy educational values; no real-world cryptanalytic break is claimed.</p>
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
