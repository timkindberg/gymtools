// =============================================================================
// injuries.js — the injury model, as pure functions.
//
// The check-in used to be a fixed row of sliders (knee, right-side tightness,
// shoulder, wrist, neck). That froze the body at the injuries he had on day
// one: a new one (the left QL) had nowhere to go, and an old one that healed
// kept asking for a score forever. Now the check-in is a LIST of injuries, each
// picked on a body outline in plain language ("Lower back, left"), each scored
// 0–10 on the day.
//
//   - A body ZONE says what an injury is and which exercise flags it gates.
//   - A CHRONIC injury never fades, pre-fills at its usual level (the knee and
//     the shoulder sit around 1 for months), and only holds load once it's
//     angry — HOLD_AT.chronic, the same 4 the old gates used.
//   - Anything else is ACUTE: it holds load sooner (HOLD_AT.acute), and once
//     it has sat at 0–1 for FADE_DAYS the check-in asks whether it's healed.
//     Archived injuries keep their history, and a flare-up brings one back.
//
// No DOM and no storage here; store.js owns the records, app.js draws them.
// =============================================================================

// ~15 zones, plain language — no muscle names. `flags` are the exercise flags
// (program.js) an angry injury here holds; a zone with none still shows up in
// the check-in and the report, and the ⚠︎ pain button covers the lift that
// hurts. `big` zones feed the whole-week deload trigger; a sore wrist or neck
// shouldn't deload his squat (they gate their own lifts instead).
export const ZONES = [
  { id: "neck", label: "Neck", flags: ["neck"], views: ["back"], sided: false },
  { id: "shoulder", label: "Shoulder", flags: ["shoulder"], views: ["front", "back"], big: true },
  { id: "chest", label: "Chest", flags: [], views: ["front"] },
  { id: "upper-back", label: "Upper back", flags: [], views: ["back"], sided: false, big: true },
  { id: "abs", label: "Stomach / abs", flags: [], views: ["front"], sided: false },
  { id: "lower-back", label: "Lower back", flags: ["lowback"], views: ["back"], big: true },
  { id: "elbow", label: "Elbow", flags: ["wrist"], views: ["front", "back"] },
  { id: "wrist", label: "Wrist / hand", flags: ["wrist"], views: ["front", "back"] },
  { id: "hip", label: "Hip / groin", flags: ["leglength"], views: ["front"], big: true },
  { id: "glute", label: "Glute / butt", flags: ["leglength"], views: ["back"], big: true },
  { id: "thigh-front", label: "Front of thigh", flags: ["knee"], views: ["front"], big: true },
  { id: "thigh-back", label: "Back of thigh", flags: ["hamstring"], views: ["back"], big: true },
  { id: "knee", label: "Knee", flags: ["knee"], views: ["front", "back"], big: true },
  { id: "calf", label: "Calf / shin", flags: [], views: ["front", "back"] },
  { id: "ankle", label: "Ankle / foot", flags: [], views: ["front", "back"] },
];

export function zoneById(id) {
  return ZONES.find((z) => z.id === id) || null;
}

export const SIDES = [
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "both", label: "Both / middle" },
];

// Today's score at or above this holds the load on every lift that leans on
// the injury. Chronic is the old gates' 4 ("angry"): it lives at 1, and 1–3 is
// a normal day for it. An acute injury is still healing, so 3 is enough.
export const HOLD_AT = { acute: 3, chronic: 4 };
export const holdAt = (inj) => (inj && inj.chronic ? HOLD_AT.chronic : HOLD_AT.acute);

// An acute injury this many days at FADE_MAX or below gets the "still
// bothering you?" question. Saying it is keeps it, and restarts the clock.
export const FADE_DAYS = 14;
export const FADE_MAX = 1;
const DAY_MS = 86400000;

// "Lower back, left" — how the list names it.
export function injuryName(inj) {
  if (!inj) return "Injury";
  const z = zoneById(inj.zone);
  const base = z ? z.label : (inj.zone || "Injury");
  if (inj.side === "left" || inj.side === "right") return `${base}, ${inj.side}`;
  if (inj.side === "both") return `${base}, both`;
  return base;
}

// "left lower back" — how a sentence names it ("Your left lower back is at 4/10").
export function injuryPhrase(inj) {
  if (!inj) return "injury";
  const z = zoneById(inj.zone);
  const base = (z ? z.label : (inj.zone || "injury")).toLowerCase();
  if (inj.side === "left" || inj.side === "right") return `${inj.side} ${base}`;
  if (inj.side === "both") return `${base} (both sides)`;
  return base;
}

// The flags an injury gates: its own, if it has them (a migrated tracker can
// carry the old gate's), else its zone's.
export function injuryFlags(inj) {
  if (inj && Array.isArray(inj.flags)) return inj.flags;
  const z = inj && zoneById(inj.zone);
  return z ? z.flags : [];
}

const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// What the check-in slider starts at. `scores` is this injury's history,
// oldest first: [{ date, score }].
//   chronic → its usual level, the median of the last six (one bad day
//             doesn't move the baseline).
//   acute   → where it was last time; it's changing, so the last word wins.
//   new     → whatever he rated it when he added it.
export function prefillScore(inj, scores = []) {
  if (!scores.length) return Number.isFinite(Number(inj && inj.initial)) ? Number(inj.initial) : 0;
  if (inj && inj.chronic) return Math.round(median(scores.slice(-6).map((s) => Number(s.score))));
  return Number(scores[scores.length - 1].score);
}

// Is it time to ask whether this acute injury has healed? It needs a run of
// scores at 0–1 reaching back at least FADE_DAYS, with the latest still quiet,
// and nobody having said "still bothering me" inside that window.
export function fadeDue(inj, scores = [], now = Date.now()) {
  if (!inj || inj.chronic || inj.archivedAt) return false;
  if (!scores.length || Number(scores[scores.length - 1].score) > FADE_MAX) return false;
  let runStart = null;
  for (let i = scores.length - 1; i >= 0; i--) {
    if (Number(scores[i].score) > FADE_MAX) break;
    runStart = scores[i].date;
  }
  if (runStart == null) return false;
  const quietFor = now - new Date(runStart).getTime();
  if (quietFor < FADE_DAYS * DAY_MS) return false;
  if (inj.keptAt && now - new Date(inj.keptAt).getTime() < FADE_DAYS * DAY_MS) return false;
  return true;
}
