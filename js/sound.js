// sound.js: optional, off by default, switched with the M key.
//
// Two very quiet layers, both made from filtered noise (no recordings):
//   room tone  a low hum of air, always there while sound is on
//   rustle     a soft, dry brush when a cluster of strands lands
//
// The piece is complete without it. Tone.js is only downloaded the first
// time someone presses M, so silent visitors never pay for it. Browsers also
// only allow sound after a key press or click, which M provides.

const TONE_URL = 'https://cdn.jsdelivr.net/npm/tone@15.1.22/build/Tone.js';

const ROOM_DB = -18;
const RUSTLE_DB = -14;
const FADE_SECONDS = 1.5;

// A rustle plays once this many strands have landed since the last one, and
// never more often than the gap, so heavy shedding stays a texture.
const CLUSTER_SIZE = 6;
const RUSTLE_GAP_SECONDS = 0.45;

const Sound = {
  on: false,
  status: 'off', // 'off', 'loading', 'on' or 'unavailable', for debug
  master: null,
  rustle: null,
  lastLanded: 0,
  waiting: 0, // strands landed since the last rustle
  sinceRustle: 0,
  rustles: 0,

  async toggle() {
    this.on = !this.on;
    if (this.on && !this.master) {
      if (this.status === 'loading') return;
      this.status = 'loading';
      try {
        await this.build();
      } catch (err) {
        console.warn('sound is unavailable', err);
        this.on = false;
        this.status = 'unavailable';
        return;
      }
    }
    if (!this.master) return; // Still loading; build() finishes the job.
    // M may have been pressed again while loading, so read `on` afresh.
    this.master.gain.rampTo(this.on ? 1 : 0, FADE_SECONDS);
    this.status = this.on ? 'on' : 'off';
  },

  async build() {
    if (typeof Tone === 'undefined') await loadScript(TONE_URL);
    await Tone.start();

    const master = new Tone.Gain(0).toDestination();

    const roomLevel = new Tone.Volume(ROOM_DB).connect(master);
    const roomFilter = new Tone.Filter(220, 'lowpass').connect(roomLevel);
    new Tone.Noise('brown').connect(roomFilter).start();

    const rustleLevel = new Tone.Volume(RUSTLE_DB).connect(master);
    const rustleFilter = new Tone.Filter({ type: 'bandpass', frequency: 4200, Q: 0.7 }).connect(rustleLevel);
    this.rustle = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.04, decay: 0.22, sustain: 0, release: 0.1 },
    }).connect(rustleFilter);

    this.master = master;
  },

  // Call every frame with the number of strands landed so far.
  update(dt, landed) {
    const fresh = Math.max(0, landed - this.lastLanded); // Resets go down.
    this.lastLanded = landed;
    this.sinceRustle += dt;
    if (!this.on || !this.master) {
      this.waiting = 0;
      return;
    }
    this.waiting += fresh;
    if (this.waiting >= CLUSTER_SIZE && this.sinceRustle >= RUSTLE_GAP_SECONDS) {
      // Slightly different length and strength each time.
      this.rustle.triggerAttackRelease(random(0.08, 0.2), undefined, random(0.4, 1));
      this.waiting = 0;
      this.sinceRustle = 0;
      this.rustles++;
    }
  },
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = () => {
      el.remove();
      reject(new Error(`could not load ${src}`));
    };
    document.head.appendChild(el);
  });
}
