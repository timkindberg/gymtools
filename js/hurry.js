// =============================================================================
// hurry.js — the quick version of a day.
//
// "In a hurry" keeps the slots the program marks `quick: true` (the day's big
// lift, its main superset, the leg-length work) at their FULL sets and cuts the
// rest. Fewer lifts, not fewer sets: two sets at the top of the range aren't
// the three the engine's double progression asks for, so the lifts that stay
// are done properly and keep progressing normally.
//
// A cut is recorded as an ordinary skip (so the stack, the undo and the history
// all work as they do for any skip) plus `hurried: true`, which keeps it out of
// the coach report's "slot you keep skipping" signal: a lift dropped because
// the whole session was short says nothing about that lift.
// =============================================================================
import { isLogged } from "./measures.js";

export const HURRY_REASON = "In a hurry";

// The ids a hurried session keeps. A slot in a superset with a quick slot is
// kept too, so a pair never opens half-empty. A day that marks nothing keeps
// its first three lifts (days are ordered most important first).
export function quickIds(day) {
  const exercises = (day && day.exercises) || [];
  let keep = exercises.filter((e) => e.quick);
  if (!keep.length) keep = exercises.slice(0, 3);
  const ss = new Set(keep.map((e) => e.ss).filter(Boolean));
  return new Set(exercises.filter((e) => keep.includes(e) || (e.ss && ss.has(e.ss))).map((e) => e.id));
}

// What hurrying would leave you with, for the button that offers it.
export function hurryPlan(day) {
  const keep = quickIds(day);
  const exercises = (day && day.exercises) || [];
  const kept = exercises.filter((e) => keep.has(e.id));
  return {
    kept,
    cut: exercises.filter((e) => !keep.has(e.id)),
    sets: kept.reduce((n, e) => n + (Number(e.sets) || 0), 0),
    totalSets: exercises.reduce((n, e) => n + (Number(e.sets) || 0), 0),
  };
}

// Turn hurry on or off for a draft, in place. On: every non-quick program slot
// with nothing logged and no skip of its own is cut. Off: only the cuts hurry
// made come back; a lift you skipped yourself, or already started, is left be.
// Lifts added on the day are never touched — you added them on purpose.
export function setHurry(draft, day, on) {
  const keep = quickIds(day);
  const programIds = new Set(((day && day.exercises) || []).map((e) => e.id));
  (draft.entries || []).forEach((entry) => {
    if (!programIds.has(entry.exerciseId)) return;
    if (on) {
      if (keep.has(entry.exerciseId) || entry.skipped) return;
      if ((entry.sets || []).some((s) => isLogged(s) || s.done)) return;
      entry.skipped = true;
      entry.skipReason = HURRY_REASON;
      entry.hurried = true;
    } else if (entry.hurried) {
      delete entry.skipped; delete entry.skipReason; delete entry.hurried;
    }
  });
  if (on) draft.hurry = true; else delete draft.hurry;
  return draft;
}
