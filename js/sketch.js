// sketch.js: wires the modules together.
//
// Every frame: vision has already updated itself in the background; the
// timeline decides what should be happening; the body, the strands and the
// overlay are drawn in that order.
//
// Keys: D debug overlay · T time 10x faster · R reset
// With the debug overlay on: → skip to the next state ·
// B drop 500 strands (performance test) · hold P to see the clean plate

const BACKGROUND = [14, 13, 12];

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

  // The timeline reads presence and sets everything else.
  Timeline.update(dt, Vision.present, Strands.count + Strands.landed > 0);
  if (Timeline.clearPile) Strands.reset();
  Body.target = Timeline.narrow;
  Strands.pileOpacity = Timeline.pileOpacity;

  // Physics runs at the timeline's speed, so T speeds up the falling too.
  const storyDt = dt * Timeline.speed;
  Body.update(storyDt);
  const r = Camera.coverRect(width, height);
  Strands.shed(Timeline.shedRate, storyDt, r);
  Strands.update(storyDt);

  if (Overlay.debug && keyIsDown(80) && Camera.plate) {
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
  if (key === 't' || key === 'T') Timeline.speed = Timeline.speed === 1 ? 10 : 1;
  if (key === 'r' || key === 'R') Timeline.reset();

  if (!Overlay.debug) return;
  if (keyCode === RIGHT_ARROW) Timeline.skip();
  if (key === 'b' || key === 'B') burst(500);
}

// Drops `n` strands at once, for testing performance.
function burst(n) {
  if (!Camera.ready) return;
  const r = Camera.coverRect(width, height);
  for (let i = 0; i < n; i++) Strands.spawn(r);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  Strands.resize(width, height);
}
