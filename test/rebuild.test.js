// Rebuild ramps — the alternative to grinding a max up week after week. A lift
// drops, then climbs back one step per calendar week to a ceiling it never
// passes, and a pain flag or flare day holds the step.
import test from "node:test";
import assert from "node:assert/strict";

import { installBrowserGlobals, readFixture } from "./helpers.js";
installBrowserGlobals();

import {
  rampSchedule, rampState, rampPrescription, resetFrom, weekKey, RAMP_RPE, progressionTerms,
} from "../js/engine.js";
import { getMovement } from "../js/movements.js";
import { repRange } from "../js/measures.js";

const store = await import("../js/store.js");
const fresh = () => { store.importData(readFixture("sessions-v1.json")); return store; };

const SQUAT = getMovement("barbell-box-squat");
const work = (weight, reps = 7) => ({ weight, reps, role: "work" });
const sess = (date, weight, extra = {}) => ({ date, sets: [work(weight), work(weight)], pain: !!extra.pain });
// Newest first, the way the store hands history to the engine.
const newestFirst = (...h) => h.slice().sort((a, b) => (a.date < b.date ? 1 : -1));

const RAMP = { from: 135, to: 185, weeks: 4, date: "2026-09-01T00:00:00.000Z" };
// Mondays 2026-09-07, -14, -21, -28.
const W1 = "2026-09-08T17:00:00.000Z", W1b = "2026-09-10T17:00:00.000Z";
const W2 = "2026-09-15T17:00:00.000Z", W3 = "2026-09-22T17:00:00.000Z";
const W4 = "2026-09-29T17:00:00.000Z", W5 = "2026-10-06T17:00:00.000Z";

test("the schedule runs from → to in even steps a rack can load, and never past the target", () => {
  assert.deepEqual(rampSchedule(SQUAT, 135, 185, 4), [135, 150, 170, 185]);
  assert.deepEqual(rampSchedule(SQUAT, 135, 185, 2), [135, 185]);
  for (const w of rampSchedule(SQUAT, 133, 187, 6)) assert.ok(w >= 133 && w <= 187);
  // An assist stack ramps by taking assistance OFF.
  const assist = rampSchedule(getMovement("assisted-pull-up"), 100, 70, 4);
  assert.equal(assist[0], 100); assert.equal(assist.at(-1), 70);
  for (let i = 1; i < assist.length; i++) assert.ok(assist[i] <= assist[i - 1]);
});

test("a percentage reset rounds DOWN to a real increment, and won't guess at an assist stack", () => {
  assert.equal(resetFrom(SQUAT, 185, 0.8), 145); // 148 → 145
  assert.equal(resetFrom(getMovement("assisted-pull-up"), 80, 0.8), null);
});

test("week 1 asks for the start weight at mid-range reps and RPE 7", () => {
  const r = rampPrescription({ ramp: RAMP, movement: SQUAT, prescription: repRange(5, 8), history: [], today: W1 });
  assert.equal(r.action, "ramp");
  assert.equal(r.weight, 135);
  assert.equal(r.amount, 7); // round((5 + 8) / 2)
  assert.equal(r.rpeCap, RAMP_RPE);
  assert.equal(r.ramp.week, 1);
  assert.match(r.headline, /week 1 of 4/);
  assert.equal(r.deload, true); // a deliberate step back, as far as charts and stalls go
});

test("one step per calendar week: a second session the same week repeats, a missed week doesn't jump", () => {
  const h = newestFirst(sess(W1, 135));
  // Same week, again: stays at 135.
  assert.equal(rampPrescription({ ramp: RAMP, movement: SQUAT, history: h, today: W1b }).weight, 135);
  // Next week: 150.
  assert.equal(rampPrescription({ ramp: RAMP, movement: SQUAT, history: h, today: W2 }).weight, 150);
  // Skipped week 2 entirely and came back in week 3: still 150, not 170.
  assert.equal(rampPrescription({ ramp: RAMP, movement: SQUAT, history: h, today: W3 }).weight, 150);
  // Two sessions in week 1 still only earn one step.
  assert.equal(rampState(RAMP, SQUAT, newestFirst(sess(W1, 135), sess(W1b, 150)), W2).step, 1);
});

test("a pain flag holds the step; a clean session at the step weight moves it on", () => {
  const hurt = newestFirst(sess(W1, 135), sess(W2, 150, { pain: true }));
  const r = rampPrescription({ ramp: RAMP, movement: SQUAT, history: hurt, today: W3 });
  assert.equal(r.weight, 150);
  assert.equal(r.ramp.week, 2);
  assert.match(r.note, /flagged pain/);
});

test("a flare day on the check-in holds the step instead of stepping up", () => {
  const h = newestFirst(sess(W1, 135));
  const r = rampPrescription({
    ramp: RAMP, movement: SQUAT, history: h, today: W2,
    flags: ["knee"], symptoms: { injuries: [{ id: "knee-right", label: "right knee", flags: ["knee"], score: 6, chronic: true }] },
  });
  assert.equal(r.weight, 135);
  assert.equal(r.ramp.hold, true);
  assert.match(r.headline, /holding/);
});

test("a session done lighter than the step doesn't earn it", () => {
  const h = newestFirst(sess(W1, 135), sess(W2, 140));
  assert.equal(rampState(RAMP, SQUAT, h, W3).step, 1);
});

test("the last step earned, the ramp is done and the engine takes the lift back", () => {
  const h = newestFirst(sess(W1, 135), sess(W2, 150), sess(W3, 170), sess(W4, 185));
  assert.equal(rampState(RAMP, SQUAT, h, W5).done, true);
  assert.equal(rampPrescription({ ramp: RAMP, movement: SQUAT, history: h, today: W5 }), null);
});

test("weeks start on Monday", () => {
  assert.equal(weekKey("2026-09-07T12:00:00"), weekKey("2026-09-13T12:00:00"));
  assert.notEqual(weekKey("2026-09-13T12:00:00"), weekKey("2026-09-14T12:00:00"));
});

// ---- Through the store -----------------------------------------------------

test("a ramp line in the review block sets a multi-week rebuild that survives the next session", () => {
  fresh();
  const res = store.applyOverrideText("Barbell Box Squat: ramp 135 → 185 over 4 weeks — low back tweak");
  assert.deepEqual(res.errors, []);
  const sugg = store.suggestion("barbell-box-squat", repRange(5, 8));
  assert.equal(sugg.action, "ramp");
  assert.equal(sugg.weight, 135);
  assert.equal(sugg.coachNote, "low back tweak");
  assert.ok(sugg.engine, "the engine's own answer rides along");

  // Train it once — in a session that STARTED a few minutes before the line
  // was pasted, the way it goes when he resets mid-workout. A one-off override
  // would retire now; a ramp doesn't.
  store.addSession({
    date: new Date(Date.now() - 20 * 60000).toISOString(),
    entries: [{ exerciseId: "a1", movementId: "barbell-box-squat", sets: [work(135), work(135)] }],
  });
  assert.ok(store.overrideFor("barbell-box-squat"), "still live after a session");
  assert.equal(store.rebuildFor("barbell-box-squat").step, 1);
  // Same week → it repeats 135 rather than climbing.
  assert.equal(store.suggestion("barbell-box-squat", repRange(5, 8)).weight, 135);
});

test("reset takes a percentage of the last working weight; bad lines come back as errors", () => {
  fresh();
  const res = store.applyOverrideText([
    "Barbell Box Squat: reset 80% over 4 weeks",
    "Barbell Bench Press: ramp 185 → 135 over 4 weeks",
    "Barbell Row: ramp 100 → 130 over 1 week",
  ].join("\n"));
  assert.deepEqual(res.applied, ["Barbell Box Squat"]);
  assert.equal(res.errors.length, 2);
  const rb = store.rebuildFor("barbell-box-squat");
  assert.equal(rb.from, 130);  // 80% of 165, rounded down to the bar's 5 lb
  assert.equal(rb.to, 165);
  assert.equal(rb.weeks, 4);
});

test("the reset button: 80% over 4 weeks, previewed before it's set, cleared like any adjustment", () => {
  fresh();
  assert.equal(store.canResetLift("barbell-box-squat"), true);
  assert.equal(store.canResetLift("assisted-pull-up"), false);
  const plan = store.resetPlan("barbell-box-squat");
  assert.deepEqual(plan.schedule, [130, 140, 155, 165]);
  assert.equal(store.overrideFor("barbell-box-squat"), null, "previewing sets nothing");
  const { ov } = store.resetLift("barbell-box-squat");
  assert.equal(ov.source, "reset");
  assert.equal(store.suggestion("barbell-box-squat", repRange(5, 8)).weight, 130);
  store.applyOverrideText("Barbell Box Squat: clear");
  assert.notEqual(store.suggestion("barbell-box-squat", repRange(5, 8)).action, "ramp");
});

test("the report lists a live rebuild and teaches the ramp syntax", () => {
  fresh();
  store.resetLift("barbell-box-squat");
  const md = store.coachReport();
  assert.match(md, /Barbell Box Squat\*\* → rebuild ramp 130 → 165lb over 4 weeks/);
  assert.match(md, /rebuild week 1 of 4/);
  assert.match(md, /ramp FROM → TO over N weeks/);
});

test("the card's terms line states the rebuild schedule, not a double-progression jump", () => {
  const r = rampPrescription({ ramp: RAMP, movement: SQUAT, prescription: repRange(5, 8), history: [], today: W1 });
  const terms = progressionTerms(r, { movement: SQUAT, prescription: repRange(5, 8) });
  assert.match(terms, /Next week 150 lb, 185 by week 4/);
  assert.doesNotMatch(terms, /sessions running/);
});
