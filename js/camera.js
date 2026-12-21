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

// How much of each masked frame goes into the plate (0..1).
// Higher adapts to light changes faster.
const PLATE_LEARN_RATE = 0.25;

const Camera = {
  video: null,
  plate: null, // p5.Graphics: the empty room, mirrored, at camera resolution
  plateScratch: null, // p5.Graphics: reused while updating the plate

  setup() {
    this.video = createCapture({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
    // p5 adds the <video> to the page; we draw it onto the canvas instead.
    this.video.hide();
  },

  // True once the camera is delivering real frames with a known size.
  get ready() {
    const el = this.video && this.video.elt;
    return Boolean(el && el.readyState >= 2 && el.videoWidth > 0);
  },

  get width() {
    return this.video.elt.videoWidth;
  },

  get height() {
    return this.video.elt.videoHeight;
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
    g.image(this.video, 0, 0, w, h);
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
};

// An offscreen layer at 1:1 pixels.
function makeLayer(w, h) {
  const g = createGraphics(w, h);
  g.pixelDensity(1);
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
