// vision.js: the only module that runs machine learning.
//
// We hand ml5's body segmentation model a small (320 px wide) mirrored copy
// of one camera frame, and it tells us, pixel by pixel, how likely it is that
// the pixel belongs to a person. As soon as it answers, we take the next
// frame. A full-size copy of the same frame is kept alongside, so the clean
// plate can learn from exactly the frame the mask describes.
// Everything else in the piece reads only what this module exposes:
//
//   Vision.present   true when someone is standing in front of the mirror
//   Vision.mask      p5.Image, white, with the person as opaque alpha
//   Vision.alpha     Float32Array, the same mask as numbers from 0 to 1
//   Vision.bodyBox   { x, y, w, h } around the person, in 0..1 of the frame
//   Vision.centreX   the person's centre line, in 0..1 of the frame width
//   Vision.safeMask  p5.Image, opaque where it's safe to learn the clean plate
//   Vision.coverMask p5.Image, opaque over the person plus a margin
//   Vision.plateSeen share of the room the clean plate has seen empty (0..1)
//   Vision.headTop   (stage 3) top of the head
//   Vision.hairColor (stage 3) colour sampled from the viewer's hair
//
// The mask is in mirrored coordinates, the same as what the viewer sees.

// Segmentation runs on this width; height follows the camera's aspect ratio.
const VISION_WIDTH = 320;

// Each new mask is blended with the previous one so the edge doesn't
// flicker. 0.6 means the result is 60% last mask, 40% new mask.
const MASK_PREVIOUS_WEIGHT = 0.6;

// Soft threshold on the smoothed mask. Below LOW is background, above HIGH is
// person, and in between fades, which keeps the edge soft but firm.
const MASK_EDGE_LOW = 0.35;
const MASK_EDGE_HIGH = 0.65;

// The person mask is grown by this many pixels (at 320 px wide) for the safe
// and cover masks. The margin absorbs the mask lagging a moving body, so the
// clean plate never learns an arm or a strand of hair.
const SAFETY_MARGIN = 5;

// Someone counts as present when at least this share of the frame is person.
const PRESENCE_MIN_SHARE = 0.03;

const Vision = {
  segmenter: null,
  input: null, // p5.Graphics: the small mirrored copy the model reads
  frame: null, // p5.Graphics: the same frame at full size, for the plate
  camera: null,
  w: 0,
  h: 0,
  smoothed: null, // Float32Array: mask after blending across frames
  alpha: null, // Float32Array: mask after the soft threshold
  mask: null,
  present: false,
  bodyBox: null,
  centreX: 0.5,
  safeMask: null,
  coverMask: null,
  plateSeen: 0,
  seen: null, // Uint8Array: 1 where the plate has learned the empty room
  grown: null, // Float32Array: scratch for growing the mask
  grownTmp: null,
  headTop: null,
  hairColor: null,
  started: false,
  maskUpdates: 0, // counts mask updates, for the rate shown in debug

  // Called from p5's preload(), so the sketch waits for the model to load.
  preload() {
    this.segmenter = ml5.bodySegmentation('SelfieSegmentation', { maskType: 'person' });
  },

  // Called once the camera is delivering frames, when we know its size.
  start(camera) {
    this.w = VISION_WIDTH;
    this.h = Math.round((VISION_WIDTH * camera.height) / camera.width);
    this.camera = camera;
    this.input = makeLayer(this.w, this.h);
    this.frame = makeLayer(camera.width, camera.height);
    this.smoothed = new Float32Array(this.w * this.h);
    this.alpha = new Float32Array(this.w * this.h);
    this.mask = createImage(this.w, this.h);
    this.safeMask = createImage(this.w, this.h);
    this.coverMask = createImage(this.w, this.h);
    this.seen = new Uint8Array(this.w * this.h);
    this.grown = new Float32Array(this.w * this.h);
    this.grownTmp = new Float32Array(this.w * this.h);

    this.takeFrame();
    this.segmenter.detectStart(this.input, (result) => this.onSegmentation(result));
    this.started = true;
  },

  // Copies the current camera frame for the model to read next, at both
  // sizes. Both copies come from the same instant, so they always match.
  takeFrame() {
    this.camera.drawMirrored(this.input, 0, 0, this.w, this.h);
    this.camera.drawMirrored(this.frame, 0, 0, this.frame.width, this.frame.height);
  },

  // ml5 calls this each time it finishes segmenting a frame.
  onSegmentation(result) {
    // With nobody in frame the model returns no mask at all. We treat that as
    // "no person anywhere", so the old mask fades out instead of freezing.
    const data = result.imageData ? result.imageData.data : null;
    if (data && (result.imageData.width !== this.w || result.imageData.height !== this.h)) {
      this.takeFrame();
      return; // Unexpected size: skip this one rather than misalign the mask.
    }

    const n = this.w * this.h;
    const keep = MASK_PREVIOUS_WEIGHT;
    let personPixels = 0;
    let weightSum = 0;
    let weightedX = 0;
    let minX = this.w;
    let minY = this.h;
    let maxX = -1;
    let maxY = -1;

    this.mask.loadPixels();
    const out = this.mask.pixels;

    for (let i = 0; i < n; i++) {
      // The model's confidence for this pixel, 0..255 in the red channel.
      const fresh = data ? data[i * 4] / 255 : 0;
      const s = keep * this.smoothed[i] + (1 - keep) * fresh;
      this.smoothed[i] = s;

      const a = smoothstep(MASK_EDGE_LOW, MASK_EDGE_HIGH, s);
      this.alpha[i] = a;

      out[i * 4] = 255;
      out[i * 4 + 1] = 255;
      out[i * 4 + 2] = 255;
      out[i * 4 + 3] = a * 255;

      const x = i % this.w;
      weightSum += a;
      weightedX += a * x;

      if (s > 0.5) {
        personPixels++;
        const y = (i - x) / this.w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    this.mask.updatePixels();
    this.updateMargins();

    this.present = personPixels / n >= PRESENCE_MIN_SHARE;
    this.bodyBox = this.present
      ? {
          x: minX / this.w,
          y: minY / this.h,
          w: (maxX - minX + 1) / this.w,
          h: (maxY - minY + 1) / this.h,
        }
      : null;
    if (weightSum > 0) this.centreX = weightedX / weightSum / this.w;
    this.maskUpdates++;

    // The plate learns from the frame this mask was made from, then we hand
    // the model the next frame.
    this.camera.learnPlate(this.frame, this.safeMask);
    this.takeFrame();
  },

  // Builds the safe and cover masks from the person mask grown outward by
  // SAFETY_MARGIN, and records where the plate has now seen the empty room.
  updateMargins() {
    growMax(this.smoothed, this.grown, this.grownTmp, this.w, this.h, SAFETY_MARGIN);

    this.safeMask.loadPixels();
    this.coverMask.loadPixels();
    const safe = this.safeMask.pixels;
    const cover = this.coverMask.pixels;
    let seenCount = 0;

    for (let i = 0; i < this.grown.length; i++) {
      // Fully safe only where even the grown mask is near zero.
      const ok = 1 - smoothstep(0.05, 0.25, this.grown[i]);
      safe[i * 4] = safe[i * 4 + 1] = safe[i * 4 + 2] = 255;
      safe[i * 4 + 3] = ok * 255;
      cover[i * 4] = cover[i * 4 + 1] = cover[i * 4 + 2] = 255;
      cover[i * 4 + 3] = (1 - ok) * 255;

      if (ok > 0.9) this.seen[i] = 1;
      seenCount += this.seen[i];
    }

    this.safeMask.updatePixels();
    this.coverMask.updatePixels();
    this.plateSeen = seenCount / this.grown.length;
  },
};

// Grows bright regions of `src` by `r` pixels: each output pixel is the
// largest value within r pixels of it. Done as a horizontal pass then a
// vertical pass, which is much cheaper than checking a whole square.
function growMax(src, out, tmp, w, h, r) {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let m = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let k = x0; k <= x1; k++) if (src[row + k] > m) m = src[row + k];
      tmp[row + x] = m;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let m = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let k = y0; k <= y1; k++) if (tmp[k * w + x] > m) m = tmp[k * w + x];
      out[y * w + x] = m;
    }
  }
}

// 0 below lo, 1 above hi, and a smooth S-curve in between.
function smoothstep(lo, hi, v) {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
