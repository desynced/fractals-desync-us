/* Control panel markup for Multivariate Quadratic Trapdoor (14).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>14 / UOV MAYO Quadric Trapdoor</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Trapdoor Slice</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="View preset">
        <button type="button" data-view="0" aria-pressed="true">Public Key (Twisted)</button>
        <button type="button" data-view="1" aria-pressed="false">Reveal Oil Plane</button>
        <button type="button" data-view="2" aria-pressed="false">Hyperboloid Rulings</button>
        <button type="button" data-view="3" aria-pressed="false">MAYO Whipped</button>
        <button type="button" data-view="4" aria-pressed="false">Linear Solve (v Fixed)</button>
      </div>
      <div class="slider-row">
        <label for="twist">Secret Twist T</label><span class="val" data-val="twist"></span>
        <input type="range" id="twist" data-range="twist" min="0" max="1.35" step="0.005">
      </div>
      <div class="slider-row">
        <label for="vinegar">Vinegar Slice v</label><span class="val" data-val="vinegar"></span>
        <input type="range" id="vinegar" data-range="vinegar" min="-1.20" max="1.20" step="0.005">
      </div>
      <div class="slider-row">
        <label for="vAnchor">Vinegar Anchor v1</label><span class="val" data-val="vAnchor"></span>
        <input type="range" id="vAnchor" data-range="vAnchor" min="-1.20" max="1.20" step="0.005">
      </div>
      <div class="slider-row">
        <label for="whip">MAYO Whip</label><span class="val" data-val="whip"></span>
        <input type="range" id="whip" data-range="whip" min="0" max="1" step="0.005">
      </div>
      <div class="slider-row">
        <label for="glass">Glass / Ceramic</label><span class="val" data-val="glass"></span>
        <input type="range" id="glass" data-range="glass" min="0" max="2.0" step="0.01">
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="row"><label for="revealToggle">Reveal Oil Subspace</label><label class="switch"><input type="checkbox" id="revealToggle"><span class="track"></span></label></div>
      <div class="row"><label for="q3Toggle">Third Quadric Contour</label><label class="switch"><input type="checkbox" id="q3Toggle"><span class="track"></span></label></div>
      <div class="actions">
        <button class="btn wide" id="resetViewBtn" type="button">Reset View</button>
      </div>
    </section>

    <section class="group">
      <h2>Motion</h2>
      <div class="actions"><button class="btn wide" id="playBtn" type="button" aria-pressed="true">|| Pause</button></div>
      <div class="slider-row">
        <label for="speed">Orbit Speed</label><span class="val" data-val="speed"></span>
        <input type="range" id="speed" data-range="speed" min="0" max="2.5" step="0.01">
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
      <p class="math-note">This is a real-valued R^3 / R^4 quadric slice demonstration of the UOV / MAYO isotropic Oil subspace trapdoor. The secret central map has a vanishing Oil-Oil block, so the Oil subspace is totally isotropic and fixing Vinegar reduces the system to linear equations in Oil. The oil solve is a square UOV-style solve: 2 oil variables from the first 2 equations. It reports ok only when that 2x2 system is nonsingular and the residual of all 3 displayed equations is at most 1e-9. At the default view the third equation excludes the candidate, so the solve is not ok. A secret invertible twist T hides that flat subspace inside the public quadratic forms. Production UOV / MAYO signing runs over a finite field F_q in large dimension. This viewer is a geometric slice, not a cryptographic implementation.</p>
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
        <kbd>V</kbd> presets / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / click to pick a Vinegar anchor /
        drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
