// =============================================================================
// store.js — all persistence. Single localStorage key holding one JSON blob.
// Data lives on THIS device only, so export/import is how you back up & move.
// =============================================================================

import { getMovement, resolveMovementId, movementName, seedSourcesFor, invertLoad, isCustomMovement } from "./movements.js";
import {
  setAmount, setLoad, isLogged, estimate1RM, setVolume,
  formatSet, staticWarnings, measureInfo, prescriptionFor,
} from "./measures.js";
import { applyInferredRoles, workingSets, roleLabel, topWorkingLoad } from "./sets.js";
import { workingEffort, rirFromRpe, harderSideLabel } from "./effort.js";
import {
  nextPrescription, seedPrescription, summarize, stallState, warmupRamp,
  rampPrescription, rampState, rampSchedule, resetFrom, canRamp, RESET_DEFAULTS, RAMP_MAX_WEEKS,
} from "./engine.js";
import { allExercises, findExercise, PROGRAM, GOALS, STARTING_INJURIES } from "./program.js";
import { zoneById, injuryName, injuryPhrase, injuryFlags, injuryAreas, injuryIsBig, normalizeAreas, areaKey, prefillScore, fadeDue, holdAt, liftFlags } from "./injuries.js";
import { goalProgress, weeksProgress, repEquivalents } from "./goals.js";

const KEY = "gymtools.v1";
const DRAFT_KEY = "gymtools.draft.v1";

// Bump when the shape of a stored session changes, and add a step to
// MIGRATIONS. Steps run in order, are idempotent, and never drop data.
export const DATA_VERSION = 7;

const DEFAULT_DATA = {
  version: DATA_VERSION,
  profile: {
    name: "Tim",
    units: "lb", // "lb" | "kg"
    createdAt: new Date().toISOString(),
  },
  sessions: [],      // completed workout sessions
  bodyweight: [],    // { date, weight }
  // Per-movement corrections from the weekly review (#11). Keyed by movement
  // slug; each one overrides the engine for that movement's NEXT session only.
  overrides: {},
  // Every correction ever applied, with what the engine had proposed at the
  // time. This is the learning signal: a movement the review keeps pushing up
  // is a movement the engine is consistently undershooting.
  overrideLog: [],
  // Injuries, active and archived (injuries.js). Each session stores today's
  // score per injury as session.injuries = { [injuryId]: 0..10 }; the record
  // here is what the id means. Archived ones stay, so their history does too.
  injuries: [],
  settings: {
    restTimerDefault: 90, // seconds
    sound: true,
    // How many CONSECUTIVE trained weeks before a deload week (#8). Counted in
    // weeks he actually trained, so skipping a week is its own rest rather than
    // something that pushes the deload further away. 0 turns it off.
    deloadEveryWeeks: 4,
  },
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

let cache = null;

export function load() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = migrate(raw ? JSON.parse(raw) : { version: DATA_VERSION });
  } catch (e) {
    console.error("Failed to load data, starting fresh", e);
    cache = clone(DEFAULT_DATA);
  }
  return cache;
}

// The (exerciseId → movement slug) mapping as it stood when history was first
// attributed. FROZEN: the program's slots get re-pointed at new movements over
// time, and old sessions must keep the movement they were actually performed
// with. Never edit an existing line here — only append new slots.
const LEGACY_SLOT_MOVEMENTS = Object.freeze({
  a1: "barbell-box-squat",
  a2: "barbell-bench-press",
  a3: "chest-supported-db-row",
  a4: "db-reverse-lunge",
  a5: "face-pull",
  a6: "pallof-press-half-kneeling",
  b1: "barbell-rdl",
  b2: "lat-pulldown",
  b3: "db-shoulder-press-seated",
  b4: "single-leg-leg-press",
  b5: "seated-leg-curl",
  b6: "cable-external-rotation",
  b7: "suitcase-carry",
  c1: "barbell-hip-thrust",
  c2: "db-lateral-lunge",
  c3: "db-row-single-arm",
  c4: "single-leg-db-rdl",
  c5: "incline-db-curl",
  c6: "triceps-rope-pushdown",
  c7: "side-plank",
});

// v1 → v2: give every entry a movement identity.
// Until now history keyed on the program SLOT, so a 🎲 swap handed the next
// session another implement's weight (issue #2). The swapped movement was
// always in the data as a display string — we just never read it.
function migrateEntriesToMovements(data) {
  for (const session of data.sessions || []) {
    for (const entry of session.entries || []) {
      if (entry.movementId) continue;
      // Order matters. An explicit swap wins; after that the name the entry
      // recorded beats the slot map, because THAT is what the app showed him on
      // the day. Slots get re-pointed at new movements over time — b3 has been
      // an incline press and a shoulder press — so the map is only the last
      // resort, for entries whose recorded name no longer resolves.
      const fromVariant = resolveMovementId(entry.variant);
      const slug = fromVariant || resolveMovementId(entry.name) || LEGACY_SLOT_MOVEMENTS[entry.exerciseId];
      entry.movementId = slug || null;
      // `variant` becomes a slug too. Anything we can't place keeps its
      // original text in variantName so nothing is silently lost.
      if (entry.variant) {
        if (fromVariant) entry.variant = fromVariant;
        else { entry.variantName = entry.variant; entry.variant = null; }
      }
      stampEntryMeasure(entry);
    }
  }
}

// What was asked of this entry. Sessions record their own prescription from
// here on; older ones fall back to what the slot prescribes today, which is the
// best available reading of a range nobody wrote down at the time.
export function entryPrescription(entry) {
  if (entry && entry.prescription && entry.prescription.measure) return entry.prescription;
  const slot = allExercises().find((e) => e.id === (entry && entry.exerciseId)) || null;
  return prescriptionFor(slot, getMovement(entry && entry.movementId));
}

// v2 → v3: classify each logged set as ramp-up / working / back-off (issue #3).
function migrateSetRoles(data) {
  for (const session of data.sessions || []) {
    for (const entry of session.entries || []) {
      applyInferredRoles(entry.sets || [], entryPrescription(entry), getMovement(entry.movementId));
    }
  }
}

// v3 → v4: typed measures (issue #4). The second column stops being "reps" for
// everything and becomes `amount`, read in the movement's own unit. Anything
// implausible is flagged for review rather than quietly kept — the 140 × 120
// hip-thrust typo put a 700 lb estimated 1RM in the chart.
function migrateTypedMeasures(data) {
  for (const session of data.sessions || []) {
    for (const entry of session.entries || []) {
      stampEntryMeasure(entry);
      const mv = getMovement(entry.movementId);
      for (const set of entry.sets || []) {
        if (set.amount == null && set.reps != null) set.amount = Number(set.reps);
        delete set.reps;
        if (set.confirmed || set.suspect) continue;
        const warn = staticWarnings(mv, set)[0];
        if (warn) set.suspect = warn.code;
      }
    }
  }
}

// v4 → v5: record what was prescribed, and re-read the set roles with it.
// Knowing the rep range is what separates a top set he FAILED out of from one
// he finished before deliberately dropping the weight — a distinction the load
// sequence alone can't make once there's a ramp in front of it.
function migrateStampPrescriptions(data) {
  for (const session of data.sessions || []) {
    for (const entry of session.entries || []) {
      entry.prescription = entryPrescription(entry);
      applyInferredRoles(entry.sets || [], entry.prescription, getMovement(entry.movementId));
    }
  }
}

// v5 → v6: the Wednesday "RDL" was a deadlift. b1 named the Romanian deadlift
// from day one, but Tim pulled from the floor every rep (2026-11-09: "I've
// been doing regular dead lift all the way to the floor every rep"), and the
// same on the hex bar ("yes for hex bar as well"). Every b1 entry filed as
// either RDL moves to its deadlift, with any pending review override for it.
const DEADLIFT_REFILE = { "barbell-rdl": "barbell-deadlift", "hex-bar-rdl": "hex-bar-deadlift" };

function migrateDeadliftRefile(data) {
  for (const session of data.sessions || []) {
    for (const entry of session.entries || []) {
      const to = entry.exerciseId === "b1" && DEADLIFT_REFILE[entry.movementId];
      if (!to) continue;
      entry.movementId = to;
      // The barbell deadlift is now the slot's own movement; the hex bar is a swap.
      entry.variant = to === "barbell-deadlift" ? null : to;
      entry.variantName = null;
    }
  }
  const ov = data.overrides || {};
  for (const [from, to] of Object.entries(DEADLIFT_REFILE)) {
    if (ov[from] && !ov[to]) {
      ov[to] = { ...ov[from], movementId: to };
      delete ov[from];
    }
  }
}

// v7: the fixed symptom sliders become a list of injuries. Each old slider's
// scores move from session.symptoms[key] to session.injuries[injuryId], and the
// injury's start date is the first session that scored it. Energy and sleep
// stay where they were. Nothing is dropped: the scores move, they don't vanish.
const LEGACY_INJURY = Object.freeze(Object.fromEntries(
  STARTING_INJURIES.filter((i) => i.legacy).map((i) => [i.legacy, i.id])));

function moveLegacyScores(obj) {
  if (!obj || !obj.symptoms) return;
  for (const [key, id] of Object.entries(LEGACY_INJURY)) {
    if (obj.symptoms[key] == null) continue;
    obj.injuries = obj.injuries || {};
    if (obj.injuries[id] == null) obj.injuries[id] = Number(obj.symptoms[key]);
    delete obj.symptoms[key];
  }
}

function migrateInjuries(data) {
  for (const s of data.sessions || []) moveLegacyScores(s);
}

// The starting list, dated from the history it inherits.
function seedInjuries(sessions = []) {
  const now = new Date().toISOString();
  const sorted = sessions.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  return STARTING_INJURIES.map(({ legacy, ...inj }) => {
    const first = sorted.find((s) => s.injuries && s.injuries[inj.id] != null);
    return {
      ...clone(inj),
      started: { date: first ? first.date : now },
      archivedAt: null,
      log: [{ date: now, event: legacy ? "migrated" : "added", ...(legacy ? { from: legacy } : {}) }],
    };
  });
}

const MIGRATIONS = [
  migrateEntriesToMovements, // → 2
  migrateSetRoles,           // → 3
  migrateTypedMeasures,      // → 4
  migrateStampPrescriptions, // → 5
  migrateDeadliftRefile,     // → 6
  migrateInjuries,           // → 7
];

// Denormalize how the entry was measured onto the entry itself, so a session
// logged years ago still reads correctly if the registry later changes.
function stampEntryMeasure(entry) {
  const mv = getMovement(entry.movementId);
  if (!mv) return entry;
  if (!entry.measure) entry.measure = mv.measure;
  if (!entry.loadMode) entry.loadMode = mv.loadMode;
  return entry;
}

function migrate(data) {
  // Fill in any missing top-level fields from defaults (forward-compatible).
  const merged = { ...clone(DEFAULT_DATA), ...data };
  merged.profile = { ...DEFAULT_DATA.profile, ...(data.profile || {}) };
  merged.settings = { ...DEFAULT_DATA.settings, ...(data.settings || {}) };
  merged.sessions = data.sessions || [];
  merged.bodyweight = data.bodyweight || [];

  // Run every step this blob hasn't seen yet. Steps are idempotent, so a blob
  // arriving from cloud sync at an unknown version is safe to re-run.
  const from = Number(data.version) || 1;
  for (let v = from; v < DATA_VERSION; v++) {
    const step = MIGRATIONS[v - 1];
    if (step) step(merged);
  }
  // Injuries are seeded once, after the scores have moved, so each one can be
  // dated from the history it picked up. A blob that already has a list keeps it.
  if (!Array.isArray(data.injuries)) merged.injuries = seedInjuries(merged.sessions);
  merged.version = DATA_VERSION;
  return merged;
}

// Drafts predate the current shape too — a workout can be in progress across an
// app update. Same treatment, minus the frozen slot map: a draft is from today,
// so the live program is the right source for its movement identities.
function migrateDraft(draft, program) {
  if (!draft || !draft.entries) return draft;
  moveLegacyScores(draft);
  for (const entry of draft.entries) {
    if (!entry.movementId) {
      const slot = program && program.find((e) => e.id === entry.exerciseId);
      entry.movementId = resolveMovementId(entry.variant) || (slot && slot.movement) || resolveMovementId(entry.name) || null;
      if (entry.variant) {
        const slug = resolveMovementId(entry.variant);
        if (slug) entry.variant = slug;
        else { entry.variantName = entry.variant; entry.variant = null; }
      }
    }
    stampEntryMeasure(entry);
    for (const set of entry.sets || []) {
      if (set.amount == null && set.reps != null) set.amount = Number(set.reps);
      delete set.reps;
    }
    if (!entry.prescription) {
      const slot = program && program.find((e) => e.id === entry.exerciseId);
      entry.prescription = prescriptionFor(slot || null, getMovement(entry.movementId));
    }
    applyInferredRoles(entry.sets || [], entry.prescription, getMovement(entry.movementId));
  }
  return draft;
}

let saveHook = null;
// Register a callback fired after every local save (used by cloud sync to push).
export function onSave(fn) { saveHook = fn; }

export function save() {
  if (!cache) return;
  gen++;
  cache.updatedAt = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(cache));
  if (saveHook) { try { saveHook(); } catch (e) { /* ignore */ } }
}

export function getUpdatedAt() { return load().updatedAt || null; }

// Overwrite local data with a remote snapshot WITHOUT bumping the timestamp or
// firing the save hook (so pulling doesn't echo back as a push).
export function applyRemote(data) {
  cache = migrate(data);
  gen++;
  localStorage.setItem(KEY, JSON.stringify(cache));
}

export function getProfile() { return load().profile; }
export function setProfile(patch) {
  const d = load();
  d.profile = { ...d.profile, ...patch };
  save();
}
export function getSettings() { return load().settings; }
export function setSettings(patch) {
  const d = load();
  d.settings = { ...d.settings, ...patch };
  save();
}

// Derived reads are asked for dozens of times per screen (every lift row, every
// goal, the index, the trends), and each used to re-sort and re-walk the whole
// log. That cost grows with every session logged, so the answers are kept until
// the data changes: save() and anything that replaces the blob bump `gen`, and
// the sessions array's identity and length catch an edit made around them.
let gen = 0;
const memo = { key: null, sessions: null, history: new Map() };
function memoFor(d) {
  const key = `${gen}:${d.sessions.length}`;
  if (memo.key !== key || memo.src !== d.sessions) {
    memo.key = key; memo.src = d.sessions; memo.sessions = null; memo.history = new Map();
  }
  return memo;
}

// Newest first. A fresh array each call, so callers may reorder it freely.
export function getSessions() {
  const m = memoFor(load());
  if (!m.sessions) m.sessions = m.src.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  return m.sessions.slice();
}

export function addSession(session) {
  const d = load();
  session.id = session.id || cryptoId();
  d.sessions.push(session);
  save();
  clearDraft();
  return session;
}

export function deleteSession(id) {
  const d = load();
  d.sessions = d.sessions.filter((s) => s.id !== id);
  save();
}

export function updateSession(id, patch) {
  const d = load();
  const s = d.sessions.find((x) => x.id === id);
  if (s) { Object.assign(s, patch); save(); }
  return s;
}

// The most recent completed session (shown as the "Last session" recap, where
// you can flag a migraine after the fact).
export function lastSession() {
  return getSessions()[0] || null;
}

// Tonnage for a session — every set that moved a load, ramp-ups included, since
// this is "how taxing was that session" rather than a progression signal. Only
// loaded rep work counts: seconds and yards have no business being summed into
// a pounds total, and a set flagged as a typo would swamp the number (issue #4).
export function sessionVolume(s) {
  return (s.entries || []).reduce((v, e) => {
    const mv = getMovement(e.movementId);
    return v + (e.sets || []).reduce((vv, x) => vv + (x.suspect ? 0 : setVolume(mv, x)), 0);
  }, 0);
}

// A migraine lands ~5 h after a taxing session, so a session still unflagged a
// day later didn't cause one. That silence is what lets the app stop asking:
// you flag the ones that hurt, and everything older than the window counts as a
// clean session on its own.
export const MIGRAINE_WINDOW_H = 24;

// true = flagged, false = settled with no migraine, null = too soon to say.
export function migraineState(s, now = Date.now()) {
  if (s.causedMigraine === true) return true;
  if (s.causedMigraine === false) return false;
  const t = Date.parse(s.date);
  if (Number.isNaN(t)) return null;
  return now - t >= MIGRAINE_WINDOW_H * 3600 * 1000 ? false : null;
}

// Flag / unflag a past session from its recap card.
export function setMigraine(id, caused) {
  return updateSession(id, { causedMigraine: caused });
}

// Compare training load of sessions that triggered a migraine vs. those that
// didn't — surfaces Tim's personal "too taxing" threshold once there's data.
export function migraineInsight(now = Date.now()) {
  const rated = getSessions().filter((s) => migraineState(s, now) != null);
  const hit = rated.filter((s) => migraineState(s, now) === true);
  const ok = rated.filter((s) => migraineState(s, now) === false);
  if (hit.length === 0 || ok.length === 0) {
    return { enough: false, migraineCount: hit.length, ratedCount: rated.length };
  }
  const avg = (arr) => Math.round(arr.reduce((a, s) => a + sessionVolume(s), 0) / arr.length);
  return {
    enough: true,
    migraineCount: hit.length,
    ratedCount: rated.length,
    avgVolMigraine: avg(hit),
    avgVolOk: avg(ok),
  };
}

// ---- Bodyweight ------------------------------------------------------------
export function getBodyweight() {
  return load().bodyweight.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
}
export function addBodyweight(weight, date) {
  const d = load();
  const day = (date || new Date().toISOString()).slice(0, 10);
  d.bodyweight = d.bodyweight.filter((b) => b.date.slice(0, 10) !== day);
  d.bodyweight.push({ date: date || new Date().toISOString(), weight: Number(weight) });
  save();
}

// ---- Draft (in-progress session, survives refresh) -------------------------
export function saveDraft(draft) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) { /* ignore */ }
}
export function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return migrateDraft(JSON.parse(raw), allExercises());
  } catch (e) { return null; }
}
export function clearDraft() { localStorage.removeItem(DRAFT_KEY); }

// ---- History helpers -------------------------------------------------------
// Everything here keys on the MOVEMENT, not the program slot. Log a Barbell
// Incline Press in the shoulder-press slot and it builds incline-press history;
// the slot only decides what's programmed today (issue #2).

function entriesFor(session, movementId) {
  return (session.entries || []).filter((e) => e.movementId === movementId);
}

export function entryMovement(entry) {
  return getMovement(entry && entry.movementId);
}

// What to call an entry on screen: the movement it actually was, falling back
// to whatever text the entry was saved with.
export function entryName(entry) {
  if (!entry) return "";
  return movementName(entry.movementId, entry.variantName || entry.name || entry.movementId || "");
}

// Sets with something actually written in them. Takes the array, not the entry.
export function loggedSets(sets) {
  return (sets || []).filter(isLogged);
}

// Most recent session in which this movement was performed.
export function lastPerformance(movementId) {
  if (!movementId) return null;
  for (const s of getSessions()) {
    for (const entry of entriesFor(s, movementId)) {
      if (loggedSets(entry.sets).length) return { date: s.date, sets: entry.sets, entry };
    }
  }
  return null;
}

// What was last done in this SLOT, whatever movement that was. Used only for
// context ("last Wednesday you did Barbell Incline Press here"), never to
// suggest a load.
export function lastPerformanceInSlot(exerciseId) {
  for (const s of getSessions()) {
    for (const entry of s.entries || []) {
      if (entry.exerciseId === exerciseId && loggedSets(entry.sets).length) {
        return { date: s.date, sets: entry.sets, entry, movementId: entry.movementId };
      }
    }
  }
  return null;
}

// Time series for one movement, working sets only. e1rm is null whenever Epley
// doesn't apply (carries, planks, assisted work, 15+ rep sets) — those chart
// their volume or their best time/distance instead.
export function movementHistory(movementId) {
  const kept = memoFor(load()).history;
  if (!kept.has(movementId)) kept.set(movementId, buildMovementHistory(movementId));
  return kept.get(movementId).slice();
}

function buildMovementHistory(movementId) {
  const mv = getMovement(movementId);
  const out = [];
  for (const s of getSessions().slice().reverse()) {
    let vol = 0, bestE1rm = 0, topWeight = 0, bestAmount = 0, sets = 0, flagged = 0, deload = false;
    const counted = [];
    for (const entry of entriesFor(s, movementId)) {
      if (entry.deload) deload = true;
      for (const set of workingSets(loggedSets(entry.sets))) {
        // A set flagged as a probable typo stays out of the trend until it is
        // either corrected or confirmed — one 140 × 120 ruins the whole line.
        if (set.suspect) { flagged++; continue; }
        sets++;
        counted.push(set);
        vol += setVolume(mv, set);
        const w = setLoad(set) || 0, a = setAmount(set) || 0;
        if (w > topWeight) topWeight = w;
        if (a > bestAmount) bestAmount = a;
        const e1 = estimate1RM(mv, set);
        if (e1 && e1 > bestE1rm) bestE1rm = e1;
      }
    }
    if (!sets) { if (flagged) out.push({ date: s.date, sets: 0, flagged, deload, volume: 0, topWeight: 0, bestAmount: 0, e1rm: null, rpe: null, measure: (mv && mv.measure) || "reps" }); continue; }
    // How hard it was (#5) — optional, and null until he logs it.
    const effort = workingEffort(counted);
    out.push({
      date: s.date,
      sets,
      flagged,
      // A deload is a step DOWN taken on purpose. Charts and the report read
      // this so a planned reset never looks like a lift falling apart (#8).
      deload,
      volume: Math.round(vol),
      topWeight,
      bestAmount,
      e1rm: bestE1rm ? Math.round(bestE1rm) : null,
      rpe: effort ? effort.rpe : null,
      measure: (mv && mv.measure) || "reps",
    });
  }
  return out;
}

// ---- Harder side (#6) -------------------------------------------------------
// One tap per exercise: which side gave out first. Per movement, how often each
// side was flagged and out of how many sessions — a side flagged once is a bad
// day, a side flagged every time is the asymmetry the program exists to fix.
export function harderSideReport() {
  const out = [];
  for (const id of loggedMovementIds()) {
    let L = 0, R = 0, total = 0, date = null;
    for (const s of getSessions().slice().reverse()) {
      for (const entry of entriesFor(s, id)) {
        if (!loggedSets(entry.sets).length) continue;
        total++;
        if (entry.harderSide === "L") { L++; date = s.date; }
        else if (entry.harderSide === "R") { R++; date = s.date; }
      }
    }
    if (!L && !R) continue;
    const side = L >= R ? "L" : "R";
    out.push({
      movementId: id, name: movementName(id, id), side,
      flagged: Math.max(L, R), total, date, mixed: L > 0 && R > 0,
    });
  }
  return out;
}

// Every movement with logged history, newest activity first.
export function loggedMovementIds() {
  const seen = [];
  for (const s of getSessions()) {
    for (const entry of s.entries || []) {
      if (entry.movementId && !seen.includes(entry.movementId) && loggedSets(entry.sets).length) {
        seen.push(entry.movementId);
      }
    }
  }
  return seen;
}

// Personal bests, used to sanity-check a freshly typed number against what this
// movement has ever actually seen.
export function movementBests(movementId) {
  let maxLoad = 0, maxAmount = 0;
  for (const s of getSessions()) {
    for (const entry of entriesFor(s, movementId)) {
      for (const set of loggedSets(entry.sets)) {
        if (set.suspect) continue; // don't let a typo raise the bar
        maxLoad = Math.max(maxLoad, setLoad(set) || 0);
        maxAmount = Math.max(maxAmount, setAmount(set) || 0);
      }
    }
  }
  return { maxLoad, maxAmount };
}

// Estimated 1-rep-max (Epley). Purely informational; we never test true maxes.
export { epley, canEstimate1RM } from "./measures.js";

// ---- Sets flagged for review ------------------------------------------------
// A number that can't be right shouldn't quietly become history. These surface
// in the app with a one-tap fix or "no, that's right" (issue #4).

export function suspectSets() {
  const out = [];
  for (const s of getSessions()) {
    (s.entries || []).forEach((entry, entryIndex) => {
      (entry.sets || []).forEach((set, setIndex) => {
        if (!set.suspect) return;
        out.push({
          sessionId: s.id, date: s.date, entryIndex, setIndex,
          movementId: entry.movementId, name: entryName(entry),
          measure: entry.measure || "reps", code: set.suspect,
          text: formatSet(getMovement(entry.movementId), set),
        });
      });
    });
  }
  return out;
}

function withSuspectSet(sessionId, entryIndex, setIndex, fn) {
  const d = load();
  const session = d.sessions.find((x) => x.id === sessionId);
  const entry = session && (session.entries || [])[entryIndex];
  const set = entry && (entry.sets || [])[setIndex];
  if (!set) return null;
  fn(set, entry);
  save();
  return set;
}

// Correct a flagged value (the 140 × 120 that should have been 140 × 12).
export function fixSuspectSet(sessionId, entryIndex, setIndex, amount) {
  return withSuspectSet(sessionId, entryIndex, setIndex, (set, entry) => {
    set.amount = Number(amount);
    delete set.suspect;
    applyInferredRoles(entry.sets || [], entryPrescription(entry), getMovement(entry.movementId));
  });
}

// "Yes, that really happened" — keep the value, stop asking.
export function confirmSuspectSet(sessionId, entryIndex, setIndex) {
  return withSuspectSet(sessionId, entryIndex, setIndex, (set) => {
    set.confirmed = true;
    delete set.suspect;
  });
}

// ---- Logged as the wrong movement --------------------------------------------
// The 🎲 swap only exists mid-workout, so an entry saved under the slot's
// default when he actually did one of its alternatives (weeks of assisted
// pull-ups filed as Lat Pulldown) had no way out. These re-file it.

// What this entry could honestly have been instead: its slot's movement and 🎲
// options, measured the same way, so the logged numbers keep their meaning.
export function entryMovementOptions(entry) {
  const slot = findExercise(entry && entry.exerciseId);
  const current = getMovement(entry && entry.movementId);
  if (!slot || !current) return [];
  return [slot.movement, ...(slot.alternatives || [])]
    .filter((slug, i, all) => all.indexOf(slug) === i && slug !== current.slug)
    .filter((slug) => { const mv = getMovement(slug); return mv && mv.measure === current.measure; });
}

// Re-file one logged entry as another movement. `assistFrom` is for the case
// where the number written down was the weight actually pulled rather than the
// assist the machine was set to: each load becomes `assistFrom - load`, so pass
// bodyweight. Leave it out when the numbers already are the assist.
export function changeEntryMovement(sessionId, entryIndex, movementId, { assistFrom = null } = {}) {
  const mv = getMovement(movementId);
  const d = load();
  const session = d.sessions.find((x) => x.id === sessionId);
  const entry = session && (session.entries || [])[entryIndex];
  if (!entry || !mv) return null;
  const from = getMovement(entry.movementId);
  if (from && from.measure !== mv.measure) return null;
  const slot = findExercise(entry.exerciseId);
  if (assistFrom != null && Number(assistFrom) > 0) {
    (entry.sets || []).forEach((set) => {
      const w = setLoad(set);
      if (w != null) set.weight = Math.max(0, Number(assistFrom) - w);
    });
  }
  entry.movementId = mv.slug;
  entry.variant = slot && slot.movement === mv.slug ? null : mv.slug;
  entry.variantName = null;
  entry.measure = mv.measure;
  entry.loadMode = mv.loadMode;
  entry.prescription = prescriptionFor(slot, mv);
  // Roles were inferred for the old movement (an assist stack reads "heavier"
  // backwards), so infer again; anything he set by hand stays as he set it.
  applyInferredRoles(entry.sets || [], entry.prescription, mv);
  save();
  return entry;
}

// ---- Suggestion -------------------------------------------------------------
// The store's job here is only to assemble history and hand it to the engine
// (js/engine.js, issues #7–#9), which owns every decision and is pure enough to
// unit-test against a fixture. Nothing below reasons about loads.

// Every performance of this movement, newest first, in the shape the engine
// wants: logged sets only, typo-flagged sets excluded, pain and deload carried
// through. A set flagged as implausible would otherwise decide the next load.
export function movementSessions(movementId, limit = 12) {
  if (!movementId) return [];
  const movement = getMovement(movementId);
  const out = [];
  for (const s of getSessions()) {
    for (const entry of entriesFor(s, movementId)) {
      const logged = loggedSets(entry.sets);
      const kept = logged.filter((x) => !x.suspect);
      if (!kept.length) continue;
      // Roles were inferred against the WHOLE set list, flagged set included.
      // Pull a bogus top set out from under them and the roles it implied have
      // to go too: 150, 155 and a mistyped 1550 classify as ramp, ramp, work,
      // and dropping the 1550 leaves two ramps and no working set at all. The
      // engine then reads the session as empty and the card calls a lift you
      // did on Friday a first-timer. Re-infer on what's actually left — on a
      // copy, so nothing the athlete logged is rewritten behind their back.
      const sets = kept.length === logged.length
        ? kept
        : applyInferredRoles(kept.map((x) => ({ ...x })), entryPrescription(entry), movement);
      out.push({ date: s.date, sets, pain: !!entry.pain, deload: !!entry.deload, trimmed: !!entry.hurryTrim, entry });
      break; // one entry per session is the movement's performance that day
    }
    if (out.length >= limit) break;
  }
  return out;
}

// The history the engine progresses on. A lift trimmed to 2 sets on an
// in-a-hurry day (hurry.js) can neither earn a bump nor count toward a stall:
// it isn't the session the prescription describes. It still counts as having
// done the lift, so a movement only ever done short isn't a first-timer.
function progressionSessions(movementId) {
  const all = movementSessions(movementId);
  const full = all.filter((h) => !h.trimmed);
  return full.length ? full : all;
}

// History exists but the engine got nothing out of it. Distinct from "never
// performed", and the card has to say which — one is a first session, the other
// is a set that needs its role fixed or its typo confirmed.
export function unreadableHistory(movementId) {
  const last = lastPerformance(movementId);
  if (!last) return null;
  const sessions = movementSessions(movementId);
  const movement = getMovement(movementId);
  const readable = sessions.some((h) => workingSets(h.sets).length > 0);
  if (readable) return null;
  const logged = loggedSets(last.entry.sets);
  return {
    date: last.date,
    flagged: logged.filter((x) => x.suspect).length,
    load: logged.reduce((m, x) => Math.max(m, setLoad(x) || 0), 0) || null,
    text: logged.map((x) => formatSet(movement, x)).join(", "),
  };
}

// What today should ask for. `context` carries the things only the live session
// knows: today's check-in, the slot's injury flags, and whether the deload
// cadence has come round.
export function suggestion(movementId, prescription, context = {}) {
  const movement = getMovement(movementId);
  const slot = (context.exerciseId ? findExercise(context.exerciseId) : null) || slotFor(movementId);
  const sugg = nextPrescription({
    movement,
    prescription: prescription || (movement && movement.prescription) || null,
    history: progressionSessions(movementId),
    symptoms: context.symptoms || null,
    flags: liftFlags(context.flags || (slot && slot.flags) || [], movement),
    scheduledDeload: !!context.scheduledDeload,
    units: getProfile().units,
    targetRpe: slot ? slot.rpe : null,
  });
  // The review gets the last word — but only where it actually left one, and
  // never silently: the engine's own answer travels along in `engine` so both
  // the card and the next report can show what was corrected (#11).
  return applyOverride(movementId, sugg, { prescription, symptoms: context.symptoms || null, flags: liftFlags(context.flags || (slot && slot.flags) || [], movement) });
}

// A first-time movement's estimate, from a cousin with history (#12). Kept
// separate from suggestion() on purpose: a seed is a guess about a movement
// with no history, and nothing downstream — stalls, charts, training maxes —
// may ever read it as one.
export function seedFor(movementId, prescription) {
  const movement = getMovement(movementId);
  if (!movement) return null;
  if (movementSessions(movementId, 1).length) return null; // it has real history
  const sources = [];
  for (const link of seedSourcesFor(movementId)) {
    const srcMv = getMovement(link.from);
    const perf = movementSessions(link.from, 1)[0];
    if (!srcMv || !perf) continue;
    const load = topWorkingLoad(workingSets(perf.sets), srcMv);
    if (!(load > 0)) continue;
    sources.push({ ...link, name: movementName(link.from, link.from), load, date: perf.date });
  }
  return seedPrescription({
    movement,
    prescription: prescription || (movement && movement.prescription) || null,
    sources,
    units: getProfile().units,
  });
}

// The sets to do on the way to today's top set (engine.js). Purely advisory —
// they're marked `ramp` when logged and the engine ignores them.
export function rampFor(movementId, workLoad, measure) {
  return warmupRamp(getMovement(movementId), workLoad, { measure });
}

// ---- Coach overrides (#11) --------------------------------------------------
// The weekly loop: the engine proposes week to week, the review corrects it.
// An override lands on ONE movement's next session and then retires itself —
// once that movement has been trained again, the engine has fresh evidence and
// a week-old correction has no business still steering it.

export function getOverrides() {
  const d = load();
  const out = {};
  for (const [id, ov] of Object.entries(d.overrides || {})) {
    // A rebuild ramp spans weeks on purpose; it retires when its last step is
    // earned, not after the next session.
    if (ov.ramp) {
      const mv = getMovement(id);
      if (mv && !rampState({ ...ov.ramp, date: ov.date }, mv, movementSessions(id)).done) out[id] = ov;
      continue;
    }
    const last = lastPerformance(id);
    // Trained since the correction was written → the correction is spent.
    if (last && ov.date && last.date > ov.date) continue;
    out[id] = ov;
  }
  return out;
}

export function overrideFor(movementId) {
  return (movementId && getOverrides()[movementId]) || null;
}

export function setOverride(movementId, patch = {}) {
  const id = resolveMovementId(movementId) || movementId;
  if (!getMovement(id)) return null;
  const d = load();
  // What the engine wanted, read against the rep range the movement is actually
  // programmed at — the same number the report showed the reviewer.
  const engine = nextPrescription({
    movement: getMovement(id),
    prescription: prescriptionFor(slotFor(id), getMovement(id)),
    history: progressionSessions(id),
    units: d.profile.units,
    targetRpe: slotFor(id) ? slotFor(id).rpe : null,
  });
  const ramp = patch.ramp
    ? { from: Number(patch.ramp.from), to: Number(patch.ramp.to), weeks: Math.round(Number(patch.ramp.weeks)) }
    : null;
  const ov = {
    movementId: id,
    ...(ramp ? { ramp } : {}),
    weight: patch.weight == null ? null : Number(patch.weight),
    amount: patch.amount == null ? null : Number(patch.amount),
    note: patch.note || "",
    date: patch.date || new Date().toISOString(),
    source: patch.source || "review",
    // What the engine wanted, frozen at the moment it was overruled.
    engineWeight: engine ? engine.weight : null,
    engineAmount: engine ? engine.amount : null,
  };
  d.overrides = { ...(d.overrides || {}), [id]: ov };
  d.overrideLog = [...(d.overrideLog || []), ov].slice(-100);
  save();
  return ov;
}

export function clearOverride(movementId) {
  const d = load();
  if (!d.overrides || !d.overrides[movementId]) return false;
  delete d.overrides[movementId];
  save();
  return true;
}

export function getOverrideLog() { return (load().overrideLog || []).slice().reverse(); }

// Merge a live override into an engine suggestion. Never mutates the engine's
// answer — it rides along under `engine` so the difference stays visible.
function applyOverride(movementId, sugg, context = {}) {
  const ov = overrideFor(movementId);
  if (!ov) return sugg;
  if (ov.ramp) return applyRamp(movementId, ov, sugg, context);
  // A note with no numbers: the engine keeps the load, the coach adds a word on
  // how to do it. It rides on the card in plain sight, not behind the "?".
  if (ov.weight == null && ov.amount == null) {
    if (!ov.note) return sugg;
    return {
      ...(sugg || {}),
      coachNote: ov.note,
      coachNoteOnly: true,
      basis: ((sugg && sugg.basis) ? sugg.basis + " " : "") +
        `Coach's note from the weekly review${ov.date ? " on " + ov.date.slice(0, 10) : ""}; it shows for this session only.`,
    };
  }
  const units = getProfile().units;
  const weight = ov.weight == null ? (sugg && sugg.weight) : ov.weight;
  const amount = ov.amount == null ? (sugg && sugg.amount) : ov.amount;
  const engineSaid = sugg && sugg.weight != null ? `The app had ${sugg.weight} ${units}. ` : "";
  return {
    ...(sugg || {}),
    action: "override",
    weight,
    amount,
    override: true,
    coachNote: ov.note || null,
    engine: sugg ? { action: sugg.action, weight: sugg.weight, amount: sugg.amount, note: sugg.note } : null,
    note: `Coach's call for today: ${weight == null ? "see the note" : weight + " " + units}` +
      (amount == null ? "" : ` × ${amount}`) + (ov.note ? ` — ${ov.note}` : "") + ".",
    basis: `${engineSaid}Set in the weekly review${ov.date ? " on " + ov.date.slice(0, 10) : ""}; ` +
      `it applies to this session only, then the engine takes it from here.`,
  };
}

// A rebuild ramp in place of the engine's number. Pain twice running still
// wins — a lift that keeps hurting gets swapped, ramp or no ramp.
function applyRamp(movementId, ov, sugg, context) {
  if (sugg && sugg.action === "swap" && sugg.guard === "pain") return sugg;
  const movement = getMovement(movementId);
  const r = rampPrescription({
    ramp: { ...ov.ramp, date: ov.date, note: ov.note, source: ov.source },
    movement,
    prescription: context.prescription || prescriptionFor(slotFor(movementId), movement),
    history: movementSessions(movementId),
    symptoms: context.symptoms || null,
    flags: context.flags || [],
    units: getProfile().units,
  });
  if (!r) return sugg;
  return {
    ...r,
    stall: sugg ? sugg.stall : 0,
    coachNote: ov.note || null,
    engine: sugg ? { action: sugg.action, weight: sugg.weight, amount: sugg.amount, note: sugg.note } : null,
  };
}

// The lift's last working weight — what a percentage reset is a percentage of.
function lastWorkLoad(movementId) {
  const h = movementSessions(movementId, 1)[0];
  return h ? topWorkingLoad(workingSets(h.sets), getMovement(movementId)) : null;
}

// Set up a rebuild. Either explicit numbers ({ from, to, weeks }) or a
// percentage of the last working weight ({ pct, weeks }) — the reset button and
// "reset 80% over 4 weeks" both land here. Returns { ov } or { error }.
export function startRamp(movementId, { from = null, to = null, pct = null, weeks = RESET_DEFAULTS.weeks, note = "", source = "review" } = {}) {
  const id = resolveMovementId(movementId) || movementId;
  const mv = getMovement(id);
  if (!mv) return { error: "no movement by that name" };
  if (!canRamp(mv)) return { error: "nothing to ramp — it has no load" };
  const w = Math.round(Number(weeks));
  if (!(w >= 2 && w <= RAMP_MAX_WEEKS)) return { error: `ramp length has to be 2–${RAMP_MAX_WEEKS} weeks` };
  if (from == null) {
    const work = to != null ? Number(to) : lastWorkLoad(id);
    if (!(work > 0)) return { error: "no working weight logged yet to reset from" };
    const start = resetFrom(mv, work, pct == null ? RESET_DEFAULTS.pct : pct);
    if (start == null) return { error: "an assist stack needs numbers — \"ramp 100 → 70 over 4 weeks\"" };
    from = start; to = work;
  }
  from = Number(from); to = Number(to);
  if (!(from >= 0) || !(to >= 0)) return { error: "ramp weights have to be numbers" };
  const easier = invertLoad(mv) ? from > to : from < to;
  if (!easier) return { error: `a ramp starts lighter than it ends (${from} → ${to})` };
  return { ov: setOverride(id, { ramp: { from, to, weeks: w }, note, source }) };
}

// The reset button: 80% of the last working weight, back over 4 weeks.
export function resetLift(movementId, opts = {}) {
  return startRamp(movementId, { pct: RESET_DEFAULTS.pct, weeks: RESET_DEFAULTS.weeks, source: "reset", ...opts });
}

// What the reset button would set, without setting it — for the confirm.
export function resetPlan(movementId, { pct = RESET_DEFAULTS.pct, weeks = RESET_DEFAULTS.weeks } = {}) {
  const mv = getMovement(movementId);
  const work = lastWorkLoad(movementId);
  const from = resetFrom(mv, work, pct);
  if (from == null || !(from < work)) return null;
  return { from, to: work, weeks, schedule: rampSchedule(mv, from, work, weeks) };
}

// The button only shows where a percentage reset makes sense.
export function canResetLift(movementId) {
  const mv = getMovement(movementId);
  return !!mv && canRamp(mv) && !invertLoad(mv) && lastWorkLoad(movementId) > 0;
}

// A live ramp's schedule, for Settings and the report.
export function rebuildFor(movementId) {
  const ov = overrideFor(movementId);
  if (!ov || !ov.ramp) return null;
  const mv = getMovement(movementId);
  const st = rampState({ ...ov.ramp, date: ov.date }, mv, movementSessions(movementId));
  return { ...ov.ramp, schedule: st.schedule, step: st.step, earnedThisWeek: st.earnedThisWeek, note: ov.note, date: ov.date, source: ov.source };
}

// Parse the lines a review hands back. One movement per line:
//
//   Barbell Bench Press: 155 x 8 — you left three in the tank, take the jump
//   barbell-row: 130
//   Incline DB Curl: clear
//
//   Face Pull: — chin tucked, stop if the neck pulls
//
// The last form is a note on its own: the engine's numbers stand and the note
// shows on the card. Start it with a dash so a note like "2 sets only" isn't
// read as a weight. Names or slugs both work; anything unrecognised comes back
// as an error rather than being silently dropped.
export function applyOverrideText(text) {
  const applied = [], cleared = [], errors = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*]\s*/, "");
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(.+?)\s*:\s*(.*)$/);
    if (!m) { errors.push(`${line} — expected "movement: weight × reps — note"`); continue; }
    const id = resolveMovementId(m[1].trim());
    if (!id) { errors.push(`${m[1].trim()} — no movement by that name`); continue; }
    const rest = m[2].trim();
    if (/^(clear|none|off|remove)$/i.test(rest)) {
      clearOverride(id);
      cleared.push(movementName(id, id));
      continue;
    }
    if (/^(ramp|rebuild|reset)\b/i.test(rest)) {
      const r = parseRamp(rest);
      if (r.error) { errors.push(`${line} — ${r.error}`); continue; }
      const res = startRamp(id, r);
      if (res.error) { errors.push(`${movementName(id, id)} — ${res.error}`); continue; }
      applied.push(movementName(id, id));
      continue;
    }
    const nums = rest.match(/^([\d.]+)\s*(?:[x×]\s*([\d.]+))?/);
    if (!nums) {
      const note = rest.replace(/^[—–-]+\s*/, "").trim();
      if (!note) { errors.push(`${line} — no weight or note in that line`); continue; }
      setOverride(id, { note });
      applied.push(movementName(id, id));
      continue;
    }
    const note = rest.slice(nums[0].length).replace(/^\s*[—–-]+\s*/, "").trim();
    setOverride(id, { weight: Number(nums[1]), amount: nums[2] == null ? null : Number(nums[2]), note });
    applied.push(movementName(id, id));
  }
  return { applied, cleared, errors };
}

// "ramp 135 → 185 over 4 weeks — tweaked back", "reset 80% over 4 weeks",
// "reset" on its own (80%, 4 weeks). The note follows a dash, as everywhere.
export function parseRamp(text) {
  // A dash followed by a digit is the arrow ("135 – 185"), not the note.
  const split = String(text).match(/^(.*?)\s*(?:[—–]|\s-)\s*(?=[^\d\s])(.*)$/);
  const head = (split ? split[1] : String(text)).trim();
  const note = (split ? split[2] : "").trim();
  const body = head.replace(/^(ramp|rebuild|reset)\b\s*/i, "");
  const out = { note, weeks: RESET_DEFAULTS.weeks };
  const wk = body.match(/(?:over\s+)?(\d+)\s*(?:weeks?|wks?|w)\b/i);
  if (wk) out.weeks = Number(wk[1]);
  const rest = wk ? body.replace(wk[0], " ") : body;
  const pair = rest.match(/([\d.]+)\s*(?:→|->|to|–|-)\s*([\d.]+)/i);
  const pct = rest.match(/([\d.]+)\s*%/);
  if (pair) { out.from = Number(pair[1]); out.to = Number(pair[2]); }
  else if (pct) {
    const v = Number(pct[1]) / 100;
    if (!(v > 0.3 && v < 1)) return { error: "a reset percentage has to be between 30% and 100%" };
    out.pct = v;
  } else if (rest.trim() && !/^over$/i.test(rest.trim())) {
    return { error: 'expected "ramp 135 → 185 over 4 weeks" or "reset 80% over 4 weeks"' };
  }
  return out;
}

// One stall definition, shared by the engine and the coach report (#8) — reps
// and load, never e1RM, which is unreliable above ~10 reps and meaningless for
// a carry or a plank.
export function movementStall(movementId) {
  const mv = getMovement(movementId);
  const sessions = movementSessions(movementId).filter((h) => !h.trimmed);
  const summaries = sessions
    .map((h) => summarize(h, mv, entryPrescription(h.entry)))
    .filter((s) => s.work.length > 0);
  return stallState(summaries, mv);
}

// ---- Deload cadence (#8) ----------------------------------------------------
// Counted in weeks he actually trained. Friday is explicitly skippable and whole
// weeks go missing, so a calendar count would either never fire or fire on a
// week he'd already taken off. A gap week resets the streak — that week WAS the
// deload — and so does a logged deload week. A single lift's stall reset does
// NOT: it's that one lift rebuilding, not the whole body resting.

const WEEK_MS = 7 * 86400000;
function weekStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}

// Mean of the big-joint injury scores across a week's sessions — the rolling
// trigger for a deload that the calendar hasn't reached yet. Only zones marked
// `big` count (knee, hip, shoulder, back…): a sore wrist or neck is a local
// problem that gates its own lifts through their flags, and shouldn't deload
// his squat. Same rule as the old knee/tightness/shoulder mean, which is
// exactly what the migrated history reproduces.
export const SYMPTOM_DELOAD_AT = 5;

function weekSymptomLoad(sessions) {
  const byId = new Map(getInjuries({ archived: true }).map((i) => [i.id, i]));
  const vals = [];
  for (const s of sessions) {
    for (const [id, v] of Object.entries(s.injuries || {})) {
      const inj = byId.get(id);
      if (inj && injuryIsBig(inj) && v != null) vals.push(Number(v));
    }
  }
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

// Was this session part of a whole-week deload? Entries logged since the
// reason was recorded say so directly. Older ones don't, so fall back on the
// shape: a scheduled week drops every loadable lift, a stall drops one.
function isDeloadSession(s) {
  const dl = (s.entries || []).filter((e) => e.deload);
  if (dl.some((e) => e.deloadReason === "scheduled")) return true;
  return dl.filter((e) => !e.deloadReason).length >= 2;
}

export function deloadStatus() {
  const cadence = Number(getSettings().deloadEveryWeeks) || 0;
  const weeks = [];
  for (const s of getSessions()) { // newest first
    const key = weekStart(s.date);
    let w = weeks.find((x) => x.key === key);
    if (!w) { w = { key, sessions: [], deload: false }; weeks.push(w); }
    w.sessions.push(s);
    if (isDeloadSession(s)) w.deload = true;
  }
  if (!weeks.length) return { due: false, cadence, streak: 0, reason: "none" };

  // A deload already under way stays under way: the rest of this week's
  // sessions are part of it, not the start of the next block.
  if (weeks[0].deload && weeks[0].key === weekStart(Date.now())) {
    return { due: true, cadence, streak: 0, symptomLoad: null, reason: "in-progress" };
  }

  let streak = 0;
  for (let i = 0; i < weeks.length; i++) {
    if (weeks[i].deload) break;                                   // last reset
    if (i > 0 && weeks[i - 1].key - weeks[i].key > WEEK_MS) break; // a week off
    streak++;
  }
  const symptomLoad = weekSymptomLoad(weeks[0].sessions);
  const flared = symptomLoad != null && symptomLoad >= SYMPTOM_DELOAD_AT && streak >= 2;
  const scheduled = cadence > 0 && streak >= cadence;
  return {
    due: scheduled || flared,
    cadence, streak,
    symptomLoad: symptomLoad == null ? null : Math.round(symptomLoad * 10) / 10,
    reason: scheduled ? "scheduled" : flared ? "symptoms" : "none",
  };
}

// ---- Injuries --------------------------------------------------------------
// The records live in data.injuries; the scores live on the sessions. Nothing
// here is ever deleted once it has a score — archiving is how one goes away.
export function getInjuries({ archived = false } = {}) {
  const list = load().injuries || [];
  return archived ? list.slice() : list.filter((i) => !i.archivedAt);
}
export function archivedInjuries() {
  return (load().injuries || []).filter((i) => i.archivedAt)
    .sort((a, b) => (a.archivedAt < b.archivedAt ? 1 : -1));
}
export function getInjury(id) {
  return (load().injuries || []).find((i) => i.id === id) || null;
}

// This injury's scores, oldest first: [{ date, score }].
export function injuryHistory(id) {
  return getSessions().slice().reverse()
    .filter((s) => s.injuries && s.injuries[id] != null)
    .map((s) => ({ date: s.date, value: Number(s.injuries[id]), score: Number(s.injuries[id]) }));
}

const injuryId = (zone, side) =>
  `${zone}${side ? "-" + side : ""}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// Picked areas, cleaned, or a single zone/side for the one-area case.
function areasFrom({ areas = null, zone = null, side = null }) {
  const raw = Array.isArray(areas) && areas.length ? areas : (zone ? [{ zone, side }] : []);
  for (const a of raw) if (!zoneById(a.zone)) throw new Error(`unknown zone "${a.zone}"`);
  const out = normalizeAreas(raw);
  if (!out.length) throw new Error("an injury needs at least one body area");
  return out;
}

// A new injury, on one body area or several (`areas: [{ zone, side }]`; the
// flags it gates are the union of its zones'). `started` is where it began:
// just a date from the check-in, or the exercise it happened on, from the
// "I tweaked something" button.
export function addInjury({ areas = null, zone = null, side = null, note = "", chronic = false, score = null, started = null } = {}) {
  const list = areasFrom({ areas, zone, side });
  const now = new Date().toISOString();
  const inj = {
    id: injuryId(list[0].zone, list[0].side),
    zone: list[0].zone, side: list[0].side,
    areas: list,
    note: (note || "").trim(),
    chronic: !!chronic,
    initial: score == null ? null : Number(score),
    started: { date: now, ...(started || {}) },
    archivedAt: null,
    log: [{ date: now, event: started && started.movementId ? "tweaked" : "added", ...(started || {}) }],
  };
  load().injuries.push(inj);
  save();
  return inj;
}

export function updateInjury(id, patch = {}) {
  const inj = getInjury(id);
  if (!inj) return null;
  const allowed = ["note", "chronic", "side"];
  for (const k of allowed) if (k in patch) inj[k] = k === "note" ? String(patch[k] || "").trim() : patch[k];
  if ("chronic" in patch) inj.log.push({ date: new Date().toISOString(), event: patch.chronic ? "chronic" : "not-chronic" });
  save();
  return inj;
}

// "Healed." It leaves the check-in; its history stays.
export function archiveInjury(id) {
  const inj = getInjury(id);
  if (!inj) return null;
  inj.archivedAt = new Date().toISOString();
  inj.log.push({ date: inj.archivedAt, event: "archived" });
  delete inj.keptAt;
  save();
  return inj;
}

// "Still bothering me." Keeps it on the list and restarts the fade clock.
export function keepInjury(id) {
  const inj = getInjury(id);
  if (!inj) return null;
  inj.keptAt = new Date().toISOString();
  inj.log.push({ date: inj.keptAt, event: "kept" });
  save();
  return inj;
}

// A flare-up of something archived: same record, same id, same history — the
// chart picks up where it left off. `context` carries the exercise when it
// came back mid-lift, and today's score.
export function reviveInjury(id, { score = null, note, chronic, areas = null, ...context } = {}) {
  const inj = getInjury(id);
  if (!inj) return null;
  inj.archivedAt = null;
  // Back with company: the areas picked this time join the ones it had.
  if (Array.isArray(areas) && areas.length) {
    const merged = normalizeAreas([...injuryAreas(inj), ...areas]);
    Object.assign(inj, { areas: merged, zone: merged[0].zone, side: merged[0].side });
  }
  delete inj.keptAt;
  if (score != null) inj.initial = Number(score);
  if (note != null && String(note).trim()) inj.note = String(note).trim();
  if (chronic != null) inj.chronic = !!chronic;
  inj.log.push({ date: new Date().toISOString(), event: "flare", ...context });
  save();
  return inj;
}

// An archived injury in the same spot — the "is this the old one back?" match.
// Takes the picked areas (or one zone and side); any shared area is a match.
export function archivedMatch(zoneOrAreas, side = null) {
  const keys = new Set((Array.isArray(zoneOrAreas) ? zoneOrAreas : [{ zone: zoneOrAreas, side }])
    .map((a) => areaKey({ zone: a.zone, side: a.side || null })));
  return archivedInjuries().find((i) => injuryAreas(i).some((a) => keys.has(areaKey(a)))) || null;
}

// Only a mistake can be deleted: once it has a score, it has history.
export function deleteInjury(id) {
  if (injuryHistory(id).length) return false;
  const d = load();
  d.injuries = d.injuries.filter((i) => i.id !== id);
  save();
  return true;
}

// What each slider starts at in a fresh check-in.
export function checkinDefaults() {
  const out = {};
  for (const inj of getInjuries()) out[inj.id] = prefillScore(inj, injuryHistory(inj.id));
  return out;
}

// Acute injuries quiet long enough to ask "still bothering you?".
export function injuriesToFade(now = Date.now()) {
  return getInjuries().filter((inj) => fadeDue(inj, injuryHistory(inj.id), now));
}

// The check-in in the shape the engine reads (engine.js symptomGate):
// energy and sleep, plus every injury scored today with what it gates.
export function checkinFor(source) {
  if (!source) return null;
  const sym = source.symptoms || {};
  const scores = source.injuries || {};
  const injuries = [];
  for (const [id, score] of Object.entries(scores)) {
    const inj = getInjury(id);
    if (!inj || score == null) continue;
    injuries.push({ id, label: injuryPhrase(inj), name: injuryName(inj), flags: injuryFlags(inj), score: Number(score), chronic: !!inj.chronic, holdAt: holdAt(inj) });
  }
  return { energy: sym.energy, sleep: sym.sleep, injuries };
}

// The check-in is optional: a slot at the top of the session he can open or
// ignore. Until he rates something, every injury stands at its usual level
// (checkinDefaults) — so a flared QL still holds the deadlift on a day he
// didn't bother — and energy/sleep are simply unknown.
export const READINESS_DEFAULT = 7;

// What the engine reads during a workout: his taps over the usual levels.
export function liveCheckin(draft) {
  if (!draft) return null;
  return checkinFor({
    symptoms: draft.symptoms || {},
    injuries: { ...checkinDefaults(), ...(draft.injuries || {}) },
  });
}

// What a finished session keeps. Only what he actually rated is data: an
// assumed "usual level" saved as a score would count toward the two quiet
// weeks that fade an injury, and flatten its chart. Finishing the check-in
// ("Done") confirms every row as shown, the way the old gate did.
export function checkinRecord(draft) {
  const touchedInj = { ...((draft && draft.injuries) || {}) };
  const touchedSym = { ...((draft && draft.symptoms) || {}) };
  if (!draft || !draft.symptomsDone) {
    return { injuries: touchedInj, symptoms: touchedSym, checkin: Object.keys(touchedInj).length || Object.keys(touchedSym).length ? "partial" : "skipped" };
  }
  const injuries = { ...checkinDefaults(), ...touchedInj };
  const symptoms = { energy: READINESS_DEFAULT, sleep: READINESS_DEFAULT, ...touchedSym };
  return { injuries, symptoms, checkin: "done" };
}

// ---- Symptom trend ---------------------------------------------------------
export function symptomHistory(symptomId) {
  return getSessions().slice().reverse()
    .filter((s) => s.symptoms && s.symptoms[symptomId] != null)
    .map((s) => ({ date: s.date, value: Number(s.symptoms[symptomId]) }));
}

// ---- Watch / cardio metric trend -------------------------------------------
export function metricHistory(metricId) {
  return getSessions().slice().reverse()
    .filter((s) => s.metrics && s.metrics[metricId] != null && s.metrics[metricId] !== "")
    .map((s) => ({ date: s.date, value: Number(s.metrics[metricId]) }));
}

// ---- Overall strength, session to session ----------------------------------
// "Am I getting stronger?" shouldn't require picking a lift out of a dropdown
// and eyeballing a line. Every lift with an estimated 1RM is folded into ONE
// index so a training block has a single number that moves.
//
// Two things it deliberately does NOT do:
//   * sum pounds — a 300 lb leg press would swamp a 40 lb press, and the index
//     would jump whenever the week's movement mix changed rather than when you
//     got stronger;
//   * re-baseline on new lifts — an index that averages "current ÷ first" would
//     dip every time a new lift entered at exactly 1.00.
// So it is CHAIN-LINKED: between two consecutive sessions it only measures
// lifts present on BOTH sides and multiplies that change onto the running
// index. A lift joining or dropping out moves the index by nothing at all.
//
// A lift untouched for STRENGTH_STALE_DAYS stops contributing: this is meant to
// say what your current training is doing, not what you could lift last spring.
export const STRENGTH_STALE_DAYS = 60;
export const STRENGTH_BASE = 100;

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// Per-movement estimated-1RM series (working sets, typos excluded), oldest
// first. Movements Epley can't speak for — carries, planks, assisted work —
// have no e1rm and simply aren't part of the index.
function e1rmSeries() {
  const out = [];
  for (const id of loggedMovementIds()) {
    const points = movementHistory(id)
      .filter((h) => h.e1rm != null)
      .map((h) => ({ date: h.date, e1rm: h.e1rm, deload: h.deload }));
    if (points.length) {
      out.push({
        movementId: id,
        name: movementName(id, id),
        pattern: (getMovement(id) || {}).pattern || "other",
        points,
      });
    }
  }
  return out;
}

// What each lift stood at on a given date: its most recent e1RM at or before
// that date, dropped once it has gone stale.
function snapshotAt(lifts, t, staleMs) {
  const snap = new Map();
  for (const lift of lifts) {
    let latest = null;
    for (const p of lift.points) {
      if (Date.parse(p.date) <= t) latest = p; else break;
    }
    if (!latest) continue;
    if (t - Date.parse(latest.date) > staleMs) continue;
    snap.set(lift.movementId, latest.e1rm);
  }
  return snap;
}

export function strengthIndex({ staleDays = STRENGTH_STALE_DAYS, now = Date.now() } = {}) {
  const lifts = e1rmSeries();
  const empty = { enough: false, points: [], lifts: [], tracked: 0, total: 0 };
  if (!lifts.length) return empty;

  const staleMs = staleDays * 86400000;
  const dates = [...new Set(lifts.flatMap((l) => l.points.map((p) => p.date)))].sort();
  const points = [];
  let value = STRENGTH_BASE, prevSnap = null;
  for (const date of dates) {
    const snap = snapshotAt(lifts, Date.parse(date), staleMs);
    if (!snap.size) continue;
    if (prevSnap) {
      // Only lifts on both sides of the step can say anything about the change.
      const factors = [];
      for (const [id, cur] of snap) {
        const before = prevSnap.get(id);
        if (before) factors.push(cur / before);
      }
      if (factors.length) value *= mean(factors);
    }
    points.push({ date, value: Math.round(value * 10) / 10, lifts: snap.size });
    prevSnap = snap;
  }

  // Where each lift stands right now, against its own first recorded session.
  const nowSnap = snapshotAt(lifts, now, staleMs);
  const detail = lifts.map((l) => {
    const first = l.points[0], last = l.points[l.points.length - 1];
    return {
      movementId: l.movementId,
      name: l.name,
      pattern: l.pattern,
      baseline: first.e1rm,
      current: last.e1rm,
      date: last.date,
      sessions: l.points.length,
      deltaPct: Math.round(((last.e1rm / first.e1rm) - 1) * 1000) / 10,
      active: nowSnap.has(l.movementId),
    };
  }).sort((a, b) => b.deltaPct - a.deltaPct);

  const active = detail.filter((l) => l.active);
  const total = active.reduce((n, l) => n + l.current, 0);
  const latest = points.length ? points[points.length - 1].value : STRENGTH_BASE;
  return {
    enough: points.length >= 2,
    points,
    lifts: detail,
    tracked: active.length,
    total: Math.round(total),
    latest,
    first: points.length ? points[0].value : STRENGTH_BASE,
    deltaPct: points.length ? Math.round((latest - points[0].value) * 10) / 10 : 0,
    since: points.length ? points[0].date : null,
  };
}

// Same idea, split by movement pattern, so "my push is stalling while my hinge
// climbs" is visible without reading six charts.
export function strengthByPattern(opts = {}) {
  const { lifts } = strengthIndex(opts);
  const groups = new Map();
  for (const l of lifts) {
    if (!l.active) continue;
    if (!groups.has(l.pattern)) groups.set(l.pattern, []);
    groups.get(l.pattern).push(l);
  }
  return [...groups.entries()].map(([pattern, ls]) => ({
    pattern,
    lifts: ls.length,
    deltaPct: Math.round(mean(ls.map((l) => l.deltaPct)) * 10) / 10,
    names: ls.map((l) => l.name),
  })).sort((a, b) => b.deltaPct - a.deltaPct);
}

// ---- Personal records -------------------------------------------------------
// A PR feed answers "did anything good happen lately" faster than any chart.
// One headline record per movement per session: its estimated 1RM where Epley
// applies, otherwise the best time/distance, otherwise the heaviest load. The
// first session of a movement isn't a record — everything is a PR when nothing
// came before.
export function personalRecords({ limit = 12 } = {}) {
  const best = new Map(); // movementId -> { e1rm, load, amount }
  const out = [];
  for (const s of getSessions().slice().reverse()) { // oldest first
    const perMovement = new Map();
    for (const entry of s.entries || []) {
      const id = entry.movementId;
      if (!id) continue;
      const mv = getMovement(id);
      const agg = perMovement.get(id) || { e1rm: 0, load: 0, amount: 0, measure: (mv && mv.measure) || "reps" };
      for (const set of workingSets(loggedSets(entry.sets))) {
        if (set.suspect) continue;
        agg.e1rm = Math.max(agg.e1rm, estimate1RM(mv, set) || 0);
        agg.load = Math.max(agg.load, setLoad(set) || 0);
        agg.amount = Math.max(agg.amount, setAmount(set) || 0);
      }
      perMovement.set(id, agg);
    }
    for (const [id, agg] of perMovement) {
      if (!agg.e1rm && !agg.load && !agg.amount) continue;
      const prev = best.get(id);
      const kind = agg.e1rm ? "e1rm" : agg.measure !== "reps" ? "amount" : "load";
      const value = kind === "e1rm" ? Math.round(agg.e1rm) : kind === "amount" ? agg.amount : agg.load;
      const was = prev ? (kind === "e1rm" ? Math.round(prev.e1rm) : kind === "amount" ? prev.amount : prev.load) : 0;
      if (prev && value > was) {
        out.push({
          date: s.date, sessionId: s.id, movementId: id, name: movementName(id, id),
          kind, value, prev: was, measure: agg.measure,
          gain: Math.round((value - was) * 10) / 10,
        });
      }
      best.set(id, {
        e1rm: Math.max(agg.e1rm, prev ? prev.e1rm : 0),
        load: Math.max(agg.load, prev ? prev.load : 0),
        amount: Math.max(agg.amount, prev ? prev.amount : 0),
      });
    }
  }
  return out.reverse().slice(0, limit);
}

// ---- Consistency ------------------------------------------------------------
// Weekly buckets, gaps included — a missed week is the most useful thing on a
// consistency chart, so it is a zero, not a hole in the axis.
export function weeklyTraining(weeks = 8) {
  const sessions = getSessions();
  if (!sessions.length) return [];
  const thisWeek = weekStart(Date.now());
  const oldest = weekStart(sessions[sessions.length - 1].date);
  const start = Math.max(oldest, thisWeek - (weeks - 1) * WEEK_MS);
  const out = [];
  for (let k = start; k <= thisWeek; k += WEEK_MS) {
    const inWeek = sessions.filter((s) => weekStart(s.date) === k);
    out.push({
      weekStart: new Date(k).toISOString(),
      sessions: inWeek.length,
      sets: inWeek.reduce((n, s) => n + (s.entries || []).reduce((m, e) => m + loggedSets(e.sets).length, 0), 0),
      volume: Math.round(inWeek.reduce((n, s) => n + sessionVolume(s), 0)),
      deload: inWeek.some((s) => (s.entries || []).some((e) => e.deload)),
    });
  }
  return out;
}

// Headline numbers for the top of the progress screen: how much training is
// actually happening, and whether that is more or less than the month before.
export function trainingSummary({ now = Date.now() } = {}) {
  const sessions = getSessions(); // newest first
  const in28 = sessions.filter((s) => now - Date.parse(s.date) <= 28 * 86400000);
  const prev28 = sessions.filter((s) => {
    const age = now - Date.parse(s.date);
    return age > 28 * 86400000 && age <= 56 * 86400000;
  });
  const vol = (arr) => Math.round(arr.reduce((n, s) => n + sessionVolume(s), 0));
  // Weeks trained back to back, counting from this week or last (a week still
  // in progress shouldn't break a streak on a Monday).
  const trained = new Set(sessions.map((s) => weekStart(s.date)));
  const here = weekStart(now);
  let streak = 0;
  let cursor = trained.has(here) ? here : here - WEEK_MS;
  while (trained.has(cursor)) { streak++; cursor -= WEEK_MS; }
  return {
    total: sessions.length,
    last28: in28.length,
    prev28: prev28.length,
    volume28: vol(in28),
    volumePrev28: vol(prev28),
    streakWeeks: streak,
    lastDate: sessions.length ? sessions[0].date : null,
    daysSince: sessions.length ? Math.floor((now - Date.parse(sessions[0].date)) / 86400000) : null,
  };
}

// ---- Goals ------------------------------------------------------------------
// Each goal in program.js, measured against the log (the arithmetic is in
// goals.js). A lift goal reads the same estimated-1RM series as the charts; a
// reps goal reads the best set of each session; attendance counts calendar
// weeks with both anchor sessions in them.
export function goalsProgress({ now = Date.now(), goals = GOALS } = {}) {
  const sessions = getSessions();
  const rows = goals.map((g) => {
    if (g.kind === "weeks") {
      const weeks = [];
      for (let k = weekStart(g.set); k <= weekStart(now); k += WEEK_MS) {
        weeks.push({ sessions: sessions.filter((s) => weekStart(s.date) === k).length, current: k === weekStart(now) });
      }
      return { ...weeksProgress(g, weeks), note: g.note || null };
    }
    const key = g.kind === "e1rm" ? "e1rm" : "bestAmount";
    const points = movementHistory(g.movement)
      .filter((h) => h.sets && h[key] != null && h[key] > 0)
      .map((h) => ({ date: h.date, value: h[key], deload: h.deload }));
    return {
      ...goalProgress(g, points, { now }),
      movementId: g.movement,
      movement: movementName(g.movement, g.movement),
      note: g.note || null,
      after: g.after || null,
      equivalents: g.kind === "e1rm" ? repEquivalents(g.target) : null,
    };
  });
  // A follow-on goal stays out of sight until the one before it is done.
  const done = new Set(rows.filter((r) => r.status === "done").map((r) => r.id));
  return rows.filter((r) => !r.after || done.has(r.after));
}

// ---- Per-lift trend rows ----------------------------------------------------
// Everything the progress list needs for one row: the series it should chart,
// where it started, where it is, and whether the engine thinks it is stuck.
export function movementTrends() {
  const out = [];
  for (const id of loggedMovementIds()) {
    const hist = movementHistory(id).filter((h) => h.sets > 0);
    if (!hist.length) continue;
    const mv = getMovement(id);
    const measure = hist[0].measure;
    // Epley where it applies; the movement's own units where it doesn't;
    // volume for high-rep loaded work that has no honest 1RM.
    const key = hist.some((h) => h.e1rm != null) ? "e1rm"
      : measure !== "reps" ? "bestAmount"
      : "volume";
    const points = hist.filter((h) => h[key] != null).map((h) => ({ date: h.date, value: h[key] }));
    if (!points.length) continue;
    const first = points[0].value, latest = points[points.length - 1].value;
    const stall = movementStall(id);
    out.push({
      movementId: id,
      name: movementName(id, id),
      pattern: (mv && mv.pattern) || "other",
      measure, key, points,
      first, latest,
      delta: Math.round((latest - first) * 10) / 10,
      deltaPct: first ? Math.round(((latest / first) - 1) * 1000) / 10 : 0,
      sessions: hist.length,
      lastDate: hist[hist.length - 1].date,
      topWeight: hist[hist.length - 1].topWeight,
      deloads: hist.filter((h) => h.deload).length,
      stalled: stall.stalled,
      deloadDue: stall.deloadDue,
      consecutive: stall.consecutive,
    });
  }
  return out;
}

// ---- Next-session proposals (#11) -------------------------------------------
// What the app will actually put on the card next time this movement comes
// round — the thing a review has to be able to correct BEFORE he trains. The
// check-in can't be known in advance, so these are the un-gated numbers: a
// flare day will hold the load below whatever is printed here.

// Where a movement is programmed, so its proposal is read against the right rep
// range. A movement can sit in a slot as the default or as a 🎲 alternative.
function slotFor(movementId) {
  const all = allExercises();
  return all.find((e) => e.movement === movementId) ||
    all.find((e) => (e.alternatives || []).includes(movementId)) || null;
}

export function nextSessionProposals() {
  // A custom movement has no registry facts to prescribe from — it's logged, not coached.
  return loggedMovementIds().filter((id) => !isCustomMovement(id)).map((id) => {
    const mv = getMovement(id);
    const slot = slotFor(id);
    const prescription = prescriptionFor(slot, mv);
    const sugg = suggestion(id, prescription, { scheduledDeload: deloadStatus().due });
    if (!sugg) return null;
    return {
      movementId: id,
      name: movementName(id, id),
      slot: slot ? slot.id : null,
      prescription,
      measure: prescription.measure,
      ...sugg,
    };
  }).filter(Boolean);
}

// ---- Coach report ----------------------------------------------------------
// A compact, human-readable Markdown summary of recent training that Tim pastes
// into a Claude conversation to get the program reviewed and updated. This is
// the bridge between the on-device data and his (async) coach.
const sessionCount = (h) => `${h.length} session${h.length === 1 ? "" : "s"}`;


// ---- Session pacing (#22) ---------------------------------------------------
// Every ticked set carries `doneAt`. That turns the log into a clock: the span
// from an exercise's first tick to its last is how long that exercise took,
// and the span across a whole session is how long the session took.
//
// This is the only data that can honestly answer "which day has room for one
// more thing?" — a 50-minute lunch break is the binding constraint on this
// program, and before this, every answer to that question was a guess.
//
// Deliberately conservative: a span needs at least two stamped sets to exist,
// and anything over 20 minutes for one exercise is dropped rather than
// reported, because that is a phone left on the bench, not a working set.
const MAX_PLAUSIBLE_EXERCISE_MIN = 20;
// A changeover longer than this is a break, not a walk to the next station.
const MAX_PLAUSIBLE_GAP_MIN = 10;

function stampedSpanMin(sets) {
  const t = (sets || []).map((x) => x && x.doneAt).filter(Boolean).map((x) => Date.parse(x))
    .filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (t.length < 2) return null;
  const min = (t[t.length - 1] - t[0]) / 60000;
  return min > 0 && min <= MAX_PLAUSIBLE_EXERCISE_MIN ? min : null;
}

const median = (xs) => {
  if (!xs.length) return null;
  const a = xs.slice().sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

// Per-day and per-exercise timing, from whatever stamps exist.
//
// Tim, 2026-10-05: "sometimes I will leave a session before I finish every
// exercise and I might forget to click the end session button... but for the
// most part if I'm doing an exercise the rate at which I check the done boxes
// will be accurate for that exercise at least."
//
// That is a precise statement about which signal is trustworthy, and it decides
// the shape of this function:
//
//   TRUSTED    — a single exercise's span, and the gap between two consecutive
//                exercises he actually did back to back.
//   NOT TRUSTED— a whole session's observed span, because an abandoned session
//                measures only the part he stayed for. Reporting that as "Day A
//                costs 38 min" would be confidently wrong, which is worse than
//                saying nothing.
//
// So the day figure is BUILT from the trusted parts: every slot's own median
// span, plus a median changeover gap between slots. Each day also reports how
// many of its slots have any timing data at all, so a projection resting on
// half the day is legible as such. The observed span is still reported, but
// labelled as observed and paired with its slot coverage.
export function sessionPacing() {
  const byExercise = {}, observed = {}, gaps = [];
  let anyStamps = false;

  for (const s of getSessions()) {
    // Exercises in the order he actually performed them, by first tick.
    const performed = [];
    for (const e of s.entries || []) {
      const t = (e.sets || []).map((x) => x && x.doneAt).filter(Boolean)
        .map((x) => Date.parse(x)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
      if (!t.length) continue;
      anyStamps = true;
      performed.push({ name: entryName(e), first: t[0], last: t[t.length - 1], n: t.length });
      const span = stampedSpanMin(e.sets);
      if (span != null) (byExercise[entryName(e)] = byExercise[entryName(e)] || []).push(span);
    }
    if (!performed.length) continue;
    performed.sort((a, b) => a.first - b.first);

    // Changeover: the end of one exercise to the start of the next. Capped —
    // a long gap is a session he walked away from and came back to, which is
    // not a changeover and would poison the median.
    for (let i = 1; i < performed.length; i++) {
      const g = (performed[i].first - performed[i - 1].last) / 60000;
      if (g >= 0 && g <= MAX_PLAUSIBLE_GAP_MIN) gaps.push(g);
    }

    if (s.day) {
      const spanMin = (performed[performed.length - 1].last - performed[0].first) / 60000;
      (observed[s.day] = observed[s.day] || []).push({
        spanMin: spanMin > 0 && spanMin <= 180 ? spanMin : null,
        slotsStamped: performed.length,
      });
    }
  }
  if (!anyStamps) return null;

  const gapMin = median(gaps);
  const exercises = Object.entries(byExercise)
    .map(([name, mins]) => ({ name, n: mins.length, medianMin: median(mins) }))
    .sort((a, b) => b.medianMin - a.medianMin);
  const medianByName = Object.fromEntries(exercises.map((e) => [e.name, e.medianMin]));

  // What a COMPLETE run of each programmed day would cost, assembled from the
  // per-exercise medians. Slots never performed contribute nothing and are
  // counted as missing, so the caller can say how much of the day this covers.
  //
  // Two corrections from the 2026-11-02 review, which read Day A at 69 min:
  //  - A slot counts whichever of its movements he actually did. Matching the
  //    default name only meant a 🎲 swap (the barbell incline in c9) left its
  //    slot "without data".
  //  - A superset is ONE block of time. Bench and row share a window, so their
  //    spans overlap; adding both (plus a changeover between them) counted that
  //    window twice. A block costs its slowest member, and changeovers fall
  //    between blocks, not inside them.
  const slotMedian = (e) => {
    for (const slug of [e.movement, ...(e.alternatives || [])]) {
      const n = slug === e.movement ? movementName(slug, e.name) : movementName(slug, slug);
      if (medianByName[n] != null) return medianByName[n];
    }
    return null;
  };
  const days = PROGRAM.days.map((day) => {
    const blocks = [];
    const bySs = {};
    for (const e of day.exercises) {
      if (e.ss && bySs[e.ss]) { bySs[e.ss].push(e); continue; }
      const block = [e];
      if (e.ss) bySs[e.ss] = block;
      blocks.push(block);
    }
    let work = 0, known = 0, knownBlocks = 0;
    for (const block of blocks) {
      const mins = block.map(slotMedian).filter((x) => x != null);
      known += mins.length;
      if (mins.length) { knownBlocks++; work += Math.max(...mins); }
    }
    const rows = observed[day.id] || [];
    const spans = rows.map((r) => r.spanMin).filter((x) => x != null);
    return {
      day: day.id,
      name: day.name,
      slots: day.exercises.length,
      slotsWithData: known,
      blocks: blocks.length,
      // Work time plus one changeover between each pair of blocks.
      projectedMin: knownBlocks ? work + (gapMin || 0) * Math.max(0, blocks.length - 1) : null,
      observedMedianMin: median(spans),
      observedSessions: spans.length,
      medianSlotsStamped: median(rows.map((r) => r.slotsStamped)),
    };
  });

  return { days, exercises, changeoverMin: gapMin, warmupExcluded: true };
}

// ---- Timing calibration -----------------------------------------------------
// What the session clock (timing.js) uses in place of its prescription model
// once the log can speak: each movement's ✓→✓ pace and the changeover between
// lifts, as medians over the most recent sessions that stamped them. The same
// trust rules as sessionPacing — one exercise's own ticks are reliable, a whole
// session's span isn't — and the same caps, so a phone left on the bench never
// becomes a pace.
const PACE_SAMPLES = 6;
const MIN_PACE_SEC = 20, MAX_PACE_SEC = 8 * 60;

export function timingCalibration() {
  const paces = {}, gaps = [];
  for (const s of getSessions()) { // newest first
    const performed = [];
    for (const e of s.entries || []) {
      const t = (e.sets || []).map((x) => x && x.doneAt).filter(Boolean)
        .map((x) => Date.parse(x)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
      if (!t.length) continue;
      performed.push({ first: t[0], last: t[t.length - 1] });
      const span = stampedSpanMin(e.sets);
      if (span == null || !e.movementId) continue;
      const pace = (span * 60) / (t.length - 1);
      if (pace < MIN_PACE_SEC || pace > MAX_PACE_SEC) continue;
      const list = (paces[e.movementId] = paces[e.movementId] || []);
      if (list.length < PACE_SAMPLES) list.push(pace);
    }
    performed.sort((a, b) => a.first - b.first);
    for (let i = 1; i < performed.length; i++) {
      const g = (performed[i].first - performed[i - 1].last) / 60000;
      if (g >= 0 && g <= MAX_PLAUSIBLE_GAP_MIN && gaps.length < PACE_SAMPLES * 4) gaps.push(g * 60);
    }
  }
  const paceSec = Object.fromEntries(Object.entries(paces).map(([id, xs]) => [id, Math.round(median(xs))]));
  // The gap from the last ✓ of one lift to the first ✓ of the next is the
  // changeover AND the next lift's first set of work. timing.js adds that set
  // back on its own, so take a typical first set (~45s) out here.
  const gap = median(gaps);
  return { paceSec, changeoverSec: gap == null ? null : Math.max(30, Math.round(gap - 45)) };
}

export function coachReport() {
  const d = load();
  const p = d.profile;
  const sessions = getSessions(); // newest first
  const L = [];
  L.push("# gymtools training report");
  L.push("");
  L.push('_Paste this into a Claude chat and say: "Review my training and update my program."_');
  L.push("");
  if (!sessions.length) { L.push("No sessions logged yet — nothing to review."); return L.join("\n"); }

  const dates = sessions.map((s) => s.date).slice().sort();
  const first = dates[0].slice(0, 10);
  const last = dates[dates.length - 1].slice(0, 10);
  const last28 = sessions.filter((s) => Date.now() - new Date(s.date) <= 28 * 86400000).length;
  L.push(`**Athlete:** ${p.name || "—"} · units ${p.units}`);
  L.push(`**Range:** ${first} → ${last} · ${sessions.length} sessions total · ${last28} in the last 4 weeks`);
  const bw = getBodyweight();
  if (bw.length) L.push(`**Bodyweight:** ${bw[0].weight} → ${bw[bw.length - 1].weight} ${p.units} (${bw.length} entries)`);
  L.push("");

  // What the app will put on the card next time — the section the weekly review
  // exists to correct (#11). Printed before the history detail on purpose: this
  // is the only part that can still be changed before he trains.
  L.push("## Next session — what the app will prescribe");
  L.push("_These are the un-gated numbers. The day's check-in can still hold a load below what's printed here._");
  const proposals = nextSessionProposals();
  if (proposals.length) {
    proposals.forEach((n) => {
      const info = measureInfo(n.measure);
      const load = n.weight == null ? "" : `${n.weight}${p.units} × `;
      const amount = n.amount == null ? "—" : `${n.amount}${n.measure === "reps" ? " reps" : info.unit}`;
      L.push(`- **${n.name}**${n.slot ? ` (slot ${n.slot})` : ""} → **${load}${amount}** · ${n.action}` +
        (n.ramp ? ` · ↺ rebuild week ${n.ramp.week} of ${n.ramp.weeks} (${n.ramp.schedule.join(" → ")})`
          : n.override ? " · ⚑ coach override in effect" : n.coachNoteOnly ? " · 📝 coach note in effect" : ""));
      L.push(`  - ${n.note}`);
      if (n.coachNoteOnly) L.push(`  - Coach's note: ${n.coachNote}`);
      if (n.basis) L.push(`  - _${n.basis}_`);
    });
  } else {
    L.push("- (nothing with enough history to prescribe from yet)");
  }
  L.push("");

  // per-movement progress (working sets only; a ramp-up is not a data point)
  L.push("## Lift progress");
  let any = false;
  loggedMovementIds().slice().reverse().forEach((id) => {
    const h = movementHistory(id);
    if (!h.length) return;
    any = true;
    const mv = getMovement(id);
    const label = movementName(id, id);
    const f = h[0], l = h[h.length - 1];
    // What the last top set actually cost him (#5). Without this a stall and a
    // set left with three reps in the tank look identical on paper.
    const effortTag = l.rpe != null
      ? ` · last working set RPE ${l.rpe} (${rirFromRpe(l.rpe)} left)`
      : "";
    // One stall definition, the engine's (#8): consecutive sessions with no gain
    // in reps or load at a real effort. The old tag read e1RM, which drifts on
    // high-rep work and doesn't exist at all for a carry or a plank — so the
    // report and the app could disagree about whether a lift was stuck.
    const stall = movementStall(id);
    const deloads = h.filter((x) => x.deload);
    const tag = stall.deloadDue
      ? ` — ⚠️ STALLED ${stall.consecutive} sessions, deload suggested`
      : stall.stalled ? ` — ⚠️ no gain last session (reps or load, at RPE 9+)`
      : h.length >= 2 ? " — progressing ↑" : "";
    const deloadTag = deloads.length
      ? ` · deloaded ${deloads.length === 1 ? "on " + deloads[0].date.slice(0, 10) : deloads.length + "×"} (planned reset, not a regression)`
      : "";
    if (l.e1rm != null && f.e1rm != null) {
      L.push(`- **${label}**: top working set ${f.topWeight}→${l.topWeight}${p.units}, est 1RM ${f.e1rm}→${l.e1rm} (Epley estimate from reps, never tested) over ${sessionCount(h)}${effortTag}${deloadTag}${tag}`);
    } else {
      // No meaningful e1RM here — report what the movement actually measures,
      // and say why there's no 1RM so the coach doesn't go looking for one.
      const info = measureInfo(l.measure);
      const reason = l.measure !== "reps" ? `${info.label.toLowerCase()}-based`
        : mv && mv.assisted ? "assisted"
        : mv && (mv.loadMode === "none" || !l.topWeight) ? "bodyweight"
        : "high-rep work";
      const load = l.topWeight ? `${l.topWeight}${p.units} × ` : "";
      const was = f.topWeight ? `${f.topWeight}${p.units} × ` : "";
      L.push(`- **${label}**: best working set ${load}${l.bestAmount}${info.unit} (was ${was}${f.bestAmount}${info.unit}) over ${sessionCount(h)} — no est 1RM (${reason})${effortTag}`);
    }
  });
  if (!any) L.push("- (not enough logged sets yet)");
  const flagged = suspectSets();
  if (flagged.length) {
    L.push(`- ⚠️ ${flagged.length} logged set${flagged.length === 1 ? "" : "s"} flagged as a possible typo and excluded from bests: ` +
      flagged.map((f) => `${f.name} ${f.text} (${f.date.slice(0, 10)})`).join("; "));
  }
  L.push("");

  // Which side gave out first (#6). Deliberately qualitative: he uses the same
  // dumbbell on both sides and matches reps to the weaker one, so per-side
  // numbers would read identical forever. What he DOES notice — "right side
  // could have done more, left had a harder time" — is one tap, and it's the
  // only left/right signal in here that can actually change.
  L.push("## Harder side");
  const harder = harderSideReport();
  if (harder.length) {
    harder.forEach((h) => {
      L.push(`- **${h.name}**: ${harderSideLabel(h.side)} side harder in ${h.flagged} of ${h.total} session${h.total === 1 ? "" : "s"}` +
        ` (latest ${h.date.slice(0, 10)})${h.mixed ? " — mixed; the other side was flagged too" : ""}`);
    });
    L.push("- Qualitative, not load data: it says which side gave out first, not how much weaker it is.");
  } else {
    L.push("- Nothing flagged — on a unilateral lift, tap L or R when one side gives out first.");
  }
  L.push("");

  // The sets themselves. The old report kept only the best set per movement, so
  // a back-off after a failed top set — the exact thing a coach needs to see —
  // was invisible. Roles, effort and the per-exercise notes all travel now.
  L.push("## Session detail (last 3)");
  sessions.slice(0, 3).forEach((s) => {
    L.push(`### ${s.date.slice(0, 10)}${s.day ? " · day " + s.day : ""}${s.hurry ? " · ⚡ in a hurry (short version)" : ""}`);
    (s.entries || []).forEach((e) => {
      const logged = loggedSets(e.sets);
      // A lift skipped on purpose is information; one just left blank isn't.
      if (e.skipped && !logged.length) {
        L.push(e.hurried
          ? `- **${entryName(e)}**: ⚡ cut for time (short version)`
          : `- **${entryName(e)}**: ⤼ skipped on purpose${e.skipReason ? ` — "${e.skipReason}"` : ""}`);
        return;
      }
      if (!logged.length) return;
      const mv = getMovement(e.movementId);
      const sets = logged.map((x) => {
        const role = roleLabel(x);
        const rpe = x.rpe != null ? ` @RPE${x.rpe}` : "";
        return `${formatSet(mv, x)}${rpe}${role === "work" ? "" : ` [${role}]`}${x.suspect ? " [⚠️ flagged]" : ""}`;
      });
      L.push(`- **${entryName(e)}**${e.adhoc ? " (added on the day" + (isCustomMovement(e.movementId) ? ", custom" : "") + ")" : ""}: ${sets.join(", ")}` +
        (e.skipped ? ` · ⤼ cut short${e.skipReason ? ` — "${e.skipReason}"` : ""}` : "") +
        (e.hurryTrim ? " · ⚡ trimmed for time (not used for progression)" : "") +
        (e.harderSide ? ` · ⇄ ${harderSideLabel(e.harderSide)} side harder` : "") +
        (e.deload ? (e.deloadReason === "ramp" ? " · rebuild ramp" : " · deload") : "") + (e.pain ? " · ⚠️ pain" : ""));
      if (e.note && e.note.trim()) L.push(`  - _"${e.note.trim()}"_`);
    });
    if (s.notes && s.notes.trim()) L.push(`- Session note: _"${s.notes.trim()}"_`);
    L.push("");
  });

  // How long things actually take. The 50-minute lunch break is the hard limit
  // on this program, so "is there room for one more exercise?" is a question
  // the report should answer with data instead of a shrug.
  const pacing = sessionPacing();
  if (pacing) {
    L.push("## Session pacing");
    L.push("_From the timestamp on each ticked set. Sessions get abandoned part-way and the End button gets forgotten, so a whole-session span is NOT reliable — the per-exercise numbers are. The day totals below are therefore BUILT from the per-exercise medians plus a typical changeover, not measured end to end._");
    if (pacing.changeoverMin != null) {
      L.push(`Typical changeover between exercises: **${Math.round(pacing.changeoverMin)} min** (walking, finding a station, waiting).`);
      L.push("");
    }
    L.push("What a COMPLETE run of each day would cost (warm-up and cool-down not included):");
    pacing.days.forEach((d) => {
      if (d.projectedMin == null) {
        L.push(`- **Day ${d.day}**: no timing data yet (0 of ${d.slots} slots)`);
        return;
      }
      const coverage = d.slotsWithData < d.slots
        ? ` — projection covers ${d.slotsWithData} of ${d.slots} slots, so the real figure is HIGHER`
        : ` — all ${d.slots} slots have data`;
      const obs = d.observedMedianMin != null
        ? ` · observed median ${Math.round(d.observedMedianMin)} min over ${d.observedSessions} session${d.observedSessions === 1 ? "" : "s"}, typically ${Math.round(d.medianSlotsStamped)} of ${d.slots} slots ticked`
        : "";
      L.push(`- **Day ${d.day}**: ~**${Math.round(d.projectedMin)} min**${coverage}${obs}`);
    });
    const top = pacing.exercises.filter((e) => e.medianMin >= 2).slice(0, 12);
    if (top.length) {
      L.push("");
      L.push("Slowest exercises (median, first set to last — your rest is in here):");
      top.forEach((e) => L.push(`- ${e.name}: ${Math.round(e.medianMin)} min${e.n > 1 ? ` (${e.n} sessions)` : ""}`));
    }
    L.push("");
  }

  // Where the engine is holding back, and why (#8). A coach reading this should
  // never have to guess whether a step down was a decision or a bad day.
  L.push("## Deloads & stalls");
  const dl = deloadStatus();
  L.push(dl.cadence
    ? `- Cadence: deload after ${dl.cadence} consecutive trained weeks · currently ${dl.streak} week${dl.streak === 1 ? "" : "s"} in` +
      (dl.due ? ` — **deload due now** (${dl.reason})` : "")
    : "- Scheduled deloads are switched off.");
  const stalled = loggedMovementIds()
    .map((id) => ({ id, name: movementName(id, id), stall: movementStall(id) }))
    .filter((x) => x.stall.stalled);
  if (stalled.length) {
    stalled.forEach((x) => L.push(`- **${x.name}**: ${x.stall.consecutive} session${x.stall.consecutive === 1 ? "" : "s"} without a gain in reps or load` +
      (x.stall.deloadDue ? " — the app is prescribing a deload" : "")));
  } else {
    L.push("- Nothing stalled: every lift beat its last session, topped its range, or was left with reps in the tank.");
  }
  L.push("");

  // injuries / recovery
  L.push("## Injuries & recovery");
  const latest = sessions[0];
  if (latest.symptoms && (latest.symptoms.energy != null || latest.symptoms.sleep != null)) {
    L.push(`- Latest check-in — energy ${latest.symptoms.energy ?? "—"}, sleep ${latest.symptoms.sleep ?? "—"} (10=best)`);
  }
  const injuryLine = (inj) => {
    const hist = injuryHistory(inj.id);
    const recent = hist.slice(-6).map((h) => h.score);
    const avg = hist.length ? Math.round((hist.reduce((a, h) => a + h.score, 0) / hist.length) * 10) / 10 : null;
    const st = inj.started || {};
    const origin = st.name ? `tweaked on ${st.name} ${String(st.date).slice(0, 10)}` : `since ${String(st.date || "").slice(0, 10)}`;
    const tags = [inj.chronic ? "chronic, holds at 4+" : "acute, holds at 3+", origin];
    const flares = (inj.log || []).filter((e) => e.event === "flare").length;
    if (flares) tags.push(`flared back ${flares}×`);
    return `- **${injuryName(inj)}**${inj.note ? ` (${inj.note})` : ""}: ` +
      (hist.length ? `latest ${hist[hist.length - 1].score}/10, avg ${avg} over ${hist.length} check-ins, last few ${recent.join(" → ")}` : "no scores yet") +
      ` — ${tags.join("; ")}`;
  };
  const active = getInjuries();
  if (active.length) active.forEach((inj) => L.push(injuryLine(inj)));
  else L.push("- No active injuries.");
  const healed = archivedInjuries().filter((i) => new Date(i.archivedAt) > new Date(Date.now() - 90 * 86400000));
  healed.forEach((inj) => L.push(`- ✓ Healed (archived ${inj.archivedAt.slice(0, 10)}): ${injuryName(inj)}${inj.note ? ` (${inj.note})` : ""}`));
  const migCount = sessions.filter((s) => migraineState(s) === true).length;
  const rated = sessions.filter((s) => migraineState(s) != null).length;
  if (rated) L.push(`- Migraines: ${migCount} of ${rated} rated sessions triggered one (logged as data, program not adjusted for it)`);
  const pains = [];
  sessions.slice(0, 12).forEach((s) => (s.entries || []).forEach((e) => {
    if (e.pain) pains.push(`${entryName(e)} (${s.date.slice(0, 10)})${e.note ? ": " + e.note : ""}`);
  }));
  if (pains.length) L.push(`- ⚠️ Pain flagged on: ${pains.slice(0, 6).join("; ")}`);
  // Skips and additions are the athlete editing the program in the gym. A slot
  // that keeps getting skipped, or a movement that keeps getting added, is a
  // program change asking to be made.
  // A lift cut because the whole session was short says nothing about that
  // lift, so hurried cuts are counted as sessions, not as skips. Many of them
  // is its own signal: the program is longer than the life it has to fit.
  const skips = [], adds = {};
  sessions.slice(0, 12).forEach((s) => (s.entries || []).forEach((e) => {
    if (e.skipped && !e.hurried) skips.push(`${entryName(e)} (${s.date.slice(0, 10)})${e.skipReason ? ": " + e.skipReason : ""}`);
    if (e.adhoc && loggedSets(e.sets).length) adds[entryName(e)] = (adds[entryName(e)] || 0) + 1;
  }));
  if (skips.length) L.push(`- ⤼ Skipped on purpose: ${skips.slice(0, 8).join("; ")}`);
  const hurried = sessions.slice(0, 12).filter((s) => s.hurry);
  if (hurried.length) {
    L.push(`- ⚡ In a hurry: ${hurried.length} of the last ${Math.min(12, sessions.length)} sessions ran the short version (main lift in full, the rest at 2 sets, a couple cut) ` +
      `(${hurried.map((s) => `${s.date.slice(0, 10)}${s.dayId ? " day " + s.dayId : ""}`).join("; ")})`);
  }
  const addList = Object.entries(adds).sort((a, b) => b[1] - a[1]);
  if (addList.length) L.push(`- ＋ Added on the day: ${addList.map(([n, c]) => c > 1 ? `${n} ×${c}` : n).join("; ")}`);
  L.push("");

  // recent notes
  const notes = sessions.filter((s) => s.notes && s.notes.trim()).slice(0, 4);
  if (notes.length) {
    L.push("## Recent notes");
    notes.forEach((s) => L.push(`- _${s.date.slice(0, 10)}_: ${s.notes.trim()}`));
    L.push("");
  }

  // The other half of the loop: what the last review changed, and whether the
  // engine has been consistently wrong in one direction (#11).
  L.push("## Coach adjustments");
  const live = getOverrides();
  const liveIds = Object.keys(live);
  if (liveIds.length) {
    liveIds.forEach((id) => {
      const ov = live[id];
      if (ov.ramp) {
        const r = rebuildFor(id);
        const sched = r ? r.schedule.map((w, i) => (i < r.step ? `~~${w}~~` : String(w))).join(" → ") : "";
        L.push(`- **${movementName(id, id)}** → rebuild ramp ${ov.ramp.from} → ${ov.ramp.to}${p.units} over ${ov.ramp.weeks} weeks ` +
          `(set ${ov.date.slice(0, 10)}${ov.source === "reset" ? " with the reset button" : ""}; ${r ? r.step : 0} of ${ov.ramp.weeks} steps earned: ${sched})` +
          (ov.note ? ` — ${ov.note}` : ""));
        return;
      }
      if (ov.weight == null && ov.amount == null) {
        L.push(`- **${movementName(id, id)}** → note only, the engine's numbers stand (set ${ov.date.slice(0, 10)}) — ${ov.note}`);
        return;
      }
      L.push(`- **${movementName(id, id)}** → ${ov.weight == null ? "—" : ov.weight + p.units}` +
        (ov.amount == null ? "" : ` × ${ov.amount}`) +
        ` (set ${ov.date.slice(0, 10)}; the app had ${ov.engineWeight == null ? "no number" : ov.engineWeight + p.units})` +
        (ov.note ? ` — ${ov.note}` : ""));
    });
    L.push("- One-off adjustments apply to each movement's next session only, then the engine takes over again. A rebuild ramp runs until its last weekly step is earned.");
  } else {
    L.push("- None in effect — every number above is the engine's own.");
  }
  const log = getOverrideLog().filter((ov) => !ov.ramp && ov.engineWeight != null && ov.weight != null);
  if (log.length >= 2) {
    const up = log.filter((ov) => ov.weight > ov.engineWeight).length;
    const down = log.filter((ov) => ov.weight < ov.engineWeight).length;
    L.push(`- Correction history: ${log.length} overrides — ${up} up, ${down} down.` +
      (up >= 3 && down === 0 ? " The engine is undershooting; consider a bigger increment band." :
       down >= 3 && up === 0 ? " The engine is overshooting; consider a smaller increment band." : ""));
  }
  L.push("");

  const goalRows = goalsProgress();
  if (goalRows.length) {
    const day = (iso) => String(iso).slice(0, 10);
    L.push("## Goals");
    for (const g of goalRows) {
      if (g.kind === "weeks") { L.push(`- **${g.title}**: ${g.hit} of ${g.total} weeks since it was set`); continue; }
      const unit = g.kind === "e1rm" ? `${p.units} est 1RM` : "reps";
      const where = g.status === "done" ? `done ${day(g.achieved)}`
        : g.status === "untracked" ? `not logged yet (starting point ${g.current})`
        : `${g.current} of ${g.target} ${unit}, ${g.pct}% of the way from ${g.from}`;
      const pace = g.status === "on-track" || g.status === "behind"
        ? ` · ${g.status === "on-track" ? "on pace" : "behind pace"}${g.eta ? `, lands ~${day(g.eta)} at the last 8 weeks' rate` : ""}`
        : g.status === "overdue" ? " · past its date"
        : g.status === "no-trend" ? " · no upward trend in the last 8 weeks" : "";
      L.push(`- **${g.title}** by ${day(g.by)}: ${where}${pace}`);
    }
    L.push("");
  }

  L.push("## Coach, please");
  L.push("Review the numbers, progress what's working, and fix anything stalled or flagged for pain. Follow my current injury guardrails and preferences — the up-to-date source is coach/PROFILE.md in the repo, not this report. Give me updated loads/reps and any swaps for the next block.");
  L.push("");
  L.push("If you want to change what the app prescribes next session, end your reply with a fenced block of adjustment lines — one movement per line, `weight × reps — why`, `— note` on its own to keep the app's numbers and just put a note on the card, or `clear` to drop an existing one. I paste it straight into Settings → Coach adjustments:");
  L.push("");
  L.push("When a lift has been ground up week after week, is flaring, or needs a reset after a tweak, prefer a **rebuild ramp** to a one-week deload: `ramp FROM → TO over N weeks — why` (or `reset 80% over 4 weeks`, a percentage of the last working weight). It drops the lift, then climbs one step per calendar week at mid-range reps and RPE ≤ 7, holds a step on a pain flag or flare day, and hands the lift back to normal progression at TO. Aim for roughly 5–10% a week.");
  L.push("");
  L.push("```");
  L.push("Barbell Bench Press: 155 x 8 — you left 3 in the tank, take the jump");
  L.push("Barbell Box Squat: ramp 135 → 185 over 4 weeks — low back tweak, rebuild before pushing again");
  L.push("Incline DB Curl: clear");
  L.push("```");
  return L.join("\n");
}

// ---- Export / Import -------------------------------------------------------
export function exportData() {
  return JSON.stringify(load(), null, 2);
}
export function importData(json, { merge = false } = {}) {
  // Migrate the incoming blob BEFORE anything else looks at it — a merge pushes
  // its sessions straight into the store, so they have to arrive in the current
  // shape or they'd sit there unattributed.
  const incoming = migrate(typeof json === "string" ? JSON.parse(json) : json);
  if (merge) {
    const d = load();
    const seen = new Set(d.sessions.map((s) => s.id));
    for (const s of incoming.sessions || []) {
      if (!seen.has(s.id)) d.sessions.push(s);
    }
    // merge bodyweight by day
    for (const b of incoming.bodyweight || []) addBodyweight(b.weight, b.date);
    save();
  } else {
    cache = incoming;
    save();
  }
  return load();
}

export function wipe() {
  cache = migrate({ version: DATA_VERSION });
  save();
  clearDraft();
}

function cryptoId() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
