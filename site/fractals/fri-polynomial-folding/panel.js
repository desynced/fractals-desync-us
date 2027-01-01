/* Control panel markup for ZK-STARK / FRI Polynomial Folding (12).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>12 / FRI Polynomial Folding</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Folding</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="Folding preset">
        <button type="button" data-view="0" aria-pressed="true">Honest Codeword</button>
        <button type="button" data-view="1" aria-pressed="false">Single-Leaf Corruption</button>
        <button type="button" data-view="2" aria-pressed="false">High-Degree Cheat</button>
        <button type="button" data-view="3" aria-pressed="false">Deep Blowup (1/8)</button>
        <button type="button" data-view="4" aria-pressed="false">Apex Constant View</button>
      </div>
      <div class="lbl">Domain Size N</div>
      <div class="seg2" id="nSeg" role="group" aria-label="Domain size">
        <button type="button" data-n="0" aria-pressed="false">N = 64</button>
        <button type="button" data-n="1" aria-pressed="true">N = 128</button>
        <button type="button" data-n="2" aria-pressed="false">N = 256</button>
      </div>
      <div class="lbl">Blowup B</div>
      <div class="seg2" id="bSeg" role="group" aria-label="Blowup factor">
        <button type="button" data-b="0" aria-pressed="false">B = 2</button>
        <button type="button" data-b="1" aria-pressed="true">B = 4</button>
        <button type="button" data-b="2" aria-pressed="false">B = 8</button>
      </div>
      <div class="slider-row">
        <label for="alphaPhase">Challenge alpha</label><span class="val" data-val="alphaPhase"></span>
        <input type="range" id="alphaPhase" data-range="alphaPhase" min="0" max="6.283185" step="0.001">
      </div>
      <div class="slider-row">
        <label for="fraudAmp">Fraud Amplitude</label><span class="val" data-val="fraudAmp"></span>
        <input type="range" id="fraudAmp" data-range="fraudAmp" min="0" max="2" step="0.01">
      </div>
      <div class="slider-row">
        <label for="foldFocus">Fold Focus / Scrub Layer</label><span class="val" data-val="foldFocus"></span>
        <input type="range" id="foldFocus" data-range="foldFocus" min="0" max="7" step="1">
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="row"><label for="arcToggle">Show Butterfly Arcs</label><label class="switch"><input type="checkbox" id="arcToggle"><span class="track"></span></label></div>
      <div class="row"><label for="queryToggle">Query Beams</label><label class="switch"><input type="checkbox" id="queryToggle"><span class="track"></span></label></div>
      <div class="actions">
        <button class="btn primary" id="fraudBtn" type="button">Toggle Leaf Selection</button>
        <button class="btn" id="clearBtn" type="button">Clear Fraud (Honest)</button>
        <button class="btn" id="polyBtn" type="button">New Polynomial</button>
        <button class="btn" id="queryBtn" type="button">New Queries</button>
        <button class="btn" id="playBtn" type="button" aria-pressed="true">|| Pause</button>
        <button class="btn" id="resetViewBtn" type="button">Reset View</button>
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
      <p class="math-note">This cascade folds a Reed-Solomon codeword on the complex N-th roots of unity. It is a geometric FRI butterfly demonstration, not a production finite-field FRI protocol over a cryptographic field F_q.</p>
      <p class="math-note">The apex ACCEPT / REJECT lamp is a deterministic check: the standard deviation of the B folded evaluations at the apex. A production STARK verifier is probabilistic. Merkle commitments bind each oracle, Fiat-Shamir derives the folding challenges, and random query openings test consistency. The query beams here illustrate antipodal collinearity. They are not Merkle proofs.</p>
      <p class="math-note">Selected leaves change only when amplitude is positive. Named snapshots keep your polynomial and query seeds. Reset All restores the default seeds. Layer discrepancy |live - honest| is an oracle-reference teaching diagnostic. A real FRI verifier does not hold the honest polynomial to compute that residual. Single-leaf evaluation corruption is a teaching perturbation of one evaluation, not a literal 1-bit flip.</p>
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
        <kbd>V</kbd> presets / <kbd>N</kbd> new / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / click a base leaf to toggle its selection /
        drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
