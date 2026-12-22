// timeline.js: decides what happens when.
//
// A state machine driven only by whether someone is in front of the mirror:
//
//   IDLE → ARRIVE → GAIN → SHED → PEAK → REGROW → IDLE
//
//   IDLE    nobody there.
//   ARRIVE  someone steps in: a plain mirror for a moment (recognition).
//   GAIN    the body starts to narrow (quiet satisfaction).
//   SHED    about 2.5 months in, hair starts to fall, then more (unease).
//   PEAK    the most narrowing and shedding.
//   REGROW  shedding stops and the pile fades away (relief).
//
// Every path ends in REGROW, never on loss: walking away during GAIN, SHED
// or PEAK starts it, and so does staying until the end of PEAK. After
// REGROW the mirror rests until the person leaves; the next visit starts
// with a new arrival. Leaving during ARRIVE goes straight back to IDLE,
// since nothing has happened yet.
//
// Time is counted in weeks of the story: one week every 3 seconds. The
// timeline never draws anything; the sketch reads its outputs:
//
//   Timeline.state       current state name
//   Timeline.week        weeks since arrival
//   Timeline.narrow      0..1, how far the body should be narrowed
//   Timeline.shedRate    strands per second to shed now
//   Timeline.pileOpacity 0..1, how visible the pile of fallen strands is
//   Timeline.clearPile   true for one update when the pile should be emptied

const WEEK_SECONDS = 3;

// Story timings, in weeks since arrival.
const ARRIVE_END_WEEK = 1;
const SHED_START_WEEK = 10; // Shedding starts about 2 to 3 months after the trigger.
const PEAK_START_WEEK = 24;
const PEAK_END_WEEK = 30; // 30 weeks = a 90 second visit.

// Shedding, strands per second: from a few at the start of SHED, rising
// to the peak rate by PEAK.
const SHED_RATE_START = 2;
const SHED_RATE_PEAK = 30;

// Regrowth takes this long, in real seconds (sped up by T like everything
// else). If nothing has fallen yet there's nothing to regrow, so it's short.
const REGROW_SECONDS = 15;
const REGROW_SECONDS_EMPTY = 2;

// Someone must be missing for this long before they count as gone, so a
// flickering mask or a turned head doesn't end the visit.
const LEAVE_GRACE_SECONDS = 2;

const Timeline = {
  state: 'IDLE',
  week: 0,
  speed: 1, // 1 normally, 10 with the T key
  narrow: 0,
  shedRate: 0,
  pileOpacity: 1,
  clearPile: false,

  stateTime: 0, // seconds (story time) spent in the current state
  absentTime: 0, // seconds since the person was last seen
  regrowSeconds: REGROW_SECONDS,
  regrowFrom: 1, // pile opacity when REGROW began
  hasShed: false, // whether this visit has shed anything yet
  history: [], // recent { state, week } transitions, for debugging

  // Call every frame. dt is real seconds since the last frame; present is
  // whether someone is in front of the mirror; anyStrands is whether the
  // pile or the air holds any strands (to choose the regrow length).
  update(dt, present, anyStrands = this.hasShed) {
    dt *= this.speed;
    this.clearPile = false;
    this.stateTime += dt;
    this.absentTime = present ? 0 : this.absentTime + dt;
    const gone = this.absentTime >= LEAVE_GRACE_SECONDS;

    if (this.state !== 'IDLE') this.week += dt / WEEK_SECONDS;

    switch (this.state) {
      case 'IDLE':
        if (present) this.startVisit();
        break;

      case 'ARRIVE':
        if (gone) this.go('IDLE');
        else if (this.week >= ARRIVE_END_WEEK) this.go('GAIN');
        break;

      case 'GAIN':
        if (gone) this.startRegrow(anyStrands);
        else if (this.week >= SHED_START_WEEK) this.go('SHED');
        break;

      case 'SHED':
        if (gone) this.startRegrow(anyStrands);
        else if (this.week >= PEAK_START_WEEK) this.go('PEAK');
        break;

      case 'PEAK':
        // Leaving, or staying to the end: either way, regrow.
        if (gone || this.week >= PEAK_END_WEEK) this.startRegrow(anyStrands);
        break;

      case 'REGROW':
        if (this.stateTime >= this.regrowSeconds) {
          if (this.pileOpacity > 0) {
            this.pileOpacity = 0;
            this.clearPile = true;
          }
          // Rest here until the person leaves; then the mirror is ready again.
          if (gone) this.go('IDLE');
        }
        break;
    }

    this.computeOutputs();
  },

  startVisit() {
    this.week = 0;
    this.pileOpacity = 1;
    this.hasShed = false;
    this.go('ARRIVE');
  },

  startRegrow(anyStrands) {
    this.regrowSeconds = anyStrands ? REGROW_SECONDS : REGROW_SECONDS_EMPTY;
    this.regrowFrom = this.pileOpacity;
    this.go('REGROW');
  },

  go(state) {
    this.state = state;
    this.stateTime = 0;
    if (state === 'IDLE') {
      this.week = 0;
      this.pileOpacity = 1;
      this.hasShed = false;
    }
    this.history.push({ state, week: Math.round(this.week * 10) / 10 });
    if (this.history.length > 20) this.history.shift();
  },

  // Skips straight to the next state, for testing (right arrow key).
  skip() {
    const next = { ARRIVE: ARRIVE_END_WEEK, GAIN: SHED_START_WEEK, SHED: PEAK_START_WEEK, PEAK: PEAK_END_WEEK };
    if (this.state in next) {
      this.week = next[this.state];
    } else if (this.state === 'REGROW') {
      this.stateTime = this.regrowSeconds;
    }
  },

  // Back to IDLE with nothing on the floor (R key).
  reset() {
    this.absentTime = LEAVE_GRACE_SECONDS;
    this.go('IDLE');
    this.clearPile = true;
    this.computeOutputs();
  },

  computeOutputs() {
    const w = this.week;
    switch (this.state) {
      case 'IDLE':
      case 'ARRIVE':
        this.narrow = 0;
        this.shedRate = 0;
        break;
      case 'GAIN':
      case 'SHED':
      case 'PEAK':
        // The body narrows steadily from arrival to the peak.
        this.narrow = ease(clamp01((w - ARRIVE_END_WEEK) / (PEAK_START_WEEK - ARRIVE_END_WEEK)));
        // Shedding builds slowly, then faster (an ease-in curve).
        if (this.state === 'GAIN') {
          this.shedRate = 0;
        } else {
          const t = clamp01((w - SHED_START_WEEK) / (PEAK_START_WEEK - SHED_START_WEEK));
          this.shedRate = SHED_RATE_START + (SHED_RATE_PEAK - SHED_RATE_START) * t * t;
          this.hasShed = true;
        }
        break;
      case 'REGROW':
        // The body keeps what changed; the hair comes back. The pile fades
        // out over the regrow time.
        this.shedRate = 0;
        if (!this.clearPile && this.pileOpacity > 0) {
          this.pileOpacity = this.regrowFrom * (1 - ease(clamp01(this.stateTime / this.regrowSeconds)));
        }
        break;
    }
  },
};

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

// Smooth start and end (smoothstep).
function ease(t) {
  return t * t * (3 - 2 * t);
}

// Lets the Node test load this file directly.
if (typeof module !== 'undefined') module.exports = { Timeline, WEEK_SECONDS, PEAK_END_WEEK, LEAVE_GRACE_SECONDS };
