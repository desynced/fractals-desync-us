/* Control panel markup for Falcon / FN-DSA Lattice Trapdoor (16).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>16 / Falcon FN-DSA (FIPS 206 in dev)</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>NTRU Trapdoor &amp; Ring Model</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Short Private Basis</button>
        <button type="button" data-view="1" aria-pressed="false">Skewed Public Basis</button>
        <button type="button" data-view="2" aria-pressed="false">FFO Orthogonal Rings</button>
        <button type="button" data-view="3" aria-pressed="false">Narrow Sigma Leak</button>
        <button type="button" data-view="4" aria-pressed="false">Wide Spherical Cloud</button>
      </div>
      <div class="slider-row">
        <label for="skew">Basis Skew</label><span class="val" data-val="skew"></span>
        <input type="range" id="skew" data-range="skew" min="0" max="2.2" step="0.01">
      </div>
      <div class="slider-row">
        <label for="sigma">Gaussian Sigma</label><span class="val" data-val="sigma"></span>
        <input type="range" id="sigma" data-range="sigma" min="0.35" max="2.40" step="0.01">
      </div>
      <div class="slider-row">
        <label for="ortho">FFO Reveal</label><span class="val" data-val="ortho"></span>
        <input type="range" id="ortho" data-range="ortho" aria-describedby="orthoHint" min="0" max="1" step="0.01">
      </div>
      <p class="math-note" id="orthoHint">Set FFO Reveal to 1 for the clearest rings. Lower settings can show only a glow.</p>
      <div class="slider-row">
        <label for="rings">Lattice Rings</label><span class="val" data-val="rings"></span>
        <input type="range" id="rings" data-range="rings" min="0.2" max="1.6" step="0.01">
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
      <p class="math-note">Educational toy visualization of a Falcon / FN-DSA (FIPS 206 in development; selected in NIST IR 8413) NTRU lattice trapdoor. The 3D rings are schematic and illustrate sampling; no discrete Gaussian sampler is run. A short private NTRU basis (f*G - g*F = q) is the setting for Fast Fourier Orthogonalization (FFO) and spherical discrete Gaussian sampling in Falcon; naive rounding on a skewed basis produces a parallelepiped distribution that leaks basis geometry. Production FN-DSA operates in degree n = 512 or 1024 over Z[x]/(x^n + 1). Toy educational values; no real-world cryptanalytic break is claimed.</p>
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
