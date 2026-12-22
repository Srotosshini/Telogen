// body.js: draws the mirror, with the person narrowed.
//
// Three layers, all in camera pixels, then scaled together onto the screen:
//   1. The live room.
//   2. The clean plate, only over the person (plus a margin), which erases
//      them from the room.
//   3. The person, cut out by the mask and squeezed horizontally around
//      their own centre line.
// The plate shows only in the strips the narrowed body no longer covers.

// The body gets at most this much narrower (0.12 = 12%).
const NARROW_MAX = 0.12;

// How quickly the narrowing and centre line follow their targets, in
// seconds. Larger is slower and smoother.
const NARROW_EASE_SECONDS = 1.5;
const CENTRE_EASE_SECONDS = 0.3;

const Body = {
  target: 0, // 0..1 of NARROW_MAX; the timeline sets this from stage 4
  amount: 0, // eased version of target, what's actually drawn
  centreX: 0.5, // eased centre line, 0..1 of the frame width
  person: null, // p5.Graphics: the cut-out person
  cover: null, // p5.Graphics: the clean plate cut to the person's area

  // Call once per frame before draw(); dt is seconds since the last frame.
  update(dt) {
    this.amount += (this.target - this.amount) * easeFactor(dt, NARROW_EASE_SECONDS);
    this.centreX += (Vision.centreX - this.centreX) * easeFactor(dt, CENTRE_EASE_SECONDS);
  },

  // Fraction narrower the body is right now, e.g. 0.12.
  get narrowing() {
    return this.amount * NARROW_MAX;
  },

  // Where a point at x (0..1 of the frame) ends up once the body is
  // narrowed. Strands use this so they leave the head where it's drawn.
  mapX(x) {
    return this.centreX + (x - this.centreX) * (1 - this.narrowing);
  },

  // r is the on-screen rectangle the camera image covers.
  draw(r) {
    const w = Camera.width;
    const h = Camera.height;

    push();
    translate(r.x, r.y);
    scale(r.w / w, r.h / h);

    // 1. The live room (and person, for now).
    Camera.drawMirrored(window, 0, 0, w, h);

    // With no narrowing the live frame is already exactly right, so skip
    // the layers. This also keeps the piece cheap while nobody is there.
    if (this.narrowing > 0.001 && Camera.plate) {
      if (!this.person) {
        this.person = makeLayer(w, h);
        this.cover = makeLayer(w, h);
      }

      // 2. Erase the person: the plate, cut to the person plus a margin.
      this.cover.clear();
      this.cover.image(Camera.plate, 0, 0);
      // Where the room has never been seen empty, bridge it instead.
      if (Camera.plateFill) this.cover.image(Camera.plateFill, 0, 0, w, h);
      maskLayer(this.cover, Vision.coverMask);
      image(this.cover, 0, 0);

      // 3. The person, cut out and squeezed around their centre line.
      this.person.clear();
      Camera.drawMirrored(this.person, 0, 0, w, h);
      maskLayer(this.person, Vision.mask);
      const cx = this.centreX * w;
      translate(cx, 0);
      scale(1 - this.narrowing, 1);
      translate(-cx, 0);
      image(this.person, 0, 0);
    }

    pop();
  },
};

// Share of the remaining distance to cover this frame, so that easing takes
// the same time whatever the frame rate.
function easeFactor(dt, seconds) {
  return 1 - Math.exp(-dt / seconds);
}
