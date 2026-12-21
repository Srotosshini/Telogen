// sketch.js: wires the modules together.
//
// Stage 2 (clean plate and narrowing): the mirror learns the empty room,
// and the body can be narrowed over it. Until the timeline arrives in
// stage 4, the N key switches the narrowing on and off.
//
// Keys: D debug overlay · N narrowing on/off (test) · hold P to see the plate

const BACKGROUND = [14, 13, 12];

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

  if (!Vision.started) Vision.start(Camera);
  Body.update(deltaTime / 1000);

  const r = Camera.coverRect(width, height);
  if (keyIsDown(80) && Camera.plate) {
    // P held: show the clean plate on its own, to check it for ghosts.
    image(Camera.plate, r.x, r.y, r.w, r.h);
  } else {
    Body.draw(r);
  }

  Overlay.drawDebug();
}

function keyPressed() {
  if (key === 'd' || key === 'D') Overlay.debug = !Overlay.debug;
  if (key === 'n' || key === 'N') Body.target = Body.target > 0 ? 0 : 1;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
