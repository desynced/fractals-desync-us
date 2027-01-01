/* Control panel markup for HQC / Quasi-Cyclic Syndrome Decoding (11).
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
export const PANEL_HTML = `<aside class="panel" id="panel" aria-label="Fractal controls">
  <div class="panel-head">
    <div class="brand"><strong>Controls</strong><span>11 / HQC Syndrome Decoding</span></div>
    <div class="head-actions">
      <button class="icon-btn" id="collapseBtn" type="button" aria-expanded="true" aria-controls="panelBody" title="Collapse / expand panel"><span class="chev">[-]</span></button>
      <button class="icon-btn" id="hideBtn" type="button" title="Hide controls (H)" aria-label="[x] Hide controls">[x]</button>
    </div>
  </div>
  <div class="panel-body" id="panelBody">

    <section class="group">
      <h2>Decode</h2>
      <div class="lbl">Presets</div>
      <div class="seg2" id="viewSeg" role="group" aria-label="Decode preset">
        <button type="button" data-view="0" aria-pressed="true">Clean Decode (t=6)</button>
        <button type="button" data-view="1" aria-pressed="false">Threshold Edge (t=14)</button>
        <button type="button" data-view="2" aria-pressed="false">Syndrome Chaos (t=28)</button>
        <button type="button" data-view="3" aria-pressed="false">Bit-Flip Race</button>
        <button type="button" data-view="4" aria-pressed="false">Top Circulant Ring</button>
      </div>
      <div class="lbl">Block Length n</div>
      <div class="seg2" id="nSeg" role="group" aria-label="Block length">
        <button type="button" data-n="0" aria-pressed="false">n = 67</button>
        <button type="button" data-n="1" aria-pressed="true">n = 101</button>
        <button type="button" data-n="2" aria-pressed="false">n = 139</button>
        <button type="button" data-n="3" aria-pressed="false">n = 199</button>
      </div>
      <div class="lbl">Decoder</div>
      <div class="seg2" id="decSeg" role="group" aria-label="Decoder">
        <button type="button" data-dec="0" aria-pressed="true">Min-Sum BP</button>
        <button type="button" data-dec="1" aria-pressed="false">Bit-Flip</button>
      </div>
      <div class="slider-row">
        <label for="errT">Error Weight t</label><span class="val" data-val="errT"></span>
        <input type="range" id="errT" data-range="errT" min="0" max="48" step="1">
      </div>
      <div class="slider-row">
        <label for="alpha">Damping alpha</label><span class="val" data-val="alpha"></span>
        <input type="range" id="alpha" data-range="alpha" min="0.40" max="1.00" step="0.01">
      </div>
      <div class="slider-row">
        <label for="stepRate">Step Rate</label><span class="val" data-val="stepRate"></span>
        <input type="range" id="stepRate" data-range="stepRate" min="0.10" max="4.00" step="0.05">
      </div>
      <div class="slider-row">
        <label for="zoom">Zoom</label><span class="val" data-val="zoom"></span>
        <input type="range" id="zoom" data-range="zoom" min="0" max="1" step="0.001">
      </div>
      <div class="row"><label for="chordToggle">Show Tanner Chords</label><label class="switch"><input type="checkbox" id="chordToggle"><span class="track"></span></label></div>
      <div class="row"><label for="ballToggle">Error Ball</label><label class="switch"><input type="checkbox" id="ballToggle"><span class="track"></span></label></div>
      <div class="actions">
        <button class="btn primary" id="newErrBtn" type="button">New Error</button>
        <button class="btn" id="stepBtn" type="button">Step</button>
        <button class="btn" id="playBtn" type="button" aria-pressed="true">|| Pause</button>
        <button class="btn" id="flipBtn" type="button">Flip Bit</button>
        <button class="btn wide" id="resetViewBtn" type="button">Reset View</button>
      </div>
      <p class="hint">LOCKED means the residual syndrome is zero and the decoded error matches the planted error. Links and recipes save the seed and weight. Manual bit positions are temporary.</p>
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
        <kbd>V</kbd> presets / <kbd>N</kbd> new / <kbd>C</kbd> copy link / <kbd>S</kbd> save PNG / click a variable node to flip it /
        drag to orbit / scroll to zoom
      </p>
    </section>
  </div>
</aside>`;
