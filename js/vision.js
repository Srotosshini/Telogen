// vision.js: the only module that runs machine learning.
//
// Every frame we draw a small (320 px wide) mirrored copy of the camera feed,
// and ml5's body segmentation model keeps reading that copy and telling us,
// pixel by pixel, how likely it is that the pixel belongs to a person.
// Everything else in the piece reads only what this module exposes:
//
//   Vision.present   true when someone is standing in front of the mirror
//   Vision.mask      p5.Image, white, with the person as opaque alpha
//   Vision.alpha     Float32Array, the same mask as numbers from 0 to 1
//   Vision.bodyBox   { x, y, w, h } around the person, in 0..1 of the frame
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

// Someone counts as present when at least this share of the frame is person.
const PRESENCE_MIN_SHARE = 0.03;

const Vision = {
  segmenter: null,
  input: null, // p5.Graphics: the small mirrored copy the model reads
  w: 0,
  h: 0,
  smoothed: null, // Float32Array: mask after blending across frames
  alpha: null, // Float32Array: mask after the soft threshold
  mask: null,
  present: false,
  bodyBox: null,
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
    this.input = createGraphics(this.w, this.h);
    this.input.pixelDensity(1);
    this.smoothed = new Float32Array(this.w * this.h);
    this.alpha = new Float32Array(this.w * this.h);
    this.mask = createImage(this.w, this.h);

    this.update(camera);
    this.segmenter.detectStart(this.input, (result) => this.onSegmentation(result));
    this.started = true;
  },

  // Called every frame: refresh the small copy the model is reading.
  update(camera) {
    camera.drawMirrored(this.input, 0, 0, this.w, this.h);
  },

  // ml5 calls this each time it finishes segmenting a frame.
  onSegmentation(result) {
    // With nobody in frame the model returns no mask at all. We treat that as
    // "no person anywhere", so the old mask fades out instead of freezing.
    const data = result.imageData ? result.imageData.data : null;
    if (data && (result.imageData.width !== this.w || result.imageData.height !== this.h)) {
      return; // Unexpected size: skip this one rather than misalign the mask.
    }

    const n = this.w * this.h;
    const keep = MASK_PREVIOUS_WEIGHT;
    let personPixels = 0;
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

      if (s > 0.5) {
        personPixels++;
        const x = i % this.w;
        const y = (i - x) / this.w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    this.mask.updatePixels();

    this.present = personPixels / n >= PRESENCE_MIN_SHARE;
    this.bodyBox = this.present
      ? {
          x: minX / this.w,
          y: minY / this.h,
          w: (maxX - minX + 1) / this.w,
          h: (maxY - minY + 1) / this.h,
        }
      : null;
    this.maskUpdates++;
  },
};

// 0 below lo, 1 above hi, and a smooth S-curve in between.
function smoothstep(lo, hi, v) {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
