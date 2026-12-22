// sketch.js: wires the modules together.
//
// Stage 3 (head and strands): strands fall from the head and pile up on the
// floor. Until the timeline arrives in stage 4, keys drive everything.
//
// Keys: D debug overlay · R reset
// Test keys until stage 4: N narrowing on/off · S shedding on/off ·
// B burst of 500 strands · hold P to see the clean plate

const BACKGROUND = [14, 13, 12];

// Test shedding rate for the S key, strands per second.
const TEST_SHED_RATE = 25;
let testShedding = false;

function preload() {
  Vision.preload(); // p5 waits here until the model has loaded.
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  Camera.setup();
  Strands.resize(width, height);
}

function draw() {
  background(BACKGROUND);
  Overlay.measure();

  if (!Camera.ready) {
    Overlay.message('waiting for camera · allow camera access to begin');
    return;
  }

  if (!Vision.started) Vision.start(Camera);
  const dt = deltaTime / 1000;
  Body.update(dt);

  const r = Camera.coverRect(width, height);
  if (testShedding) Strands.shed(TEST_SHED_RATE, dt, r);
  Strands.update(dt);

  if (keyIsDown(80) && Camera.plate) {
    // P held: show the clean plate on its own, to check it for ghosts.
    image(Camera.plate, r.x, r.y, r.w, r.h);
  } else {
    Body.draw(r);
  }
  Strands.draw();

  Overlay.drawDebug(r);
}

function keyPressed() {
  if (key === 'd' || key === 'D') Overlay.debug = !Overlay.debug;
  if (key === 'n' || key === 'N') Body.target = Body.target > 0 ? 0 : 1;
  if (key === 's' || key === 'S') testShedding = !testShedding;
  if (key === 'b' || key === 'B') burst(500);
  if (key === 'r' || key === 'R') Strands.reset();
}

// Spawns `n` strands at once, for testing performance.
function burst(n) {
  if (!Camera.ready) return;
  const r = Camera.coverRect(width, height);
  for (let i = 0; i < n; i++) Strands.spawn(r);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  Strands.resize(width, height);
}
