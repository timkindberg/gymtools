# Athlete profile — Tim

> This file is Claude's persistent memory of Tim between sessions. Any Claude
> session working on this repo should read it first, then `js/program.js` and
> `coach/COACHING_LOG.md`, before changing the program. Update it when facts change.

## Basics
- 44yo, 6'3", 235 lb (as of 2026-08).
- On Lexapro (SSRI). No blood-pressure or heart issues. Cleared to train.
- Coming from Orange Theory; switching to a regular gym.
- Trains at **Blue Ash Rec Center**, Ohio. Lunchtime, **~50 min**, 3×/week
  (Mon / Wed / Fri). **Friday attendance, re-corrected 2026-11-09 by Tim: "I
  tend to miss it about 50% of the time."** (The 2026-09-14 note said ~70-75%;
  his own word now is a coin flip.) Friday is a **skippable** day and stays
  that way in every block. Mon & Wed must each be complete, and nothing the
  week can't do without belongs only on Friday. He does sometimes make a missed
  Friday up on a weekend, when he has more time than a lunch break.

## Experience & preferences
- Solid technique with **dumbbells and machines**. Interested in **all of it**,
  including barbells ("all of it") — just newer to the bar and form. Barbells
  are a tool he wants to build skill in, NOT the required centerpiece.
- **LOVES machines** (discovered on his first solo session, 2026-08). Reasons he
  named: sit down, pick a weight fast, adjust in a second, do the work. Fits his
  low-friction / no-thinking style and is safe to push hard solo. → machines are
  a **featured tool**, not a fallback.
- **Coaching style he wants:** Claude is "the boss." Have a vision, don't make
  him choose between options. He likes a **hybrid that changes things up** —
  "nothing '-first'." Variety keeps him (and his body) engaged.
- **Superset constraint:** in a busy rec center, tying up two machines at once
  fails — people poach the empty one. → don't program machine-to-machine
  supersets; make supersets optional and pair a machine with DBs/bench/bodyweight
  kept at the station, or just straight sets.
- Trains hard — dislikes being coddled.
- Liked about OTF: music, no thinking required, constant variety ("surprised my
  body"). → app should be low-decision and offer exercise variety (🎲 swap).
- Tracks calories in **LoseIt** → the app stays training + recovery only
  (no nutrition features).
- Has an Apple Watch (manual entry of HR/duration/calories — iOS can't sync to
  a web app), an OTbeat band (likely dies after OTF cancellation; ignore), and
  a home scale (manual bodyweight).

## Baseline — first self-run machine session (2026-08, pre-app)
Did a big machine circuit (enjoyed it a lot). Approx numbers, useful as starting
reference (machine stacks are NOT comparable across machines or to free weights —
progress each machine against itself):
- Leg press ~200 lb × 12 (3–4 sets); leg extension & leg curl ~150 × 12 (2 sets each)
- Lat pulldown 2×12; a rope/"rope-climb" pulldown variation too
- Shoulder press 2–3×12 **(overhead — the one to monitor for the right shoulder)**
- Chest fly 2, chest press 2, rear-delt fly 2, low row 2–3, high row 2
- Back extensions, crunches
- Finisher: stair climber ~16 floors
Takeaways: high work capacity, comfortable at 12-rep machine volume, minimal joint
complaints reported. Program can start near these loads and push.

## Strength reference — OTF dumbbell picks (self-reported, sub-failure)
Tim does NOT train to failure, so these are comfortable working weights (per
dumbbell unless noted). Used to seed the program's `start` weights.
- Chest press: 55–60 (60s ~3×12 fresh, no failure); 70s → failure at 6–10
- Bent/standing DB row: 55–60 (60s 3×8, 50s 3×12)
- Shoulder press: 40 fresh (3×8–12, may fail late); drops fast to 30–35, even 20–25 when shoulders tapped
- Single-DB deadlift: ~90 (one 90 DB, 3×8–12, challenging)
- Split-squat / lunge: 25–30 each (3×8–12)
- Single-leg step-up: 35–40 each (grip-limited before legs)
- High row: 25–30 (2–3×8–12)
- Chest fly: 30 (3×10–12)
- Rear fly: 12–15 (2–3×8–12)
- Goblet/DB squat: 35–40 each (2–3×8–12)

Seeded `start` weights in js/program.js (per-DB for DB lifts; stack for machines;
barbells deliberately conservative for technique): box squat 95, bench 135,
chest-supported row 50, reverse lunge 30, face pull 40, barbell RDL 135,
pulldown 120, DB incline 45, single-leg leg press 100, seated leg curl 150,
external rotation 10, suitcase carry 50, hip thrust 135, lateral lunge 25,
single-arm row 55, single-leg RDL 35, incline curl 30, triceps pushdown 40.
These are STARTING anchors — expect to adjust session 1, then double-progression
takes over. No biceps/triceps DB data given; those were estimated.

## Muscle-group coverage audit (2026-09-14)
Full sweep of every muscle group against weekly direct sets. Four zeros found;
three now have a slot, each attached to a station he is already standing at so
the cost is ~4 min/day rather than ~12:
- **Calves** (was zero, program AND registry) → `b8` Leg Press Calf Raise, done
  in the same seat as the single-leg press. Knee stays extended, so it never
  enters the meniscus range.
- **Side delts** (was zero) → `a7` DB Lateral Raise on Monday, the never-skipped
  day. This is the job the banned upright row used to do, without the
  impingement mechanics. Originally supersetted with the face pull; since
  2026-10-05 it supersets with the **Pallof** instead, and the face pull pairs
  with the cable fly (see the log — two deltoid moves were pre-fatiguing each
  other). Superset rule: opposite muscles or unrelated regions, never two moves
  that work the same muscle the same way.
- **Anti-extension core** (was zero — he had rotation and side-bending only)
  → `c10` Hanging Knee Raise, on the same bar as the dead hang.
- **Quad isolation** → Leg Extension (top half) added as a 🎲 option on `b4`.
Deliberately still absent: direct hip abduction (heel lift is working; first
thing to reinstate if right-side tightness trends up) and shrugs/upper traps
(carries and hangs cover the girdle for the minutes available).

**Correction, 2026-10-05 — chest isolation.** The audit left flies out on the
reasoning that no slot could honestly hold one. That was right about the 🎲 menu
and wrong about the need: the answer was a SLOT, not an alternative. Tim asked
directly ("am I getting enough chest... I want to look stacked") and the honest
answer was no — bench + incline press is 8 sets on a full week, ~7 effective at
his Friday rate, under the ~10/week floor for good hypertrophy, with zero work
in the stretched position and zero adduction. → `a10` Low-to-High Cable Fly,
3×12–15 @ RPE 10 on Day A. Low-to-high points the line of pull at the
clavicular (upper) chest and the adduction trains the inner fibres — both are
what he specifically asked for. Takes chest to ~10 effective sets/week.
Still open: a THIRD chest exposure on Day B would add frequency and make chest
volume independent of Friday. Held back because Day B is already 8 slots on a
50-minute break — revisit once the new pacing data says what the day costs.

## Block structure — anchors vs rotation (Tim, 2026-11-09)
Block 1 started 2026-08-17. When blocks change:
- **Anchored across ALL blocks — don't swap the lift:** squat, bench press,
  deadlift. In today's program that's `a1` Barbell Box Squat (Mon), `a2`
  Barbell Bench Press (Mon) and `b1` Barbell Deadlift (Wed, conventional, from
  the floor; see the 2026-11-09 log entry, it was mislabelled as the RDL). Tim: "such core
  important movements." What may change between blocks is how they're dosed
  (rep range, sets, tempo, top set + back-offs), never which lift it is.
  The box → free squat question is a progression of the same lift, to raise
  with him, not decide alone.
- **Rotates block to block:** everything else — accessories, the second press,
  unilateral work, arms, core — for the variety he wants.
- **Friday stays skippable** (see Basics, ~50%).

## Goals
1. Muscle & strength
2. Fat loss (driven by diet/steps, since in-session cardio is minimal)
3. Stay durable / reduce flare-ups

### Dated targets (set with Tim 2026-11-10, twelve weeks in)
Defined in `GOALS` in `js/program.js`; the Progress → Overview "Goals" card and
the coach report's "## Goals" section track them. Lift targets are ESTIMATED
1RM (Epley), so a working set counts and nothing needs a max test. He asked
what was realistic once the dial-in gains were behind him; these are that
answer, sized for one exposure per lift per week, age 44, and a calorie deficit.
- **Process:** Monday and Wednesday, every week. Friday stays a bonus.
- **315 deadlift** by end of Feb 2027 (270×5 or 250×8). Then **405** by ~Apr 2028.
- **225 bench** by Jun 2027 (195×5 or 180×8). Bench is his truest signal: it
  was dialed in first and barely moved in the first 12 weeks.
- **315 box squat** by Aug 2027, pain-free. Hold this one loosest (knee depth
  cap, the 10-12 low-back flag, new low-bar position).
  Since 2026-11-27 (an injury squatting on Day A) the squat and both deadlifts
  have to top their range on two sessions running before the load goes up, one
  step at a time (`confirm: 2`, see COACHING_LOG).
- **5 wide-grip pull-ups** by Jun 2027; **10 neutral-grip** by Nov 2027. He
  already does 2–4 unassisted depending on grip (neutral easiest, wide hardest,
  wide is the one he's working on). Fat loss helps here: ~1 rep per 10 lb.
- Rough expectations he was given (est. 1RM): 12 months bench 235–250, squat
  340–365, deadlift 385–405; 24 months 255–275 / 375–405 / 425–455.

## Injuries & constraints (the program is built around these)
- **Leg-length discrepancy — THE top priority.** Causes progressive tightening
  of the right hip, leg, and back. He's "constantly trying to loosen it."
  Feels good after time off. → unilateral emphasis, loaded stretching for the
  right side, anti-lateral-flexion carries, daily "Loosen up" mobility routine,
  right-side-tightness tracker. **Heel lift: in use, and working
  (confirmed 2026-08-29 — "my leg length problems have not been so bad since I
  started wearing my heel lift again").** That handles the structural base, so
  training now builds balance ON TOP of it (unilateral work, carries, mobility)
  rather than damage-control. Frontal-plane/adductor work has been de-prioritized
  accordingly. The Day C lateral lunge went optional, then was removed
  2026-11-04 (he never did it on Fridays — don't put it back on Day C). If the
  tightness trend turns back up in the coach report, frontal-plane work is the
  first thing to reinstate, somewhere other than Friday.
- **Right knee (meniscus).** Only really hurts at **deep loaded flexion**;
  otherwise robust, rarely flares (occasionally with running). Stable lately.
  → cap squat/press depth (box squats, limited-ROM leg press), build quad +
  posterior chain, no pivoting/twisting under load. Mid-range loads are fine to
  push hard.
- **Right shoulder (wear).** The confirmed aggravator is the **UPRIGHT ROW**
  (standing, elbows flared out, pulling the weight up to the chin/shoulders) —
  keep that OUT. **Overhead pressing is OK** (Tim cleared it, 2026-08): warm the
  cuff, keep form clean, autoregulate (his shoulder-press strength drops fast
  when the shoulder's tired — 40s fresh → 20–25 when tapped). No behind-the-neck.
  Keep the big dose of rotator-cuff + scapular work.
- **Right low back (NEW, 2026-09-14).** Right-side low-back tweak flagged on the
  Barbell RDL two sessions running (09-02 "tiny tweak, didn't linger", 09-11
  "lower back right tweaked a bit"), after the bar climbed 165 → 210 in five
  sessions (+27% in three weeks) at RPE 9. Same side as the leg-length chain.
  Both flags were MINOR and neither lingered — this is a load-and-fatigue
  problem, not a structural one.
  → **The RDL stays in `b1`** (Tim pushed back 2026-09-15: he likes the lift, and
  he was right — the first pass swapped it out, which was more conservative than
  the evidence justified). Fixed at the cause instead: **155 lb, 3×6–8, RPE
  capped at 7** (was 4×6–8 at RPE 8). Hex-Bar RDL and Cable Pull-Through are
  🎲 options for cranky-back days.

  **Re-entry ladder** — hold each rung until it's clean, never add more than
  10 lb a session, and never push past RPE 8 on this lift again:
  | Session | Load | Pass condition |
  | --- | --- | --- |
  | 1 | 155 × 3×6 | no back sensation during or next day |
  | 2 | 165 × 3×6 | same |
  | 3 | 175 × 3×6–8 | same |
  | 4+ | +5–10/session, RPE 8 ceiling | normal double progression resumes |

  **Traffic lights (the "am I ready" test):**
  - 🟢 Nothing in the back during the set or the next morning → move up a rung.
  - 🟡 Tightness or a pump that's gone by next morning → hold the load, don't add.
  - 🔴 Sharp, pinching, anything radiating into the glute or down the leg, or
    anything still there 24 h later → stop the SET (not the rep), log it, drop
    20 lb. Radiating or lingering pain is a doctor/PT conversation, not a
    load conversation.
  - **Two more tweaks in a block → the bar comes out for real**, and then it's
    the hex bar or the pull-through for a full block.

  **Correction 2026-11-09:** every "Barbell RDL" above was a **conventional
  deadlift from the floor**. Tim: "I've been doing regular dead lift all the way
  to the floor every rep." The card was showing RDL cues (soft knees, hips back),
  which on a floor pull make a stiff-legged deadlift, a plausible contributor
  to both tweaks. `b1` is now the Barbell Deadlift with conventional cues; the
  ladder, RPE cap and traffic lights carry over unchanged. The "Hex-Bar RDL"
  Wednesdays were from the floor too (Tim, 2026-11-10): hex-bar deadlifts,
  re-filed the same way.

  **Status 2026-09-26:** no back flags since 09-11. He's taken the 🎲 Hex-Bar RDL
  both Wednesdays since (175, then 185×8×3 at RPE 7, clean). The ladder still
  applies to the straight bar whenever he goes back to it; the hex bar
  progresses normally under the same RPE-8 ceiling.
- **Left low back (QL) — acute, 2026-11-27.** Hurt squatting on Day A
  (2026-11-27; he didn't want to go into detail). Called "~95% healed" at the
  2026-11-30 review, still flared at the 2026-12-04 injury-list migration,
  which seeded it at 4/10 (`STARTING_INJURIES`). Separate from the 2026-09
  RIGHT-side deadlift tweaks below. Acute → holds every `lowback` lift (box
  squat, both deadlifts, suitcase carry, SA DB row, SL RDL) at 3+. Squat,
  deadlift, bench and SL-RDL run rebuild ramps set 2026-11-30; a QL score of
  3+ holds the ramp step, which is the intended behaviour, not something to
  override. Same red lights as the right-side ladder (sharp, radiating, or
  there 24 h later → stop the set; lingering → doctor/PT).
- **Right hamstring (2026-12-02).** Seated leg curl skipped "Right hamstring"
  and the single-leg press skipped for pain the same day, after a clean 155
  deadlift. Not on the injury list yet. Both set to 3-week rebuild ramps at the
  2026-12-07 review. Ask whether the deadlift set it off.
- **Left wrist (long-standing; first mentioned 2026-09-26).** Tim: "my left wrist
  has been a problem for quite a while now" — he'd just never brought it up. It
  showed in the log once already (cable curl with the rope, 2026-08-29: "pain in
  left wrist").
  **Pinky (ulnar) side.** Palms-up curls bother it (regular DB curls, for
  example). A doctor looked at it and said it would get better. It has improved
  enough to train on, but not fully. He owns a brace for it, almost certainly the
  **WristWidget** (a band for ulnar-sided / TFCC-type wrist pain; that's our
  inference, not a diagnosis he gave). Things that load that side: forearm
  rotation under load (supinated curls), bending the wrist toward the pinky
  (spreading a pushdown rope), and heavy weight-bearing on a bent-back wrist.
  → Hammer curl is the `c5` default, the barbell curl is off the list, and the
  rope pushdown got a no-spread cue. Wear the WristWidget for curls, pressing,
  and hangs. Sharp pain, clicking, or a loss of grip strength → back to the
  doctor.
  → The check-in scores it as an injury on the list (acute since 2026-12-04, so
  it holds at **3+**, was 4+). It holds the load on every lift flagged `wrist` (bench, both inclines, both DB
  rows, single-leg RDL, curls, dead hang, suitcase carry) and shows a
  straps / neutral-grip / hammer-curl alert. It is deliberately left out of the
  whole-body deload trigger.
- **Left forearm / medial elbow (NEW, 2026-09-26).** "The inside of my left
  elbow hurts more" on the Single-Arm DB Row (2026-09-25), on top of a left-wrist
  flag on cable curls (2026-08-29). Same session: grip and shoulders gave out
  before the hamstrings on the single-leg RDL, the hanging knee raise pinched,
  and the dead hang fell 40s → 25s. Read: Day C stacks five grip-heavy movements
  in a row and the forearm-flexor tendon on the left is taking it. Minor, not
  structural yet. Tim (2026-09-26): he'd already moved to hammer curls and they
  feel fine — it's the tendon itself that's "just not so happy", and the row is
  where it shows. → Knee raise moved to the captain's chair (no grip), straps on
  the SA row and SL-RDL, hammer curls stay. Stop the set on sharp pain at the inside of the
  elbow; still there in two weeks → doctor/PT. Note his left is also the side
  that loses on the SA row (4 of 5 sessions) — independent of the right-side
  leg-length chain.
- **Migraines.** Triggered by **very taxing sessions (onset ~5 h later) or
  alcohol.** He treats them (ibuprofen, massage) and **explicitly does NOT want
  the program watered down for them.** → program at normal hard intensity; the
  app logs migraines purely as *data*, never to gate a workout. He flags them
  himself, after the fact, on the session that caused one (one tap on its recap
  card) — the app does not ask about the last workout before the next one. A
  session left unflagged a day out counts as migraine-free.

## Logging conventions
- **Assisted pull-ups:** he now logs **the number on the assist dial**, which
  is what the app expects: lower means stronger (confirmed 2026-11-02). That
  supersedes the 2026-09-26 note, when he was logging the weight he pulled
  (bodyweight − assist). Entries from before then were re-filed with "What I
  pulled", which converted them to assist. Read the report's assisted numbers
  as assist, so 75 → 105 is MORE help, not progress. Worth a look if it keeps
  climbing.

## Data quality — what to trust in the report (Tim, 2026-10-05)
He stated this himself, and it governs how the pacing data may be read:
- **Trust a single exercise's timing.** "If I'm doing an exercise the rate at
  which I check the done boxes will be accurate for that exercise at least."
- **Do NOT trust a whole session's measured span.** He sometimes leaves before
  finishing every exercise, and sometimes forgets to tap End Session. A measured
  span therefore covers only the part he stayed for.
- → `sessionPacing()` builds each day's cost from per-exercise medians plus a
  median changeover, and reports how many of the day's slots the projection
  actually covers. The observed span is printed too, but labelled as observed
  and paired with its slot count. Never quote an observed session span as "Day X
  takes N minutes".
- Same caution applies to session counts and completion: a day left early still
  logs as a session. "Did Day C finish?" is a question for slot coverage, not
  for whether a session exists.

- **Machines logged under a barbell name (2026-11-02), round two.** `c1` hip
  thrust has been the **Nautilus Glute Drive** (belt across the hips) and was
  logged as the barbell. It's now the slot default (Machine Hip Thrust). The
  `c9` incline on 10-30 was the **Precor with the guided bar path** (Smith-style
  track), which is now its own movement, "Guided-Bar Incline Press (Precor)". Both
  are re-filed by hand with ✎. When a lift's numbers jump or stall oddly, ask which
  machine it was before reading it as strength.
- **His favourite swaps are the defaults (2026-11-04).** `c9` is the Precor
  guided-bar incline and `b2` is the assisted pull-up; the DB incline and the
  pulldowns are 🎲 options now. When he says a swap has become his usual, make
  it the slot default rather than leaving him to 🎲 every session.
- **The pacing projection counts a superset once (fixed 2026-11-02).** Reports
  before v47 overstated Day A (69 min) by double-counting supersetted slots.

- **a3 is the plate-loaded chest-supported row MACHINE, not dumbbells**
  (2026-10-05). Its numbers are plates per side and are not comparable to the DB
  row — 75 a side on the machine is much easier than a 75 lb dumbbell. Never
  read a3 history as dumbbell strength.

## Coaching loop (how Claude stays his trainer)
- Daily: he uses the PWA (check-in → lift → log). App auto-progresses loads.
- ~Every 4 weeks (or on a stall/pain): he taps **Settings → Coach report**,
  pastes the Markdown into a Claude chat, and asks for an update. Claude edits
  `js/program.js`, logs the change in `COACHING_LOG.md`, and pushes → the PWA
  updates via GitHub Pages.
- The app data lives only on his device; Claude cannot see it except via the
  pasted report. This repo is Claude's memory; the report is Tim's data feed.
