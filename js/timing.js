// =============================================================================
// timing.js — how long a lift (and a session) is likely to take, and when on
// the clock it'll be done.
//
// Pure: no DOM, no storage. The caller hands in the slot definitions, the
// draft's set ticks and, when there is any, the pace history says each
// movement really goes at (store.timingCalibration()).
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
  const ticks = ls.reduce((s, l) => s + l.sets + l.rampSets, 0);
  const totalRounds = rounds + rampRounds;
  // Work from the first rep to the last ✓, no changeover: the ramp, then the
  // first working set, then a round of rest + set for each one after it.
  const activeSec = rampRounds * rampPace + firstWork + Math.max(0, rounds - 1) * pace;
  return {
    rounds: totalRounds,
    ticks,
    pace,
    rampPace,
    firstWork,
    changeoverSec,
    activeSec: Math.round(activeSec),
    totalSec: Math.round(changeoverSec + activeSec),
    fromHistory: ls.every((l) => l.fromHistory),
  };
}

// When a block in progress will be done, on the clock (ms epoch).
//   startedAt  when the lift was opened (ms), if it was
//   ticks      ✓ stamps (ms) logged in this block so far
//   now        the time it is
//
// Opened but nothing ticked: start + the block's whole cost — the number that
// was promised when you walked over. Sets ticked: the last ✓ plus the rounds
// still to go. Either way it never claims a time already behind you: running
// long pushes it out rather than leaving a finish time in the past.
export function blockDoneBy(block, { startedAt = null, ticks = [], now = Date.now() } = {}) {
  if (!block) return now;
  const stamps = ticks.filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  const done = Math.min(stamps.length, block.ticks);
  if (!done) {
    // Not opened yet (or opened before this was recorded): you're at the
    // station, so the clock starts with the first rep.
    const fromNow = now + block.activeSec * 1000;
    return startedAt ? Math.max(startedAt + block.totalSec * 1000, fromNow) : fromNow;
  }
  // Rounds still to go, as a fraction of the block's ticks — a superset whose
  // members have different set counts still lands on 0 when every box is ✓.
  const left = block.rounds * (1 - done / block.ticks);
  if (left <= 0) return stamps[stamps.length - 1];
  const last = stamps[stamps.length - 1];
  // Resting longer than planned pushes the finish out by the time you're over.
  // If the next set started this second, it'd be one set of work, then the
  // rounds after it at pace.
  const ifNow = now + (block.firstWork + Math.max(0, left - 1) * block.pace) * 1000;
  return Math.max(last + left * block.pace * 1000, ifNow);
}

// How long a block has left, in seconds, from now.
export function blockRemainingSec(block, opts = {}) {
  const now = opts.now ?? Date.now();
  return Math.max(0, (blockDoneBy(block, { ...opts, now }) - now) / 1000);
}

// The whole session's finish line.
//   blocks     [{ block, done, active, startedAt, ticks }] in stack order
//   startedAt  the session's start (ms), for the warm-up still owed
//
// Done blocks cost nothing; the open one costs what blockDoneBy says; every
// other unfinished one costs its full estimate. The warm-up is only owed until
// the first ✓ of the day (or until it's been ~8 minutes), and the cool-down is
// always owed.
export function sessionDoneBy(blocks, { startedAt = null, now = Date.now(), warmupSec = WARMUP_SEC, cooldownSec = COOLDOWN_SEC } = {}) {
  const anyTick = blocks.some((b) => (b.ticks || []).length);
  const warmLeft = anyTick ? 0 : Math.max(0, warmupSec - (startedAt ? (now - startedAt) / 1000 : 0));
  let t = now + warmLeft * 1000;
  const active = blocks.find((b) => b.active && !b.done);
  if (active) t = Math.max(t, blockDoneBy(active.block, { startedAt: active.startedAt, ticks: active.ticks, now: t }));
  for (const b of blocks) {
    if (b.done || b === active) continue;
    t += b.block ? b.block.totalSec * 1000 : 0;
  }
  return t + cooldownSec * 1000;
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

// "7:42 PM" — the wall clock, in the phone's own format.
export function fmtClock(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
