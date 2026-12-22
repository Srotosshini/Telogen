// vision.js: the only module that runs machine learning.
//
// We hand ml5's body segmentation model a small (320 px wide) mirrored copy
// of one camera frame, and it tells us, pixel by pixel, how likely it is that
// the pixel belongs to a person. As soon as it answers, we take the next
// frame. A full-size copy of the same frame is kept alongside, so the clean
// plate can learn from exactly the frame the mask describes.
// Everything else in the piece reads only what this module exposes:
//
// If several people are in view, everything below is about the largest one;
// the others stay in the picture untouched.
//
//   Vision.present   true when someone is standing in front of the mirror
//   Vision.mask      p5.Image, white, with the person as opaque alpha
//   Vision.alpha     Float32Array, the same mask as numbers from 0 to 1
//   Vision.bodyBox   { x, y, w, h } around the person, in 0..1 of the frame
//   Vision.centreX   the person's centre line, in 0..1 of the frame width
//   Vision.safeMask  p5.Image, opaque where it's safe to learn the clean plate
//   Vision.coverMask p5.Image, opaque over the person plus a margin
//   Vision.plateSeen share of the room the clean plate has seen empty (0..1)
//   Vision.head      { x, y, w, source } the head: centre x, top y and width
//                    in 0..1 of the frame; source is 'face' or 'mask'
//   Vision.headTop   { x, y } the top of the head, same units
//   Vision.hairColor [r, g, b] sampled from just above the face
//   Vision.topAt(x)  the top edge of the silhouette at column x (0..1)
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

// The person mask is grown by this many pixels (at 320 px wide) for the safe
// and cover masks. The margin absorbs the mask lagging a moving body, so the
// clean plate never learns an arm or a strand of hair.
const SAFETY_MARGIN = 5;

// Someone counts as present when at least this share of the frame is person.
const PRESENCE_MIN_SHARE = 0.03;

// Face mesh runs on a larger copy than segmentation, because a face is a
// small part of the frame. It doesn't need every frame: the head moves
// slowly, so it runs about ten times a second to leave room for the mask.
const FACE_WIDTH = 480;
const FACE_INTERVAL_MS = 100;
// A lost face is forgotten at once; this only covers slow machines, where
// the next reading can take a second or more.
const FACE_STALE_MS = 2000;

const Vision = {
  segmenter: null,
  input: null, // p5.Graphics: the small mirrored copy the model reads
  frame: null, // p5.Graphics: the same frame at full size, for the plate
  camera: null,
  w: 0,
  h: 0,
  smoothed: null, // Float32Array: mask after blending across frames
  alpha: null, // Float32Array: mask after the soft threshold
  mask: null,
  present: false,
  bodyBox: null,
  centreX: 0.5,
  safeMask: null,
  coverMask: null,
  plateSeen: 0,
  looks: null, // Uint8Array: person-free looks the plate has had, per pixel
  grown: null, // Float32Array: everyone's mask, grown
  grownOwn: null, // Float32Array: the followed person's mask, grown
  grownTmp: null,
  own: null, // Uint8Array: 1 where the mask belongs to the followed person
  wasOwn: null,
  ownSmoothed: null, // Float32Array: `smoothed` with everyone else removed
  labels: null, // Int32Array and stack: scratch for telling people apart
  stack: null,
  faceMesher: null,
  faceInput: null, // p5.Graphics: the mirrored copy face mesh reads
  face: null, // latest face, { x0, x1, foreheadY } in 0..1, or null
  faceTime: -Infinity,
  topEdge: null, // Int16Array: per mask column, first person row, or -1
  head: null,
  headTop: null,
  hairColor: null,
  started: false,
  maskUpdates: 0, // counts mask updates, for the rate shown in debug

  // Called from p5's preload(), so the sketch waits for the model to load.
  preload() {
    this.segmenter = ml5.bodySegmentation('SelfieSegmentation', { maskType: 'person' });
    this.faceMesher = ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, flipped: false });
    // Browsers hide errors from scripts on other sites, so listen directly.
    this.segmenter.ready.catch(onLoadProblem);
    this.faceMesher.ready.catch(onLoadProblem);
  },

  // Called once the camera is delivering frames, when we know its size.
  start(camera) {
    this.w = VISION_WIDTH;
    this.h = Math.round((VISION_WIDTH * camera.height) / camera.width);
    this.camera = camera;
    this.input = makeLayer(this.w, this.h);
    this.frame = makeLayer(camera.width, camera.height);
    this.smoothed = new Float32Array(this.w * this.h);
    this.alpha = new Float32Array(this.w * this.h);
    this.mask = createImage(this.w, this.h);
    this.safeMask = createImage(this.w, this.h);
    this.coverMask = createImage(this.w, this.h);
    this.looks = new Uint8Array(this.w * this.h);
    this.grown = new Float32Array(this.w * this.h);
    this.grownOwn = new Float32Array(this.w * this.h);
    this.grownTmp = new Float32Array(this.w * this.h);
    this.own = new Uint8Array(this.w * this.h);
    this.wasOwn = new Uint8Array(this.w * this.h);
    this.ownSmoothed = new Float32Array(this.w * this.h);
    this.labels = new Int32Array(this.w * this.h);
    this.stack = new Int32Array(this.w * this.h);
    this.topEdge = new Int16Array(this.w).fill(-1);
    this.faceInput = makeLayer(FACE_WIDTH, Math.round((FACE_WIDTH * camera.height) / camera.width));

    this.takeFrame();
    this.segmenter.detectStart(this.input, (result) => this.onSegmentation(result));
    this.faceLoop();
    this.started = true;
  },

  // Runs face mesh about ten times a second, forever.
  async faceLoop() {
    for (;;) {
      const g = this.faceInput;
      this.camera.drawMirrored(g, 0, 0, g.width, g.height);
      if (this.bodyBox) {
        // Blank out everything beside the followed person, so face mesh
        // can't pick someone else's face.
        const left = (this.bodyBox.x - 0.03) * g.width;
        const right = (this.bodyBox.x + this.bodyBox.w + 0.03) * g.width;
        g.drawingContext.fillStyle = '#000';
        if (left > 0) g.drawingContext.fillRect(0, 0, left, g.height);
        if (right < g.width) g.drawingContext.fillRect(right, 0, g.width - right, g.height);
      }
      try {
        const faces = await this.faceMesher.detect(g);
        this.onFace(faces[0], g.width, g.height);
      } catch (err) {
        console.warn('face mesh failed on a frame', err);
      }
      await new Promise((resolve) => setTimeout(resolve, FACE_INTERVAL_MS));
    }
  },

  // Keeps just what we need from a face: its left and right edges, and the
  // top of the forehead (keypoint 10 in the face mesh), all in 0..1.
  onFace(face, w, h) {
    if (!face) {
      this.face = null;
      return;
    }
    this.face = {
      x0: face.box.xMin / w,
      x1: face.box.xMax / w,
      foreheadY: face.keypoints[10].y / h,
    };
    this.faceTime = millis();
  },

  // Copies the current camera frame for the model to read next, at both
  // sizes. Both copies come from the same instant, so they always match.
  takeFrame() {
    this.camera.drawMirrored(this.input, 0, 0, this.w, this.h);
    this.camera.drawMirrored(this.frame, 0, 0, this.frame.width, this.frame.height);
  },

  // ml5 calls this each time it finishes segmenting a frame.
  onSegmentation(result) {
    // With nobody in frame the model returns no mask at all. We treat that as
    // "no person anywhere", so the old mask fades out instead of freezing.
    const data = result.imageData ? result.imageData.data : null;
    if (data && (result.imageData.width !== this.w || result.imageData.height !== this.h)) {
      this.takeFrame();
      return; // Unexpected size: skip this one rather than misalign the mask.
    }

    const n = this.w * this.h;
    const keep = MASK_PREVIOUS_WEIGHT;
    let personPixels = 0;
    let weightSum = 0;
    let weightedX = 0;
    let minX = this.w;
    let minY = this.h;
    let maxX = -1;
    let maxY = -1;

    this.mask.loadPixels();
    const out = this.mask.pixels;

    for (let i = 0; i < n; i++) {
      // The model's confidence for this pixel, 0..255 in the red channel.
      const fresh = data ? data[i * 4] / 255 : 0;
      this.smoothed[i] = keep * this.smoothed[i] + (1 - keep) * fresh;
    }
    this.followLargest();

    for (let i = 0; i < n; i++) {
      const s = this.ownSmoothed[i];

      const a = smoothstep(MASK_EDGE_LOW, MASK_EDGE_HIGH, s);
      this.alpha[i] = a;

      out[i * 4] = 255;
      out[i * 4 + 1] = 255;
      out[i * 4 + 2] = 255;
      out[i * 4 + 3] = a * 255;

      const x = i % this.w;
      weightSum += a;
      weightedX += a * x;

      if (s > 0.5) {
        personPixels++;
        const y = (i - x) / this.w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    this.mask.updatePixels();
    this.updateMargins();

    this.present = personPixels / n >= PRESENCE_MIN_SHARE;
    this.bodyBox = this.present
      ? {
          x: minX / this.w,
          y: minY / this.h,
          w: (maxX - minX + 1) / this.w,
          h: (maxY - minY + 1) / this.h,
        }
      : null;
    if (weightSum > 0) this.centreX = weightedX / weightSum / this.w;
    this.maskUpdates++;

    this.findTopEdge();
    this.findHead();
    if (this.head) this.sampleHairColor();

    // The plate learns from the frame this mask was made from, then we hand
    // the model the next frame.
    this.camera.learnPlate(this.frame, this.safeMask);
    this.camera.updatePlateFill(this.looks, this.w, this.h);
    this.takeFrame();
  },

  // For every column of the mask, the first row (from the top) that is
  // person, or -1 if the column is empty. That's the silhouette's top edge.
  findTopEdge() {
    for (let x = 0; x < this.w; x++) {
      let top = -1;
      for (let y = 0; y < this.h; y++) {
        if (this.alpha[y * this.w + x] > 0.5) {
          top = y;
          break;
        }
      }
      this.topEdge[x] = top;
    }
  },

  // Top edge of the silhouette at x (0..1), in 0..1, or null if no one's there.
  topAt(x) {
    const col = Math.min(this.w - 1, Math.max(0, Math.round(x * (this.w - 1))));
    const top = this.topEdge[col];
    return top < 0 ? null : top / this.h;
  },

  // Works out where the head is. With a recent face, the head spans the
  // face's width and its top is the highest point of the silhouette above
  // it: the top of the hair, a hijab, a cap, or a bald head alike. With no
  // face (someone turned away), the head is the highest part of the
  // silhouette. The result is smoothed so it doesn't jitter.
  findHead() {
    if (!this.present) {
      this.head = null;
      this.headTop = null;
      return;
    }

    let found = null;
    const faceFresh = this.face && millis() - this.faceTime < FACE_STALE_MS;

    if (faceFresh) {
      const c0 = Math.max(0, Math.floor(this.face.x0 * this.w));
      const c1 = Math.min(this.w - 1, Math.ceil(this.face.x1 * this.w));
      let top = Infinity;
      for (let c = c0; c <= c1; c++) {
        if (this.topEdge[c] >= 0 && this.topEdge[c] < top) top = this.topEdge[c];
      }
      if (top !== Infinity) {
        found = {
          x: (this.face.x0 + this.face.x1) / 2,
          y: top / this.h,
          w: (this.face.x1 - this.face.x0) * 1.15,
          source: 'face',
        };
      }
    }

    if (!found) {
      // Highest column of the silhouette, then widen left and right while
      // the edge stays within a head's height of it.
      let best = -1;
      for (let x = 0; x < this.w; x++) {
        const t = this.topEdge[x];
        if (t >= 0 && (best < 0 || t < this.topEdge[best])) best = x;
      }
      const limit = this.topEdge[best] + this.bodyBox.h * this.h * 0.12;
      let left = best;
      let right = best;
      while (left > 0 && this.topEdge[left - 1] >= 0 && this.topEdge[left - 1] <= limit) left--;
      while (right < this.w - 1 && this.topEdge[right + 1] >= 0 && this.topEdge[right + 1] <= limit) right++;
      found = {
        x: (left + right + 1) / 2 / this.w,
        y: this.topEdge[best] / this.h,
        w: (right - left + 1) / this.w,
        source: 'mask',
      };
    }

    if (!this.head) {
      this.head = found;
    } else {
      const k = 0.4; // How far to move towards the new estimate each update.
      this.head.x += (found.x - this.head.x) * k;
      this.head.y += (found.y - this.head.y) * k;
      this.head.w += (found.w - this.head.w) * k;
      this.head.source = found.source;
    }
    this.headTop = { x: this.head.x, y: this.head.y };
  },

  // Samples the colour of whatever is on top of the head, from the same
  // full-size frame the mask came from. With a face, that's the band between
  // the top of the head and the forehead; without one, just below the top
  // edge. Strands take this colour, so they look like the viewer's own.
  sampleHairColor() {
    let y = (this.topAt(this.head.x) ?? this.head.y) + 0.05;
    // Only trust the face if the head came from it: with several people in
    // view, face mesh may be looking at someone else.
    if (this.face && this.head.source === 'face') {
      y = (this.head.y + this.face.foreheadY) / 2;
    }
    const f = this.frame;
    const size = Math.max(4, Math.round(f.width * 0.02));
    const px = Math.round(this.head.x * f.width - size / 2);
    const py = Math.round(y * f.height - size / 2);
    if (px < 0 || py < 0 || px + size > f.width || py + size > f.height) return;

    const pixels = f.drawingContext.getImageData(px, py, size, size).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      sum[0] += pixels[i];
      sum[1] += pixels[i + 1];
      sum[2] += pixels[i + 2];
    }
    const count = pixels.length / 4;
    const sample = sum.map((s) => s / count);

    if (!this.hairColor) {
      this.hairColor = sample;
    } else {
      // Drift slowly towards new samples, so one odd frame doesn't show.
      this.hairColor = this.hairColor.map((c, i) => c + (sample[i] - c) * 0.2);
    }
  },

  // Keeps only the largest connected person in `ownSmoothed`. The person
  // already being followed gets a head start, so the piece doesn't hop
  // between two people of about the same size.
  followLargest() {
    const { w, h, smoothed, labels, stack } = this;
    [this.own, this.wasOwn] = [this.wasOwn, this.own];
    labels.fill(0);
    let best = 0;
    let bestScore = 0;
    let label = 0;

    for (let start = 0; start < labels.length; start++) {
      if (labels[start] || smoothed[start] <= MASK_EDGE_LOW) continue;
      // Flood outwards from here, labelling everything that touches.
      label++;
      let score = 0;
      let top = 0;
      stack[top++] = start;
      labels[start] = label;
      while (top > 0) {
        const i = stack[--top];
        score += this.wasOwn[i] ? 1.5 : 1;
        const x = i % w;
        if (x > 0) top = visit(i - 1, top);
        if (x < w - 1) top = visit(i + 1, top);
        if (i >= w) top = visit(i - w, top);
        if (i < w * (h - 1)) top = visit(i + w, top);
      }
      if (score > bestScore) {
        bestScore = score;
        best = label;
      }
    }

    function visit(i, top) {
      if (!labels[i] && smoothed[i] > MASK_EDGE_LOW) {
        labels[i] = label;
        stack[top++] = i;
      }
      return top;
    }

    for (let i = 0; i < labels.length; i++) {
      this.own[i] = best > 0 && labels[i] === best ? 1 : 0;
      this.ownSmoothed[i] = this.own[i] ? smoothed[i] : 0;
    }
  },

  // Builds the safe and cover masks from the person mask grown outward by
  // SAFETY_MARGIN, and records where the plate has now seen the empty room.
  updateMargins() {
    growMax(this.smoothed, this.grown, this.grownTmp, this.w, this.h, SAFETY_MARGIN);

    // The plate must learn nobody, but only the followed person is erased
    // and redrawn, so the cover is grown from their mask alone.
    const everyone = this.grown;
    const own = this.grownOwn;
    growMax(this.ownSmoothed, own, this.grownTmp, this.w, this.h, SAFETY_MARGIN);

    this.safeMask.loadPixels();
    this.coverMask.loadPixels();
    const safe = this.safeMask.pixels;
    const cover = this.coverMask.pixels;
    let seenCount = 0;

    for (let i = 0; i < this.grown.length; i++) {
      // Fully safe only where even the grown mask is near zero.
      const ok = 1 - smoothstep(0.05, 0.25, everyone[i]);
      safe[i * 4] = safe[i * 4 + 1] = safe[i * 4 + 2] = 255;
      safe[i * 4 + 3] = ok * 255;
      cover[i * 4] = cover[i * 4 + 1] = cover[i * 4 + 2] = 255;
      cover[i * 4 + 3] = smoothstep(0.05, 0.25, own[i]) * 255;

      if (ok > 0.9 && this.looks[i] < PLATE_LOOKS_NEEDED) this.looks[i]++;
      if (this.looks[i] >= PLATE_LOOKS_NEEDED) seenCount++;
    }

    this.safeMask.updatePixels();
    this.coverMask.updatePixels();
    this.plateSeen = seenCount / this.grown.length;
  },
};

// Grows bright regions of `src` by `r` pixels: each output pixel is the
// largest value within r pixels of it. Done as a horizontal pass then a
// vertical pass, which is much cheaper than checking a whole square.
function growMax(src, out, tmp, w, h, r) {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let m = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let k = x0; k <= x1; k++) if (src[row + k] > m) m = src[row + k];
      tmp[row + x] = m;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let m = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let k = y0; k <= y1; k++) if (tmp[k * w + x] > m) m = tmp[k * w + x];
      out[y * w + x] = m;
    }
  }
}

// 0 below lo, 1 above hi, and a smooth S-curve in between.
function smoothstep(lo, hi, v) {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
