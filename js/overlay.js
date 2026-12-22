// overlay.js: everything drawn on top of the picture.
//
//   research lines  one at a time, lower left, at their week in the story
//   week counter    top right, while the weeks are passing
//   "stand here"    while nobody is in front of the mirror
//   debug overlay   D key, off by default

// Warm off-white from the type spec (#EDE6DA), at 85% opacity.
const INK = [237, 230, 218, 217];

const SERIF = 'EB Garamond';
const MONO = 'monospace';

// The research lines. Every figure comes from the research table in PLAN.md.
// Wording rules: say "can", "often", "some"; never say the drug causes
// depression; always say the hair loss is usually temporary; name no brand.
const RESEARCH_LINES = [
  { week: 10.5, text: 'Hair can begin to fall two to three months after rapid weight loss.' },
  { week: 14.5, text: 'In one large study of people with diabetes on GLP-1 drugs, fewer than 7 in 1,000 a year were diagnosed with hair loss.' },
  { week: 18.5, text: 'That was 37% higher than on another type of diabetes drug.' },
  { week: 22.5, text: 'People with this kind of hair loss can also have higher anxiety and depression scores.' },
  { week: 26.5, text: 'No study found so far has measured how it feels to lose hair on these drugs.' },
];
const LINE_WEEKS = 3.2; // How long each stays: about 9.6 seconds.

// Shown during every regrowth that follows shedding, however it was reached.
const REGROW_LINE = 'This kind of hair loss is usually temporary. It grows back.';
const REGROW_LINE_START = 1; // seconds into REGROW
const REGROW_LINE_END = 13;

const IDLE_LINE = 'stand here';
const TEXT_FADE_SECONDS = 0.5; // Most of a fade takes about twice this.

// The research line that belongs on screen right now, or null.
function currentLine(timeline) {
  if (timeline.state === 'SHED' || timeline.state === 'PEAK') {
    const w = timeline.week;
    const found = RESEARCH_LINES.find((l) => w >= l.week && w < l.week + LINE_WEEKS);
    return found ? found.text : null;
  }
  if (timeline.state === 'REGROW' && timeline.hasShed) {
    const t = timeline.stateTime;
    return t >= REGROW_LINE_START && t < REGROW_LINE_END ? REGROW_LINE : null;
  }
  return null;
}

// Text that fades. It keeps showing its old words while fading out, and only
// takes new ones once it's invisible, so lines never swap or cut abruptly.
class FadingText {
  constructor() {
    this.words = null;
    this.opacity = 0;
  }

  update(dt, wanted) {
    if (this.opacity < 0.02) this.words = wanted;
    const target = wanted !== null && wanted === this.words ? 1 : 0;
    this.opacity += (target - this.opacity) * easeFactor(dt, TEXT_FADE_SECONDS);
  }
}

// The brightest the picture may be behind text (0..255). At this level the
// off-white ink has a contrast of about 4.5 to 1, the usual reading minimum.
const TEXT_BACKDROP = 90;
const SHADE_MIN = 0.2;

// How strongly to shade a screen area so text on it is readable, judged by
// its brighter parts. Reads the small copy of the camera image in memory.
function shadeNeeded(r, x0, y0, x1, y1) {
  const g = Vision.input;
  const toX = (x) => constrain(Math.round(((x - r.x) / r.w) * g.width), 0, g.width);
  const toY = (y) => constrain(Math.round(((y - r.y) / r.h) * g.height), 0, g.height);
  const w = toX(x1) - toX(x0);
  const h = toY(y1) - toY(y0);
  if (w < 1 || h < 1) return SHADE_MIN;
  const d = g.drawingContext.getImageData(toX(x0), toY(y0), w, h).data;
  const levels = [];
  for (let i = 0; i < d.length; i += 16) {
    levels.push(0.21 * d[i] + 0.72 * d[i + 1] + 0.07 * d[i + 2]);
  }
  levels.sort((a, b) => a - b);
  const bright = levels[Math.floor(levels.length * 0.9)];
  return Math.max(SHADE_MIN, (bright - TEXT_BACKDROP) / Math.max(1, bright - 14));
}

// A full-width dark band: clear at `clearY`, full strength from `fullY` to
// the screen edge at `edgeY`.
function fadeBand(clearY, fullY, edgeY, strength) {
  if (strength < 0.01) return;
  const ctx = drawingContext;
  const g = ctx.createLinearGradient(0, clearY, 0, fullY);
  for (let i = 0; i <= 4; i++) {
    g.addColorStop(i / 4, `rgba(14, 13, 12, ${strength * ease(i / 4)})`);
  }
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.min(clearY, edgeY), width, Math.abs(edgeY - clearY));
  ctx.restore();
}

const Overlay = {
  debug: false,

  line: new FadingText(),
  idle: new FadingText(),
  weekOpacity: 0,
  weekShown: 0,
  // How dark the shade behind each piece of text is (0..1), eased.
  shade: { line: 0.3, week: 0.3, idle: 0.3 },
  shadeTarget: { line: 0.3, week: 0.3, idle: 0.3 },
  shadeAge: 1, // seconds since brightness was last measured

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

  // Centred lines on an empty screen, while the camera starts.
  message(...lines) {
    push();
    noStroke();
    fill(INK);
    textFont(SERIF);
    textSize(this.serifSize());
    textAlign(CENTER, CENTER);
    textWrap(WORD);
    text(lines.join('\n'), this.margin(), 0, width - this.margin() * 2, height);
    pop();
  },

  serifSize() {
    return constrain(height * 0.034, 19, 40);
  },

  margin() {
    return Math.max(20, height * 0.045);
  },

  // Where the research line sits: just above the band where strands land,
  // so the pile never covers it.
  lineBox() {
    const size = this.serifSize();
    const boxWidth = Math.min(width - this.margin() * 2, size * 21);
    // Room for 3 rows of text, or 5 on narrow screens, where lines wrap more.
    const boxHeight = size * (boxWidth < size * 20 ? 6.4 : 4);
    const bottom = height * (1 - FLOOR_BAND) - this.margin();
    return { size, bottom, boxWidth, boxHeight };
  },

  // Darkens the picture behind each piece of text, only as much as that
  // text needs: a dim room is barely touched, a white wall is darkened until
  // the words are easy to read. Drawn before the strands so they stay clear.
  // `r` is where the camera image sits on screen.
  drawShade(dt, r) {
    const { size, bottom, boxWidth, boxHeight } = this.lineBox();
    const lineTop = bottom - boxHeight;
    const weekBottom = this.margin() * 2 + 20;

    this.shadeAge += dt;
    if (this.shadeAge > 0.5) {
      this.shadeAge = 0;
      this.shadeTarget = {
        line: shadeNeeded(r, 0, lineTop, this.margin() + boxWidth, bottom),
        week: shadeNeeded(r, width * 0.8, 0, width, weekBottom),
        idle: shadeNeeded(r, width * 0.35, height * 0.42, width * 0.65, height * 0.58),
      };
    }
    for (const k in this.shade) {
      this.shade[k] += (this.shadeTarget[k] - this.shade[k]) * easeFactor(dt, 0.8);
    }

    const s = this.shade;
    fadeBand(lineTop - size * 4, lineTop, height, s.line * this.line.opacity);
    fadeBand(weekBottom * 2.4, weekBottom, 0, s.week * this.weekOpacity);
    if (this.idle.opacity > 0.01) {
      noStroke();
      fill(14, 13, 12, 255 * s.idle * this.idle.opacity);
      rect(0, 0, width, height);
    }
  },

  // The text the viewer sees. dt is real seconds, so fades stay smooth when
  // T speeds up the story.
  drawText(dt) {
    this.line.update(dt, currentLine(Timeline));
    this.idle.update(dt, Timeline.state === 'IDLE' ? IDLE_LINE : null);

    // The counter shows while weeks pass, and fades for the regrowth: hair
    // takes months to come back, so counting weeks there would mislead.
    const counting = ['ARRIVE', 'GAIN', 'SHED', 'PEAK'].includes(Timeline.state);
    if (counting) this.weekShown = Math.floor(Timeline.week);
    this.weekOpacity += ((counting ? 1 : 0) - this.weekOpacity) * easeFactor(dt, TEXT_FADE_SECONDS);

    const margin = this.margin();
    push();
    noStroke();

    if (this.line.opacity > 0.01 && this.line.words) {
      const { size, bottom, boxWidth, boxHeight } = this.lineBox();
      textFont(SERIF);
      textSize(size);
      textLeading(size * 1.25);
      textWrap(WORD);
      textAlign(LEFT, BOTTOM);

      this.ink(this.line.opacity);
      text(this.line.words, margin, bottom - boxHeight, boxWidth, boxHeight);
    }

    if (this.weekOpacity > 0.01) {
      textFont(MONO);
      textSize(constrain(height * 0.018, 12, 20));
      textAlign(RIGHT, TOP);
      this.ink(this.weekOpacity);
      text(`week ${this.weekShown}`, width - margin, margin);
    }

    if (this.idle.opacity > 0.01 && this.idle.words) {
      textFont(SERIF);
      textSize(this.serifSize() * 1.15);
      textAlign(CENTER, CENTER);
      this.ink(this.idle.opacity);
      text(this.idle.words, width / 2, height / 2);
    }
    pop();
  },

  // Sets the text colour at a given opacity, with a faint dark halo.
  ink(opacity) {
    fill(INK[0], INK[1], INK[2], INK[3] * opacity);
    drawingContext.shadowColor = `rgba(0, 0, 0, ${0.7 * opacity})`;
    drawingContext.shadowBlur = 8;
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
      `sound  ${Sound.status} · sharpness ${pixelDensity().toFixed(1)}x`,
    ];

    // Mask preview, top left (the research lines are lower left).
    const pw = 160;
    const ph = (pw * Vision.h) / Vision.w;
    const px = 16;
    const py = 28 + lines.length * 16;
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
