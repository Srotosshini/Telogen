// Telogen: sketch.js
//
// Stage 0 (setup): a blank sketch that proves p5 and ml5 both load from the
// live URL. Later stages wire the camera, vision, timeline and render layers
// together here, and draw the four layers in order every frame.

// Expected library versions. These must match the pinned <script> tags in
// index.html; the check below catches the two drifting apart.
const EXPECTED_P5 = '1.11.13';
const EXPECTED_ML5 = '1.5.1';

// Warm off-white from the type spec (#EDE6DA), at 85% opacity.
const INK = [237, 230, 218, 217];
const BACKGROUND = [14, 13, 12];

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  noLoop(); // Nothing moves yet, so draw once and again only on resize.
}

function draw() {
  background(BACKGROUND);

  const lines = [
    'telogen · stage 0',
    libraryStatus('p5', p5.prototype.VERSION, EXPECTED_P5),
    libraryStatus('ml5', ml5Version(), EXPECTED_ML5),
  ];

  noStroke();
  fill(INK);
  textFont('monospace');
  textSize(13);
  textAlign(CENTER, CENTER);
  const lineHeight = 22;
  const top = height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => text(line, width / 2, top + i * lineHeight));
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  redraw();
}

// Returns the loaded ml5 version, 'missing' if ml5 didn't load at all, or
// 'loaded' if ml5 is present but doesn't report a version.
function ml5Version() {
  if (typeof ml5 === 'undefined') return 'missing';
  return ml5.version || 'loaded';
}

// One status line, e.g. "p5 1.11.13 ok" or "ml5 missing".
function libraryStatus(name, found, expected) {
  if (found === 'missing') return `${name} missing`;
  if (found === expected) return `${name} ${found} ok`;
  return `${name} ${found} (expected ${expected})`;
}
