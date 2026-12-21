// camera.js: the webcam, mirrored.
//
// Owns the video element and knows how to draw it as a mirror image, scaled
// to cover a rectangle. Nothing in here is ever stored or sent anywhere: the
// frames only live in the browser's video element.
//
// Stage 2 adds the clean plate (a frame of the empty room) here.

const Camera = {
  video: null,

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
};
