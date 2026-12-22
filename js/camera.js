// camera.js: the webcam, mirrored.
//
// Owns the video element and knows how to draw it as a mirror image, scaled
// to cover a rectangle. Nothing in here is ever stored or sent anywhere: the
// frames only live in the browser's video element.
//
// It also keeps the clean plate: a picture of the empty room, used to fill
// the space the body leaves as it narrows.
//
// The plate learns continuously. Each time the vision model finishes a
// frame, wherever its mask is sure there is no person, a little of *that same
// frame* is blended into the plate. (Using the live frame instead would let
// the plate learn someone in the moment before the mask catches up with
// them.) So the plate captures the whole room whenever nobody is in view,
// keeps up with slow light changes, and never learns the person.

// Parts of the room the plate has never seen empty (someone was already
// standing there when the page opened) are filled in a second way: each row
// is bridged with the room colours on either side of the gap. That's soft
// and approximate, but much better than a ghost of the person.

// How much of each masked frame goes into the plate (0..1).
// Higher adapts to light changes faster.
const PLATE_LEARN_RATE = 0.25;

// A spot counts as seen only after this many person-free looks. Each look
// replaces 25% of what was there, so after 12 about 97% of it is new. Any
// sooner and the plate would still hold a faint picture of the person.
const PLATE_LOOKS_NEEDED = 12;

const Camera = {
  video: null, // <video> element, never added to the page
  problem: null, // why there's no camera, in words for the viewer
  plate: null, // p5.Graphics: the empty room, mirrored, at camera resolution
  plateScratch: null, // p5.Graphics: reused while updating the plate
  plateSmall: null, // p5.Graphics: the plate shrunk to the mask's size
  plateFill: null, // p5.Image: bridged colours where the room was never seen

  // Asks for the camera. If that fails, `problem` says why in plain words.
  async setup() {
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true; // Or phones open the video full screen.
    try {
      el.srcObject = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      this.video = el;
      await el.play();
    } catch (err) {
      console.warn('camera problem', err);
      this.video = null;
      this.problem =
        err.name === 'NotAllowedError'
          ? 'The camera is blocked. Allow it in your browser, then try again.'
          : err.name === 'NotReadableError'
            ? 'The camera is busy in another app. Close that app, then try again.'
            : 'No camera was found. This piece needs one to be a mirror.';
    }
  },

  // True once the camera is delivering real frames with a known size.
  get ready() {
    return Boolean(this.video && this.video.readyState >= 2 && this.video.videoWidth > 0);
  },

  get width() {
    return this.video.videoWidth;
  },

  get height() {
    return this.video.videoHeight;
  },

  // The rectangle that makes the video fill a w x h area with no bars,
  // cropping whichever sides overflow (like CSS object-fit: cover).
  coverRect(w, h) {
    const scale = Math.max(w / this.width, h / this.height);
    const dw = this.width * scale;
    const dh = this.height * scale;
    return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
  },

  // Draws the video flipped left-to-right, so it behaves like a mirror.
  // `g` is the canvas (or a p5.Graphics) to draw onto.
  drawMirrored(g, x, y, w, h) {
    g.push();
    g.translate(x + w, y);
    g.scale(-1, 1);
    g.drawingContext.drawImage(this.video, 0, 0, w, h);
    g.pop();
  },

  // Called by vision each time a mask is ready. `frame` is the mirrored
  // full-resolution frame the mask was made from; `safeMask` is a p5.Image
  // whose alpha is 1 where it's safe to learn.
  learnPlate(frame, safeMask) {
    const w = frame.width;
    const h = frame.height;

    if (!this.plate) {
      this.plate = makeLayer(w, h);
      this.plateScratch = makeLayer(w, h);
      // Best guess until we've seen the room: the very first frame.
      this.plate.image(frame, 0, 0);
      return;
    }

    // Scratch = the frame, cut down to the safe (person-free) areas.
    const s = this.plateScratch;
    s.clear();
    s.image(frame, 0, 0);
    maskLayer(s, safeMask);

    // Blend a little of it into the plate.
    this.plate.drawingContext.globalAlpha = PLATE_LEARN_RATE;
    this.plate.image(s, 0, 0);
    this.plate.drawingContext.globalAlpha = 1;
  },

  // Rebuilds plateFill at the mask's size. `looks` counts, per mask
  // pixel, how often the plate has learned the empty room there. A pixel
  // with too few looks is unseen. Every unseen run in a
  // row is filled with a blend from the seen colour on its left to the one
  // on its right; seen pixels stay transparent so the real plate shows.
  updatePlateFill(looks, w, h) {
    if (!this.plate) return;
    if (!this.plateSmall) {
      this.plateSmall = makeLayer(w, h);
      this.plateFill = createImage(w, h);
    }
    this.plateSmall.clear();
    this.plateSmall.image(this.plate, 0, 0, w, h);
    const src = this.plateSmall.drawingContext.getImageData(0, 0, w, h).data;

    this.plateFill.loadPixels();
    const out = this.plateFill.pixels;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      let x = 0;
      while (x < w) {
        if (looks[row + x] >= PLATE_LOOKS_NEEDED) {
          out[(row + x) * 4 + 3] = 0;
          x++;
          continue;
        }
        // An unseen run from x0 up to (not including) x1.
        const x0 = x;
        while (x < w && looks[row + x] < PLATE_LOOKS_NEEDED) x++;
        const x1 = x;
        const left = x0 > 0 ? (row + x0 - 1) * 4 : -1;
        const right = x1 < w ? (row + x1) * 4 : -1;
        for (let k = x0; k < x1; k++) {
          const o = (row + k) * 4;
          if (left < 0 && right < 0) {
            out[o + 3] = 0; // Nothing known on this row: leave it.
            continue;
          }
          const t = left < 0 ? 1 : right < 0 ? 0 : (k - x0 + 1) / (x1 - x0 + 1);
          for (let c = 0; c < 3; c++) {
            const a = left < 0 ? src[right + c] : src[left + c];
            const b = right < 0 ? src[left + c] : src[right + c];
            out[o + c] = a + (b - a) * t;
          }
          out[o + 3] = 255;
        }
      }
    }
    this.plateFill.updatePixels();
  },
};

// An offscreen layer, at 1:1 pixels unless a density is given.
function makeLayer(w, h, density = 1) {
  const g = createGraphics(w, h);
  g.pixelDensity(density);
  return g;
}

// Keeps only the parts of `layer` where `mask` is opaque, stretching the
// (smaller) mask over the whole layer. Canvas does this on the GPU.
function maskLayer(layer, mask) {
  const ctx = layer.drawingContext;
  ctx.globalCompositeOperation = 'destination-in';
  layer.image(mask, 0, 0, layer.width, layer.height);
  ctx.globalCompositeOperation = 'source-over';
}
