/* Control panel markup for FHE Noise-Budget Cliff (17).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>17 / FHE Noise-Budget Cliff</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Ciphertext Budget</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Fresh Ciphertext</button>
        <button type="button" data-view="1" aria-pressed="false">Mid-Depth Drift</button>
        <button type="button" data-view="2" aria-pressed="false">Near the Decoding Limit</button>
        <button type="button" data-view="3" aria-pressed="false">Past the Decoding Limit</button>
        <button type="button" data-view="4" aria-pressed="false">Bootstrap Refresh</button>
      </div>
      <div class="slider-row">
        <label for="depth">Mult Depth L</label><span class="val" data-val="depth"></span>
        <input type="range" id="depth" data-range="depth" min="0" max="12" step="0.1">
      </div>
      <div class="slider-row">
        <label for="baseNoise">Base Noise e0</label><span class="val" data-val="baseNoise"></span>
        <input type="range" id="baseNoise" data-range="baseNoise" min="0.5" max="12.0" step="0.1">
      </div>
      <div class="slider-row">
        <label for="bootstrap">Bootstrap Refresh</label><span class="val" data-val="bootstrap"></span>
        <input type="range" id="bootstrap" data-range="bootstrap" min="0" max="1" step="0.01">
      </div>
      <div class="slider-row">
        <label for="modRing">Modulus Shell</label><span class="val" data-val="modRing"></span>
        <input type="range" id="modRing" data-range="modRing" min="0.4" max="1.6" step="0.01">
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
      <p class="math-note">This BFV-style toy uses integer rounding. CKKS uses approximate arithmetic and is outside this model. Each homomorphic multiplication amplifies ciphertext error against the decoding limit Q/(2t) = 2048, with ciphertext modulus Q = 65536, plaintext modulus t = 16 and Delta = Q/t = 4096. Budget compares modeled noise with Q/(2t). Round trip reports the result of a separate toy decoding check. CLEAN requires both; past the cliff the budget is exceeded unless bootstrapping refreshes it. Toy educational values; no real-world cryptanalytic break is claimed.</p>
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
