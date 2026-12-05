// The injury list that replaced the fixed check-in sliders: the move of every
// old score into it, the fade-and-archive cycle, flare-ups that come back with
// their history, the "I tweaked something" origin, and what the engine and the
// deload trigger read from it.
import test from "node:test";
import assert from "node:assert/strict";

import { installBrowserGlobals, readFixture } from "./helpers.js";
installBrowserGlobals();

const store = await import("../js/store.js");
const { ZONES, zoneById, injuryName, injuryPhrase, prefillScore, fadeDue, HOLD_AT, FADE_DAYS } = await import("../js/injuries.js");
const { STARTING_INJURIES, allExercises, findExercise, FLAG_LABELS } = await import("../js/program.js");
const { MOVEMENTS, getMovement } = await import("../js/movements.js");
const { symptomGate } = await import("../js/engine.js");

const DAY = 86400000;
const fresh = () => store.importData(readFixture("sessions-v1.json"));
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const logScores = (scores, date) =>
  store.addSession({ date, dayId: "A", dayName: "Day A", symptoms: { energy: 7, sleep: 7 }, injuries: scores, metrics: {}, notes: "", entries: [] });

// ---- The zones ----------------------------------------------------------------

test("plain-language zones, each gating only flags and patterns that exist", () => {
  assert.ok(ZONES.length >= 20, "arms, upper back left/right, and the rest");
  for (const id of ["biceps", "triceps", "forearm", "upper-back", "mid-back", "trap", "groin", "shin", "calf"]) assert.ok(zoneById(id), id);
  assert.notEqual(zoneById("upper-back").sided, false, "upper back is left or right");
  const flags = new Set(Object.keys(FLAG_LABELS));
  const patterns = new Set(Object.values(MOVEMENTS).map((m) => m.pattern));
  for (const z of ZONES) {
    for (const f of z.flags) assert.ok(flags.has(f), `${z.id} gates unknown flag ${f}`);
    for (const p of z.patterns || []) assert.ok(patterns.has(p), `${z.id} names unknown pattern ${p}`);
    assert.ok(z.views.length, `${z.id} is on the outline`);
  }
  assert.equal(new Set(ZONES.map((z) => z.id)).size, ZONES.length, "ids are unique");
  assert.equal(zoneById("lower-back").flags[0], "lowback");
  assert.equal(injuryName({ zone: "lower-back", side: "left" }), "Lower back, left");
  assert.equal(injuryPhrase({ zone: "knee", side: "right" }), "right knee");
  assert.equal(injuryName({ zone: "neck", side: null }), "Neck");
});

test("the lifts that load the lower back carry the flag", () => {
  for (const id of ["a1", "b1", "b7", "c3", "c4"]) {
    assert.ok(findExercise(id).flags.includes("lowback"), `${findExercise(id).name} should be lowback-flagged`);
  }
  assert.ok(!findExercise("a3").flags.includes("lowback"), "the chest-supported row spares the back");
  assert.ok(allExercises().filter((e) => e.flags.includes("lowback")).length >= 5);
});

// ---- Migration ----------------------------------------------------------------

test("every old slider score moves to its injury, and energy and sleep stay", () => {
  fresh();
  const [s1, s2, s3] = store.getSessions().slice().reverse();
  assert.deepEqual(s1.injuries, { "knee-right": 0, "tightness-right": 2, "shoulder-right": 1, neck: 0 });
  assert.deepEqual(s1.symptoms, { energy: 7, sleep: 7 });
  assert.equal(s3.injuries["tightness-right"], 4);
  assert.deepEqual(store.injuryHistory("tightness-right").map((h) => h.score), [2, 3, 4]);
  assert.deepEqual(store.injuryHistory("knee-right").map((h) => h.score), [0, 1, 1]);
  assert.equal(s2.symptoms.knee, undefined, "the old key is gone, not duplicated");
});

test("the starting list: knee and shoulder chronic, the left QL flared, history-dated", () => {
  fresh();
  const list = store.getInjuries();
  assert.deepEqual(list.map((i) => i.id), STARTING_INJURIES.map((i) => i.id));
  assert.equal(store.getInjury("knee-right").chronic, true);
  assert.equal(store.getInjury("shoulder-right").chronic, true);
  assert.equal(store.getInjury("tightness-right").chronic, false);
  assert.equal(store.getInjury("wrist-left").chronic, false);
  const ql = store.getInjury("lowback-left");
  assert.equal(injuryName(ql), "Lower back, left");
  assert.equal(ql.note, "QL");
  assert.ok(ql.initial >= HOLD_AT.acute, "still flared: it holds the lumbar lifts until rated lower");
  assert.equal(store.getInjury("knee-right").started.date, "2026-08-19T17:00:00.000Z");
  assert.deepEqual(store.getInjury("tightness-right").flags, ["leglength", "hamstring"], "keeps the old gate's reach");
  assert.ok(!("legacy" in store.getInjury("knee-right")));
});

test("migration runs once: a v7 blob keeps the list it has", () => {
  fresh();
  store.archiveInjury("neck");
  const again = store.importData(JSON.parse(store.exportData()));
  assert.ok(again.injuries.find((i) => i.id === "neck").archivedAt, "not re-seeded over the top");
  assert.equal(again.injuries.length, STARTING_INJURIES.length);
});

test("a workout in progress across the update keeps its check-in", () => {
  fresh();
  store.saveDraft({ dayId: "A", dayName: "Day A", symptomsDone: true, symptoms: { knee: 5, wrist: 2, energy: 6 }, entries: [] });
  const d = store.loadDraft();
  assert.deepEqual(d.injuries, { "knee-right": 5, "wrist-left": 2 });
  assert.deepEqual(d.symptoms, { energy: 6 });
  store.clearDraft();
});

// ---- Check-in defaults ----------------------------------------------------------

test("chronic pre-fills at its usual level; acute where it was last; new at its first rating", () => {
  const hist = (...xs) => xs.map((score, i) => ({ date: daysAgo(xs.length - i), score }));
  assert.equal(prefillScore({ chronic: true }, hist(1, 1, 1, 6, 1, 1)), 1, "one bad day doesn't move the baseline");
  assert.equal(prefillScore({ chronic: false }, hist(5, 4, 3)), 3);
  assert.equal(prefillScore({ chronic: false, initial: 4 }, []), 4);
  fresh();
  const d = store.checkinDefaults();
  assert.equal(d["knee-right"], 1);
  assert.equal(d["tightness-right"], 4);
  assert.equal(d["lowback-left"], 4);
});

// ---- Fade, keep, archive, flare --------------------------------------------------

test("two weeks at 0–1 asks about an acute injury, never a chronic one", () => {
  const inj = { chronic: false };
  const quiet = [{ date: daysAgo(16), score: 1 }, { date: daysAgo(9), score: 0 }, { date: daysAgo(2), score: 1 }];
  assert.equal(fadeDue(inj, quiet), true);
  assert.equal(fadeDue({ chronic: true }, quiet), false);
  assert.equal(fadeDue(inj, quiet.slice(1)), false, `needs ${FADE_DAYS} days of quiet`);
  assert.equal(fadeDue(inj, [...quiet, { date: daysAgo(1), score: 3 }]), false);
  assert.equal(fadeDue(inj, [{ date: daysAgo(20), score: 4 }, ...quiet.slice(1)]), false, "the clock starts after the last bad day");
  assert.equal(fadeDue({ ...inj, keptAt: daysAgo(3) }, quiet), false, "\"still bothering me\" restarts it");
});

test("the store asks, archives on 'healed', and the history survives", () => {
  fresh();
  logScores({ "wrist-left": 1, "knee-right": 1 }, daysAgo(17));
  logScores({ "wrist-left": 0, "knee-right": 0 }, daysAgo(10));
  logScores({ "wrist-left": 1, "knee-right": 1 }, daysAgo(3));
  const due = store.injuriesToFade().map((i) => i.id);
  assert.ok(due.includes("wrist-left"));
  assert.ok(!due.includes("knee-right"), "chronic never fades");

  store.keepInjury("wrist-left");
  assert.ok(!store.injuriesToFade().some((i) => i.id === "wrist-left"));

  store.archiveInjury("wrist-left");
  assert.ok(!store.getInjuries().some((i) => i.id === "wrist-left"));
  assert.ok(!("wrist-left" in store.checkinDefaults()), "off the check-in");
  assert.equal(store.injuryHistory("wrist-left").length, 3, "history kept");
  assert.equal(store.archivedMatch("wrist", "left").id, "wrist-left");
});

test("a flare-up brings the archived injury back with its history", () => {
  fresh();
  const before = store.injuryHistory("wrist-left").length;
  store.archiveInjury("wrist-left");
  const back = store.reviveInjury("wrist-left", { score: 5, name: "Hammer Curl", movementId: "hammer-curl" });
  assert.equal(back.archivedAt, null);
  assert.equal(back.initial, 5);
  assert.equal(back.log.at(-1).event, "flare");
  assert.equal(back.log.at(-1).name, "Hammer Curl");
  logScores({ "wrist-left": 5 }, daysAgo(0));
  assert.equal(store.injuryHistory("wrist-left").length, before + 1, "one continuous history");
  assert.match(store.coachReport(), /\*\*Wrist \/ hand, left\*\*.*flared back 1×/);
});

// ---- Adding, tweaking ------------------------------------------------------------

test("'I tweaked something' records the lift and the day it started", () => {
  fresh();
  const inj = store.addInjury({
    zone: "lower-back", side: "right", note: "", score: 6,
    started: { date: "2026-12-04T18:00:00.000Z", exerciseId: "b1", movementId: "barbell-deadlift", name: "Barbell Deadlift" },
  });
  assert.equal(inj.started.name, "Barbell Deadlift");
  assert.equal(inj.started.date, "2026-12-04T18:00:00.000Z");
  assert.equal(inj.log[0].event, "tweaked");
  assert.equal(store.checkinDefaults()[inj.id], 6);
  assert.match(store.coachReport(), /\*\*Lower back, right\*\*: no scores yet — acute, holds at 3\+; tweaked on Barbell Deadlift 2026-12-04/);
  assert.throws(() => store.addInjury({ zone: "spleen" }));
});

test("only a mistake can be deleted; anything scored is archived instead", () => {
  fresh();
  const oops = store.addInjury({ zone: "calf", side: "left", score: 2 });
  assert.equal(store.deleteInjury(oops.id), true);
  assert.equal(store.getInjury(oops.id), null);
  assert.equal(store.deleteInjury("knee-right"), false);
  assert.ok(store.getInjury("knee-right"));
});

test("switching an injury chronic is logged and changes its hold line", () => {
  fresh();
  store.updateInjury("tightness-right", { chronic: true, note: "  leg length  " });
  const inj = store.getInjury("tightness-right");
  assert.equal(inj.note, "leg length");
  assert.equal(inj.log.at(-1).event, "chronic");
  const c = store.checkinFor({ injuries: { "tightness-right": 3 } });
  assert.equal(symptomGate(["hamstring"], c), null, "chronic holds at 4, not 3");
});

// ---- What the engine and the deload read -------------------------------------------

test("the check-in reaches the engine: the flared QL holds the deadlift, not the bench", () => {
  fresh();
  const c = store.checkinFor({ symptoms: { energy: 7, sleep: 7 }, injuries: { "lowback-left": 4, "knee-right": 1 } });
  assert.equal(c.energy, 7);
  const g = symptomGate(findExercise("b1").flags, c);
  assert.equal(g.injury, "lowback-left");
  assert.equal(g.label, "left lower back");
  assert.equal(symptomGate(findExercise("a2").flags, c), null);
  const sugg = store.suggestion("barbell-deadlift", findExercise("b1").prescription, { symptoms: c, flags: findExercise("b1").flags });
  assert.equal(sugg.guard, "symptom");
});

test("the deload trigger reads big-joint injuries, not the wrist or neck", () => {
  fresh();
  // This week: a wrecked wrist and neck, big joints fine → no symptom deload.
  logScores({ "wrist-left": 9, neck: 9, "knee-right": 1, "shoulder-right": 1 }, daysAgo(0));
  assert.ok(store.deloadStatus().symptomLoad <= 1.5);
  logScores({ "lowback-left": 9, "tightness-right": 8 }, daysAgo(0));
  assert.ok(store.deloadStatus().symptomLoad >= 4.5);
});

test("the coach report lists injuries, chronic or acute, and the healed ones", () => {
  fresh();
  store.archiveInjury("neck");
  const r = store.coachReport();
  assert.match(r, /## Injuries & recovery/);
  assert.match(r, /\*\*Knee, right\*\* \(Meniscus[^)]*\): latest 1\/10, avg 0\.7 over 3 check-ins, last few 0 → 1 → 1 — chronic, holds at 4\+/);
  assert.match(r, /\*\*Lower back, left\*\* \(QL\): no scores yet — acute/);
  assert.match(r, /✓ Healed \(archived \d{4}-\d{2}-\d{2}\): Neck/);
  assert.doesNotMatch(r, /undefined/);
});

// ---- One injury, several areas (the QL and the glute together) ---------------

const { injuryAreas, injuryFlags, normalizeAreas, liftFlags } = await import("../js/injuries.js");

test("one injury can cover several areas: named together, flags are the union", () => {
  fresh();
  const inj = store.addInjury({ areas: [{ zone: "lower-back", side: "left" }, { zone: "glute", side: "left" }], note: "QL", score: 5 });
  assert.equal(injuryAreas(inj).length, 2);
  assert.equal(injuryName(inj), "Lower back, left + Glute / butt, left");
  assert.equal(injuryPhrase(inj), "left lower back and left glute / butt");
  for (const f of ["lowback", "leglength", "pattern:hip-extension"]) assert.ok(injuryFlags(inj).includes(f), f);
  assert.equal(inj.zone, "lower-back", "the first area is mirrored for older readers");
  // One score per injury, and it gates both areas' lifts.
  const c = store.checkinFor({ injuries: { [inj.id]: 5 } });
  assert.equal(c.injuries.length, 1);
  assert.equal(symptomGate(["leglength"], c).injury, inj.id);
  assert.equal(symptomGate(["lowback"], c).injury, inj.id);
  assert.equal(symptomGate(["shoulder"], c), null);
  // Neck + shoulder blade: neck's flag plus nothing from the upper back.
  // Neck + right shoulder blade: the neck's flag plus what loads the upper back.
  const neck = store.addInjury({ areas: [{ zone: "neck", side: "left" }, { zone: "upper-back", side: "right" }], score: 2 });
  assert.deepEqual(neck.areas, [{ zone: "neck", side: null }, { zone: "upper-back", side: "right" }], "unsided zones carry no side");
  assert.ok(injuryFlags(neck).includes("neck"));
  assert.ok(injuryFlags(neck).includes("pattern:horizontal-pull"));
});

test("picked areas are cleaned: unknown zones refused, both sides of a zone become 'both'", () => {
  assert.deepEqual(normalizeAreas([{ zone: "knee", side: "left" }, { zone: "knee", side: "right" }]), [{ zone: "knee", side: "both" }]);
  assert.deepEqual(normalizeAreas([{ zone: "knee", side: "left" }, { zone: "knee", side: "left" }]), [{ zone: "knee", side: "left" }]);
  fresh();
  assert.throws(() => store.addInjury({ areas: [{ zone: "knee", side: "left" }, { zone: "spleen" }] }));
  assert.throws(() => store.addInjury({ areas: [] }));
});

test("a multi-area injury counts toward the deload if any area is a big joint", () => {
  fresh();
  const inj = store.addInjury({ areas: [{ zone: "wrist", side: "left" }, { zone: "shoulder", side: "left" }], score: 9 });
  logScores({ [inj.id]: 9 }, daysAgo(0));
  assert.ok(store.deloadStatus().symptomLoad >= 9);
});

test("a flare-up matches on any shared area, and brings the new areas along", () => {
  fresh();
  const inj = store.addInjury({ areas: [{ zone: "lower-back", side: "right" }], score: 4 });
  logScores({ [inj.id]: 4 }, daysAgo(5));
  store.archiveInjury(inj.id);
  const picked = [{ zone: "lower-back", side: "right" }, { zone: "glute", side: "right" }];
  assert.equal(store.archivedMatch(picked).id, inj.id);
  assert.equal(store.archivedMatch([{ zone: "glute", side: "left" }]), null);
  const back = store.reviveInjury(inj.id, { score: 6, areas: picked });
  assert.equal(injuryName(back), "Lower back, right + Glute / butt, right");
  assert.equal(store.injuryHistory(inj.id).length, 1, "same record, same history");
});

test("arm and back zones hold lifts by what they do, not only by hand-tagged flags", () => {
  fresh();
  const bi = store.addInjury({ areas: [{ zone: "biceps", side: "left" }], score: 5 });
  const c = store.checkinFor({ injuries: { [bi.id]: 5 } });
  const lift = (slot) => liftFlags(findExercise(slot).flags, getMovement(findExercise(slot).movement));
  assert.ok(symptomGate(lift("c5"), c), "the hammer curl holds");
  assert.ok(symptomGate(lift("b9"), c), "so do pull-ups");
  assert.equal(symptomGate(lift("a1"), c), null, "the squat doesn't");
  const tri = store.addInjury({ areas: [{ zone: "triceps", side: "right" }], score: 5 });
  const t = store.checkinFor({ injuries: { [tri.id]: 5 } });
  assert.ok(symptomGate(["pattern:" + getMovement("barbell-bench-press").pattern], t), "a sore triceps holds the bench");
});

// ---- The check-in is optional: a slot at the top of the session ----------------

test("unrated, the usual levels still steer the engine — the flared QL holds the deadlift", () => {
  fresh();
  const draft = { symptoms: {}, injuries: {}, symptomsDone: false };
  const live = store.liveCheckin(draft);
  const ql = live.injuries.find((i) => i.id === "lowback-left");
  assert.equal(ql.score, 4);
  assert.ok(symptomGate(findExercise("b1").flags, live), "deadlift holds without a check-in");
  assert.equal(live.energy, undefined, "readiness is unknown, so the empty-tank hold can't fire");
});

test("an ignored check-in saves nothing; Close keeps only what moved; Done confirms every row", () => {
  fresh();
  assert.deepEqual(store.checkinRecord({ symptoms: {}, injuries: {} }), { injuries: {}, symptoms: {}, checkin: "skipped" });

  const partial = store.checkinRecord({ symptoms: {}, injuries: { "lowback-left": 6 } });
  assert.deepEqual(partial.injuries, { "lowback-left": 6 });
  assert.equal(partial.checkin, "partial");

  const done = store.checkinRecord({ symptoms: { sleep: 4 }, injuries: { "lowback-left": 6 }, symptomsDone: true });
  assert.equal(done.checkin, "done");
  assert.equal(done.injuries["lowback-left"], 6);
  assert.equal(done.injuries["knee-right"], 1, "untouched rows confirmed at their usual level");
  assert.deepEqual(done.symptoms, { energy: 7, sleep: 4 });
});

test("skipped check-ins don't count as quiet days toward fading an injury", () => {
  fresh();
  logScores({ "wrist-left": 1 }, daysAgo(17));
  // Two weeks of workouts with the check-in ignored: no scores recorded.
  for (const d of [12, 8, 3]) {
    store.addSession({ date: daysAgo(d), dayId: "A", dayName: "Day A", ...store.checkinRecord({ symptoms: {}, injuries: {} }), metrics: {}, notes: "", entries: [] });
  }
  assert.equal(store.injuryHistory("wrist-left").length, 1, "only the rated session is history");
  assert.ok(!store.injuriesToFade().some((i) => i.id === "wrist-left"), "one rating 17 days ago is not two quiet weeks");
});
