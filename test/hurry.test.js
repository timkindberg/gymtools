// "In a hurry": the short version of a day keeps the main lift whole, trims
// the rest to 2 sets (which can't move the load), cuts the one or two lifts the
// week misses least, and puts it all back if you change your mind.
import test from "node:test";
import assert from "node:assert/strict";

import { installBrowserGlobals, readFixture } from "./helpers.js";
installBrowserGlobals();

const { PROGRAM } = await import("../js/program.js");
const { hurryAction, hurrySets, hurryPlan, setHurry, wasTrimmed, HURRY_REASON, TRIM_SETS } = await import("../js/hurry.js");
const store = await import("../js/store.js");

const day = (id) => PROGRAM.days.find((d) => d.id === id);
const blank = () => ({ weight: null, amount: null, role: "work", done: false });
const draftFor = (d) => ({
  dayId: d.id,
  entries: d.exercises.map((e) => ({
    exerciseId: e.id, movementId: e.movement, name: e.name,
    sets: Array.from({ length: e.sets }, blank),
  })),
});
const entryOf = (draft, id) => draft.entries.find((e) => e.exerciseId === id);

test("every day: one main lift in full, the rest at 2 sets, a couple cut", () => {
  PROGRAM.days.forEach((d) => {
    const plan = hurryPlan(d);
    assert.equal(plan.keep.length, 1, `${d.id} keeps one main lift in full`);
    assert.ok(plan.cut.length >= 1 && plan.cut.length <= 2, `${d.id} cuts one or two`);
    assert.ok(plan.sets >= 12 && plan.sets <= 16, `${d.id}: ${plan.sets} sets`);
    assert.ok(plan.sets < plan.totalSets);
  });
});

test("unlabeled slots trim; a slot with 2 sets or fewer is left as it is", () => {
  assert.equal(hurryAction({}), "trim");
  assert.equal(hurrySets({ sets: 4 }), TRIM_SETS);
  assert.equal(hurrySets({ sets: 2 }), 2);
  assert.equal(hurrySets({ sets: 4, hurry: "keep" }), 4);
  assert.equal(hurrySets({ sets: 3, hurry: "cut" }), 0);
});

test("hurry keeps the main lift whole, trims the rest to 2, skips the cuts", () => {
  const d = day("A");
  const draft = setHurry(draftFor(d), d, true);
  assert.equal(draft.hurry, true);
  d.exercises.forEach((ex) => {
    const e = entryOf(draft, ex.id);
    const action = hurryAction(ex);
    if (action === "cut") {
      assert.equal(e.skipped, true);
      assert.equal(e.hurried, true);
      assert.equal(e.skipReason, HURRY_REASON);
    } else {
      assert.ok(!e.skipped);
      assert.equal(e.sets.length, action === "keep" ? ex.sets : Math.min(ex.sets, 2), ex.id);
    }
  });
});

test("turning it off puts back exactly what hurry took", () => {
  const d = day("C");
  const draft = draftFor(d);
  const before = draft.entries.map((e) => e.sets.length);
  setHurry(draft, d, true);
  setHurry(draft, d, false);
  assert.equal(draft.hurry, undefined);
  assert.deepEqual(draft.entries.map((e) => e.sets.length), before);
  assert.ok(draft.entries.every((e) => !e.skipped && !e.hurried && e.hurryFrom == null));
});

test("switching mid-session never drops a logged set, your own skip, or a lift added on the day", () => {
  const d = day("B");
  const draft = draftFor(d);
  const trimSlot = d.exercises.find((e) => hurryAction(e) === "trim" && e.sets === 3);
  const cutSlots = d.exercises.filter((e) => hurryAction(e) === "cut");
  const trim = entryOf(draft, trimSlot.id);
  trim.sets[0] = { weight: 100, amount: 10, role: "work", done: true };
  trim.sets[2] = { weight: 100, amount: 9, role: "work", done: true };
  const started = entryOf(draft, cutSlots[0].id);
  started.sets[0] = { weight: 50, amount: 40, role: "work", done: true };
  const ownSkip = entryOf(draft, cutSlots[1].id);
  ownSkip.skipped = true; ownSkip.skipReason = "Equipment taken";
  draft.entries.push({ exerciseId: "xadd", adhoc: true, sets: [blank(), blank(), blank()] });

  setHurry(draft, d, true);
  assert.equal(trim.sets.length, 2, "the empty middle row goes, both logged rows stay");
  assert.ok(trim.sets.every((x) => x.done));
  assert.ok(!started.skipped, "a cut lift with sets logged isn't cut");
  assert.ok(!ownSkip.hurried);
  assert.equal(draft.entries.find((e) => e.exerciseId === "xadd").sets.length, 3);

  setHurry(draft, d, false);
  assert.equal(trim.sets.length, 3);
  assert.equal(ownSkip.skipReason, "Equipment taken", "your own skip stays");
});

test("a trimmed lift only counts as trimmed if it ended short", () => {
  const ex = { sets: 3 };
  const done = () => ({ weight: 100, amount: 10, role: "work", done: true });
  assert.equal(wasTrimmed({ hurryFrom: 3, sets: [done(), done()] }, ex), true);
  assert.equal(wasTrimmed({ hurryFrom: 3, sets: [done(), done(), done()] }, ex), false, "+ set back to full is a normal session");
  assert.equal(wasTrimmed({ sets: [done(), done()] }, ex), false, "never hurried");
});

test("a lift trimmed to 2 sets can't earn a load bump", () => {
  const rx = { measure: "reps", min: 10, max: 12 };
  const session = (daysAgo, amounts, extra = {}) => ({
    date: new Date(Date.now() - daysAgo * 86400000).toISOString(), dayId: "B", dayName: "Day B",
    symptoms: {}, metrics: {}, notes: "",
    entries: [{
      exerciseId: "b5", movementId: "seated-leg-curl", name: "Seated Leg Curl", measure: "reps", loadMode: "total",
      prescription: rx, ...extra,
      sets: amounts.map((a) => ({ weight: 150, amount: a, role: "work", done: true, rpe: 9 })),
    }],
  });
  store.wipe();
  store.addSession(session(7, [10, 10, 10]));
  store.addSession(session(2, [12, 12]));
  assert.equal(store.suggestion("seated-leg-curl", rx).action, "increase", "control: 2 sets at the top would bump");

  store.wipe();
  store.addSession(session(7, [10, 10, 10]));
  store.addSession(session(2, [12, 12], { hurryTrim: true }));
  const sugg = store.suggestion("seated-leg-curl", rx);
  assert.notEqual(sugg.action, "increase", "the short day doesn't move the load");
  assert.equal(sugg.weight, 150);
  assert.ok(store.lastPerformance("seated-leg-curl"), "it's still history");
});

test("the coach report counts hurried sessions, not hurried cuts as skips", () => {
  store.importData(readFixture("sessions-v1.json"));
  const d = day("A");
  const draft = setHurry(draftFor(d), d, true);
  store.addSession({
    date: new Date().toISOString(), dayId: "A", dayName: d.name, hurry: true,
    symptoms: {}, metrics: {}, notes: "",
    entries: draft.entries.map((e) => ({
      ...e, hurryTrim: e.hurryFrom != null || undefined,
      sets: e.skipped ? [] : e.sets.map(() => ({ weight: 100, amount: 8, role: "work", done: true })),
    })),
  });
  const report = store.coachReport();
  assert.match(report, /⚡ in a hurry \(short version\)/);
  assert.match(report, /⚡ In a hurry: 1 of the last/);
  assert.match(report, /⚡ cut for time/);
  assert.match(report, /⚡ trimmed for time/);
  assert.doesNotMatch(report, /Skipped on purpose:.*Cable Fly/);
});
