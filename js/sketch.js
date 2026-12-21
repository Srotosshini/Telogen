// sketch.js: wires the modules together.
//
// Stage 1 (camera and mask): a mirrored webcam with the body segmentation
// mask shown by dimming everything that isn't the person. The dimming is a
// stage 1 test view only; stage 2 replaces it with the clean plate and the
// narrowing body.
//
// Keys: D toggles the debug overlay.

const BACKGROUND = [14, 13, 12];

// How dark the background gets in the stage 1 test view (0..1).
const TEST_VIEW_DIM = 0.75;

let dimLayer; // p5.Image, black where the mask says "not person"

function preload() {
  Vision.preload(); // p5 waits here until the model has loaded.
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  Camera.setup();
}

function draw() {
  background(BACKGROUND);
  Overlay.measure();

  if (!Camera.ready) {
    Overlay.message('waiting for camera · allow camera access to begin');
    return;
  }

  if (!Vision.started) {
    Vision.start(Camera);
    dimLayer = createImage(Vision.w, Vision.h);
  }
  Vision.update(Camera);

  const r = Camera.coverRect(width, height);
  // In p5's global mode the main canvas's drawing functions live on `window`.
  Camera.drawMirrored(window, r.x, r.y, r.w, r.h);

  drawTestView(r);
  Overlay.drawDebug();
}

// Darkens the background so you can see exactly what the mask thinks is you.
// The mask is 320 px wide; drawing it scaled up softens its edge.
function drawTestView(r) {
  dimLayer.loadPixels();
  const out = dimLayer.pixels;
  const alpha = Vision.alpha;
  for (let i = 0; i < alpha.length; i++) {
    out[i * 4] = 0;
    out[i * 4 + 1] = 0;
    out[i * 4 + 2] = 0;
    out[i * 4 + 3] = (1 - alpha[i]) * TEST_VIEW_DIM * 255;
  }
  dimLayer.updatePixels();
  image(dimLayer, r.x, r.y, r.w, r.h);
}

function keyPressed() {
  if (key === 'd' || key === 'D') Overlay.debug = !Overlay.debug;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
