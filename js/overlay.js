// overlay.js: everything drawn on top of the picture.
//
// For now that's the debug overlay (D key): frame rate, mask rate, presence,
// strand counts, a marker on the head and a small preview of the mask.
// Stage 5 adds the research lines and the week counter here.

// Warm off-white from the type spec (#EDE6DA), at 85% opacity.
const INK = [237, 230, 218, 217];

const Overlay = {
  debug: true, // On while we build; the final piece starts with it off.

  // Rolling rates, measured over about a second.
  fps: 0,
  maskRate: 0,
  lastSample: 0,
  framesSinceSample: 0,
  masksAtSample: 0,

  // Call once per frame.
  measure() {
    this.framesSinceSample++;
    const now = millis();
    const elapsed = now - this.lastSample;
    if (elapsed >= 1000) {
      this.fps = (this.framesSinceSample * 1000) / elapsed;
      this.maskRate = ((Vision.maskUpdates - this.masksAtSample) * 1000) / elapsed;
      this.framesSinceSample = 0;
      this.masksAtSample = Vision.maskUpdates;
      this.lastSample = now;
    }
  },

  // A single centred line on an empty screen, e.g. while the camera starts.
  message(line) {
    noStroke();
    fill(INK);
    textFont('monospace');
    textSize(13);
    textAlign(CENTER, CENTER);
    text(line, width / 2, height / 2);
  },

  drawDebug(r) {
    if (!this.debug) return;

    // Head marker: a bracket across the head's width at its top, with a
    // swatch of the sampled hair colour beside it.
    if (Vision.head) {
      const h = Vision.head;
      const x0 = r.x + Body.mapX(h.x - h.w / 2) * r.w;
      const x1 = r.x + Body.mapX(h.x + h.w / 2) * r.w;
      const y = r.y + h.y * r.h;
      stroke(INK);
      strokeWeight(1);
      noFill();
      line(x0, y, x1, y);
      line(x0, y, x0, y + 8);
      line(x1, y, x1, y + 8);
      if (Vision.hairColor) {
        fill(Vision.hairColor);
        rect(x1 + 6, y - 6, 12, 12);
      }
    }

    const lines = [
      `state  ${Timeline.state} · week ${Timeline.week.toFixed(1)}${Timeline.speed > 1 ? ` · ${Timeline.speed}x` : ''}`,
      `fps    ${this.fps.toFixed(0)}`,
      `mask   ${this.maskRate.toFixed(0)} /s`,
      `person ${Vision.present ? 'yes' : 'no'}`,
      `camera ${Camera.width}x${Camera.height}`,
      `vision ${Vision.w}x${Vision.h}`,
      `plate  ${(Vision.plateSeen * 100).toFixed(0)}% of room seen`,
      `narrow ${(Body.narrowing * 100).toFixed(1)}%`,
      `head   ${Vision.head ? `from ${Vision.head.source}` : 'none'}`,
      `strands ${Strands.count} falling · ${Strands.landed} landed`,
    ];

    // Mask preview, bottom left, on a dark backing.
    const pw = 160;
    const ph = (pw * Vision.h) / Vision.w;
    const px = 16;
    const py = height - ph - 16;
    noStroke();
    fill(0, 160);
    rect(px - 8, py - lines.length * 16 - 16, 250, ph + lines.length * 16 + 24, 4);
    fill(40);
    rect(px, py, pw, ph);
    image(Vision.mask, px, py, pw, ph);

    fill(INK);
    textFont('monospace');
    textSize(11);
    textAlign(LEFT, TOP);
    lines.forEach((line, i) => text(line, px, py - (lines.length - i) * 16 - 4));
  },
};
