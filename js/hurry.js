// =============================================================================
// hurry.js — the quick version of a day.
//
// Every slot says what a short session does with it (`hurry` in program.js):
//
//   "keep"  full sets. The day's main lift, the one that progresses.
//   "trim"  2 sets. The default. The first sets of a lift carry most of its
//           stimulus, so 2 of 3 keeps most of the work and every muscle still
//           gets trained.
//   "cut"   skipped. Only the one or two lifts the week misses least.
//
// Why not just trim everything: each lift has a fixed cost (walk, setup, ramp)
// that a dropped set doesn't save, so all-at-2-sets still runs ~35–40 min.
// Why not just cut: a lift cut to zero loses all of its stimulus, and some of
// them are the only work a muscle gets all week.
//
// A trimmed lift can't earn a load bump or count toward a stall: two sets at
// the top of the range aren't the three the engine's double progression asks
// for (store.js reads `hurryTrim` off the saved entry). A cut is an ordinary
// skip plus `hurried: true`, which keeps it out of the coach report's "slot you
// keep skipping" signal.
// =============================================================================
import { isLogged } from "./measures.js";

export const HURRY_REASON = "In a hurry";
export const TRIM_SETS = 2;

const logged = (s) => isLogged(s) || s.done;

// What a short session does with this slot. Unlabeled means trim.
export function hurryAction(exDef) {
  const a = exDef && exDef.hurry;
  return a === "keep" || a === "cut" ? a : "trim";
}

// The sets a slot runs on a short day.
export const hurrySets = (exDef) => {
  const sets = Number(exDef.sets) || 0;
  const a = hurryAction(exDef);
  return a === "cut" ? 0 : a === "keep" ? sets : Math.min(sets, TRIM_SETS);
};

// What hurrying would leave you with, for the button that offers it.
export function hurryPlan(day) {
  const exercises = (day && day.exercises) || [];
  const by = (a) => exercises.filter((e) => hurryAction(e) === a);
  return {
    keep: by("keep"),
    trim: by("trim").filter((e) => hurrySets(e) < (Number(e.sets) || 0)),
    cut: by("cut"),
    lifts: exercises.length - by("cut").length,
    sets: exercises.reduce((n, e) => n + hurrySets(e), 0),
    totalSets: exercises.reduce((n, e) => n + (Number(e.sets) || 0), 0),
  };
}

const blankSet = () => ({ weight: null, amount: null, role: "work", done: false });

// Turn hurry on or off for a draft, in place. Only program slots are touched,
// never a lift added on the day, and never what's already logged:
//   on  — cut slots with nothing logged (and no skip of their own) are
//         skipped; trim slots lose trailing empty sets down to 2, or to what's
//         already logged if that's more.
//   off — only what hurry did comes back: its skips, and the sets it removed.
export function setHurry(draft, day, on) {
  const slots = new Map(((day && day.exercises) || []).map((e) => [e.id, e]));
  (draft.entries || []).forEach((entry) => {
    const exDef = slots.get(entry.exerciseId);
    if (!exDef) return;
    const sets = entry.sets || (entry.sets = []);
    if (on) {
      const action = hurryAction(exDef);
      if (action === "cut") {
        if (entry.skipped || sets.some(logged)) return;
        entry.skipped = true;
        entry.skipReason = HURRY_REASON;
        entry.hurried = true;
      } else if (action === "trim" && entry.hurryFrom == null) {
        const target = Math.max(TRIM_SETS, sets.filter(logged).length);
        if (sets.length <= target) return;
        entry.hurryFrom = sets.length;
        // Drop empty rows from the end; a logged row stays wherever it is.
        for (let i = sets.length - 1; i >= 0 && sets.length > target; i--) {
          if (!logged(sets[i])) sets.splice(i, 1);
        }
      }
    } else {
      if (entry.hurried) { delete entry.skipped; delete entry.skipReason; delete entry.hurried; }
      if (entry.hurryFrom != null) {
        while (sets.length < entry.hurryFrom) sets.push(blankSet());
        delete entry.hurryFrom;
      }
    }
  });
  if (on) draft.hurry = true; else delete draft.hurry;
  return draft;
}

// Was this entry run short? True only if hurry took sets off it AND it ended
// with fewer working sets logged than the slot asks for — tapping "+ set" back
// up to the full count makes it a normal session again.
export function wasTrimmed(entry, exDef) {
  if (!entry || entry.hurryFrom == null) return false;
  const full = Number(exDef && exDef.sets) || entry.hurryFrom;
  return (entry.sets || []).filter((x) => logged(x) && x.role !== "ramp").length < full;
}
