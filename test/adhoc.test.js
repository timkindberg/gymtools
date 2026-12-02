// Skipping a lift on purpose, and adding one on the day (custom or from the
// registry): both have to survive the save, read back in the history, and
// reach the coach report — without ever being mistaken for training data.
import test from "node:test";
import assert from "node:assert/strict";

import { installBrowserGlobals, readFixture } from "./helpers.js";
installBrowserGlobals();

const store = await import("../js/store.js");
const { movementName, isCustomMovement, customMovementId, getMovement } = await import("../js/movements.js");

const fresh = () => store.importData(readFixture("sessions-v1.json"));
const today = () => new Date().toISOString();

const withSession = (entries) => {
  fresh();
  store.addSession({ date: today(), dayId: "A", dayName: "Day A", symptoms: {}, metrics: {}, notes: "", entries });
};

test("a custom movement's id is its name, and reads back as that name", () => {
  const id = customMovementId("  Sled   push ");
  assert.equal(id, "custom:Sled push");
  assert.ok(isCustomMovement(id));
  assert.equal(getMovement(id), null);
  assert.equal(movementName(id), "Sled push");
  assert.equal(customMovementId("   "), null);
  assert.equal(isCustomMovement("face-pull"), false);
});

test("a custom exercise is logged and keeps its history, but is never prescribed", () => {
  withSession([{
    exerciseId: "xabc", movementId: "custom:Sled push", name: "Sled push", adhoc: true,
    measure: "reps", loadMode: "total", prescription: { measure: "reps", min: 8, max: 10 },
    sets: [{ weight: 90, amount: 10, role: "work", done: true }],
  }]);
  const last = store.lastPerformance("custom:Sled push");
  assert.ok(last, "history keys on the custom id");
  assert.equal(last.sets[0].weight, 90);
  assert.ok(store.loggedMovementIds().includes("custom:Sled push"));
  assert.ok(!store.nextSessionProposals().some((p) => p.movementId === "custom:Sled push"));
  const report = store.coachReport();
  assert.match(report, /\*\*Sled push\*\* \(added on the day, custom\): 90×10/);
  assert.match(report, /＋ Added on the day: Sled push/);
  assert.doesNotMatch(report, /custom:/);
});

test("a skipped lift reaches the report with its reason, and isn't training data", () => {
  fresh();
  const before = store.lastPerformance("face-pull");
  store.addSession({ date: today(), dayId: "A", dayName: "Day A", symptoms: {}, metrics: {}, notes: "", entries: [
    { exerciseId: "a5", movementId: "face-pull", name: "Face Pull", skipped: true, skipReason: "Equipment taken", sets: [] },
  ]});
  assert.deepEqual(store.lastPerformance("face-pull"), before, "a skip leaves the lift's history alone");
  const report = store.coachReport();
  assert.match(report, /\*\*Face Pull\*\*: ⤼ skipped on purpose — "Equipment taken"/);
  assert.match(report, /⤼ Skipped on purpose: Face Pull \(\d{4}-\d{2}-\d{2}\): Equipment taken/);
});

test("a lift cut short keeps its logged sets and says why", () => {
  withSession([{
    exerciseId: "a5", movementId: "face-pull", name: "Face Pull", skipped: true, skipReason: "Out of time",
    sets: [{ weight: 40, amount: 20, role: "work", done: true }],
  }]);
  assert.equal(store.lastPerformance("face-pull").sets[0].weight, 40);
  assert.match(store.coachReport(), /\*\*Face Pull\*\*: 40×20 · ⤼ cut short — "Out of time"/);
});

test("skips and custom exercises survive a backup round-trip", () => {
  withSession([
    { exerciseId: "xabc", movementId: "custom:Sled push", name: "Sled push", adhoc: true, measure: "reps", loadMode: "total",
      prescription: { measure: "reps", min: 8, max: 10 }, sets: [{ weight: 90, amount: 10, role: "work", done: true }] },
    { exerciseId: "a5", movementId: "face-pull", name: "Face Pull", skipped: true, skipReason: "Pain / injury", sets: [] },
  ]);
  store.importData(JSON.stringify(store.load()));
  const entries = store.getSessions()[0].entries;
  const sled = entries.find((e) => e.exerciseId === "xabc");
  const face = entries.find((e) => e.exerciseId === "a5");
  assert.equal(sled.movementId, "custom:Sled push");
  assert.equal(sled.adhoc, true);
  assert.equal(face.skipped, true);
  assert.equal(face.skipReason, "Pain / injury");
});
