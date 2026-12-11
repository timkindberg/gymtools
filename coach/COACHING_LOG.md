# Coaching log

Dated record of program decisions so any future Claude session can pick up the
thread. Newest entries at the top. When you change `js/program.js`, add an entry.

---

## 2026-12-10 — "In a hurry": a short version of every day

Some lunches are 25 minutes, not 50. Until now the only answer was skipping
lifts one by one on the floor, and every one of those skips read in the coach
report as "this slot keeps getting skipped", which is the wrong lesson.

- **Each slot says what a short day does with it** (`hurry` in
  `js/program.js`, logic in `js/hurry.js`): `"keep"` = full sets, unlabeled =
  **trim to 2 sets**, `"cut"` = skipped. Lands at 14–15 sets instead of 24–26.
  - Keep: the day's main lift (box squat, deadlift, incline press).
  - Cut: what the week misses least. A: the fly (bench covers chest) and the
    Pallof. B: the assisted pull-up (the pull-up covers lats) and the carry.
    C: the knee raise and the hang (the bottom of a priority-ordered day).
- **Why trim rather than cut most lifts.** The first sets of a lift carry most
  of its stimulus, so 2 of 3 keeps most of the work, and calves, side delts
  and the cuff each have one slot all week. Cutting whole lifts was the first
  version (2026-12-09, same day, never used); it dropped B's cuff work and
  carry, exactly the bulletproofing the program is built around. But each
  lift has a fixed cost (walk, setup, ramp) a dropped set doesn't save, so
  all-at-2 still runs ~35–40 min. Hence the mix.
- **A trimmed lift can't move the load.** Two sets at the top of the range
  aren't what double progression asks for. Entries saved short carry
  `hurryTrim`, and `store.progressionSessions()` leaves them out of the
  engine's history (no bump, no stall) unless they're the only history there
  is. The card says so instead of the usual "every set at 12 takes you to…".
  Tapping + set back to full makes it a normal session.
- **Start it from Today** (⚡ In a hurry, under Start workout), or toggle it
  mid-session. It never touches logged sets, your own skips or lifts added on
  the day, and turning it off restores exactly what it removed.
- **Coach report:** cuts are left out of "Skipped on purpose"; it counts
  hurried sessions instead, and marks trimmed lifts in the session detail. If
  the count climbs, the program is longer than the week it has to fit.

## 2026-12-04 — Injuries become a list; the left QL gets a flag

The fixed check-in sliders (right knee, right-side tightness, right shoulder,
left wrist/forearm, neck) froze the body at the injuries he had on day one. A
left QL strain, still flared, had nowhere to go, and a healed injury would
have kept asking for a score forever.

- **The check-in is a list of active injuries**, each scored 0–10 on the day,
  then energy and sleep as before. Add one by tapping a front/back body outline
  (15 plain-language zones, `js/injuries.js` `ZONES`), then left/right, with an
  optional note ("QL").
- **23 zones** (`js/injuries.js` `ZONES`), in everyday words: neck, top of
  shoulder/trap, shoulder, biceps, triceps, elbow, forearm, wrist/hand, chest,
  stomach, side of waist, upper back, mid back/lats, lower back, hip,
  groin/inner thigh, glute, front and back of thigh, knee, shin, calf,
  ankle/foot. Besides the program's hand-tagged flags, a zone can name the
  **movement patterns** that load it (from `movements.js`). A sore biceps holds
  every curl and pull, and a sore triceps every press and pushdown, including
  whatever 🎲 swapped in, without tagging each slot. The engine gets a lift's
  pattern as one more flag (`pattern:elbow-flexion`).
- **The check-in is optional**, not a gate. It's the first row of the
  session's lift stack. Ignored, every injury stands at its usual level for
  the engine, so a flared QL still holds the deadlift, but nothing is saved:
  an assumed level isn't a rating, and it must not count toward the two
  quiet weeks that fade an injury. "Done" confirms every row as shown, and
  "Close" keeps only what was moved. Sessions record `checkin: done | partial
  | skipped`. The fade question now needs two quiet ratings, the latest
  within a week.
- **One injury, several areas.** The QL and the glute hurting together, or
  the neck and the shoulder blade, are one injury with one score. Tap each
  spot. Tapping both sides of a zone makes it "both". Its flags are the union
  of its zones' flags, so it holds every lift that loads any of them. It
  counts toward the deload if any area is a big joint, and a flare-up matches
  an archived injury on any shared area.
- **🩹 tweaked** on every exercise card: the same picker, and the lift plus the
  date become the injury's start. The lift also gets a pain flag, so it holds
  next session.
- **Chronic vs acute.** Chronic (knee, shoulder) never fades, pre-fills at its
  usual level (median of the last six check-ins), and holds load at **4+**,
  the old gates' line. Acute pre-fills at its last score and holds at **3+**.
  That is stricter than before for the tightness tracker and the neck (both
  were 5) and the wrist (was 4). Switch one to chronic if that's too
  twitchy.
- **Fade.** An acute injury at 0–1 for 14 days gets "Still bothering you?" on
  the check-in. "No, healed" archives it. "Yes, keep it" restarts the clock.
  Archived injuries keep their history, and picking the same spot again (or
  tapping it under "Back again?") brings the old record back as a flare-up.
- **New `lowback` flag** on the box squat, deadlift, suitcase carry,
  single-arm DB row and single-leg RDL. The chest-supported row is left off on
  purpose, because the pad is what spares the back.
- **Migration (data v7):** every old slider score moved to its injury
  (`STARTING_INJURIES` in `program.js`). Each injury is dated from its first
  scored session. Knee and shoulder start chronic. Tightness keeps the old
  gate's leg-length + hamstring flags. The left QL is added at 4, so it holds
  the lumbar lifts until he rates it lower.
- **Deload trigger** is the mean of "big" zone scores (knee, hip, shoulder,
  back, thighs, glutes) across the week. On the migrated history that is
  exactly the old knee/tightness/shoulder mean.

Reviewer guidance: the coach report's **Injuries & recovery** section lists
each injury with its latest score, average, recent trend, chronic/acute,
where it started (and on which lift, if tweaked), and how often it has flared
back. Recently healed ones are listed too.

## 2026-11-29 — Rebuild ramps instead of grinding back up

Tim's read on his injury: he'd been pushing his max as hard as possible week
over week. He asked whether, after an injury or for a reset, it's better to
drop the weight and ramp back up predictably over several weeks than to take
a single deload week. It is. Graded return to load (rehab's ~5–10%/week, with
pain staying at 3/10 or below and gone by the next day), 5/3/1's training-max
reset, the evidence that load spikes relative to recent training go with
injury, and tendons adapting more slowly than muscle all point the same way.
Strength barely detrains in 2–3 weeks, so the lighter weeks cost little.

- **New adjustment kind: a rebuild ramp.** `Lift: ramp FROM → TO over N weeks
  — why`, or `reset 80% over 4 weeks` (a percentage of the last working
  weight). It doesn't retire after one session the way other adjustments do.
  It runs until its last step is earned.
- **Rules** (`rampPrescription` in `js/engine.js`): one step per calendar week
  (Mon–Sun). A step is earned by a session at that week's weight with no pain
  flag. A second session in the same week repeats the weight, and a missed week
  doesn't skip a step. Last session's pain flag, or a flare day on today's
  check-in, holds the step. Reps are mid-range at RPE ≤ 7. Pain two sessions
  running still means swapping the lift.
- **⋯ → ↺ Reset this lift** on the card: 80% over 4 weeks, without waiting for a
  review. **⋯ → ✕ End the rebuild** stops it.
- Ramp sessions are logged as a deliberate step back (`deload`, reason
  `ramp`), so charts and stall detection don't read them as a regression. They
  don't count toward the whole-body deload cadence.
- The coach report lists live ramps with the steps earned, and tells the
  reviewer to prefer a ramp over a one-week deload for a lift that's flaring or
  has been ground up.

Reviewer guidance: when a pain flag or symptom trend shows on a heavy lift, set
a ramp. Don't trim a single session. Size it at 5–10% a week, with the target
at or a little under the old working weight.

## 2026-11-27 — Squat and deadlift earn their load twice

Tim hurt himself squatting on the last Day A and asked whether, at these
weights, a load should have to be topped for more than one week before it goes
up. He didn't want to get into the injury ("don't worry about the pain, just
make the changes"), so what it was and where is not on record. Ask at the next
review if the report shows a pain flag or a symptom trend.

- **New registry field `confirm`** (`js/movements.js`). `barbell-box-squat`,
  `barbell-deadlift` and `hex-bar-deadlift` carry `confirm: 2`. Everything
  else, bench included, progresses as before.
- **On those lifts the engine now asks for three things:**
  1. **Two sessions running** at the top of the range on every working set,
     at the same load, with no failed set and not on a deload week, before
     the load goes up. The first one holds with "Hold — 1 of 2 to earn the jump".
  2. **One step only** when it goes up, so a 4+-left session no longer doubles
     the jump.
  3. **A last set harder than the slot's RPE holds.** On an RPE 8 slot an RPE 9
     holds, where before only failure did, and it resets the count.
- The card's terms line says so ("Every set to 8 — do it today and you're at
  235 lb next time"). The training-max cap still applies on top.
- Pace check: 5–10 lb every two weeks is 2.5–5 lb/week. The 315 box squat by
  Aug 2027 needs about 2.5 lb/week, so the goal still fits.

Tests: the backup fixture's a1/b1 now read "repeat 165" (topped once). Generic
engine tests that used the squat as their "goes up after one session" example
moved to the barbell RDL, which has the same arithmetic and no confirm rule. New
tests cover the rule itself.

v53 → v54.

## 2026-11-16 — Coach adjustments can carry a note on its own

Tim strained something on the right side of his upper back / neck towelling his
hair: Day A felt fine, but tilting the head back-right or forward-left hurts.
He asked for adjustments that leave a note on an exercise, not only a weight.

- **New adjustment form `Movement: — note`.** The engine's numbers stand and
  the note shows on the exercise card. Start it with a dash so "2 sets only"
  isn't read as 2 lb. Same lifetime as any override: the movement's next
  session only.
- **Every coach note is now on the card** (`📝 Coach: …`), including notes
  on weighted overrides, which used to sit behind the "?" drawer.
- The report marks these "📝 coach note in effect" and asks for them by name.
- Lasting form cues still belong in `program.js` (`techNote`), not here.
- Deload advice given: it's due around Thanksgiving week at the 4-week
  cadence. He was told he can take it this week instead by setting the cadence
  to 2 for one session, then back to 4.

## 2026-11-10 — Real pull-ups lead the slot; goals get dates

Tim asked what gains to expect at 3/6/12/24 months, then: "I can already do
like 2-4 pull ups depending on grip type. Hammer curl style is easiest for me.
Wide grip is harder which is the style grip I'm working on." The assisted
pull-up number is the ASSIST, so 75 → 105 was more help, not more strength.

- **New slot `b9` Wide-Grip Pull-up, 2×1–5 @ RPE 9, 2 min rest**, ahead of the
  assisted work, while he's fresh. New movements `pull-up` (wide) and
  `pull-up-neutral`, both unloaded, reps only. 🎲: neutral grip, weighted.
  No pulldown on this slot's 🎲: a 1–5 range is wrong for a pulldown.
- **`b2` Assisted Pull-up: 4×6–10 → 2×5–8, as back-offs.** Same four sets of
  vertical pulling in total, so Day B costs about the same. Still ⇄ with the
  shoulder press. `start` 90.
- **The engine will still say "repeat 105"** from his last session (10, 10, 9,
  8, last set at failure). He was given the override line
  `Assisted Pull-up: 90 x 6`. His logs put 105 × 10 near his limit, so 90 for
  5–8 is the step the data supports; I first said 60–75 from his unassisted
  count and walked it back. If 90 is easy, take assist off fast.
- **Goals**: `GOALS` in `js/program.js`, arithmetic in `js/goals.js`, shown on
  Progress → Overview and in the coach report. See PROFILE.md for the targets
  and the reasoning. The "at this pace" date is a straight line through the
  last 8 weeks, non-deload sessions only. It will flatter the squat and
  deadlift until their dial-in weeks age out of the window: read it as a
  guide when reviewing, not as a forecast.

Tests: `test/goals.test.js`. Two older tests read the v1 fixture's pulldowns
against b2's range of the day; they now pin the 6–10 that history was logged
against.

## 2026-11-09 — The Wednesday "RDL" was a conventional deadlift all along

Asked to pin squat, bench and deadlift as anchors, Tim said "I think I've been
doing a regular dead lift on Wednesdays... I thought a Romanian [deadlift] was
a regular full dead lift." Confirmed: "I've been doing regular dead lift all
the way to the floor every rep."

- **New movement `barbell-deadlift`, "Barbell Deadlift"**, hinge, light band
  (same 5–10 lb steps the ladder allows). Seed link: deadlift ≈ 1.15 × RDL.
- **`b1` default → Barbell Deadlift**, cues rewritten for a floor pull (bar
  over mid-foot, hips down to the bar, slack out, push the floor, reset each
  rep). RPE 7 cap, 3×6–8, stop rule and ladder unchanged. 🎲: Hex-Bar
  Deadlift first, then the RDL, Hex-Bar RDL, pull-through, DB RDL, hip thrust.
- **History re-filed by migration (DATA_VERSION 5 → 6)**, not by hand: every
  b1 entry under `barbell-rdl` is now `barbell-deadlift`, and a pending RDL
  override moves with it. He said all of them were floor pulls, and doing it
  one ✎ at a time would have been 10+ edits. The hex-bar RDL entries on b1 were
  floor pulls too ("yes for hex bar as well", 11-10) → `hex-bar-deadlift`.
- **Likely cause of the September back tweaks:** RDL cues on a floor pull is a
  stiff-legged deadlift, where the low back finishes the bottom of each rep. The
  techNote says so. Watch whether the back stays quiet with proper set-up.

Tests: the fixture's b1 entries now land on `barbell-deadlift` (two
expectations updated); new tests for the re-file and the override move.

v48 → v49.

## 2026-11-09 — Block plan: squat, bench and deadlift anchored; Friday stays skippable

Conversation only, no program change. Tim asked whether the program would stop
serving him. Answer: not yet (squat 165 → 225, hip thrust 140 → 235, symptoms
quiet), but Block 1 has run since 08-17 with tune-ups only, and the
newbie/re-entry gains usually flatten around months 4-6. Block 2 pencilled for
around January, or sooner if the coach report shows stalls on several lifts.

Tim's rules for every future block:
- **Squat, bench and deadlift stay put** (`a1`, `a2`, `b1`). Change their
  dosing between blocks, not the lift. Rotate everything else.
- **Friday stays skippable. He now puts attendance at ~50%**, not the 70-75% in
  the 09-14 note. PROFILE.md updated.

For Block 2 design: Day C currently holds the week's only heavy glute work
(`c1`), only direct arm work (`c5`/`c6`) and the second press (`c9`). At 50%
attendance those get half their volume. When rotating, move what matters onto
Mon/Wed (or give it a Mon/Wed cousin) and leave Friday as bonus volume.

## 2026-11-04 — Friday loses the lateral lunge and runs most important first; favourite swaps become defaults

Tim: "I'm never doing the db lateral lunges on Fridays. Let's remove them. Also
can you make all my favorite swaps to be the defaults for each slot? And for
Friday reorder it to be optimal and most important to least important in case I
ever need to leave early."

### Program

- **`c2` DB Lateral Lunge removed.** Optional and last since August, and he never
  did it. The id is retired (as `c7` is): don't reuse it. Frontal-plane work is
  still the first thing to bring back if the right-side tightness trend climbs,
  but on Mon or Wed, not Friday.
- **Day C reordered, most important first**, so stopping early only cuts the
  bottom:

  | # | Slot | Why it's here |
  | --- | --- | --- |
  | 1 | `c9` Incline press (Precor) | The day's reason to exist: the week's second press |
  | 2 | `c1` Machine hip thrust | Only heavy glute work in the week |
  | 3–4 | `c5` Hammer curl ⇄ `c6` Pushdown (S1) | Only direct arm work in the week |
  | 5 | `c3` Single-arm DB row | Mon and Wed already pull; this is the L/R balance |
  | 6 | `c4` Single-leg DB RDL | Wed has the barbell RDL; this is balance + the stretch |
  | 7–8 | `c10` Captain's chair ⇄ `c8` Dead hang (S2) | Core + grip, the extras |

  The trade-off is that arms before the row is not the textbook order (compound
  before isolation). The curls leave the biceps tired for the row, and the row's
  techNote now says so, so a small rep dip there isn't read as going backwards.
  The pull is the third of the week; the arms aren't trained anywhere else. The
  grip-heavy row and RDL still use straps, and the hang stays last on the bar.
- **Favourite swaps → defaults.** Asked which ones, he named two:
  - `c9` → **Guided-Bar Incline Press (Precor)**, start 135. The neutral-grip DB
    incline moves to the first 🎲, and the cues are rewritten for the bar.
  - `b2` → **Assisted Pull-up**, start 105 (the dial number, as he logs it).
    The lat pulldown is now the first 🎲.
  History is per movement, so nothing moves: old pulldown and DB-incline
  sessions stay what they were.

Tests: three b2 store tests assumed the pulldown was the slot's own movement;
updated to the new default. The measures test's per-side example moved from
`c2` to `c4`.

v47 → v48.

## 2026-11-02 — Report review: the engine was fighting the RPE-10 slots, and two machines were logged as bars

29 sessions, 9 in the last 4 weeks. Squat 165 → 225, hip thrust 140 → 235
(machine, see below), RDL back to 200 × 8 × 3 at RPE 7–8 with no back flags since
09-11. Symptoms are quiet: tightness 0.8 average, wrist 0.5, latest check-in
knee 0 / tightness 2 / shoulder 1. One flag: box squat 10-12, dull low back, not
repeated.

### Engine: failure is the instruction on an RPE-10 slot

The arm work and the fly are prescribed at RPE 10. The engine didn't know a
slot's target: it read every set at 0 left as a warning. So hammer curls at
30 × 14, 14, 12 (range 10–12, all RPE 10) got "repeat 30 and let it feel like an
8", which tells him to stop doing what the slot asks. `nextPrescription` now
takes `targetRpe` (the slot's `rpe`), and `effortVerdict` reads 0 left as
on-target when the target is 0. Hammer curl → 35 × 10. A slot that asked for an
8 still holds at failure.

Not changed: the stall deload still fires on a failure slot that didn't beat its
last session. The pushdown (60 × 15, 15, 12) got a review override instead of a
rule change. Revisit if this keeps happening on the arm slots.

### Engine: the box squat and RDLs move on the light band

"These are some big jumps from session to session" (squat, 10-26). He was
right: at 225, the heavy band's 5% floor is 15 lb, on a bar lift he's still
learning that flagged the low back on 10-12. The same arithmetic would have
handed the RDL 15 lb jumps past 210, breaking the re-entry ladder's 10 lb
ceiling. New `band: "light"` registry field. Box squat, barbell RDL and hex-bar
RDL now step 5–10 lb. Tests that used the squat as the heavy-band example were
moved to the leg press, or re-expected (165 → 170, not 175).

### Pacing: Day A was never 69 minutes

`sessionPacing()` summed every slot's median span. Bench and row run in the
same window, so adding both (plus a changeover between them) counted that time
twice, three times over on Day A. It also only matched a slot's DEFAULT
movement, so a 🎲 swap (the barbell incline in c9) read as "no data". Now a
superset is one block costing its slowest member, changeovers fall between
blocks, and a slot counts whichever of its movements he did. Back-of-envelope
from the report's medians: Day A ≈ 45 min plus warm-up, not 69.

Day C was genuinely long: 10 slots, and the 4-minute median changeover alone is
~36 min of it.

### Program

- **`c7` Side Plank removed from Day C.** Three sessions with no gain, mostly
  skipped, and it duplicates the carry's job. It lives on as b7's 🎲.
- **`c10` Captain's chair ⇄ `c8` dead hang** is now superset S2: same tower,
  abs vs grip. The 09-18 "hang + knee raise" lesson was about the HANGING knee
  raise; the chair doesn't use the grip. Rest 60 → 45s each.
  Day C is 10 slots → 9, and 10 time blocks → 7.
- **`c1` default → Machine Hip Thrust.** He's on the Nautilus Glute Drive and was
  logging it as the barbell (the a3 mistake again). Default changed, cues
  rewritten for the belt (low across the hip bones, pad under it, which is his
  stomach-pressure complaint). The barbell is a 🎲. He re-files the machine
  sessions by hand (✎), same as a3.
- **New movement `guided-bar-incline-press`: "Guided-Bar Incline Press
  (Precor)"**, his request. A Smith-style track he'd logged as the free bar on
  10-30. Machine, kept out of the seed table. 🎲 on c9. The barbell incline's
  "stalled, deload to 120" was built on mixed data. Re-file 10-30 (and any other
  Precor sessions) and it goes away.
- **`a4` Reverse lunge 8–10 → 6–8/side, rest 75 → 90s.** His question: "so much
  cardio... would this be better with a 5–8 rep range??" Yes. 10 a side is 20
  big-leg reps per set and the lungs end it before the legs. With the new range
  the engine moves him to 40 × 6.

### Read, not changed

- Leg curl, fly: accepted the engine's deloads (145, 17.5).
- Assisted pull-up 105 × 8 × 4: he confirmed he types the dial (assist), which
  is what the engine expects. No change. Note the report's "was 75" means he's
  using more assist than his first logged session.
- SA row left side harder 5 of 6. Unchanged; the iso-lateral a3 machine is where
  to watch it.
- Single-leg RDL: shoulders and breathing go first, and the 3rd set became a
  two-leg RDL. Straps cue already in place; check next report.
- Scheduled deload is due after this week (3 of 4 weeks done).

v46 → v47.

## 2026-10-05 — Day A goes to three supersets; the lateral raise stops sharing with the face pull

On 09-18 I wrote that `a7`/`a5` (lateral raise + face pull) "remains a genuine
superset — different implements, non-competing muscles." Wrong. Both work the
deltoid (side head, rear head) and both drag the upper traps in — they push the
same way, so they tire each other. The 09-28 session showed it: face pull
decayed 20 → 15 → 14 at 40 lb; the lateral raise failed its opener at 20 and
managed only 10 reps at 15 (RPE 10).

First fix paired the raise with the Pallof and left the face pull as straight
sets. Tim then suggested making the fly a superset too, which is better: it
gives the face pull a partner and saves time on an 8-slot day. Final Day A:

| # | Slot | Superset |
| --- | --- | --- |
| 1 | `a1` Box squat | — |
| 2–3 | `a2` Bench ⇄ `a3` Row machine | S1 — push / pull |
| 4–5 | `a10` Low-to-high fly ⇄ `a5` Face pull | S2 — pecs / rear delts |
| 6 | `a4` Reverse lunge | — |
| 7–8 | `a7` Lateral raise ⇄ `a6` Pallof | S3 — side delts / core |

- **S2** — antagonists: the fly brings the arms together in front, the face
  pull takes them apart behind. One cable station; the cost is sliding one
  pulley up/down between sets. Fallback when it's busy or fiddly: 🎲 band face
  pull (and pec deck for the fly — but then the face pull MUST be the band, or
  he's holding two machines).
- **S3** — the raise goes with the Pallof: shoulders vs core, dumbbells carried
  to the cable. Each set is the other's rest.
- The lunge now sits between the two shoulder blocks, so the face pull and the
  lateral raise are no longer back to back in any form.
- Rests inside the supersets are 45s (fly 60 → 45, face pull 60 → 45, raise
  60 → 45): alternating already gives ~2+ min between sets of the same lift.
  Net, Day A gets a few minutes shorter.

**The rule, stated properly** (I first wrote it as "different joint", which my
own bench ⇄ row example contradicts):
- **Antagonists pair well** — muscles that pull opposite ways across the same
  joint: bench ⇄ row, fly ⇄ face pull, curl ⇄ pushdown.
- **Unrelated regions pair well** — shoulder ⇄ core (raise ⇄ Pallof).
- **Synergists don't** — two moves that push the same muscle the same way, even
  with different tools: lateral raise + face pull (both deltoid), and the
  hang + knee raise lesson from 09-18 (both grip).

No slot ids changed, so no logged history moves. v46.

## 2026-10-05 — a3 was a machine all along

Tim: he'd been doing a **plate-loaded chest-supported row machine** in `a3` for
weeks, logging it as the Chest-Supported DB Row. He tried actual 75 lb
dumbbells today — the number the app prescribed off that history — and they were
"so hard". The lever arm makes 75 a side on the machine far easier than a 75 lb
dumbbell.

That mislabel made the data wrong in two ways:
1. The DB row's history was machine numbers, so it prescribed dumbbells he
   can't move.
2. `chest-supported-db-row` is in the seed table (→ barbell row, single-arm DB
   row), so machine numbers were inflating first-time estimates for both of
   those. Machines are left out of the seed table on purpose; this one got in
   under the DB row's name.

**Fix:**
- New movement `chest-supported-row-machine` — "Chest-Supported Row Machine
  (plates)": `machine`, `loadMode: "per-hand"` (plates on ONE side, which is what
  he was typing into the "lb/hand" box all along, so the history needs no
  conversion), `increment: 2.5` (one 2.5 plate a side). Deliberately NOT in the
  seed table.
- `a3` now defaults to the machine. He likes it, and it is what he does. The DB
  row stays a 🎲 option with its own, separate history.

**History is re-filed by hand, not by a migration.** History → session →
details → ✎ on the row entry → pick the machine. `changeEntryMovement()` and that
UI already existed (built for assisted pull-ups vs pulldowns). A migration would
have had to guess which sessions were the machine, and today's genuine DB
attempt must stay a DB row. Only Tim knows which is which, so he makes the call.
It's ~5 entries.

Verified on synthetic history shaped like his (three machine sessions at 70–75,
one real DB attempt at 75 × 6, 5): the ✎ offers the machine; re-filed entries
keep their numbers; the machine progresses from its own history (75 × 12 →
77.5 × 8); the DB row keeps only the real attempt.

`movements.test.js` "the same movement in two slots is one identity" asserted
`a3`'s default was the DB row. The invariant it tests still holds (a3 and c3
offer the same DB-row identity), now via a3's 🎲 list, and the test also checks
the machine is its own identity. v45.

**Confirmed by Tim with a photo:** it's a **Hammer Strength iso-lateral row** —
chest pad, two independent arms, each with its own plate horn. `per-hand` (plates
on one side) is correct as built.

Iso-lateral matters beyond the label: each arm moves its own load, so a weaker
arm can't hide behind the stronger one the way it can on a fixed bar. His left
side is the one that gives out first on the single-arm DB row (4 of 5 sessions)
and the single-leg press (3 of 7). This machine is a good place to watch that —
not modelled as `unilateral` (he trains both arms at once, so the prescription
isn't per side), but worth a coaching cue if the asymmetry persists.

## 2026-10-05 — Set timestamps, session pacing, and the chest isolation the audit missed

### `doneAt` on every ticked set

Tim's idea, and a good one. Ticking a set now records `doneAt` (ISO), cleared on
un-tick. Nothing coaches off it. It exists because the binding constraint on
this whole program is a ~50 minute lunch break, and until now every answer to
"is there room for one more exercise, and on which day?" was a guess — including
three of mine in the last month.

**What the data is allowed to say.** Tim, same day: "sometimes I will leave a
session before I finish every exercise and I might forget to click the end
session button... but for the most part if I'm doing an exercise the rate at
which I check the done boxes will be accurate for that exercise at least."

The first cut had this backwards — it reported a session's measured span as the
day's cost, which on an abandoned session is confidently wrong, and that is
worse than reporting nothing. `sessionPacing()` now builds up from the trusted
parts only:

- **Trusted:** one exercise's span; the changeover between two exercises done
  back to back (capped at 10 min — above that it's a break, not a walk).
- **Not trusted:** a session's end-to-end span.
- A day's cost = the sum of its slots' median spans + one median changeover per
  slot boundary, with the report stating how much of the day the projection
  covers ("covers 4 of 8 slots, so the real figure is HIGHER").
- The observed span is still printed, but labelled observed and paired with how
  many slots were typically ticked, so it can't be read as the day's cost.

Verified on a synthetic Day A abandoned after 4 of 8 slots: observed 29 min,
projected 38, coverage flagged. Also in `PROFILE.md` under **Data quality**,
because it constrains every future reading of the report — including "did Day C
finish?", which is a slot-coverage question, not a does-a-session-exist one.

Needs a few sessions before it says anything. Read the first report that has it
as "Day C costs X minutes", and THEN decide what fits.

### `a10` Low-to-High Cable Fly

Tim: "am I getting enough chest... I want to look stacked." No. Bench 4×5–8 +
DB incline 4×8–12 is 8 sets on a full week, ~7 effective at a ~72% Friday rate
— under the ~10/wk floor — and two of those were junk, ground to RPE 10 against
an RPE 8 target while stalled.

Worse, the 09-14 coverage audit explicitly DROPPED chest flies, reasoning that
no slot could hold one under the swap rule. Right about the 🎲 menu, wrong about
the need: the fix was a slot of its own. Pressing loads the pec in a mediocre
position; the stretch under load is where it grows, and the adduction at the top
trains the inner fibres no press reaches. Low-to-high aims the pull at the
clavicular head. Both of Tim's named targets, one exercise.

4th on Day A, after the bench/row superset, straight sets, RPE 10 — isolation
after compounds, safe to fail. Carries the `wrist` flag and a neutral-wrist cue,
in line with the 09-25/09-26 left-wrist work. Registry gains
`cable-fly-low-to-high`, `cable-fly-high-to-low`, `pec-deck`, `incline-db-fly`
under a new `chest-fly` pattern → `chest-isolation` swap group. Day A 7 → 8
slots, ~+4 min. Chest goes to ~10 effective sets/week.

Still the stronger move for chest, still not taken: a third exposure on Day B,
for frequency and Friday-independence. Day B is already 8 slots. The pacing data
is what should decide it.

### Process note for future sessions

Two self-inflicted errors worth not repeating:

1. I based this work on a `main` I'd read a week earlier and assumed was still
   v37. It was **v43** — PRs #23–#29 had landed, including the left-wrist
   tracker. My version bump was a `sed` on the literal `"v37"`, which silently
   matched nothing, so two commits shipped with no bump at all while the commit
   message claimed v38. Corrected to **v44**. Read `js/version.js` before
   bumping; never sed a version you haven't just looked at.
2. The new fly slot was drafted against the older program and missed the `wrist`
   flag that main's newer slots carry. When adding a slot, check what flags
   comparable slots now have rather than copying an older sibling.

### Also

Fixed a pre-existing date-fragile test (`engine.test.js:328`, red on `main`). It
anchored a "previous week" session to a fixed 9-days-ago offset, which lands two
calendar weeks back when the suite runs early in the week; the cadence correctly
read that as a gap week and reset the streak, so the test failed every Monday.
Now anchored to last Monday relative to the `thisMonday` the test already
computes.

## 2026-09-26 — The wrist is pinky-side: curls go neutral

Tim's details: the pain is on the **pinky side** of the left wrist, and it
doesn't like regular DB curls. A doctor said it would improve, and it has,
enough to train on. He has a brace he couldn't name; almost certainly the
WristWidget, which is built for ulnar-sided (TFCC-type) wrist pain.

- **`c5` default → Hammer Curl** (was Incline DB Curl, which is palms-up). He'd
  already moved to hammers himself, and they feel fine. The incline curl stays as a
  🎲 option for quiet days. **Barbell curl removed**: it locks the forearm
  palms-up. The cable curl stays (a straight handle; the 08-29 flag was with the rope).
- **`c6` rope pushdown:** gets the `wrist` flag, plus a cue not to spread the
  rope at the bottom. That spread bends the wrist toward the pinky, which is
  exactly the sore side.
- Symptom hint now says "pinky side", and the 4+ alert mentions the WristWidget.
- PROFILE.md rewritten with the details and a back-to-the-doctor rule (sharp
  pain, clicking, or grip loss).
- v40 → v41.

## 2026-09-26 — Left wrist joins the check-in

Tim: his left wrist "has been a problem for quite a while now" — it had never
come up. Together with the medial-elbow note from 09-25 and the 08-29 wrist flag
on cable curls, the whole left forearm needs watching, not just a row.

- New symptom **`wrist` — "Left wrist / forearm"** in `SYMPTOMS` (wrist and
  the inside of the elbow on one slider). It appears in the check-in, the
  Progress symptom charts, the session card's worst-symptom badge, and the coach
  report (latest value plus the average over sessions that rated it).
- New flag `wrist`, with an engine gate at 4+ (`SYMPTOM_GATES`) that holds the
  load. Tagged on a2, a3, b7, c3, c4, c5, c8, c9, the slots that load the wrist
  in extension or depend on grip.
- Check-in alert at 4+: straps, neutral-grip DBs over the bar, hammer curls,
  and skip the hang.
- **Not** added to the weekly symptom-load deload trigger, on purpose. A
  chronic local wrist shouldn't deload the whole body.
- Older sessions have no wrist rating and show "—". The average only counts
  sessions that rated it.
- Open question for next review: the wrist's history (which side of the wrist,
  which positions hurt, whether it has been evaluated).
- v39 → v40.

## 2026-09-26 — Re-file a logged exercise (the pull-ups filed as pulldowns)

Right after the review, Tim mentioned that he's been doing **assisted pull-ups,
not lat pulldowns, for the last 2-3 weeks**. They were logged under `b2`'s
default, so the "Lat Pulldown" line in the report (150×10/10/8, "stalled") is
actually assisted pull-up data. The 🎲 swap only exists mid-workout, so nothing
in the app could fix a saved session.

- **Progress → Log → details → ✎ next to an exercise** now re-files that entry
  as one of its slot's other movements with the same measure
  (`store.entryMovementOptions` / `store.changeEntryMovement`). It sets
  `movementId`/`variant`, recomputes the prescription, and re-infers set roles,
  because an assist stack reads "heavier" backwards. Roles he set by hand are
  left alone.
- Going from an unassisted movement to an assisted one, it asks whether the
  numbers are **the assist on the machine** (kept as-is) or **the weight he
  pulled** (converted to bodyweight − number).
- New `choiceDialog` in ui.js. 4 new store tests (159 pass), and the flow was
  checked in Chromium at phone width with no page errors. v38 → v39.

**Follow-up, same day:** Tim logs pulled weight (bodyweight − assist), so the
"What I pulled" path is his. Also: he was already on hammer curls and they're
fine, so the `c5` note now just says keep them; the tendon complains on the row.

Next report: read b2 as assisted pull-up. The report's 150 lb "stall" goes away
once those sessions are re-filed.

## 2026-09-26 — Report review: Friday is eating the left forearm

Report covered 2026-08-19 → 09-25, 17 sessions (13 in the last four weeks).
Symptoms are the best they've been: knee 0, shoulder 0, right-side tightness
averaging 0.7/10. No back flags since 09-11 — he's been on the Hex-Bar RDL both
Wednesdays since, 185×8×3 at RPE 7, clean. Day C was completed in full on 09-25,
lateral lunge included, so it doesn't need a cut.

### The finding: Day C runs the grip into the ground, and the left elbow is paying

09-25 notes, read together: inside of the LEFT elbow hurts on the single-arm row;
grip and shoulders give out before the hamstrings on the single-leg RDL; the
hanging knee raise pinched so badly he got 8 reps and then put towels on the bar;
the dead hang fell 40s → 25s at RPE 10; the left shoulder quit the side plank
before the core did. Add the 08-29 left-wrist flag on cable curls. Friday runs
single-arm row → single-leg RDL → hanging knee raise → dead hang → curls to
failure — five grip-limited movements back to back — and the left forearm-flexor
tendon is where it shows up.

Changes (`js/program.js`, Day C only; slot ids unchanged):

- **`c10` → Captain's Chair Knee Raise** (new registry entry,
  `captains-chair-knee-raise`), 3×10–15. Same anti-extension job with the
  forearms on pads, so the abs end the set instead of the hands. Most power
  towers put the chair under the pull-up bar, so it still shares a station with
  the hang. Hanging Knee Raise is the first 🎲 option. Its history stays under its
  own movement.
- **`c8` Dead Hang** is now the only thing on the bar; expect it back toward 40s.
- **`c3` Single-Arm DB Row:** straps while the elbow settles, hook-grip cue,
  left side first, stop rule for sharp medial-elbow pain, two weeks → PT.
- **`c4` Single-Leg DB RDL:** straps; the set was ending on grip, not hamstring.
- **`c5` curls:** hammer curl preferred while the elbow is sore, one short of
  failure on the left.
- **`c7` Side Plank:** stacking cues (elbow under shoulder, push the floor away).
  The app is calling a 3-session stall; the left-shoulder note says it's a setup
  problem, not a core one.
- PROFILE.md: new left forearm / medial elbow entry; RDL status note.
- v37 → v38. 155 tests pass, `validateProgram()` clean.

### Coach adjustments given (next session only)

- **Barbell Bench Press 170×6.** 165×8 on all four sets; the RPE 10 on set 4 is
  fatigue from three sets before it, not a ceiling. 170×6 is about the same
  effort as 165×8, and it breaks the "repeat forever" loop.
- **Barbell Hip Thrust 225×10.** 205×12 at RPE 7/7/8 — sandbagged again, as on
  09-14. Two plates a side.
- **Chest-Supported DB Row 80×10.** 75×12 at RPE 6/7/8; the 7% dumbbell step
  fits that much room. (The single-arm row stays at 75 because of the elbow.)
- Barbell RDL 155×6 override left in place: it's rung 1 of the ladder and fires
  whenever he goes back to the straight bar.

Everything else was left to the engine: its calls (face-pull deload to 40,
shoulder press to 50×8, hex bar to 195, box squat to 205, lateral lunge and
SL-RDL to 35) all match the data.

### Things to watch next report

- The left elbow. Clean in two weeks → drop the straps. Not clean → PT.
- Face pull regressed after 09-14, when the lateral raise was supersetted in
  front of it — pre-fatigued rear/side delts. If the deload doesn't fix it,
  do the face pull first in the pair.
- Presses still end at RPE 10 (bench, both inclines, pulldown). Fine on one set;
  it becomes a stall if it's every week.
- Dead hang time with the knee raises moved off the bar.

## 2026-09-18 — The hang and the knee raise are not a superset

Tim asked whether `c10`/`c8` were one compound movement or two — fair question,
because the ⇄ S2 badge said superset and the order said otherwise.

Two corrections:

1. **Order flipped: knee raise first, hang second.** A superset pairs
   NON-competing movements. These compete hard — both are grip-limited — so a
   dead hang taken near failure would end the knee raises early. The knee raise
   is the exercise being trained; the hang is a finisher and a decompression,
   and it's the one that can safely run the grip to empty. Original order had
   that exactly backwards.
2. **Both lost the `ss: "S2"` badge.** You cannot alternate two exercises that
   use the same bar and the same grip — that badge promised a work pattern the
   pairing can't deliver. They are straight sets done back to back at one
   station, which was always the real point (no second station, ~no setup).

The "shares a station" design still holds; only the label and the sequence
changed. `a7`/`a5` (lateral raise + face pull) remains a genuine superset —
different implements, non-competing muscles.

**Follow-on, same day:** Tim pointed out the arms would be fried by then, and he
was right — the fix above was incomplete. The bar work sat at #8-9, AFTER the
incline curls at RPE 10. Fixing the order within the pair while leaving arm
failure work ahead of it solved nothing. `c10`/`c8` moved up to #5-6, ahead of
the c5/c6 arm superset. Curls and pushdowns are isolation taken to failure and
nothing in the session depends on them, so they belong last among the working
lifts. General rule for this day: **anything grip-dependent goes before anything
that trains the arms to failure.**

Day C is now 10 slots against a ~50 min lunch break. The order is the safety
valve — a short day drops the lateral lunge (optional, last), then the side
plank, and the things that matter are already done. Worth watching in the next
report whether Day C actually completes; if it doesn't, the day needs a cut, not
a reshuffle.

## 2026-09-15 — The RDL stays; fix the cause, not the exercise

Tim pushed back on yesterday's `b1` swap: he likes the RDL, and the pull-through
is a narrower lift. He's right on the substance, and the swap is reverted.

Re-reading his own flags: both were "tiny tweak," neither lingered, nothing
radiating. Meanwhile the bar went **165 → 210 in five sessions (+27% in three
weeks) at RPE 9** — on a hinge, at RPE 9, the back rounds, and that is where a
tweak comes from. That is a load-and-fatigue problem with an obvious fix.
Removing the lift treats it like a structural injury, which the evidence does
not support. The rule this pass encodes: **eliminate a lift for sharp,
radiating, or lingering pain; deload it for a tweak.**

`b1` is the Barbell RDL again at **155, 3×6–8, RPE capped at 7** (was 4×6–8 at
RPE 8) — load reset, a set removed, and an RPE ceiling that is the actual
intervention. A re-entry ladder and red/yellow/green criteria are in
`PROFILE.md`; the escalation is explicit (two more tweaks and the bar comes out
for a full block, not a session).

**Hex-Bar RDL and Hex-Bar Deadlift added to the registry**, and the hex bar is
now `b1`'s first 🎲 option. He asked about it and it's a good instinct — the
handles put the load in line with the body instead of out in front, so the lever
arm on the lumbar spine is far shorter. Unverified whether Blue Ash has one; the
Cable Pull-Through stays as the second 🎲 option either way. Seed ratios added
(bar → hex 0.9, hex RDL → hex deadlift 0.85).

Yesterday's engine-test expectation change is reverted with the slot: b1 is back
at 6–8 reps, so the backup's `165×6` reads as "increase to 175" again.

**Note for future sessions on the coach-adjustment mechanism:** an override is
deliberately single-session (`getOverrides()` retires it as soon as the movement
is trained again). So a multi-week plan like the re-entry ladder CANNOT live in
an adjustment block — the durable part has to be the program edit plus this log.
Adjustments are for "today's number is wrong," nothing longer.

## 2026-09-14 — Coverage audit: the four zeros, and the RDL comes off the bar

First full muscle-group sweep of the program, prompted by Tim asking "any gaps?".
Graded every group on weekly **direct** sets. Most of the program graded well
(quads A, hamstrings A, rotator cuff A, front delts A, lats A−). Four groups
graded **F — literally zero sets**, and three of them were missing from the
movement registry entirely, so they weren't even loggable:

| Gap | Fix | New grade |
| --- | --- | --- |
| Calves / plantarflexion | `b8` Leg Press Calf Raise | F → B |
| Side delts | `a7` DB Lateral Raise | F → A− |
| Anti-extension core | `c10` Hanging Knee Raise | F → B |
| Quad isolation | Leg Extension as a 🎲 option on `b4` | — |

**The design constraint that shaped all three:** his sessions are ~50 min and
the first one ran 1:10. Three new slots could not cost three new stations. Each
one is therefore attached to the exercise before it — the calf raise is done in
the same leg-press seat with the feet slid down, the lateral raise supersets the
face pull in the same corner, the knee raise uses the same bar as the dead hang.
Real cost ≈ 4 min/day.

The side-delt hole was the most structural: the upright row was removed (it is
THE confirmed right-shoulder aggravator) and **nothing ever took over its job**.
A lateral raise is its safe replacement — arm stays below shoulder height, no
internal rotation. It went on Monday on purpose, the day that never gets skipped.

**Friday attendance corrected.** Tim reports he makes 2 of 3 to 3 of 4 Fridays
(~70-75%), not the coin flip the program's comments assumed. That dissolved the
audit's fourth finding — arms and glutes living only on Day C is acceptable at
that rate — so nothing was moved off Friday, and Day C's note now says it is a
real training day. Biceps/triceps at ~2.2 effective sets/week stays light; that
is a known tradeoff against a 50-minute day, not an oversight.

### The RDL: pain twice, so it stops being the b1 movement

Right-side low-back pain flagged two sessions running (09-02, 09-11) after the
bar went 165 → 210 in five sessions — roughly +27% in three weeks, fast even for
a lift that was clearly under-loaded to begin with. Same side as the leg-length
chain, so it is treated as related. The app's own verdict was "don't load it
again"; this is the durable version of that.

`b1` becomes **Cable Pull-Through**, 4×10–12 @ RPE 8, start 110. Same hinge,
same hamstrings and glutes, load applied horizontally instead of stacked on the
spine.

**The bar is deliberately not a 🎲 option in that slot.** `prescriptionFor()`
hands a swapped-in movement the SLOT's rep range, so a 🎲 back to the RDL would
prescribe 10–12 reps on a lift whose load was built for 6 — the exact way to
re-injure it. It returns by a program edit, at 165 with a hard 6-rep cap, after
one clean block. Alternatives are `machine-hip-thrust` and `db-rdl`.

That same inheritance rule moved a test expectation: `test/engine.test.js` reads
the 2026-08-25 backup's RDL history through slot b1, which now asks 10–12 instead
of 6–8, so `165×6` reads as "repeat 165, get to 10" rather than "increase to 175".
The engine rule did not change; the range it was asked about did. Expectation
updated with that note inline.

### Also flagged to Tim from the same report (coach adjustments, not code)

- **Both chest presses are being ground to RPE 10 against an RPE 8 target** and
  both have stalled (bench 175 → 7/8/6/4 reps; DB incline 70 at failure). Nothing
  else in the program is stalled. Backed both off.
- **Leg curl and hip thrust are being sandbagged** — RPE 6 with 4+ left, and 1
  and 2 working sets logged respectively against 3 programmed.
- **Face pull 52.5 decays 20 → 17 → 13 across sets** — too heavy for a 15–20
  range, dropped to 47.5.
- **Suitcase carry regressed to 30 yd at RPE 7** — grip failing, not core.
  Dropped to 50 to finish the distance; the new hangs/knee raises attack the
  cause.
- **Single-Arm DB Row: LEFT side harder in 2 of 3 sessions.** Worth watching —
  his tight side is the right, so the weaker-arm side does not match the
  asymmetry story and may be independent.

## 2026-08-29 — Migraines: flag the workout that caused one, don't get asked

Tim: "I don't want the next workout session to ask me if I had a headache on the
previous one — I want to go to my last workout and say I have a headache from
this workout."

The follow-up prompt sat on the pre-workout check-in screen, which is the wrong
moment twice over: it interrupts the session you're starting, and it asks about
the one you already left. Migraines land ~5 h after a taxing session, so the
knowledge arrives long before the next gym visit.

- **Removed the "Did a migraine follow your last workout?" block** from the
  check-in card. Nothing asks about migraines any more.
- **Added a tap on the session card itself** — "🤕 I got a migraine from this
  one" / tap again to undo. The card shows up as Today's "Last session" recap
  and for every session in History, so you flag the workout that did it,
  whenever you work it out.
- **Silence now counts as a "no."** `store.migraineState()` reads a session
  unflagged more than 24 h after it as migraine-free (`MIGRAINE_WINDOW_H`);
  inside the window it's undecided and stays out of the stats. Without this the
  threshold insight would only ever see "yes" answers, since nobody taps a
  button to say nothing happened. Explicit `causedMigraine: false` from older
  data still wins.
- The Progress threshold insight and the coach report both read through
  `migraineState`, so their yes/no split is unchanged in meaning.

No program changes — `js/program.js` untouched.

---

## 2026-08-29 — Day C rewritten: the missing press, and an optional leg slot

Tim asked whether consistency alone would deliver, or whether the program needed
changing. Volume audit of a guaranteed-Friday week found the real hole: **chest
was 4 sets/week** (Monday's bench, full stop) while hamstrings/glutes ran ~13
and back ~10 — and Day C, the "bonus" day, had **no press at all** and four of
eight slots on lower body, stacked on top of two already leg-heavy days.

He scoped the fix himself: rewrite C only, add the press, make the least
important leg movement optional. **A and B untouched.** Friday remains a
possible skip.

- **New slot `c9` — Neutral-Grip DB Incline Press**, 4×8–12 @ RPE 8, start 45
  (per-hand, from the OTF incline seed). Placed FIRST on the day so it gets
  fresh effort. Takes chest from 4 → 8 sets on a week he trains Friday, and adds
  a second weekly pressing exposure at a different angle. Neutral grip + ~30°
  incline for the right shoulder; 🎲 to barbell incline (he chose it in session
  1 and may prefer it), machine chest press, or flat neutral DB.
- **`c2` DB Lateral Lunge → "(optional if time)" and moved LAST.** His heel lift
  is back in and the right-side symptoms have settled, so frontal-plane adductor
  work is the least urgent thing on the day; Monday's reverse lunge and
  Wednesday's single-leg press already carry single-leg strength. Sitting last
  means a lunch-break Friday drops this, not the press — and he can run it on a
  weekend when he has more time. Follows the existing `b7` convention (name
  suffix), so no UI change was needed.
- Day renamed **"Day C — Bonus: Press, Glutes & Arms"**; note rewritten from
  pure leftovers ("no guilt") to "still skippable, but it holds your second
  press of the week." Day order is now c9, c1, c3, c4, c5+c6 (S1), c7, c8, c2.
- `c4` Single-Leg DB RDL explicitly kept despite the heel-lift improvement — his
  hamstrings are tight independent of the leg-length issue.
- **Slot ids are permanent.** Logged entries carry `exerciseId`, and
  `store.lastPerformanceInSlot()` / overrides read it, so c1–c8 were NOT
  renumbered to match the new order; the new press is c9, out of sequence, with
  a comment in the file saying why.
- v31 → v32 (version.js + sw.js cache). `validateProgram()` clean, 138 tests pass.

Next report to watch: whether Friday actually happens, whether chest starts
moving now that it has two exposures, right-shoulder response to the added
pressing volume, and whether right-side tightness stays down with the lateral
lunge demoted (reinstate it if the trend turns).

## 2026-08-28 — A ramp you can load

`js/plates.js`, and the first thing in the app that knows a bar is *loaded*
rather than dialled. The percentage ramp was arithmetically correct and
practically annoying: 50 / 70 / 85% of 150 is 75 / 105 / 127.5, which means
stripping the bar twice on the way up.

The rule that makes a ramp loadable is that every step above the first is a
**prefix of the working set's plate stack**. Load the big plates first and from
there you only add — the 45s go on and stay on, then the 5s, then the 2.5s.
Where the jump from the empty bar to that first prefix is too big to be a
warm-up, one bridge step gets built from smaller plates, and those come back
off. That swap is real, so it is shown rather than hidden, and it happens once,
early, with the lightest plates in the ramp:

```
 45   empty bar          × 5
 95   + 25               × 5
135   ⇄ 25 off, 45 on    × 3
145   + 5                × 2
150   + 2.5              work
```

`rampLadder()` guarantees the ramp rises, starts at the bar, stops below the
working set, is at most four sets, and strips the bar at most once — all of
that is pinned by tests across loads from 95 to 315. A machine or a cable stack
keeps the percentage ramp, because a pin genuinely is dialled and there are no
plates to talk about.

The chip carries the loads (`🔥 45 · 95 · 135 · 145`) since that's what you
glance at between sets; the drawer carries the plate order and ends with the
working set's full stack, which retired the separate 🏋️ Plates chip wherever a
ramp exists. The old inline plate helper moved into the module, so the Program
view and the session card now do their plate math the same way.

Two smaller things from the same pass: the chip is labelled **Cues** rather than
Notes, since that's what's in it; and tapping a set's role badge now says what
it did — "Ramp-up — ignored by the next suggestion". The role decides whether a
set feeds the engine at all, which is too consequential to convey by relabelling
a button silently.

---

## 2026-08-28 — The session card, rebuilt around the three moments

The card had absorbed eight features across four chunks and showed all of them
at once, in one flat stack of ten equally-weighted zones. Nothing on it was
wrong; the problem was that everything had the same weight, so the number you
came for competed with the paragraph explaining it. Rebuilt around what the card
is actually for at any given second:

- **Decide** (~8× a session) — the prescription, now one block at the top.
- **Log** (~30× a session) — the grid, moved directly under it, ~120px higher.
- **Consult** (a few × a month) — why, cues, plates, ramp, history, the engine's
  reasoning, swap, video. All of it folded behind one chip strip and a ⋯ menu.

**The bug this exposed, and the real fix.** The card led with a single target
rep count — `150 lb × 8` — while the prescription was a *range* of 8–12. That
reads as "stop at 8", and there was nothing anywhere in the app saying that 12
on every set is what releases the next plate. Double progression only makes
sense if both ends are on screen. So the prescription block now shows **load ×
range**, a three-cell strip for **sets / RPE ("2 in the tank") / rest**, and one
generated line stating the terms:

> Clear 8 today. Every set at 12 takes you to 160 lb.

That sentence is `progressionTerms()` in the engine, not copy in the view, so it
stays true for a hold ("Every set to 12 — that's what takes you to 160"), a
coarse dumbbell rack ("14 is what earns the 5 lb jump"), a deload, and a lift
held back by pain, where nothing is dangled at all. `jumpPreview()` is the new
pure function underneath it — what topping the range would earn.

Also new on the engine's return value: `headline`, a verdict short enough to sit
under the load without wrapping ("Load goes up"), with the full sentence and the
basis line one tap behind a `?`; and `range`, so the card can never again show a
target without the range it was read against.

**The session is a focus stack.** Six open cards is a session-level problem no
amount of card-level tidying fixes, so everything but the lift you're on
collapses to a line — name, what it asks for (or, once done, what you actually
did), and a dot per set. A progress bar replaces counting cards, **Next lift ›**
advances, and the active lift is remembered in the draft, so closing the app
mid-session brings you back to where you were. A ⇄ superset opens as a pair in
one tinted container: alternating between the two is the entire point of the
pairing, so hiding one of them would break it.

Not taken, deliberately: tap-to-log a pre-filled load. It's the fastest thing on
the table, but the data model rests on the athlete typing the number, and a tap
meaning "yes, exactly that" is different evidence. Worth deciding on purpose
rather than drifting into.

---

## 2026-08-28 — The coaching model (chunk 4), and a decision about 5/3/1

Issues #11 and #12 of the rewrite (#13). **#10 — opt-in 5/3/1 wave mode — was
deliberately not built.** The reasoning, so nobody re-opens it by accident:

- The ramp-to-a-top-set shape in his log was **not intentional** — it was him
  dialling in weights on lifts he'd just started. Building a whole percentage
  template on top of a pattern the athlete didn't mean to create is
  data-fitting, not coaching.
- On the merits, 5/3/1 is a well-earned template for an intermediate who has
  **stalled** on linear progression and needs sub-maximal work, slow training-max
  growth and scheduled deloads. Tim is currently beating his numbers session to
  session. Its Training Max march (+5 upper / +10 lower per four weeks) is
  *slower* than what he's banking, so adopting it now would cost him progress to
  buy structure he doesn't yet need.
- Fit is poor besides: it assumes four days around squat/bench/deadlift/OHP; he
  trains three with Friday skippable, hinges with an RDL (a bad AMRAP lift), and
  a meniscus that has no business near a 1+ single on a box squat.
- The mechanisms that make 5/3/1 work are already in the engine and stay there:
  a training-max ceiling, percentage increments, RPE as the autoregulation
  signal, stall detection, and a scheduled deload.

**Ramping itself is worth doing on purpose**, independent of any template —
warming up into a heavy compound rehearses the groove under rising load and gets
a 44-year-old knee and shoulder through their first reps submaximal. So the app
now *prescribes* the ramp (`warmupRamp`) on heavy barbell and machine compounds
— bar, ~50%, ~70%, ~85% — collapsed on the card, marked as ramp sets, and
ignored by the engine. Isolation work gets none: a 12.5 lb cuff cable **is** the
warm-up.

**Revisit #10** when the engine reports a genuine stall (2+ consecutive) on the
main barbell lifts and a deload hasn't cleared it. That's the trigger; until
then it stays closed-in-spirit and open on the tracker.

What did ship:

- **Coach report v2 (#11).** It now leads with **what the app will prescribe
  next session** for every movement, with the engine's rationale and which sets
  it counted — the thing a review has to correct *before* he trains. Below that:
  the last three sessions set by set with roles (`[ramp]`, `[fail]`), logged
  RPE, and the **per-exercise notes**, which is where all his real effort signal
  lives ("could probably have done 2-3 more"). The v1 report kept only the best
  set per movement, so a failed 30 followed by two back-off sets at 25 read as
  "top set 30". Est. 1RM is labelled an Epley estimate everywhere it appears.
- **The weekly loop closes (#11).** The report ends by asking for a fenced block
  of adjustment lines (`Barbell Bench Press: 155 x 8 — take the jump`); Settings
  → **Coach adjustments** parses them into per-movement overrides. An override
  steers exactly one session and then retires itself once that lift has been
  trained again — a week-old correction never outlives its evidence. Every
  override is recorded alongside what the engine had proposed, and the report
  tallies the direction: three corrections up and none down means the increment
  band is too small, and says so.
- **Cross-implement seeding (#12).** A movement with no history is seeded from a
  cousin that has some — his own numbers say a 60/hand single-arm row and a 125
  barbell row are the same job. Ratios live in one table of reciprocal links in
  `js/movements.js`, rounded **down** to a real increment (a first set too light
  costs one set; too heavy costs a week), shown in a distinct style with "worked
  back from…", and structurally barred from history, bests, charts and training
  maxes. Machines are almost absent from the table on purpose: a lever arm can
  make the number on the stack mean anything.

---

## 2026-08-27 — The progression engine (chunk 3)

Issues #7, #8 and #9 of the rewrite (#13). `suggestion()`'s fifteen lines are
gone; `js/engine.js` is a pure function — `nextPrescription({ movement,
prescription, history, symptoms, flags, scheduledDeload })` — with no DOM, no
storage and no clock, unit-tested against the backup fixture with an expected
answer written down for **all 20 movements**.

- **Increments are a percentage of the working load** (#7), rounded to the
  smallest step that lift can actually take: 5–10% on a lower-body barbell or
  machine, 2.5–5% on everything upper-body, dumbbell and cable; 5 lb on a bar
  or a dumbbell, 2.5 on the cable stack. Nothing may add more than 10% in one
  session.
  - **When the smallest step in the gym is bigger than the target percentage,
    reps come first.** That single rule kills the +40% jump on the 12.5 lb cuff
    cable and the +17–20% jumps on the dumbbell lunges, without special-casing
    any of them. The rep range stretches (12–15 becomes 17), and the load step
    waits until it's spent — at which point the reps reset to the bottom of the
    range to absorb it. That reset is the *only* licensed exception to the 10%
    cap, because 30×12 → 35×8 is the same work rearranged, not an overload.
  - **RPE gates the step** (from #5). Four-plus left at the top of the range
    jumps two increments (capped); at failure it holds. No RPE degrades to the
    reps-only reading, never to anything worse.
  - **Pain and symptoms finally do something.** `entry.pain` was stored and
    never read: one flag holds the load, two in a row suggests a 🎲 swap. A
    check-in score over threshold on a joint the lift leans on (knee ≥ 4,
    shoulder ≥ 4, tightness ≥ 5) holds it for the day, as does an empty tank
    (energy or sleep ≤ 3). Keep the pattern, skip the PR.
  - **Training max ceiling** (5/3/1's idea, as a guard rail): never ask for a
    load past what his best set demonstrates for the prescribed reps, plus one
    increment. Stops a lift he ramps to a single top set running away.
- **There is now an exit from "repeat"** (#8). A stall is *reps and load*, not
  e1RM: consecutive sessions with no gain, at RIR ≤ 1, not counting a session
  that topped its range (that's a completed range waiting for load) or one he
  left reps in. One stall prompts; two deload to ~90% and rebuild. The report
  and the engine now share that one definition — the old `STALLED` tag read
  e1RM, which drifts on high-rep work and doesn't exist for a carry or a plank.
  - **Scheduled deloads**: every 4 consecutive *trained* weeks (configurable in
    Settings, 0 = off, with a rolling trigger if knee/tightness/shoulder average
    ≥ 5 across a week). Counted in weeks he actually trained, so a skipped week
    is its own rest — right for a man whose Friday is explicitly optional. The
    deload week drops ~10% and takes a set off each card, and is **recorded on
    the entry**, so the chart and the report call it a planned reset instead of
    a regression.
- **Everything that isn't loaded reps got a comparator** (#9). Side Plank
  (45s + 45s at the ceiling) finally produces "take it to 55s, or add a
  dumbbell". Carries progress distance to target, then load, and never report an
  estimated 1RM. Assist stacks invert — progress is a *smaller* number on the
  pin, and the engine reads a drop in assistance as progress, not a regression.
- **Program change:** added **c8 Dead Hang** (2 × 20–45s) to Friday. He was
  already doing them off-program ("Dead hang for 25 seconds. I need more
  callouses.", 2026-08-24) with nowhere to log them; grip is what his carries
  and rows run out of first, and the shoulder likes the hang.

102 unit tests, plus a browser pass: a symptom flare holding the squat, a
four-week deload week banner, the trimmed set, and the deload flag reading back
off the saved session.

For the next report: the engine is only as good as the RPE. Tap the chip on the
top set — that's what separates "too light" from "that was your limit".

## 2026-08-27 — Capturing the two signals we were throwing away (chunk 2)

Issues #5 and #6 of the suggestion-engine rewrite (#13). No program content
changed; the app now collects two things it was prescribing but never recording.

- **RPE / reps in reserve** (#5). New `js/effort.js`. The last working set of
  each exercise gets a one-tap chip row — `0 · 1 · 2 · 3 · 4+ left` — asked as
  "reps left in the tank" and stored as `rpe` on the set (Zourdos RIR scale:
  10 = failure, 9 = one left, 8 = two). It's optional and it never blocks
  saving; with no RPE the engine falls back to exactly its old reps-only
  behaviour. The chips appear only once a set has something in it, so an RPE
  can't be parked on a blank row and dropped at save.
  - The three misses from the issue's evidence table are now right:
    **a4 Reverse Lunge 30×8** with "could maybe handle 5 more on each side"
    goes from *repeat 30* to **35, and 40 if that's still easy**;
    **b2 Lat Pulldown 160×8** at failure stops being told to *add reps at 160*
    and is told to hold it; **a1 165×8** at RPE 8 adds load as before, but at
    RPE 10 holds instead.
  - Effort now rides along in the coach report ("last working set RPE 8
    (2 left)"), in the session log (`165×8 @8`), and in the suggestion's basis
    line, so a stall and a set with three reps in the tank stop looking alike.
- **Which side gave out first** (#6, cut down). Tim pushed back on full per-side
  logging and he's right: he loads both sides the same and matches reps to the
  weaker one, so per-side weights and reps would read identical every session —
  a metric that can only ever say "level". I built it, then took it out
  (`js/sides.js`, split rows, the asymmetry index, and a roll-up that quietly
  redefined `set.weight` as the weaker side's number — a permanent tax on the
  data model for a toggle he'd never switch on).
  - What replaced it: **one optional tap per unilateral exercise, L or R, for
    the side that gave out first** — the observation he actually makes ("right
    side could have done more, left had a harder time"). It rides next to the
    RPE chips, shows on the exercise card ("left side was the harder one last
    time"), tags the session log, and gets a **Harder side** section in the
    report counting how often each side is flagged out of how many sessions.
  - It is deliberately qualitative and touches no numbers: no suggestion
    changes because of it. If a side gets flagged session after session, that's
    my cue to look at it in a review — which is the right place for that call,
    not the load engine.
  - Issue #6 stays open with this reasoning. If a rehab block ever calls for
    genuinely different loads per side, the full version is in the PR history.
- No data migration needed: both fields are optional and additive, so the store
  stays at version 5. 78 unit tests, plus a browser pass over the whole flow —
  log sets, rate one, flag a side, save, read it back in history and the report.

For the next report: I'm looking for RPE on the top sets. Without it, #7's real
engine is still guessing on every "should he add weight or add reps" call.

## 2026-08-26 — Swap lists must match the muscle group

Tim's rule, from finding an incline barbell press offered in the shoulder-press
slot: **every alternative in a slot works the same muscle group as the slot.**
Audited all 20 slots against it — 16 already passed.

- **b3 Seated DB Shoulder Press**: dropped Neutral-Grip DB Incline Press (a
  chest press). Now swaps to Machine Shoulder Press or Barbell Overhead Press.
- **a2 Barbell Bench Press**: gained the DB incline press, where it belongs.
- **c6 Triceps Rope Pushdown**: dropped Dips (assisted) — a compound chest and
  triceps press, not an elbow-extension isolation, and it loads his right
  shoulder in a stretched position. Now swaps to DB Skull-crusher or Overhead
  Rope.
- Not changed, because they only violated my pattern LABELS and not his rule:
  b4's split squats standing in for a single-leg press (all unilateral
  knee-dominant), b7/c7 trading a carry for a side plank (both anti-lateral-
  flexion core), c2's adductor machine under the lateral lunge (both adductors
  / frontal plane).
- Enforced rather than re-audited by hand: `swapGroup()` in movements.js maps
  the fine-grained `pattern` onto the coarser "does this train the same thing"
  question, `validateProgram()` fails on any mismatch, and a test asserts it.
  Adding a swap that doesn't fit the slot now breaks the build.

b3 and c6 are down to two alternatives each, which is thin for a program whose
whole pitch is variety. Candidates to add if he wants them: b3 — Landmine Press
(shoulder-friendly) or Half-Kneeling Single-Arm DB Press (doubles as core /
leg-length work); c6 — Overhead DB Extension or Single-Arm Cable Pushdown.
Dips could move to a2 as a chest alternative on the same reasoning. Not added —
these are program-content calls and he hasn't asked for them.

## 2026-08-25 — Data model rebuilt for the progression engine (chunk 1)

Issues #2, #3, #4 of the suggestion-engine rewrite (#13). No program content
changed — this is the foundation the new engine gets built on.

- **History keys on the movement, not the slot** (#2). New `js/movements.js`
  registry: every exercise is a stable slug carrying `implement`, `loadMode`
  (total / per-hand / per-side), `measure` and `pattern`. `js/program.js` slots
  and their `alternatives` now reference slugs; entries persist `movementId`.
  This kills the cross-implement quirk logged on 2026-08-19: his Barbell Incline
  Press logged in the b3 slot no longer prescribes 135 for a per-dumbbell
  Seated DB Shoulder Press, and the same holds for a3 (Barbell Row) and c6
  (DB Skull-crusher). The b3 slot now correctly shows "first time on this one",
  with a context line naming what he actually did in that slot last week.
  Resolved 2026-08-26: he confirmed a barbell incline CHEST press does not
  belong in a shoulder-press slot, so it stays a registry movement (for history)
  and out of b3's swap list. The reason it was ever offered: on 2026-08-19 the
  b3 slot itself was "Neutral-Grip DB Incline Press", which listed Barbell
  Incline Press as an alternative, and his phone was on that cached build.
  The DB incline press was dropped from b3 for the same reason on 2026-08-26 —
  see the entry above.
- **Set roles: ramp / work / back-off** (#3). Inferred as he logs (sets below
  the session's heaviest that precede it are ramps; those that follow are
  back-offs), overridable with one tap on the set row, and never overwritten
  once he sets one by hand. Progression, charts and e1RM read working sets only,
  so his ramps (every barbell lift is one) stop counting as work.
- **Failed top sets** are detected on two independent signals, so the rule holds
  up past the one case in the issue. (1) The reps: the top set missed the BOTTOM
  of its prescribed range and he came down afterwards — this catches a failure
  anywhere in the sequence, including after a ramp, which is the shape most of
  his barbell lifts are logged in. (2) The shape: he opened with his single
  heaviest set and spent the rest of the exercise underneath it — unless he
  topped the range on it, which makes dropping the weight afterwards read as a
  deliberate back-off instead. c5's 30 / 25 / 25 resolves to a working weight of
  25 either way; a ramp-then-miss (95, 135×3, 115, 115) now resolves to 115
  instead of "repeat 135". A planned top-set-then-back-off is left alone.
  Sessions now record the prescription they were held to, so a later program
  change can't retroactively reinterpret an old session's roles.
- **Typed measures + validation** (#4). Movements declare reps / time /
  distance, prescriptions are structural (`{measure, min, max, perSide}`) rather
  than scraped out of "8–10/side", and the set row labels its columns (`lb`,
  `lb/hand`, `lb/side` × `reps`, `sec`, `yd`). Suitcase Carry and Side Plank no
  longer report an estimated 1RM — e1RM is gated to loaded rep work at or below
  15 reps. Entry-time checks warn (never block, always one tap to override) on
  30+ reps, 600+ lb, or a >3× jump on that movement's own history.
- **The 140 × 120 hip thrust** is migrated as flagged, not silently kept. It's
  excluded from charts, bests and the report until resolved; History shows a
  "1 logged set to check" card with Fix / It's right. Worth doing on his phone.
- **Migrations** are versioned (data v1 → v5), sequential and idempotent; the
  in-flight draft upgrades too, so an app update mid-workout is safe.
  Attribution order for old entries: explicit `variant` → the `name` the entry
  recorded → the frozen `(slot → movement)` map in store.js. The recorded name
  beats the map on purpose: b3 has been a Neutral-Grip DB Incline Press AND a
  Seated DB Shoulder Press, so the slot map is a guess where the stored name is
  a fact. Never edit an existing line in that map, only append.
- **Tests**: `npm test` (node's built-in runner, no deps) — 52 cases over the
  registry, role inference, measures and the migrations, run against a v1 backup
  fixture rebuilt from the evidence tables in #2/#3/#4. His real 2026-08-25
  export becomes the fixture for the engine itself (#7). CI runs them on push.

Note for cloud sync: the stored blob is now v4. An older installed copy of the
app pulling it would misread sets (the `reps` key is now `amount`); the service
worker force-reloads stale clients, so in practice update the app on any device
before logging on it.

Still not readable from the numbers alone: a set ground out at the same weight
(135×8, 135×3, 135×2). Those classify correctly as three working sets and the
suggestion refuses to add load, but nothing marks how close to failure it was —
that needs RPE (#5), which is the point of chunk 2.

NEXT (chunk 2, #5/#6): capture RPE per set and per-side logging. The suggestion
heuristic itself is still the old flat +5/+10 — deliberately untouched here, and
replaced in #7.

## 2026-08-20 — Cloud sync live (Supabase)

Shipped optional Supabase cloud sync and Tim confirmed sign-in + sync works.
- Architecture: single `app_state` row per user (whole app-state JSON),
  last-write-wins by timestamp; email-OTP (6-digit) auth; vendored UMD SDK
  (js/vendor/supabase.umd.js, no CDN dep); all sign-in-gated so local-only
  behavior is unchanged. Config/keys in js/config.js (publishable key, safe).
- Supabase project ref: nkzwschaooasinmxknip (Tim's account). Table + RLS
  ("own state", auth.uid() = user_id) created and verified.
- Hardening TODO (optional): disable public signups in Supabase Auth now that
  his account exists, and set sync.js sendCode shouldCreateUser:false.
- Unlocks a future automated coaching loop (a scheduled session could read his
  data directly) — not built yet; coach report is still the current mechanism.

## 2026-08-19 — Session 1 review (Day B)

First real workout, went well. Actual weights (he beat my conservative seeds
on most — recalibrate upward via the app's history, no manual reseed needed):
- Barbell RDL 165×? (seed was 135), Lat Pulldown 160 (seed 120), Single-Leg
  Leg Press 130 (seed 100), Seated Leg Curl 150 (matched), Cable ER 12.5
  (seed 10), Suitcase Carry 60 (seed 50).
- Swapped the b3 slot (Seated DB Shoulder Press) → **Barbell Incline Press @135**
  via 🎲. He may prefer incline; offered to make it the default. NOTE: logging a
  barbell-incline weight under the b3 (DB shoulder press) slot means the slot's
  next "last time"/suggestion will read 135 — cross-implement history quirk.
- Symptoms all clean: knee 0, tightness 2, shoulder 1, neck 0, energy/sleep 7.
  No migraine (first session). Body tolerated it well.
- Duration ~1:10 (target ~50); he attributes it to learning the app/movements
  and was happy with it. Expect it to compress as logging/movements get automatic.
- Reminder: e1RM figures are rough Epley estimates, inflated at high reps and
  meaningless for the carry — treat as trend lines only.
- Fixed coachReport()'s "Coach, please" text: it was emitting the stale
  "shoulder no overhead" rule. Now points to PROFILE.md as the living source.

NEXT DIRECTION (his ask): move to a proper DB-backed app (Supabase leaning),
developed IN TANDEM so the GitHub Pages localStorage version keeps working for
his next workout. Plan: one codebase, storage-adapter seam, cloud sync additive
behind sign-in; default stays local/offline. Awaiting him to create a Supabase
project (URL + anon key) — the one thing only he can do.

## 2026-08-18 — Shoulder: overhead press cleared; upright row is the culprit

Tim clarified the shoulder aggravator is the **upright row** (standing, elbows
flared, pulling to the chin), NOT overhead pressing. Overhead press is fine.
- Removed the blanket "no overhead press" constraint everywhere (kept: no
  upright row, no behind-the-neck).
- Day B `b3` changed from Neutral-Grip DB Incline Press → **Seated DB Shoulder
  Press** (start 35; incline is now the 🎲 swap). Gives vertical-press balance
  (Day A horizontal bench / Day B vertical press). Emphasized cuff warm-up +
  autoregulation — his OHP strength drops fast when the shoulder's tired.
- Also seeded per-exercise `start` weights from his OTF dumbbell numbers and
  added a barbell plate-loading helper (see git log).

## 2026-08-17 — Vision reframe + machine-forward hybrid

Tim asked Claude to own the vision ("you're the boss") and stop making him
choose; wants a hybrid that changes up, "nothing '-first'." Also reported his
first solo session — a big machine circuit he loved — and confirmed a heel lift
is incoming.

- **Principles rewritten** around a rotating-hybrid vision (strong/balanced/
  durable; variety on purpose; barbells/DBs/machines all tools, none primary).
  Removed "-first" language everywhere (program, README, PR).
- **Machines promoted to a featured tool** (he loves the sit-down convenience &
  fast weight changes; also safe-to-failure solo and joint-friendly). Flipped
  Day B's unilateral leg slot to **Single-Leg Leg Press** as the default
  (was Bulgarian split squat, now the swap). Kept barbell box squat / bench /
  RDL / hip thrust so he still builds bar skill he wants.
- **Supersets made explicitly optional** with an in-app hint — he found holding
  two machines impractical (others poach the empty one). Guidance: pair a
  machine with DBs/bench, or just do straight sets.
- **Heel lift confirmed incoming** → leg-length work is now "build balance on top
  of the fix," not damage control.
- Logged his baseline machine numbers in PROFILE.md for starting-load reference.

Next block: once he's logged ~2–4 real weeks in the app, lean further into what
he actually enjoys/adheres to; watch shoulder-press/overhead tolerance (he did
machine shoulder press this session — monitor).

## 2026-08-17 — Block 1 finalized (post-intake)

Third pass, after a full intake conversation. Net changes:

- **Barbells promoted to primary.** Tim clarified he wants the full toolbox and
  is only *less experienced* with the bar, not uninterested. Big lifts are now
  barbell-first with a `learn: true` "technique focus" flag, `techNote` form
  guidance, and a "groove it light for 1–2 weeks" instruction. DB/machine
  versions remain as 🎲 swaps.
  - Day A: Barbell Box Squat, Barbell Bench Press.
  - Day B: Barbell RDL, Pull-up/Pulldown, Barbell/DB Incline.
  - Day C: Barbell Hip Thrust.
- **Stopped pandering to migraines.** Removed the RPE cap / sub-failure framing
  and the migraine/fatigue "back off" alerts. Intensity is now normal-hard:
  top sets RPE 8–9, accessories to failure. Kept the migraine follow-up prompt
  as *data only*. Injury alerts remain for knee/shoulder/tightness only.
- **Structure:** Mon & Wed are complete anchors; Friday is an explicit skippable
  bonus day (leg-length, single-leg, arms, mobility). ~50 min via supersets.
- **Leg length** remains the organizing theme (unilateral, loaded stretching,
  carries, standalone mobility routine, tightness tracker).
- **Built the coaching bridge:** `store.coachReport()` + Settings → "Coach
  report" generates a paste-ready Markdown summary (progress per lift with stall
  detection, symptoms, migraine count, pain flags, bodyweight, notes). Added
  `coach/PROFILE.md` as persistent memory.

Open follow-ups for next block:
- Confirm whether a heel lift / orthotic got evaluated (biggest ROI for the
  leg-length issue).
- Once ~4 weeks of data exist, check the migraine-vs-load insight and the
  right-side-tightness trend; adjust volume/exercise selection accordingly.
- Watch the barbell lifts for form-limited stalls vs true strength stalls.

## 2026-08-17 — Blocks 0/0.5 (initial build + first revision)

- Initial build: injury-aware DB/machine full-body PWA (tracking, progression,
  symptom check-ins, PWA offline, GitHub Pages deploy).
- First revision from partial intake: added Watch metrics, restructured toward
  Friday-optional, added leg-length focus. Superseded by the Block 1 pass above.
