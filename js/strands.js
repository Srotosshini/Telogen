// strands.js: falling hair.
//
// Each strand is a short chain of points (6 to 10). Every frame, verlet
// physics moves each point by how far it moved last frame (so motion carries
// on), slowed by air drag and pulled by gravity and a gentle breeze. Then the
// gaps between neighbouring points are pulled back to a fixed length, which
// is what makes the chain behave like a strand. Gravity pulls the root a
// little harder than the tip, so strands fall root-first and the tip trails.
//
// When a strand reaches the floor it's drawn once, lying flat, into the pile
// layer (an offscreen image) and forgotten by the physics. The pile can hold
// any number of strands at no cost per frame.
//
// Everything here is in screen pixels. Sizes come from the plan at 720 px
// tall and scale with the window.

const MAX_LIVE_STRANDS = 2500;
const MIN_POINTS = 6;
const MAX_POINTS = 10;

// Sizes at a 720 px tall window.
const STRAND_MIN_LENGTH = 40;
const STRAND_MAX_LENGTH = 120;
const STRAND_MIN_WIDTH = 0.6;
const STRAND_MAX_WIDTH = 1.2;
const GRAVITY = 450; // px/s²
const DRAG = 3; // per second; with GRAVITY, falls at about 150 px/s
const BREEZE = 90; // px/s², side-to-side sway

// Strands land in a band this tall at the bottom of the window (0..1).
const FLOOR_BAND = 0.07;
// Landed strands are squashed to this share of their height: lying down.
const LYING_FLATNESS = 0.18;

// Each strand's colour varies a little from the sampled hair colour.
const COLOUR_VARIATION = 0.12;
// Used until a hair colour has been sampled.
const DEFAULT_HAIR = [70, 55, 45];

const Strands = {
  // Live strands, struct-of-arrays for speed. Strand s owns points
  // s * MAX_POINTS .. s * MAX_POINTS + count[s] - 1.
  count: 0,
  px: new Float32Array(MAX_LIVE_STRANDS * MAX_POINTS),
  py: new Float32Array(MAX_LIVE_STRANDS * MAX_POINTS),
  ox: new Float32Array(MAX_LIVE_STRANDS * MAX_POINTS), // previous positions
  oy: new Float32Array(MAX_LIVE_STRANDS * MAX_POINTS),
  points: new Uint8Array(MAX_LIVE_STRANDS),
  segment: new Float32Array(MAX_LIVE_STRANDS), // gap between points, px
  width: new Float32Array(MAX_LIVE_STRANDS),
  floor: new Float32Array(MAX_LIVE_STRANDS), // y where this strand lands
  phase: new Float32Array(MAX_LIVE_STRANDS), // breeze timing, per strand
  colour: new Array(MAX_LIVE_STRANDS), // CSS colour string

  pile: null, // p5.Graphics, window-sized
  pileOpacity: 1, // 0..1; the timeline fades the pile out during regrowth
  landed: 0, // strands in the pile
  spawnDebt: 0, // fractional strands owed by spawnAt()
  time: 0,

  // Sizes the pile to the window, stretching any strands already in it.
  resize(w, h) {
    if (!this.pile) {
      this.pile = makeLayer(w, h, pixelDensity());
      return;
    }
    // Resizing a canvas wipes it, so keep a copy and draw it back.
    const copy = document.createElement('canvas');
    copy.width = this.pile.elt.width;
    copy.height = this.pile.elt.height;
    copy.getContext('2d').drawImage(this.pile.elt, 0, 0);
    this.pile.pixelDensity(pixelDensity());
    this.pile.resizeCanvas(w, h);
    this.pile.drawingContext.drawImage(copy, 0, 0, w, h);
  },

  // Removes every strand, live and landed.
  reset() {
    this.count = 0;
    this.landed = 0;
    if (this.pile) this.pile.clear();
  },

  // Adds about `rate` strands per second from the head. Call every frame.
  shed(rate, dt, r) {
    this.spawnDebt += rate * dt;
    while (this.spawnDebt >= 1) {
      this.spawnDebt--;
      this.spawn(r);
    }
  },

  // Adds one strand on the head. `r` is where the camera image sits on
  // screen. Returns false if there's no head or the live cap is reached.
  spawn(r) {
    if (!Vision.head || this.count >= MAX_LIVE_STRANDS) return false;

    const scale = height / 720;
    const head = Vision.head;

    // A spot across the head, more often near the middle (sum of two randoms).
    const across = (random() + random() - 1) * head.w * 0.5;
    const x = head.x + across;
    const top = Vision.topAt(x);
    if (top === null) return false;
    // Start just inside the silhouette, in the hair, not on its outline.
    const y = top + random(0.005, 0.03);

    // The body is drawn narrowed, so move the spot with it.
    const sx = r.x + Body.mapX(x) * r.w;
    const sy = r.y + y * r.h;

    const s = this.count++;
    const n = floor(random(MIN_POINTS, MAX_POINTS + 1));
    const length = random(STRAND_MIN_LENGTH, STRAND_MAX_LENGTH) * scale;
    // Roughly downward (within about 70° of straight down), lying along the
    // hair rather than sticking up out of it.
    const angle = HALF_PI + random(-1.2, 1.2);
    const gap = length / (n - 1);
    // A little sideways push away from the head's centre, so strands clear
    // the face rather than all sliding straight down it.
    const push = Math.sign(across || random(-1, 1)) * random(20, 60) * scale;

    this.points[s] = n;
    this.segment[s] = gap;
    this.width[s] = random(STRAND_MIN_WIDTH, STRAND_MAX_WIDTH) * Math.max(1, scale);
    this.floor[s] = height * (1 - random(0.005, FLOOR_BAND));
    this.phase[s] = random(1000);
    this.colour[s] = strandColour(Vision.hairColor || DEFAULT_HAIR);

    // Lay the points out as a gently curved line from the root.
    const base = s * MAX_POINTS;
    let a = angle;
    let px = sx;
    let py = sy;
    for (let i = 0; i < n; i++) {
      this.px[base + i] = px;
      this.py[base + i] = py;
      // Previous position slightly offset = a small starting velocity.
      this.ox[base + i] = px - push / 60;
      this.oy[base + i] = py;
      a += random(-0.35, 0.35);
      px += Math.cos(a) * gap;
      py += Math.sin(a) * gap;
    }
    return true;
  },

  // Moves every live strand on by dt seconds and lands those that arrive.
  // Large steps (time sped up with T) are split into small ones so the
  // physics stays stable; a long pause (a hidden tab) is capped.
  update(dt) {
    dt = Math.min(dt, 0.5);
    while (dt > 1e-6) {
      const step = Math.min(dt, 1 / 30);
      this.step(step);
      dt -= step;
    }
  },

  step(dt) {
    this.time += dt;
    const scale = height / 720;
    const keep = Math.exp(-DRAG * dt); // share of velocity kept after drag
    const dt2 = dt * dt;

    for (let s = 0; s < this.count; s++) {
      const n = this.points[s];
      const base = s * MAX_POINTS;
      const breeze =
        BREEZE * scale * Math.sin(this.time * 1.3 + this.phase[s]) * Math.sin(this.time * 0.37 + this.phase[s] * 2);

      // 1. Verlet step: keep moving, slowed by drag, pulled by forces.
      let lowest = -Infinity;
      for (let i = 0; i < n; i++) {
        const k = base + i;
        const vx = (this.px[k] - this.ox[k]) * keep;
        const vy = (this.py[k] - this.oy[k]) * keep;
        this.ox[k] = this.px[k];
        this.oy[k] = this.py[k];
        // Root heavier (1.3x), tip lighter (0.8x).
        const weight = 1.3 - (0.5 * i) / (n - 1);
        // The breeze bends the strand a little more towards the tip.
        const sway = breeze * (0.7 + (0.6 * i) / (n - 1));
        this.px[k] += vx + sway * dt2;
        this.py[k] += vy + GRAVITY * scale * weight * dt2;
        if (this.py[k] > lowest) lowest = this.py[k];
      }

      // 2. Pull neighbours back to their fixed gap (twice, to settle).
      const gap = this.segment[s];
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n - 1; i++) {
          const a = base + i;
          const b = a + 1;
          const dx = this.px[b] - this.px[a];
          const dy = this.py[b] - this.py[a];
          const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
          const fix = ((d - gap) / d) * 0.5;
          this.px[a] += dx * fix;
          this.py[a] += dy * fix;
          this.px[b] -= dx * fix;
          this.py[b] -= dy * fix;
        }
      }

      // 3. Landed: draw it into the pile, then swap the last strand into its
      //    slot so the live list stays packed.
      if (lowest >= this.floor[s]) {
        this.land(s);
        this.removeAt(s);
        s--; // The swapped-in strand needs updating too.
      }
    }
  },

  // Draws strand s lying on the floor into the pile layer.
  land(s) {
    const n = this.points[s];
    const base = s * MAX_POINTS;
    const floorY = this.floor[s];
    // Squash the strand towards the floor line so it reads as lying down.
    let lowest = -Infinity;
    for (let i = 0; i < n; i++) lowest = Math.max(lowest, this.py[base + i]);
    for (let i = 0; i < n; i++) {
      this.py[base + i] = floorY + (this.py[base + i] - lowest) * LYING_FLATNESS;
    }
    drawStrand(this.pile.drawingContext, this, s);
    this.landed++;
  },

  removeAt(s) {
    const last = --this.count;
    if (s === last) return;
    const from = last * MAX_POINTS;
    const to = s * MAX_POINTS;
    for (let i = 0; i < MAX_POINTS; i++) {
      this.px[to + i] = this.px[from + i];
      this.py[to + i] = this.py[from + i];
      this.ox[to + i] = this.ox[from + i];
      this.oy[to + i] = this.oy[from + i];
    }
    this.points[s] = this.points[last];
    this.segment[s] = this.segment[last];
    this.width[s] = this.width[last];
    this.floor[s] = this.floor[last];
    this.phase[s] = this.phase[last];
    this.colour[s] = this.colour[last];
  },

  // The pile first, then the strands still in the air.
  draw() {
    const ctx = drawingContext;
    if (this.pile && this.landed > 0 && this.pileOpacity > 0) {
      ctx.globalAlpha = this.pileOpacity;
      image(this.pile, 0, 0);
      ctx.globalAlpha = 1;
    }
    for (let s = 0; s < this.count; s++) drawStrand(ctx, this, s);
  },
};

// Draws strand s as a smooth curve through its points, straight onto a
// canvas context (much faster than p5's shape functions for thousands).
function drawStrand(ctx, strands, s) {
  const n = strands.points[s];
  const base = s * MAX_POINTS;
  const px = strands.px;
  const py = strands.py;

  ctx.strokeStyle = strands.colour[s];
  ctx.lineWidth = strands.width[s];
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px[base], py[base]);
  // Curve through the midpoints between points: a smooth, cheap spline.
  for (let i = 1; i < n - 1; i++) {
    const mx = (px[base + i] + px[base + i + 1]) / 2;
    const my = (py[base + i] + py[base + i + 1]) / 2;
    ctx.quadraticCurveTo(px[base + i], py[base + i], mx, my);
  }
  ctx.lineTo(px[base + n - 1], py[base + n - 1]);
  ctx.stroke();
}

// The sampled hair colour, made a little lighter or darker per strand,
// slightly see-through so overlapping strands build up like real hair.
function strandColour(rgb) {
  const shade = 1 + random(-COLOUR_VARIATION, COLOUR_VARIATION);
  const [r, g, b] = rgb.map((c) => Math.round(Math.min(255, c * shade)));
  return `rgba(${r}, ${g}, ${b}, ${random(0.75, 0.95).toFixed(2)})`;
}
