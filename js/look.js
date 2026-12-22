// look.js: the faded-mirror treatment.
//
// Drawn over the camera picture but under the strands and the text, so the
// falling hair is the only strong mark on screen:
//   colour    turned down to about 20%, like an old photograph
//   vignette  the edges darken softly
//   grain     fine film grain that shifts a dozen times a second

const COLOUR_KEPT = 0.2;
const VIGNETTE_STRENGTH = 0.45;
const GRAIN_STRENGTH = 0.09;
const GRAIN_TILE = 256; // px; the pattern repeats, shifted at random
const GRAIN_PER_SECOND = 12;

const Look = {
  grain: null, // CanvasPattern of random greys
  grainAge: 1,
  shiftX: 0,
  shiftY: 0,

  setup() {
    const tile = makeLayer(GRAIN_TILE, GRAIN_TILE);
    const ctx = tile.drawingContext;
    const noise = ctx.createImageData(GRAIN_TILE, GRAIN_TILE);
    for (let i = 0; i < noise.data.length; i += 4) {
      noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = Math.random() * 255;
      noise.data[i + 3] = 255;
    }
    ctx.putImageData(noise, 0, 0);
    this.grain = drawingContext.createPattern(tile.elt, 'repeat');
  },

  draw(dt) {
    const ctx = drawingContext;
    ctx.save();

    // Laying grey over the picture in 'saturation' mode removes its colour
    // and keeps its light. (Canvas filters would be simpler, but not every
    // browser has them.)
    ctx.globalCompositeOperation = 'saturation';
    ctx.globalAlpha = 1 - COLOUR_KEPT;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const reach = Math.hypot(width, height) / 2;
    const shade = ctx.createRadialGradient(width / 2, height / 2, reach * 0.45, width / 2, height / 2, reach);
    shade.addColorStop(0, 'rgba(14, 13, 12, 0)');
    shade.addColorStop(0.5, `rgba(14, 13, 12, ${VIGNETTE_STRENGTH * 0.3})`);
    shade.addColorStop(1, `rgba(14, 13, 12, ${VIGNETTE_STRENGTH})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);

    this.grainAge += dt;
    if (this.grainAge > 1 / GRAIN_PER_SECOND) {
      this.grainAge = 0;
      this.shiftX = Math.floor(Math.random() * GRAIN_TILE);
      this.shiftY = Math.floor(Math.random() * GRAIN_TILE);
    }
    ctx.globalCompositeOperation = 'overlay'; // keeps the overall brightness
    ctx.globalAlpha = GRAIN_STRENGTH;
    ctx.translate(-this.shiftX, -this.shiftY);
    ctx.fillStyle = this.grain;
    ctx.fillRect(0, 0, width + GRAIN_TILE, height + GRAIN_TILE);

    ctx.restore();
  },
};

// Sharpness. High-density screens get up to 2x the pixels so text and
// strands are crisp, within a pixel budget. If the frame rate stays low the
// piece drops to 1x for good: smooth matters more than sharp.
const MAX_PIXELS = 4500000;
const LOW_FPS = 28;
const LOW_FPS_SECONDS = 4;

const Sharpness = {
  dropped: false,
  lowFor: 0,

  best() {
    if (this.dropped) return 1;
    const budget = Math.sqrt(MAX_PIXELS / Math.max(1, windowWidth * windowHeight));
    return Math.max(1, Math.min(window.devicePixelRatio || 1, 2, budget));
  },

  // Call every frame. Returns true once, when it's time to drop.
  shouldDrop(dt, fps) {
    if (this.dropped || pixelDensity() <= 1 || fps === 0) return false;
    this.lowFor = fps < LOW_FPS ? this.lowFor + dt : 0;
    if (this.lowFor < LOW_FPS_SECONDS) return false;
    this.dropped = true;
    return true;
  },
};
