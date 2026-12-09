// "In a hurry": the short version of a day keeps the priority lifts at full
// sets, cuts the rest as skips it can take back, and never reads as "this slot
// keeps getting skipped" in the coach report.
import test from "node:test";
import assert from "node:assert/strict";

import { installBrowserGlobals, readFixture } from "./helpers.js";
installBrowserGlobals();

const { PROGRAM } = await import("../js/program.js");
const { quickIds, hurryPlan, setHurry, HURRY_REASON } = await import("../js/hurry.js");
const store = await import("../js/store.js");

const day = (id) => PROGRAM.days.find((d) => d.id === id);
const draftFor = (d) => ({
  dayId: d.id,
  entries: d.exercises.map((e) => ({
    exerciseId: e.id, movementId: e.movement, name: e.name,
    sets: Array.from({ length: e.sets }, () => ({ weight: null, amount: null, role: "work", done: false })),
  })),
});

test("every day has a short version that keeps fewer lifts", () => {
  PROGRAM.days.forEach((d) => {
    const plan = hurryPlan(d);
    assert.ok(plan.kept.length >= 2, `${d.id} keeps at least two lifts`);
    assert.ok(plan.cut.length >= 1, `${d.id} cuts something`);
    assert.ok(plan.sets < plan.totalSets);
  });
});

test("a superset is kept or cut as a pair, never half", () => {
  PROGRAM.days.forEach((d) => {
    const keep = quickIds(d);
    const bySs = {};
    d.exercises.filter((e) => e.ss).forEach((e) => (bySs[e.ss] = bySs[e.ss] || []).push(keep.has(e.id)));
    Object.entries(bySs).forEach(([ss, kept]) =>
      assert.ok(kept.every((k) => k === kept[0]), `${d.id} ${ss} is split`));
  });
});

test("a day that marks nothing keeps its first three lifts", () => {
  const d = { exercises: [{ id: "x1" }, { id: "x2" }, { id: "x3" }, { id: "x4" }] };
  assert.deepEqual([...quickIds(d)], ["x1", "x2", "x3"]);
});

test("hurry cuts the rest as skips, at full sets for what stays", () => {
  const d = day("A");
  const draft = setHurry(draftFor(d), d, true);
  const keep = quickIds(d);
  assert.equal(draft.hurry, true);
  draft.entries.forEach((e) => {
    if (keep.has(e.exerciseId)) {
      assert.ok(!e.skipped);
      assert.equal(e.sets.length, d.exercises.find((x) => x.id === e.exerciseId).sets, "full sets");
    } else {
      assert.equal(e.skipped, true);
      assert.equal(e.hurried, true);
      assert.equal(e.skipReason, HURRY_REASON);
    }
  });
});

test("switching mid-session spares started lifts, own skips and lifts added on the day", () => {
  const d = day("B");
  const draft = draftFor(d);
  const keep = quickIds(d);
  const [started, ownSkip] = draft.entries.filter((e) => !keep.has(e.exerciseId));
  started.sets[0] = { weight: 100, amount: 10, role: "work", done: true };
  ownSkip.skipped = true; ownSkip.skipReason = "Equipment taken";
  draft.entries.push({ exerciseId: "xadd", adhoc: true, sets: [{ weight: null, amount: null }] });

  setHurry(draft, d, true);
  assert.ok(!started.skipped, "a lift with sets logged is never cut");
  assert.ok(!ownSkip.hurried);
  assert.ok(!draft.entries.find((e) => e.exerciseId === "xadd").skipped);

  setHurry(draft, d, false);
  assert.equal(draft.hurry, undefined);
  assert.equal(ownSkip.skipped, true, "turning hurry off doesn't undo your own skip");
  assert.equal(ownSkip.skipReason, "Equipment taken");
  assert.ok(draft.entries.every((e) => !e.hurried));
  assert.equal(draft.entries.filter((e) => e.skipped).length, 1);
});

test("the coach report counts hurried sessions, not hurried cuts as skips", () => {
  store.importData(readFixture("sessions-v1.json"));
  const d = day("A");
  const draft = setHurry(draftFor(d), d, true);
  store.addSession({
    date: new Date().toISOString(), dayId: "A", dayName: d.name, hurry: true,
    symptoms: {}, metrics: {}, notes: "",
    entries: draft.entries.map((e) => ({ ...e, sets: e.skipped ? [] : [{ weight: 100, amount: 8, role: "work", done: true }] })),
  });
  const report = store.coachReport();
  assert.match(report, /⚡ in a hurry \(short version\)/);
  assert.match(report, /⚡ In a hurry: 1 of the last/);
  assert.match(report, /⚡ cut for time/);
  assert.doesNotMatch(report, /Skipped on purpose:.*Face Pull/);
});
