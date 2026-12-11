// =============================================================================
// timing.js — roughly how long a lift (and a session) is likely to take.
//
// Pure: no DOM, no storage. The caller hands in the slot definitions and,
// when there is any, the pace history says each movement really goes at
// (store.timingCalibration()).
//
// The model is built around one unit, the ROUND: one set and the rest after it
// (for a ⇄ superset, one set of each member and the shared rest). A block —
// a lift, or a superset pair — costs
//
//     changeover  +  first set's work  +  (rounds − 1) × pace
//
// where `pace` is the time from one ✓ to the next. That's the exact quantity
// the `doneAt` stamps measure, so once a movement has been logged a few times
// its pace comes from the log instead of from the prescription. The changeover
// (walk over, set the machine, load the bar) sits in front of the block,
// because "Next lift" gets tapped on the way to the station.
// =============================================================================

// A controlled rep, eccentric and all. 8 reps ≈ 30s under the bar.
export const SEC_PER_REP = 3.5;
// Getting into position, unracking, a breath — before the first rep moves.
export const SET_SETUP_SEC = 15;
// A loaded carry: about a yard a second, plus the turn.
export const SEC_PER_YARD = 1;
// Walking to the next station and setting it up, when the log can't say.
export const DEFAULT_CHANGEOVER_SEC = 90;
// The rest after a ramp-up set is short — it's a warm-up, not a working set —
// and so is the set: the ramp runs 5 · 5 · 3 · 2 reps.
export const RAMP_REST_SEC = 60;
export const RAMP_REPS = 4;
// The fallback rest, as the rest timer's own default.
export const DEFAULT_REST_SEC = 90;
// The primer is labelled ~8 min; four stretches at the end are about 4.
export const WARMUP_SEC = 8 * 60;
export const COOLDOWN_SEC = 4 * 60;

const mid = (p) => {
  if (!p) return 10;
  const lo = Number(p.min), hi = Number(p.max);
  if (Number.isFinite(lo) && Number.isFinite(hi)) return (lo + hi) / 2;
  return Number.isFinite(hi) ? hi : Number.isFinite(lo) ? lo : 10;
};

// Time under work for one set, setup included.
export function setWorkSec(prescription) {
  const p = prescription || { measure: "reps", min: 8, max: 10 };
  const sides = p.perSide ? 2 : 1;
  const amount = mid(p);
  let work;
  if (p.measure === "time") work = amount;
  else if (p.measure === "distance") work = amount * SEC_PER_YARD;
  else work = amount * SEC_PER_REP;
  return Math.round(SET_SETUP_SEC + work * sides);
}

// One lift's plan, before any superset is folded in.
//   prescription  the slot's (or the swapped movement's) prescription
//   restSec       the prescribed rest, in seconds
//   sets          working sets (the grid's length, if it has been edited)
//   rampSets      ramp-up sets still to do in front of them
//   paceSec       the logged ✓→✓ pace for this movement, when there is one
export function liftPlan({ prescription, restSec, sets = 3, rampSets = 0, paceSec = null }) {
  const workSec = setWorkSec(prescription);
  const rest = Number(restSec) > 0 ? Number(restSec) : DEFAULT_REST_SEC;
  const modelPace = workSec + rest;
  return {
    workSec,
    sets: Math.max(1, Number(sets) || 1),
    rampSets: Math.max(0, Number(rampSets) || 0),
    pace: Number(paceSec) > 0 ? Number(paceSec) : modelPace,
    // One ramp-up set and the short rest after it.
    rampPace: SET_SETUP_SEC + RAMP_REPS * SEC_PER_REP * (prescription && prescription.perSide ? 2 : 1)
      + Math.min(rest, RAMP_REST_SEC),
    fromHistory: Number(paceSec) > 0,
  };
}

// Fold one or more lift plans (a superset is two) into a block.
//
// A superset round is one set of each, back to back, then the rest — so the
// model's round is both sets of work plus the longer of the two rests. A
// logged pace already measured that (a member's ✓→✓ gap spans its partner's
// set), so the block simply goes at its slowest member, as the coach report's
// pacing does.
export function blockPlan(lifts, { changeoverSec = DEFAULT_CHANGEOVER_SEC } = {}) {
  const ls = lifts.filter(Boolean);
  if (!ls.length) return null;
  const rounds = Math.max(...ls.map((l) => l.sets));
  const rampRounds = Math.max(...ls.map((l) => l.rampSets));
  const firstWork = ls.reduce((s, l) => s + l.workSec, 0);
  let pace;
  if (ls.length === 1) pace = ls[0].pace;
  else {
    const model = firstWork + Math.max(...ls.map((l) => l.pace - l.workSec));
    pace = Math.max(...ls.map((l) => (l.fromHistory ? l.pace : 0)), ls.some((l) => !l.fromHistory) ? model : 0);
  }
  const rampPace = Math.max(...ls.map((l) => l.rampPace));
  const totalRounds = rounds + rampRounds;
  // Work from the first rep to the last ✓, no changeover: the ramp, then the
  // first working set, then a round of rest + set for each one after it.
  const activeSec = rampRounds * rampPace + firstWork + Math.max(0, rounds - 1) * pace;
  return {
    rounds: totalRounds,
    pace,
    rampPace,
    firstWork,
    changeoverSec,
    activeSec: Math.round(activeSec),
    totalSec: Math.round(changeoverSec + activeSec),
    fromHistory: ls.every((l) => l.fromHistory),
  };
}

// The day's estimate, warm-up to cool-down, before anything is ticked.
export function sessionTotalSec(blocks, { warmupSec = WARMUP_SEC, cooldownSec = COOLDOWN_SEC } = {}) {
  return warmupSec + cooldownSec + blocks.reduce((s, b) => s + (b ? b.totalSec : 0), 0);
}

// "4:30" — rounded to 15s, because a second-precise guess is a lie.
export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) / 15) * 15);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// "52 min", or "1 h 05" past the hour.
export function fmtMinutes(sec) {
  const m = Math.max(0, Math.round(Number(sec) / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}
