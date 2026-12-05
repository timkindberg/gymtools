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

// 23 zones, everyday words — the names on a gym machine's muscle diagram,
// not an anatomy exam. Each zone says which lifts an angry injury there holds,
// two ways:
//   flags     the program's own exercise flags (program.js), hand-tagged per
//             slot — "knee", "shoulder", "lowback"…
//   patterns  movement patterns from the registry (movements.js) that load
//             the zone — a sore biceps holds every curl and every pull, whether
//             or not a slot was ever tagged for it, and whatever 🎲 swapped in.
// A zone with neither still shows up in the check-in and the report, and the
// ⚠︎ pain button covers the lift that hurts. `big` zones feed the whole-week
// deload trigger; a sore wrist or neck shouldn't deload his squat (they gate
// their own lifts instead). `views` says which side of the outline draws it.
// Ids are stored on records: rename the label freely, never the id.
export const ZONES = [
  // head & neck
  { id: "neck", label: "Neck", flags: ["neck"], views: ["front", "back"], sided: false },
  { id: "trap", label: "Top of shoulder / trap", flags: ["neck"], patterns: ["carry", "rear-delt"], views: ["back"] },
  // shoulders & arms
  { id: "shoulder", label: "Shoulder", flags: ["shoulder"], views: ["front", "back"], big: true },
  { id: "biceps", label: "Biceps", flags: [], patterns: ["elbow-flexion", "vertical-pull", "horizontal-pull"], views: ["front"] },
  { id: "triceps", label: "Triceps", flags: [], patterns: ["elbow-extension", "horizontal-push", "incline-push", "vertical-push"], views: ["back"] },
  { id: "elbow", label: "Elbow", flags: ["wrist"], views: ["front", "back"] },
  { id: "forearm", label: "Forearm", flags: ["wrist"], views: ["front", "back"] },
  { id: "wrist", label: "Wrist / hand", flags: ["wrist"], views: ["front", "back"] },
  // torso, front
  { id: "chest", label: "Chest", flags: [], patterns: ["horizontal-push", "incline-push", "chest-fly"], views: ["front"] },
  { id: "abs", label: "Stomach / abs", flags: [], patterns: ["anti-extension"], views: ["front"], sided: false },
  { id: "side", label: "Side of waist", flags: [], patterns: ["anti-lateral-flexion", "anti-rotation", "carry"], views: ["front"] },
  // torso, back
  { id: "upper-back", label: "Upper back / shoulder blade", flags: [], patterns: ["horizontal-pull", "rear-delt"], views: ["back"], big: true },
  { id: "mid-back", label: "Mid back / lats", flags: [], patterns: ["vertical-pull", "horizontal-pull"], views: ["back"], big: true },
  { id: "lower-back", label: "Lower back", flags: ["lowback"], views: ["back"], big: true },
  // hips
  { id: "hip", label: "Hip", flags: ["leglength"], views: ["front"], big: true },
  { id: "groin", label: "Groin / inner thigh", flags: ["leglength"], patterns: ["adduction", "lunge-frontal"], views: ["front"], big: true },
  { id: "glute", label: "Glute / butt", flags: ["leglength"], patterns: ["hip-extension"], views: ["back"], big: true },
  // legs
  { id: "thigh-front", label: "Front of thigh", flags: ["knee"], patterns: ["knee-extension"], views: ["front"], big: true },
  { id: "thigh-back", label: "Back of thigh", flags: ["hamstring"], patterns: ["knee-flexion"], views: ["back"], big: true },
  { id: "knee", label: "Knee", flags: ["knee"], views: ["front", "back"], big: true },
  { id: "shin", label: "Shin", flags: [], views: ["front"] },
  { id: "calf", label: "Calf", flags: [], patterns: ["plantarflexion"], views: ["back"] },
  { id: "ankle", label: "Ankle / foot", flags: [], patterns: ["plantarflexion"], views: ["front", "back"] },
];

// A lift's flags as the gate reads them: the slot's hand-tagged flags plus its
// movement pattern, so zones can hold lifts by what they do.
export const patternFlag = (pattern) => `pattern:${pattern}`;
export function liftFlags(slotFlags = [], movement = null) {
  const out = [...(slotFlags || [])];
  if (movement && movement.pattern) out.push(patternFlag(movement.pattern));
  return out;
}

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

// One injury can cover several body areas — the QL and the glute that hurt
// together, the neck and the shoulder blade. Each area is a zone plus a side.
// `zone`/`side` on the record mirror the first area, so a record written
// before areas existed (or the seed list) reads as one area.
export function injuryAreas(inj) {
  if (!inj) return [];
  if (Array.isArray(inj.areas) && inj.areas.length) return inj.areas;
  return inj.zone ? [{ zone: inj.zone, side: inj.side || null }] : [];
}

// Clean a picked list: known zones only, unsided zones carry no side, and a
// zone picked on both sides becomes one area on "both".
export function normalizeAreas(areas = []) {
  const out = [];
  for (const a of areas) {
    const z = a && zoneById(a.zone);
    if (!z) continue;
    const side = z.sided === false ? null : (a.side || null);
    const same = out.find((o) => o.zone === a.zone);
    if (same) {
      if (same.side !== side && z.sided !== false) same.side = "both";
      continue;
    }
    out.push({ zone: a.zone, side });
  }
  return out;
}

export const areaKey = (a) => `${a.zone}:${a.side || ""}`;

function areaName(a) {
  const z = zoneById(a.zone);
  const base = z ? z.label : (a.zone || "Injury");
  if (a.side === "left" || a.side === "right") return `${base}, ${a.side}`;
  if (a.side === "both") return `${base}, both`;
  return base;
}

function areaPhrase(a) {
  const z = zoneById(a.zone);
  const base = (z ? z.label : (a.zone || "injury")).toLowerCase();
  if (a.side === "left" || a.side === "right") return `${a.side} ${base}`;
  if (a.side === "both") return `${base} (both sides)`;
  return base;
}

// "Lower back, left" — how the list names it. Several areas: "Lower back,
// left + Glute / butt, left".
export function injuryName(inj) {
  const areas = injuryAreas(inj);
  return areas.length ? areas.map(areaName).join(" + ") : "Injury";
}

// "left lower back" — how a sentence names it ("Your left lower back is at
// 4/10"). Several areas: "left lower back and left glute / butt".
export function injuryPhrase(inj) {
  const parts = injuryAreas(inj).map(areaPhrase);
  if (!parts.length) return "injury";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// The flags an injury gates: its own, if it has them (a migrated tracker can
// carry the old gate's), else the union of its areas' zone flags and the
// movement patterns that load them.
export function injuryFlags(inj) {
  if (inj && Array.isArray(inj.flags)) return inj.flags;
  const out = new Set();
  for (const a of injuryAreas(inj)) {
    const z = zoneById(a.zone);
    if (!z) continue;
    z.flags.forEach((f) => out.add(f));
    (z.patterns || []).forEach((p) => out.add(patternFlag(p)));
  }
  return [...out];
}

// Does any of its areas count toward the whole-week deload?
export function injuryIsBig(inj) {
  return injuryAreas(inj).some((a) => { const z = zoneById(a.zone); return !!(z && z.big); });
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
  // The check-in is optional, so a gap is just a day he didn't rate it: the
  // quiet run needs two ratings, the latest within the last week.
  if (now - new Date(scores[scores.length - 1].date).getTime() > 7 * DAY_MS) return false;
  let runStart = null, runLen = 0;
  for (let i = scores.length - 1; i >= 0; i--) {
    if (Number(scores[i].score) > FADE_MAX) break;
    runStart = scores[i].date;
    runLen++;
  }
  if (runStart == null || runLen < 2) return false;
  const quietFor = now - new Date(runStart).getTime();
  if (quietFor < FADE_DAYS * DAY_MS) return false;
  if (inj.keptAt && now - new Date(inj.keptAt).getTime() < FADE_DAYS * DAY_MS) return false;
  return true;
}
