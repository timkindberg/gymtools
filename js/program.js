// =============================================================================
// program.js
// The training program + coaching knowledge, tailored to Tim from a full intake.
//
// PROFILE (full detail in /coach/PROFILE.md)
//   44yo, 6'3", 235 lb. On Lexapro. No BP/heart issues, cleared to train.
//   Solid with DUMBBELLS and MACHINES; wants to learn BARBELLS (the big lifts
//   are in, with technique support) — just less bar experience so far.
//   Trains at Blue Ash Rec Center. Goals: muscle & strength, fat loss (diet in
//   LoseIt), stay durable. Trains hard — no coddling.
//
// SCHEDULE
//   ~50 min, 3x/week at lunch. Mon & Wed are complete anchor sessions; FRIDAY
//   is the bonus day. Tim reported 2026-09-14 that he actually makes 2 of 3 to
//   3 of 4 Fridays — ~70-75%, a real training day, not a coin flip. So Day C
//   may hold work that matters (the second chest press, the arms, the glutes)
//   without the week falling over when it's missed; what it still may not hold
//   is anything the week CANNOT do without. Day C runs most important first
//   (press, glutes, arms, then the unilateral back/hinge, then core + hang), so
//   leaving early cuts from the bottom. The lateral lunge is gone (2026-11-04):
//   he never did it.
//
// CONSTRAINTS baked in
//   - Leg-length discrepancy = THE priority (progressive right-side tightening).
//     Unilateral work, loaded stretching, carries, daily mobility routine.
//   - Right knee (meniscus): only hurts at DEEP loaded flexion -> cap depth,
//     controlled range; mid-range loads hard. No pivoting/twisting under load.
//   - Right shoulder (wear). The confirmed aggravator is the UPRIGHT ROW
//     (standing, elbows flared, pulling to the chin) — that stays OUT. Overhead
//     pressing is OK (Tim cleared it): warm the cuff, keep form clean,
//     autoregulate on bad days. Still no behind-the-neck. Lots of cuff + scap
//     work stays.
//   - Migraines: Tim treats them and does NOT want the program watered down.
//     We train hard and progress normally; the app still LOGS whether a session
//     triggered one, purely as data.
//
//   IN A HURRY (2026-12-10): `hurry` on a slot says what a short session
//   does with it. "keep" = full sets (the day's main lift: box squat,
//   deadlift, incline press). Unlabeled = trim to 2 sets. "cut" = only what
//   the week misses least — A: the fly (bench covers chest) and the Pallof;
//   B: the assisted pull-up (the pull-up covers lats) and the carry; C: the
//   knee raise and the hang (the bottom of a priority-ordered day). Lands
//   around 14–15 sets instead of 24–25.
//
//   Progression: double progression. Hit the top of the rep range on every
//   working set at target RPE -> add load next time. Push the top sets.
//
// COVERAGE (audited 2026-09-14). The muscle-group sweep found four zeros:
// calves, side delts, anti-extension core, and quad isolation. Three now have
// a slot (b8, a7, c10) and every one of them shares a station with the
// exercise before it, so the fix costs ~4 minutes a day, not ~12. Quad
// isolation rides along as a 🎲 option on b4. Still deliberately absent:
// direct hip abduction (heel lift is working; first thing back if the
// tightness trend turns) and shrugs (carries and hangs cover the girdle).
// =============================================================================

import { getMovement, movementName, resolveMovementId, swapGroup } from "./movements.js";
import { repRange, timeRange, distanceRange, formatPrescription } from "./measures.js";

export const DISCLAIMER =
  "This app is a personal training aid, not medical advice. It was built " +
  "around the injuries you described, but it can't examine you. If anything " +
  "causes sharp, pinching, or radiating pain — stop, and check with your " +
  "doctor or physical therapist before continuing. Pain is data: log it.";

export const PRINCIPLES = [
  { t: "The vision: strong, balanced, durable", d: "We're building an athletic, symmetrical, hard-to-break body — not babying you. Every week hits three jobs: one big strength lift, balancing work for the right side, and bulletproofing (cuff, core, carries, mobility)." },
  { t: "Variety on purpose — a rotating hybrid", d: "Barbells, dumbbells, machines, and single-leg work are all tools; none is 'the program.' The big lift's tool rotates block to block, and reps/tempos/exercises change every few weeks so your body keeps adapting and you stay engaged. Hit 🎲 anytime you want to shuffle a lift." },
  { t: "Progressive overload is the engine", d: "Add a rep or a little weight whenever you can. The app remembers every set and tells you when to bump the load — your job is to keep beating last time. Push top sets to a real RPE 8–9; take safe accessories to failure." },
  { t: "New lift? Groove it first", d: "When a movement is new to you (the app flags these 🎥), spend a week or two light to own the pattern, watch the form video, and film a set to check yourself. Then load it up." },
  { t: "Balance the right side", d: "Your heel lift handles the structural leg-length base; on top of it we train the balance — single-leg work everywhere, loaded stretching, carries, and the daily 'Loosen up' routine so the tight right side stops running the show." },
  { t: "Own your depth", d: "Your knee only complains at deep loaded bends, so we cap squat and press depth and keep every rep controlled. Everything else, load it up." },
  { t: "Log it so your trainer can coach it", d: "Your sets, symptoms, and notes are how Claude reviews your progress between blocks. Keep it fed, and every few weeks send the coach report for a program update." },
];

// Small helper so exercise objects stay readable.
//
// Every exercise is a SLOT: `movement` (and each entry in `alternatives`) is a
// slug into the movement registry, not a display string, so history follows the
// movement you actually performed rather than the slot it was performed in.
// `prescription` is structural — the "8–10/side" you read on screen is derived
// from it, never parsed back out of it.
const ex = (o) => {
  const e = {
    sets: 3, prescription: repRange(8, 10), rpe: "8", rest: "90s", tempo: "controlled",
    alternatives: [], why: "", cues: [], flags: [], ...o,
  };
  e.movement = e.movement || resolveMovementId(e.name);
  e.reps = formatPrescription(e.prescription); // display only
  return e;
};

// ---- Warm-ups / cool-downs (leg-length forward) ----------------------------
const PRIMER = [
  { name: "Bike — easy spin", detail: "4 min. Knee-friendly warm-up, no impact." },
  { name: "Half-kneeling hip-flexor stretch", detail: "45s right / 30s left. Attack the tight right side first." },
  { name: "90/90 hip switches", detail: "8/side. Restore hip rotation both ways." },
  { name: "Hip airplane (hold a rack)", detail: "5/side. Control + glute of the standing leg." },
  { name: "Glute bridge", detail: "2×12. Wake the glutes before they load." },
  { name: "Band cuff ER/IR", detail: "2×15/side, light. Prep the right shoulder." },
  { name: "Ramp-up sets", detail: "On the first big lift, do 2–3 progressively heavier sets before your working weight." },
];
const RIGHT_SIDE_COOLDOWN = [
  { name: "Half-kneeling hip-flexor stretch", detail: "45s right / 30s left. The right hip is the ringleader — give it extra." },
  { name: "Supine hamstring strap stretch", detail: "45s right / 30s left." },
  { name: "Figure-4 glute stretch", detail: "30s/side." },
  { name: "Upper-trap + levator stretch", detail: "30s/side, gentle." },
];

// ---- Standalone mobility routine (open any day) -----------------------------
export const MOBILITY_ROUTINE = {
  name: "Loosen up",
  blurb: "5–8 minutes. Your front-line defense against the progressive right-side tightening. Do it daily-ish — especially on off days — and give the right side extra time. No weights, no gym required.",
  steps: [
    { name: "90/90 hip switches", detail: "8/side, slow. Reclaim hip rotation." },
    { name: "Half-kneeling hip-flexor stretch", detail: "45s right / 30s left. Tall spine, squeeze the down-glute." },
    { name: "Figure-4 / standing glute stretch", detail: "30s/side." },
    { name: "Supine hamstring strap stretch", detail: "45s right / 30s left. Ease into the tight side." },
    { name: "Hip airplane", detail: "5/side. Balance + hip control." },
    { name: "Adductor rock-backs", detail: "8 slow reps. Opens the inner hip." },
    { name: "Open-book thoracic rotation", detail: "8/side. Rotate from the mid-back, not the neck." },
    { name: "Upper-trap + levator stretch", detail: "30s/side. Right-side neck de-load." },
    { name: "Chin tucks", detail: "10 slow reps." },
  ],
};

export const PROGRAM = {
  name: "Tim's Rebuild — MWF Full Body",
  updated: "2026-11-04",
  days: [
    // ---------------------------------------------------------------- MONDAY
    {
      id: "A",
      name: "Day A — Push + Legs",
      dow: 1,
      focus: "Complete full-body: a squat, horizontal push + pull, unilateral legs",
      warmup: PRIMER,
      exercises: [
        ex({
          id: "a1", hurry: "keep", movement: "barbell-box-squat", name: "Barbell Box Squat", target: "Quads / glutes", start: 95,
          sets: 4, prescription: repRange(5, 8), rpe: "8", rest: "2–3 min", flags: ["knee", "lowback"], learn: true,
          why: "The box gives you a consistent depth target (keeping the knee out of the deep range it hates) and is the friendliest way to learn to squat under a bar. Load it up above the box.",
          cues: ["Set the box to just-above-parallel", "Sit back to the box under control, stay tight (don't flop)", "Knees track over toes", "Drive up through mid-foot, exhale"],
          techNote: "New to bar squats? Start with just the bar for 1–2 sessions to own the groove, then add weight. Use the rack's safety pins.",
          alternatives: ["goblet-box-squat", "leg-press", "hack-squat", "safety-bar-box-squat"],
        }),
        ex({
          id: "a2", movement: "barbell-bench-press", name: "Barbell Bench Press", target: "Chest / triceps / shoulders", start: 135,
          sets: 4, prescription: repRange(5, 8), rpe: "8", rest: "2 min", flags: ["shoulder", "wrist"], ss: "S1", learn: true,
          why: "The classic upper-body strength builder, and the bar lets you load heavier than dumbbells. We keep the shoulder happy with grip width and bar path, not by avoiding the lift.",
          cues: ["Grip so forearms are vertical at the bottom", "Elbows ~45–75°, not flared to 90°", "Touch the lower chest, drive up", "Shoulder blades pinned back and down"],
          techNote: "Use a spotter or the rack safeties. If the shoulder's cranky that day, 🎲 swap to the neutral-grip DB bench.",
          alternatives: ["db-bench-press-neutral", "machine-chest-press", "db-incline-press-neutral", "floor-press"],
        }),
        ex({
          // 2026-10-05: this slot named the DB row for weeks while Tim was doing
          // the plate-loaded row machine. The movement now matches what he does.
          // His old entries are re-filed by hand (History → details → ✎), not
          // by a migration: only he knows which sessions were the machine, and
          // the one real DB row he tried today must stay a DB row.
          id: "a3", movement: "chest-supported-row-machine", name: "Chest-Supported Row Machine (plates)", target: "Mid-back / posture", start: 75,
          sets: 3, prescription: repRange(8, 12), rpe: "9", rest: "75s", flags: ["posture", "shoulder", "wrist"], ss: "S1",
          why: "The chest pad takes your low back out of it so you can pull hard into the muscles that fix rounded posture — and the machine lets you load it heavier and more safely than dumbbells. Great non-competing superset partner for bench.",
          cues: ["Log the plates on ONE side — that's the number in the box", "Pull elbows toward your hips", "Squeeze the blades together, pause", "Don't shrug toward your ears"],
          techNote: "Machine numbers only compare to this machine. 75 a side here is NOT 75 lb dumbbells — that's why the DB version felt so much harder. 🎲 the DB row any time; it keeps its own history.",
          alternatives: ["chest-supported-db-row", "barbell-row", "seated-cable-row", "machine-row"],
        }),
        ex({
          id: "a10", hurry: "cut", movement: "cable-fly-low-to-high", name: "Low-to-High Cable Fly", target: "Chest — upper & inner", start: 30,
          sets: 3, prescription: repRange(12, 15), rpe: "10", rest: "45s", flags: ["shoulder", "wrist"], ss: "S2",
          why: "Your only chest isolation, and the reason your pecs were underfed: bench and incline press were 8 sets a week between them, and both load the pec in a position it doesn't grow best in. A fly loads the stretch and finishes with the arms crossing toward each other — that adduction is what trains the inner chest, and pulling from LOW to high points the work at the upper chest. Take these to failure — the shoulder and pec are safe here; just keep the wrist straight.",
          cues: ["Handles at the bottom pulley, step forward into a slight lean", "Soft elbows, fixed — this is a hug, not a press", "Sweep UP and across, hands finish near each other at chest/chin height", "Squeeze for a beat at the top, then let the stretch back in slowly", "Wrists straight and neutral — don't let the handle bend them toward the pinky"],
          techNote: "Light. Form is the whole exercise here — if your elbows are bending to move the weight, it's too heavy. Supersets with the face pull on the same station. 🎲 the pec deck is the lazy-but-effective version when the cables are busy — then do the face pulls with a band so you're not holding two machines.",
          alternatives: ["pec-deck", "cable-fly-high-to-low", "incline-db-fly"],
        }),
        // S2: fly ⇄ face pull. Antagonists — the fly closes the arms in front
        // (pecs), the face pull opens them behind (rear delts + cuff) — so each
        // rests while the other works, the same logic as bench ⇄ row in S1. One
        // cable station: the only cost is moving one pulley between sets.
        ex({
          id: "a5", movement: "face-pull", name: "Face Pull", target: "Rear delts / cuff / posture", start: 40,
          sets: 3, prescription: repRange(15, 20), rpe: "9", rest: "45s", flags: ["shoulder", "posture", "neck"], ss: "S2",
          why: "The best insurance for your shoulder and posture. High reps, take it near failure — it's low-risk. Paired with the fly because they're opposites: the fly pulls your arms together in front, this pulls them apart behind. That's balance for the shoulder as much as it's a time saver.",
          cues: ["Pull the rope to eyes/forehead", "Thumbs point back (external rotation)", "Elbows high, don't shrug the traps"],
          techNote: "Same cable station as the fly: after each fly set, slide ONE pulley up to face height and clip on the rope; slide it back down for the next fly set. If the station's busy or that's too fiddly, 🎲 the band face pull — no pulley to move.",
          alternatives: ["band-face-pull", "reverse-pec-deck"],
        }),
        ex({
          id: "a4", movement: "db-reverse-lunge", name: "DB Reverse Lunge", target: "Unilateral legs", start: 30,
          sets: 3, prescription: repRange(6, 8, { perSide: true }), rpe: "8", rest: "90s", flags: ["knee", "leglength"],
          why: "Reverse lunges are gentler on the knee than forward ones, and single-leg work is your #1 tool against the leg-length imbalance. Heavier and shorter on purpose (2026-11-02): 10 a side is 20 reps of a big leg exercise per set, which is why your lungs quit before your legs did. 6–8 a side with heavier dumbbells is the same work for the legs and less of a sprint for the heart.",
          cues: ["Step straight back, drop down", "Front shin near vertical", "Push through the front heel", "No twisting at the bottom"],
          alternatives: ["bulgarian-split-squat", "db-step-up", "walking-lunge"],
        }),
        // 2026-10-05: lateral raise ⇄ Pallof (S3). The raise used to pair with
        // the face pull, and the two pre-fatigued each other — both load the
        // deltoid (09-28: face pull 20 → 15 → 14, raise failed at 20). Pallof
        // is core, so each one's set is the other's rest. The face pull moved up
        // to pair with the fly (S2), so the lunge now sits between the two
        // shoulder blocks as well.
        ex({
          id: "a7", movement: "db-lateral-raise", name: "DB Lateral Raise", target: "Side delts", start: 20,
          sets: 3, prescription: repRange(12, 15), rpe: "9", rest: "45s", flags: ["shoulder"], ss: "S3",
          why: "This is the job the upright row used to do, minus the part that hurt you. Nothing else in the week trains the side of the delt — presses hit the front, face pulls hit the back, and the middle was a hole. It's also what makes shoulders look wide. First of the shoulder work on purpose, so the delts are fresh — supersets with the Pallof, which works your core while your shoulders rest.",
          cues: ["Lead with the elbow, not the hand", "Stop at shoulder height — no higher", "Thumbs level with (or slightly above) the pinkies, never poured out", "Light weight, slow down, no swinging"],
          techNote: "If you feel a pinch, you're going too high or rotating the arm in. Lower the weight before you shorten the range. Grab the dumbbells and take them to the cable station so you're not leaving the Pallof open.",
          alternatives: ["cable-lateral-raise", "machine-lateral-raise"],
        }),
        ex({
          id: "a6", hurry: "cut", movement: "pallof-press-half-kneeling", name: "Half-Kneeling Pallof Press", target: "Anti-rotation core",
          sets: 3, prescription: repRange(10, 10, { perSide: true }), rpe: "8", rest: "45s", flags: ["posture", "leglength"], ss: "S3",
          why: "Half-kneeling stretches the down-leg hip flexor while you train the core to resist twisting — a two-for-one for your posture and pelvis. It's also the lateral raise's rest: core works, shoulders recover.",
          cues: ["Hips square, ribs down", "Press straight out, resist the rotation", "Breathe normally"],
          alternatives: ["pallof-press-standing", "cable-chop", "bird-dog"],
        }),
      ],
      cooldown: RIGHT_SIDE_COOLDOWN,
    },

    // ---------------------------------------------------------------- WEDNESDAY
    {
      id: "B",
      name: "Day B — Pull + Legs",
      dow: 3,
      focus: "Complete full-body: a hinge, vertical pull, unilateral legs",
      warmup: PRIMER,
      exercises: [
        ex({
          // 2026-09-14/15: the RDL earned its way 165 -> 210 in five sessions
          // (+27% in three weeks) and flagged right-side low-back pain twice
          // along the way. The first pass pulled the bar out of this slot; that
          // was more conservative than the evidence — both flags were minor and
          // neither lingered. The cause is legible: too much load too fast, at
          // RPE 9, on the lift where fatigue rounds your back first. So we fix
          // the cause. Load reset to 155, RPE capped at 7, a set cut, and a
          // re-entry ladder in PROFILE.md. If it tweaks twice more, THEN the
          // bar comes out — and the pull-through is a 🎲 away any day it's cranky.
          // 2026-11-09: this slot said "Romanian Deadlift" from day one, but Tim
          // has been pulling from the floor every rep: a conventional deadlift.
          // The slot now names what he does, and his history was re-filed with
          // it (store.js v6). Squat, bench and deadlift are his anchors and stay
          // in every block. The RDL is a 🎲 away.
          id: "b1", hurry: "keep", movement: "barbell-deadlift", name: "Barbell Deadlift", target: "Hamstrings / glutes / back", start: 155,
          sets: 3, prescription: repRange(6, 8), rpe: "7", rest: "2–3 min", flags: ["hamstring", "leglength", "posture", "lowback"], learn: true,
          why: "One of your three anchor lifts: it stays in every block. The biggest posterior-chain builder there is, and keeping the hips level on the way up is direct anti-tightening work for your right side. It's capped at RPE 7 on purpose: this lift punished you for grinding it, not for existing.",
          cues: ["Bar over the middle of your foot, about an inch from the shins", "Grip it, then drop the hips until the shins touch the bar, chest up", "Squeeze the bar off the floor: lats tight, slack out, THEN push the floor away", "Bar drags up the legs; hips and shoulders rise together", "Hips stay square, don't hike the right", "Stand tall at the top, don't lean back. Lower it the same way and reset on the floor each rep, no bouncing"],
          techNote: "Until 2026-11-09 this card showed Romanian-deadlift cues (soft knees, hips back) while you were pulling from the floor. Done together, that's a stiff-legged pull to the floor, where the low back takes over at the bottom: a likely part of the two right-side tweaks in September. Bend the knees and get the hips down at the start of each rep. Stop rule: any low-back sensation, the set is over, not the rep. Log it and drop 20 lb next session. Cranky back day? 🎲 to the Hex-Bar Deadlift (the load sits at your sides, much easier on the low back) or the Cable Pull-Through.",
          alternatives: ["hex-bar-deadlift", "barbell-rdl", "hex-bar-rdl", "cable-pull-through", "db-rdl", "machine-hip-thrust"],
        }),
        ex({
          // 2026-11-10: Tim can already do 2–4 unassisted pull-ups, and four
          // sets of 10 with 105 lb of assist were building lats without moving
          // that number. Getting better at pull-ups takes pull-ups, so the real
          // thing now leads the slot while he's fresh: two low-rep sets, long
          // rest, never to failure. The assisted sets follow as back-offs (b2).
          // Wide grip is the default because it's the one he's working on and
          // the one his goal counts (5 by June 2027); neutral is a 🎲 away.
          id: "b9", movement: "pull-up", name: "Wide-Grip Pull-up", target: "Lats / upper back",
          sets: 2, prescription: repRange(1, 5), rpe: "9", rest: "2 min", flags: ["shoulder"],
          why: "You can already pull your own bodyweight, so we train that, not a lighter copy of it. Two fresh sets of real pull-ups are where the strength comes from; the assisted sets after are where the volume comes from. Sets of one or two count.",
          cues: ["Start from a dead hang, arms long", "Shoulder blades down first, then pull", "Chin clearly over the bar, no kick or swing", "Lower all the way under control", "Stop with one good rep still in you"],
          techNote: "No weight to log, only reps. Leave one in the tank on both sets: a ground-out failed rep here costs you the back-off sets and teaches a worse pull-up. Your goal counts the FIRST set, fresh. Neutral grip is a 🎲 away and has a goal of its own.",
          alternatives: ["pull-up-neutral", "weighted-pull-up"],
        }),
        ex({
          // 2026-11-04: default → assisted pull-up, his favourite swap. He logs
          // the number on the assist dial (more assist = easier), and the engine
          // reads it that way. The pulldowns stay a 🎲 away.
          // 2026-11-10: now the back-off half of the pull-up work. 4×6–10 →
          // 2×5–8 with less assist, straight after the two unassisted sets (b9).
          // His logs put 105 × 10 near his limit, so ~90 for 5–8 is the honest
          // next step; the engine takes assist off from there.
          id: "b2", hurry: "cut", movement: "assisted-pull-up", name: "Assisted Pull-up", target: "Lats / upper back", start: 90,
          sets: 2, prescription: repRange(5, 8), rpe: "8", rest: "90s", flags: ["shoulder"], ss: "S1",
          why: "The back-off sets for the pull-ups you just did: same movement, same wide grip, enough assist to get 5–8 clean reps. Heavier and shorter than the old sets of 10 on purpose, so the work stays close to the real thing. Taking assist off is the progress.",
          cues: ["Same wide grip as your pull-ups", "Full hang, pull the collarbone to the bar", "Drive the elbows down", "Control the way up"],
          techNote: "Log the number on the assist dial. Less assist is progress, so a lower number means you got stronger. Pulldowns are a 🎲 away if the machine's taken.",
          alternatives: ["lat-pulldown", "lat-pulldown-neutral", "weighted-pull-up"],
        }),
        ex({
          id: "b3", movement: "db-shoulder-press-seated", name: "Seated DB Shoulder Press", target: "Shoulders / triceps",
          sets: 3, prescription: repRange(8, 10), rpe: "8", rest: "90s", flags: ["shoulder"], ss: "S1", start: 35,
          why: "Overhead pressing is back on the menu — you cleared it. This builds the delts and balances the horizontal bench on Day A. (The upright row is the move we skip, not this.)",
          cues: ["Warm the cuff + a face-pull set first", "Press up, don't let the elbows flare way back", "Ribs down, don't overarch", "Stop just short of any pinch"],
          techNote: "Your press strength fades fast when the shoulder's tired — on a rough day, 🎲 swap to the incline press instead of grinding.",
          alternatives: ["machine-shoulder-press", "barbell-overhead-press"],
        }),
        ex({
          id: "b4", movement: "single-leg-leg-press", name: "Single-Leg Leg Press (limited ROM)", target: "Unilateral quad / glute", start: 100,
          sets: 3, prescription: repRange(10, 12, { perSide: true }), rpe: "8", rest: "75s", flags: ["knee", "leglength"],
          why: "One leg at a time forces your weaker/tighter side to pull its weight, and the machine keeps the meniscus on a safe, guided track — the convenient, sit-down way to hammer the asymmetry hard.",
          cues: ["Don't let the knee cave inward", "Stop before the knee bends past ~90°", "Push through the whole foot", "Match reps and effort side to side"],
          alternatives: ["bulgarian-split-squat", "db-step-up", "split-squat-to-box", "leg-extension"],
        }),
        ex({
          id: "b8", movement: "leg-press-calf-raise", name: "Leg Press Calf Raise", target: "Calves", start: 180,
          sets: 3, prescription: repRange(10, 15), rpe: "9", rest: "60s",
          why: "The program had zero calf work, which at 6'3\" and 235 lb is a real hole — the calves are half of how your ankle handles load, and the right-side chain starts at the floor. This costs you no setup at all: you're already in the seat from the last exercise, just slide your feet down to the bottom edge of the platform.",
          cues: ["Legs stay nearly straight — this is an ankle exercise, not a press", "Push all the way up onto the toes, pause a beat", "Let the heels sink for a full stretch, slowly", "Safety catches ON before you move your feet"],
          techNote: "Knee stays extended here, so it never enters the range your meniscus dislikes. 🎲 the seated version hits the soleus instead — good to alternate blocks.",
          alternatives: ["seated-calf-raise", "standing-calf-raise", "single-leg-calf-raise"],
        }),
        ex({
          id: "b5", movement: "seated-leg-curl", name: "Seated Leg Curl", target: "Hamstrings",
          sets: 3, prescription: repRange(10, 12), rpe: "9", rest: "60s", flags: ["hamstring"], ss: "S2", start: 150,
          why: "Direct hamstring strength supports the knee and balances all the quad work. Take these close to failure.",
          cues: ["Smooth down, controlled up", "No jerking with the low back", "Full but pain-free range"],
          alternatives: ["lying-leg-curl", "nordic-curl"],
        }),
        ex({
          id: "b6", movement: "cable-external-rotation", name: "Cable External Rotation", target: "Rotator cuff (right shoulder)", start: 10,
          sets: 3, prescription: repRange(12, 15, { perSide: true }), rpe: "8", rest: "45s", flags: ["shoulder"], ss: "S2",
          why: "Direct rotator-cuff strength — the daily insurance that keeps heavy pressing pain-free.",
          cues: ["Elbow glued to your ribs, bent 90°", "Rotate the forearm out slowly", "Small range, no momentum"],
          alternatives: ["db-external-rotation-side-lying", "band-external-rotation"],
        }),
        ex({
          id: "b7", hurry: "cut", movement: "suitcase-carry", name: "Suitcase Carry (optional if time)", target: "Anti-lateral-flexion core", start: 50,
          sets: 2, prescription: distanceRange(40, 40, { perSide: true }), rpe: "8", rest: "60s", flags: ["leglength", "posture", "wrist", "lowback"],
          why: "Loading one side forces your trunk to stay level — the exact frontal-plane control your uneven pelvis needs. Go heavy.",
          cues: ["Stand tall, shoulders level", "Don't lean away from the weight", "Slow, even steps"],
          alternatives: ["suitcase-hold", "side-plank"],
        }),
      ],
      cooldown: RIGHT_SIDE_COOLDOWN,
    },

    // ---------------------------------------------------------------- FRIDAY
    {
      id: "C",
      name: "Day C — Bonus: Press, Glutes & Arms",
      dow: 5,
      optional: true,
      note: "You make 2 of 3 to 3 of 4 of these, so this is a real training day, not a bonus. It holds your second chest press, your only direct arm work, and your only heavy glute work — treat it as part of the week. It runs most important first: if you have to leave early, just stop — whatever's left at the bottom is what the week misses least. Mon + Wed still cover the essentials if life eats a Friday.",
      focus: "A second press, glutes, unilateral back and hinge, arms, and a long loosen-out",
      warmup: PRIMER,
      exercises: [
        // Ordered most important first (2026-11-04), so leaving early drops
        // the least you'd miss: press → glutes → arms → row → SL RDL → core/hang.
        // The press, the heavy glute work and the arms are on no other day;
        // Mon/Wed already row and hinge, and the hang is the extra.
        // Ids are out of sequence on purpose: ids are permanent — logged
        // entries carry the slot they filled, so renumbering to make this read
        // tidily would misattribute history. c2 (lateral lunge) and c7 (side
        // plank) are retired; don't reuse their ids.
        ex({
          // 2026-11-04: default → the Precor guided bar, his favourite swap.
          // The neutral-grip DBs stay a 🎲 away for days the shoulder wants them.
          id: "c9", hurry: "keep", movement: "guided-bar-incline-press", name: "Guided-Bar Incline Press (Precor)", target: "Chest / front delts / triceps", start: 135,
          sets: 4, prescription: repRange(8, 12), rpe: "8", rest: "90s", flags: ["shoulder", "wrist"],
          why: "The reason this day is worth making. Monday's bench is your only chest work in a two-day week — 4 sets, and that's the whole dose. This is a second pressing exposure at a different angle, and frequency is what actually grows a press. The guided track takes the balancing out, so you can push it hard alone with no spotter.",
          cues: ["Bench at ~30°, not steep — this is a chest press, not a shoulder press", "Bar lands on the upper chest, under the collarbone", "Elbows tucked ~45°, not flared out to the sides", "Wrists stacked over the elbows, not bent back", "Set the safety stops just above your chest"],
          techNote: "First, while you're fresh: this slot is the day's priority. The Precor, the free-bar incline and the neutral-grip DBs each have their own history. The track takes the balancing out, so 135 on the Precor isn't 135 on a free bar. Log whichever one you're actually on. If the shoulder's cranky, 🎲 to the neutral-grip DBs.",
          alternatives: ["db-incline-press-neutral", "barbell-incline-press", "machine-chest-press", "db-bench-press-neutral"],
        }),
        ex({
          // 2026-11-02: default moved to the machine. He's been doing the Nautilus
          // Glute Drive and logging it as the barbell, the same mislabel a3 had.
          // He likes it, it's solo-safe to push, and it skips the bar-and-pad
          // setup on the day that runs longest. The bar stays a 🎲 away.
          id: "c1", movement: "machine-hip-thrust", name: "Machine Hip Thrust", target: "Glutes", start: 235,
          sets: 3, prescription: repRange(8, 12), rpe: "9", rest: "90s", flags: ["knee", "posture"],
          why: "The most knee- and back-friendly way to build powerful glutes, which protect your knee and pull your posture tall. On the Glute Drive there's no bar to roll into place and no pad to fiddle with, so you get the load without the setup. Load it heavy.",
          cues: ["Belt LOW, across the hip bones, not your stomach. Fold a towel or a pad under it if it digs in", "Upper back on the pad, chin tucked, ribs down", "Drive through the heels, squeeze a full second at the top", "Don't arch the low back to finish — the hips finish it"],
          techNote: "Machine numbers only compare to this machine. The barbell hip thrust is a separate 🎲 option with its own history, so log whichever one you're actually on. Breathing hard by the second set is normal: it's the biggest muscle you own, worked for 12 reps.",
          alternatives: ["barbell-hip-thrust", "db-hip-thrust", "glute-bridge"],
        }),
        ex({
          // 2026-09-26: hammer curl is the default now. His left wrist hurts on
          // the pinky side and doesn't like palms-up curls. The supinated
          // curls twist load through exactly that side, and the barbell curl
          // locks it there, so the barbell curl is off the list. He'd already
          // moved to hammers on his own, and they feel fine.
          id: "c5", movement: "hammer-curl", name: "Hammer Curl", target: "Biceps / brachialis / forearm", start: 30,
          sets: 3, prescription: repRange(10, 12), rpe: "10", rest: "60s", ss: "S1", flags: ["wrist"],
          why: "Arms, with the palms facing each other the whole way. Your left wrist hurts on the pinky side and doesn't like palms-up curls, and a neutral grip keeps the wrist from rotating under load. Hammers also build the brachialis and forearm, which make an arm look thick from the side. Take them to failure, supersetted with the triceps work.",
          cues: ["Thumbs up the whole rep — don't let the wrist roll", "Wrist straight, not cocked toward the pinky", "Slow negative, no swinging"],
          techNote: "Wear the WristWidget on the left. The Incline DB Curl is still a 🎲 away, but only on days the wrist is quiet — it's palms-up.",
          alternatives: ["incline-db-curl", "cable-curl"],
        }),
        ex({
          id: "c6", movement: "triceps-rope-pushdown", name: "Triceps Rope Pushdown", target: "Triceps", start: 40,
          sets: 3, prescription: repRange(12, 15), rpe: "10", rest: "60s", ss: "S1", flags: ["wrist"],
          why: "Rounds out arm work, shoulder-friendly. Failure is fine here.",
          cues: ["Elbows pinned to your sides", "Full lockout, slow return", "Don't yank the rope ends apart at the bottom — that bends the wrist toward the pinky"],
          techNote: "The rope's spread at lockout bends the wrist toward the pinky side, which is the side that's sore. Stop the rope at shoulder-width, or 🎲 to the DB skull-crusher, which you've been doing anyway.",
          alternatives: ["db-skullcrusher", "overhead-rope-extension"],
        }),
        ex({
          id: "c3", movement: "db-row-single-arm", name: "Single-Arm DB Row", target: "Unilateral back", start: 55,
          sets: 3, prescription: repRange(10, 10, { perSide: true }), rpe: "9", rest: "60s", flags: ["posture", "leglength", "wrist", "lowback"],
          why: "Evens out left/right back strength and reinforces posture. Braced on a bench so the low back stays safe.",
          cues: ["Flat back, brace a hand on the bench", "Pull to the hip", "Don't rotate the torso to cheat", "Hold the bell like a hook, not a fist — the back pulls, the hand just hangs on", "Left side first, and the right matches the left's reps"],
          techNote: "2026-09-25: the inside of your LEFT elbow hurts on this one (and the left wrist flagged on cable curls back in August). That's the forearm-flexor tendon, and Day C loads it five exercises running. Use lifting straps here while it settles — they take the squeeze off that tendon without taking the back work away. Any sharp pain at the inside of the elbow during a set, the set is over; still there in two weeks, get it looked at. It comes after the curls now (2026-11-04), so the biceps arrive tired: if the reps come in a little under last time, that's the order, not you going backwards. Monday and Wednesday already pull; this one's here for the left/right balance.",
          alternatives: ["chest-supported-db-row", "seated-cable-row"],
        }),
        ex({
          id: "c4", movement: "single-leg-db-rdl", name: "Single-Leg DB RDL", target: "Unilateral hinge / balance", start: 35,
          sets: 3, prescription: repRange(8, 8, { perSide: true }), rpe: "8", rest: "60s", flags: ["hamstring", "leglength", "wrist", "lowback"],
          why: "Loaded stretching for the right hamstring and glute plus a big balance and hip-control demand. Your hamstrings are tight whatever the heel lift is doing, so this one stays.",
          cues: ["Hinge on one leg, back leg reaches behind", "Hips stay level (don't let them open)", "Control beats load here"],
          techNote: "Your grip and shoulders give out before the hamstring does (2026-09-25) — that means the set is ending before the exercise has done its job. Straps. Let the arms hang long and loose; the shoulders aren't meant to be working here.",
          alternatives: ["b-stance-rdl", "back-extension-45"],
        }),
        ex({
          // 2026-09-26: default moved off the bar. The hanging version pinched
          // un-callused hands (8 reps then towels on 2026-09-25) and spent the
          // grip the dead hang is there to build — the hang fell 40s -> 25s.
          // The job of the slot is the abs; the chair does that without the grip.
          id: "c10", hurry: "cut", movement: "captains-chair-knee-raise", name: "Captain's Chair Knee Raise", target: "Anti-extension core",
          sets: 3, prescription: repRange(10, 15), rpe: "9", rest: "45s", flags: ["posture"], ss: "S2",
          why: "Your core work covered rotation (Pallof) and side-bending (carries, side plank) and nothing at all in the front-to-back plane. This fills it. Forearms on the pads means your abs end the set, not your hands — last Friday the hanging version was a grip test with an ab exercise attached. Most power towers have the chair right under the pull-up bar, so the dead hang is still the same station.",
          cues: ["Back flat against the pad, forearms pressed down", "Curl the pelvis up — knees to chest, not just hips to 90°", "Lower slowly, don't swing", "Exhale on the way up"],
          techNote: "No chair free? 🎲 back to the hanging version — towels on the bar are fine. Once 15 are easy, straighten the legs a little or hold a light DB between the feet.",
          alternatives: ["hanging-knee-raise", "plank", "dead-bug", "ab-wheel-rollout"],
        }),
        ex({
          id: "c8", hurry: "cut", movement: "dead-hang", name: "Dead Hang", target: "Grip / shoulder decompression",
          sets: 2, prescription: timeRange(20, 45), rpe: "8", rest: "45s", flags: ["shoulder", "posture", "wrist"], ss: "S2",
          why: "You were already doing these off-program (\"25 seconds, I need more callouses\") with nowhere to log them. A hang builds the grip your carries and rows run out of first, and lets the shoulder hang long — which the pressing days appreciate. Last thing on the bar, so it can go to the end of the grip.",
          cues: ["Full hang, shoulders active — don't shrug up to your ears", "Squeeze the bar, breathe", "Step down, don't drop"],
          techNote: "Callouses come from time on the bar, not from one heroic set. Chalk helps; a mixed grip doesn't. Superset with the knee raise (2026-11-02): same tower, and the chair works the abs while the hang works the grip, so neither one tires the other. Two hangs, alternating with the first two knee-raise sets. If the inside of the left elbow talks during the hang, step down.",
          alternatives: ["weighted-dead-hang"],
        }),
      ],
      cooldown: [
        ...MOBILITY_ROUTINE.steps.slice(0, 6),
        { name: "Upper-trap + levator stretch", detail: "30s/side." },
        { name: "Chin tucks", detail: "10 slow reps." },
      ],
    },
  ],
};

// The two readiness sliders on every check-in. 10 = best. Injuries used to sit
// here as fixed sliders too; they're a list now (injuries.js, STARTING_INJURIES
// below), so a new one has somewhere to go and a healed one stops asking.
export const SYMPTOMS = [
  { id: "energy", label: "Energy", hint: "How's the tank today? 10 = fully charged", invert: true },
  { id: "sleep", label: "Sleep", hint: "Last night. 10 = slept great", invert: true },
];

// The injuries he walked in with, as they stood when the check-in became a
// list (2026-12-04). `legacy` is the old fixed slider each one replaces: every
// score ever logged on it moves across, so the history is the same history.
// Knee and shoulder are chronic — wear he lives with, sitting around 1 for
// months. The tightness tracker keeps the old gate's flags (leg-length AND
// hamstring), which no single zone has. The left QL is new: flared at the time
// of the move, and the first injury the old sliders had no room for. The
// lifts that load the low back carry the "lowback" flag above (box squat,
// deadlift, suitcase carry, single-arm DB row, single-leg RDL); the
// chest-supported row is left off on purpose — the pad is what spares it.
export const STARTING_INJURIES = [
  { id: "knee-right", legacy: "knee", zone: "knee", side: "right", chronic: true,
    note: "Meniscus — only hurts at deep loaded flexion" },
  { id: "tightness-right", legacy: "tightness", zone: "hip", side: "right", chronic: false,
    flags: ["leglength", "hamstring"], note: "Right-side tightness (leg length) — hip, leg, back" },
  { id: "shoulder-right", legacy: "shoulder", zone: "shoulder", side: "right", chronic: true,
    note: "Wear — the upright row is the aggravator" },
  { id: "wrist-left", legacy: "wrist", zone: "wrist", side: "left", chronic: false,
    note: "Pinky side of the wrist, and the inside of the left elbow" },
  { id: "neck", legacy: "neck", zone: "neck", side: null, chronic: false,
    note: "Right-side tension / headache" },
  { id: "lowback-left", zone: "lower-back", side: "left", chronic: false, initial: 4,
    note: "QL" },
];

// Optional post-workout metrics you read off your Apple Watch and punch in.
export const WATCH_METRICS = [
  { id: "durationMin", label: "Duration", unit: "min", placeholder: "50" },
  { id: "avgHr", label: "Avg HR", unit: "bpm", placeholder: "115" },
  { id: "peakHr", label: "Peak HR", unit: "bpm", placeholder: "148" },
  { id: "activeCal", label: "Active cal", unit: "kcal", placeholder: "380" },
];

// How each exercise flag reads on the card.
export const FLAG_LABELS = {
  knee: "knee-sensitive",
  shoulder: "shoulder-sensitive",
  neck: "neck-related",
  hamstring: "hamstring/mobility",
  posture: "posture",
  leglength: "leg-length / asymmetry",
  wrist: "wrist/grip-sensitive",
  lowback: "lower-back",
};

// The rotation: which day template to run on the Nth workout.
export function dayForDate(date, sessions) {
  const dow = date.getDay();
  const byDow = PROGRAM.days.find((d) => d.dow === dow);
  if (byDow) return byDow;
  const n = sessions ? sessions.length : 0;
  return PROGRAM.days[n % PROGRAM.days.length];
}

// Look a day template up by its id ("A" / "B" / "C"), for when you pick the
// workout yourself instead of taking the one the calendar hands you.
export function dayById(id) {
  return PROGRAM.days.find((d) => d.id === id) || null;
}

// ---- Goals ------------------------------------------------------------------
// Set with Tim on 2026-11-10, twelve weeks in, once the early "finding the
// right weight" gains were behind him. Few on purpose. Lift goals are an
// ESTIMATED 1RM, so none of them needs a max test: 315 is the same strength as
// 270 × 5 or 250 × 8, and the Progress screen says so. `from` is only the
// fallback for a movement with no history yet (self-reported pull-up counts).
// `after` keeps the second deadlift goal off screen until the first is done.
export const GOALS = [
  { id: "attendance", kind: "weeks", title: "Monday and Wednesday, every week", target: 2, set: "2026-11-10",
    note: "The one that drives the rest. Friday stays a bonus." },
  { id: "deadlift-315", kind: "e1rm", movement: "barbell-deadlift", title: "315 deadlift", target: 315, set: "2026-11-10", by: "2027-02-28" },
  { id: "bench-225", kind: "e1rm", movement: "barbell-bench-press", title: "225 bench press", target: 225, set: "2026-11-10", by: "2027-06-01" },
  { id: "squat-315", kind: "e1rm", movement: "barbell-box-squat", title: "315 box squat", target: 315, set: "2026-11-10", by: "2027-08-01",
    note: "Pain-free. Push the date before you push the back." },
  { id: "deadlift-405", kind: "e1rm", movement: "barbell-deadlift", title: "405 deadlift", target: 405, set: "2026-11-10", by: "2028-04-01", after: "deadlift-315" },
  { id: "pullup-wide-5", kind: "reps", movement: "pull-up", title: "5 wide-grip pull-ups", target: 5, from: 2, set: "2026-11-10", by: "2027-06-01" },
  { id: "pullup-neutral-10", kind: "reps", movement: "pull-up-neutral", title: "10 neutral-grip pull-ups", target: 10, from: 3, set: "2026-11-10", by: "2027-11-01" },
];

// ---- Slot helpers -----------------------------------------------------------

// Every slot in the program, flat and de-duplicated by slot id.
export function allExercises() {
  const seen = new Set();
  const out = [];
  PROGRAM.days.forEach((d) => d.exercises.forEach((e) => {
    if (!seen.has(e.id)) { seen.add(e.id); out.push(e); }
  }));
  return out;
}

export function findExercise(id) {
  return allExercises().find((e) => e.id === id) || null;
}

// Display names for the 🎲 swap list (the program stores slugs).
export function alternativeNames(exDef) {
  return (exDef.alternatives || []).map((slug) => movementName(slug, slug));
}

// Guard-rail for the program ↔ registry seam. A mistyped slug would silently
// orphan a lift's history, so the tests assert this comes back empty.
export function validateProgram() {
  const problems = [];
  allExercises().forEach((e) => {
    if (!getMovement(e.movement)) problems.push(`${e.id} (${e.name}): unknown movement "${e.movement}"`);
    if (!e.prescription || !e.prescription.measure) problems.push(`${e.id}: missing prescription`);
    const group = swapGroup(getMovement(e.movement));
    (e.alternatives || []).forEach((slug) => {
      const alt = getMovement(slug);
      if (!alt) { problems.push(`${e.id} (${e.name}): unknown alternative "${slug}"`); return; }
      // Every 🎲 option has to train what the slot is there to train.
      if (swapGroup(alt) !== group) {
        problems.push(`${e.id} (${e.name}, ${group}): alternative "${alt.name}" trains ${swapGroup(alt)}`);
      }
    });
    const mv = getMovement(e.movement);
    if (mv && e.prescription && mv.measure !== e.prescription.measure) {
      problems.push(`${e.id}: prescription measure "${e.prescription.measure}" ≠ movement measure "${mv.measure}"`);
    }
  });
  return problems;
}

// Rest is written the way it reads on a coaching sheet ("75s", "2–3 min"), so
// the timer has to parse it. A range is the window you may come back in, and
// the timer's job is to tell you when the window opens — so a range takes its
// low end, and the +15 button covers the rest of it.
export function restSeconds(rest) {
  if (typeof rest === "number") return Number.isFinite(rest) && rest > 0 ? Math.round(rest) : null;
  if (typeof rest !== "string") return null;
  // en dash, em dash and "to" all show up in hand-written prescriptions
  const first = rest.replace(/[–—]|\bto\b/g, "-").split("-")[0];
  const m = first.match(/(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes)?/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  // A bare number in a range ("2–3 min") inherits the unit from the far end.
  const unit = (m[2] || (rest.match(/(s|sec|secs|second|seconds|m|min|mins|minute|minutes)\s*$/i) || [])[1] || "s").toLowerCase();
  return Math.round(unit.startsWith("m") ? n * 60 : n);
}
