// =============================================================================
// app.js — bootstrap, navigation, and all views.
// =============================================================================
import {
  PROGRAM, PRINCIPLES, DISCLAIMER, SYMPTOMS, WATCH_METRICS, MOBILITY_ROUTINE, FLAG_LABELS,
  dayForDate, dayById, alternativeNames, findExercise, restSeconds, allExercises,
} from "./program.js";
import { getMovement, movementName, loadLabel, MOVEMENTS, isCustomMovement, customMovementId } from "./movements.js";
import {
  measureInfo, prescriptionFor, formatSet, setAmount, setLoad,
  isLogged, validateSet,
} from "./measures.js";
import { applyInferredRoles, roleLabel, roleOf, nextRole, lastWorkingIndex, topWorkingLoad } from "./sets.js";
import {
  RIR_CHOICES, RIR_LABELS, RIR_HINTS, setRir, hasEffort, recordEffort,
  effortLabel, effortGlyph, targetRir,
  HARDER_SIDES, SIDE_LABELS, harderSide, harderSideLabel, recordHarderSide,
} from "./effort.js";
import { progressionTerms } from "./engine.js";
import { zoneById, injuryName, injuryAreas, areaKey, holdAt, liftFlags, FADE_DAYS } from "./injuries.js";
import { stackText, plateStack, stackDelta } from "./plates.js";
import {
  liftPlan, blockPlan, blockDoneBy, sessionDoneBy, sessionTotalSec,
  fmtDuration, fmtMinutes, fmtClock, WARMUP_SEC, COOLDOWN_SEC, DEFAULT_CHANGEOVER_SEC,
} from "./timing.js";
import * as store from "./store.js";
import * as sync from "./sync.js";
import { APP_VERSION, BUILD_DATE } from "./version.js";
import {
  el, svgEl, clear, fmtDate, fmtDateTime, relDay, lineChart, sparkline, barChart, severityBar,
  route, startRouter, navigate, toast, confirmDialog, promptDialog, choiceDialog, currentRoute, keepScroll,
} from "./ui.js";
import { initPortraitLock, scrollY, scrollToY } from "./orientation.js";

const app = document.getElementById("app");
const units = () => store.getProfile().units;

// --- Session scroll memory (survives swaps, re-renders, and app relaunch) ---
let prevRoutePath = null; // the route rendered before the current one
let sessionScroll = Number(localStorage.getItem("gymtools.sessionScroll") || 0) || 0;
let ignoreScrollSave = false;
let scrollTick = false;
// Capture phase so this also sees #app scrolling (portrait-lock mode).
document.addEventListener("scroll", () => {
  if (ignoreScrollSave || scrollTick) return;
  if (currentRoute().path !== "session") return;
  scrollTick = true;
  requestAnimationFrame(() => {
    sessionScroll = scrollY();
    try { localStorage.setItem("gymtools.sessionScroll", String(sessionScroll)); } catch (e) { /* ignore */ }
    scrollTick = false;
  });
}, { passive: true, capture: true });
function restoreSessionScroll() {
  ignoreScrollSave = true;
  scrollToY(sessionScroll);
  requestAnimationFrame(() => requestAnimationFrame(() => { ignoreScrollSave = false; }));
}
function resetSessionScroll() {
  sessionScroll = 0;
  try { localStorage.removeItem("gymtools.sessionScroll"); } catch (e) { /* ignore */ }
}

// --- Last-screen memory ------------------------------------------------------
// Closing the app (or iOS quietly reloading the PWA) shouldn't cost you your
// place. Every navigation records the route; a cold start with no hash of its
// own reopens it. Old routes go stale so that coming back days later still
// starts you on Today, and screens that are one-shot flows aren't restored.
const LAST_ROUTE_KEY = "gymtools.lastRoute";
const LAST_ROUTE_MAX_AGE = 12 * 3600 * 1000; // 12h
const RESTORABLE = new Set(["today", "session", "program", "history", "mobility"]);

function rememberRoute(path, param) {
  try {
    // Left off somewhere we don't reopen (settings, the coach report)? Forget
    // the older screen too, so the next launch starts clean on Today.
    if (!RESTORABLE.has(path)) localStorage.removeItem(LAST_ROUTE_KEY);
    else localStorage.setItem(LAST_ROUTE_KEY, JSON.stringify({ path, param: param || "", at: Date.now() }));
  } catch (e) { /* private mode / quota — the memory is a nicety, not a feature */ }
}

// The route a cold start should open, or null to take the default (today).
function lastRoute() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LAST_ROUTE_KEY) || "null"); } catch (e) { saved = null; }
  const draft = !!store.loadDraft();
  // A workout in progress is worth coming back to however long you were gone,
  // and wherever you wandered off to: a stray tap onto Settings (which is never
  // remembered) used to mean the next launch opened Today, not your workout.
  const fresh = saved && RESTORABLE.has(saved.path) && saved.at && Date.now() - saved.at <= LAST_ROUTE_MAX_AGE;
  if (draft && (!fresh || saved.path === "session")) return "session";
  if (!fresh) return null;
  if (saved.path === "session") return null; // draft is gone
  return saved.path + (saved.param ? "/" + saved.param : "");
}

// --- Cloud sync orchestration (all additive; no-op unless signed in) ---------
let cloudUser = null;                 // signed-in Supabase user, or null
let cloudStatus = "local";            // local | syncing | synced | error
let cloudView = { email: "", password: "" };
let pushTimer = null;

const refreshCurrent = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
const refreshIfSettings = () => { if (currentRoute().path === "settings") refreshCurrent(); };

async function initCloud() {
  if (!sync.configured() || !sync.hasStoredSession()) return;
  try {
    cloudUser = await sync.currentUser();
    if (cloudUser) await mergeWithCloud();
  } catch (e) { console.warn("cloud init failed", e); }
}

async function mergeWithCloud() {
  if (!cloudUser) return;
  cloudStatus = "syncing"; refreshIfSettings();
  try {
    const remote = await sync.pull(cloudUser.id);
    const localTs = store.getUpdatedAt();
    if (remote && (!localTs || remote.updated_at > localTs)) {
      store.applyRemote(remote.data);   // remote is newer — take it
      cloudStatus = "synced"; refreshCurrent();
    } else {
      await sync.push(cloudUser.id, store.load(), store.getUpdatedAt()); // local newer/empty remote
      cloudStatus = "synced";
    }
  } catch (e) { console.warn("merge failed", e); cloudStatus = "error"; }
  refreshIfSettings();
}

function schedulePush() {
  if (!cloudUser) return;
  cloudStatus = "syncing";
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    try {
      await sync.push(cloudUser.id, store.load(), store.getUpdatedAt());
      cloudStatus = "synced";
    } catch (e) { console.warn("push failed", e); cloudStatus = "error"; }
    refreshIfSettings();
  }, 1500);
}

// ---------------------------------------------------------------------------
// TODAY
// ---------------------------------------------------------------------------
// Which workout the Today card is showing. The calendar picks the default,
// but you're the one who knows what you feel like training — tap another day
// and it sticks until the app reloads.
let pickedDayId = null;

route("today", () => {
  const today = new Date();
  const sessions = store.getSessions();
  const draft = store.loadDraft();
  const scheduled = dayForDate(today, sessions);
  // A workout in progress wins the default slot so the big button resumes it.
  const day = (pickedDayId && dayById(pickedDayId))
    || (draft && dayById(draft.dayId))
    || scheduled;
  const lastSession = sessions[0];

  const view = el("div.view");

  view.appendChild(el("header.hero", {}, [
    el("p.hero-eyebrow", { text: fmtDate(today.toISOString(), { weekday: "long", month: "long", day: "numeric" }) }),
    el("h1.hero-title", { text: `Hey ${store.getProfile().name || "there"} 👋` }),
    el("p.hero-sub", { text: sessions.length ? `${sessions.length} session${sessions.length > 1 ? "s" : ""} logged — keep it rolling.` : "Let's get your first session in the books." }),
  ]));

  // Resume banner
  if (draft) {
    view.appendChild(el("div.card.resume", {}, [
      el("div", {}, [
        el("strong", { text: "Workout in progress" }),
        el("p.muted", { text: `${draft.dayName} — started ${relDay(draft.startedAt)}` }),
      ]),
      el("button.btn.primary", { text: "Resume", onclick: () => navigate("session") }),
    ]));
  }

  // Today's plan card
  const planCard = el("div.card.today-card");
  const badge = day.optional ? `Day ${day.id} · bonus` : `Day ${day.id}`;
  planCard.appendChild(el("div.today-badge", { text: day.id === scheduled.id ? `${badge} · today` : badge }));
  planCard.appendChild(el("h2", { text: day.name.replace(/^Day [A-C] — /, "") }));
  planCard.appendChild(el("p.muted", { text: day.focus }));
  if (day.optional && day.note) planCard.appendChild(el("p.optional-note", { text: "🎈 " + day.note }));

  // Pick any day — the schedule is a suggestion, not a lock.
  planCard.appendChild(dayPicker(day, scheduled));
  const resuming = !!draft && draft.dayId === day.id;
  // What each lift will cost, and the whole day: so "Start" is a decision you
  // can make against the clock you actually have.
  const plan = dayClock(day, resuming ? draft : null);
  const preview = el("ul.today-list");
  day.exercises.slice(0, 6).forEach((e) =>
    preview.appendChild(el("li", {}, [
      el("span", { text: e.name }),
      el("span.today-rx", {}, [
        el("span.muted.small", { text: `${e.sets}×${e.reps}` }),
        el("span.lift-est.small", plan.est[e.id]
          ? { text: plan.est[e.id], title: plan.estTitle[e.id] }
          : { text: e.ss ? "⇄" : "", title: e.ss ? "Timed with its superset partner" : "" }),
      ]),
    ])));
  if (day.exercises.length > 6) preview.appendChild(el("li.muted", { text: `+ ${day.exercises.length - 6} more…` }));
  planCard.appendChild(preview);
  planCard.appendChild(el("p.day-eta", {}, resuming
    ? [el("span", { text: "⏱ " }), el("b", { text: `done ≈ ${fmtClock(plan.doneBy)}` }),
       el("span.muted", { text: ` · ~${fmtMinutes((plan.doneBy - Date.now()) / 1000)} to go` })]
    : [el("span", { text: "⏱ " }), el("b", { text: `≈ ${fmtMinutes(plan.totalSec)}` }),
       el("span.muted", { text: ` with warm-up & cool-down · start now, done ≈ ${fmtClock(Date.now() + plan.totalSec * 1000)}` })]));
  planCard.appendChild(el("div.today-actions", {}, [
    el("button.btn.primary.big", { text: resuming ? "Resume workout" : "Start workout", onclick: () => startOrResume(day) }),
    el("button.btn.ghost", { text: "View full plan", onclick: () => navigate("program/" + day.id) }),
  ]));
  view.appendChild(planCard);

  // Loosen-up shortcut — the leg-length front line, usable any day
  view.appendChild(el("button.btn.ghost.full.loosen", {
    html: "🧘 Loosen up &nbsp;·&nbsp; <span class='muted'>5-min mobility for the right side</span>",
    onclick: () => navigate("mobility"),
  }));

  // Last session recap
  if (lastSession) {
    view.appendChild(sectionTitle("Last session"));
    view.appendChild(sessionSummaryCard(lastSession));
  }

  // Quick stats
  view.appendChild(quickStats(sessions));

  render(view);
});

// The day-chip strip: every workout in the program, the scheduled one marked.
function dayPicker(current, scheduled) {
  const wrap = el("div.day-picker", { role: "group", "aria-label": "Choose a workout" });
  PROGRAM.days.forEach((d) => {
    const active = d.id === current.id;
    wrap.appendChild(el("button", {
      class: "day-chip" + (active ? " active" : ""),
      "aria-pressed": active ? "true" : "false",
      title: d.name,
      onclick: () => { pickedDayId = d.id; refreshCurrent(); },
    }, [
      el("span.day-chip-id", { text: "Day " + d.id }),
      el("span.day-chip-name", { text: d.name.replace(/^Day [A-C] — /, "") }),
      d.id === scheduled.id ? el("span.day-chip-dot", { title: "Today's scheduled day", text: "•" }) : null,
    ]));
  });
  return wrap;
}

async function startOrResume(day) {
  const draft = store.loadDraft();
  // A draft for a different day is real work — never blow it away silently.
  if (draft && draft.dayId !== day.id) {
    const ok = await confirmDialog(
      `${draft.dayName} is still in progress. Discard it and start ${day.name}?`,
      { okText: "Discard & start", cancelText: "Keep it", danger: true });
    if (!ok) { navigate("session"); return; }
    store.clearDraft(); clearRest();
    return startOrResume(day);
  }
  if (!draft) {
    resetSessionScroll(); // fresh workout starts at the top
    const newDraft = {
      date: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      dayId: day.id,
      dayName: day.name,
      symptoms: {},
      injuries: {},
      symptomsDone: false,
      metrics: {},
      entries: day.exercises.map(blankEntry),
      notes: "",
    };
    store.saveDraft(newDraft);
  }
  navigate("session");
}

function quickStats(sessions) {
  const wrap = el("div.stat-row");
  const thisWeek = sessions.filter((s) => (Date.now() - new Date(s.date)) < 7 * 86400000).length;
  const streak = computeStreak(sessions);
  const totalVol = sessions.slice(0, 8).reduce((sum, s) => sum + store.sessionVolume(s), 0);
  wrap.appendChild(statTile(thisWeek + "/3", "This week"));
  wrap.appendChild(statTile(String(sessions.length), "Total sessions"));
  wrap.appendChild(statTile(streak + "w", "Week streak"));
  return wrap;
}

function computeStreak(sessions) {
  if (!sessions.length) return 0;
  const weeks = new Set(sessions.map((s) => weekKey(new Date(s.date))));
  let streak = 0;
  let cursor = new Date();
  for (;;) {
    if (weeks.has(weekKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 7); }
    else break;
  }
  return streak;
}
function weekKey(d) {
  const dt = new Date(d);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); // Monday
  return dt.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// SESSION (active workout)
// ---------------------------------------------------------------------------
route("session", () => {
  const draft = store.loadDraft();
  if (!draft) { navigate("today"); return; }
  // Fresh entry (opening/resuming): restore your saved scroll. In-place
  // re-renders (swap, +set…) are left to the router, which keeps your spot.
  const freshEntry = prevRoutePath !== "session";
  if (freshEntry) keepScroll();
  const day = PROGRAM.days.find((d) => d.id === draft.dayId);

  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [
    el("button.icon-btn", { html: "&larr;", title: "Back", onclick: () => navigate("today") }),
    el("div", {}, [
      el("h1.subhead-title", { text: day.name }),
      el("p.muted.small", { text: day.focus }),
    ]),
    el("button.btn.ghost.small", { text: "Discard", onclick: async () => {
      if (await confirmDialog("Discard this in-progress workout? Logged sets will be lost.", { okText: "Discard", danger: true })) {
        store.clearDraft(); clearRest(); pickedDayId = null; navigate("today");
      }
    }}),
  ]));

  // Warmup accordion
  view.appendChild(collapsible("🔥 Warm-up (~8 min)", day.warmup.map(warmItem), false));

  // Symptom-aware banner
  const checkin = store.liveCheckin(draft);
  const alerts = symptomAlerts(checkin, [...day.exercises, ...(draft.extras || [])]);
  if (alerts.length) {
    view.appendChild(el("div.card.alert", {}, [
      el("strong", { text: draft.symptomsDone ? "⚠️ Heads-up based on today's check-in" : "⚠️ Heads-up based on your usual levels" }),
      el("ul", {}, alerts.map((a) => el("li", { text: a }))),
    ]));
  }

  // Is this a deload week? (#8) Computed once and handed to every card, so one
  // session can't be half deloaded.
  const deload = store.deloadStatus();
  if (deload.due) {
    view.appendChild(el("div.card.alert.deload", {}, [
      el("strong", { text: "\u2193 Deload week" }),
      el("p", { text: deload.reason === "in-progress"
        ? "You started this week's deload already \u2014 the rest of the week's sessions are part of it. Every lift below is dropped about 10% and a set; full loads are back next week."
        : deload.reason === "symptoms"
        ? `Your injury scores (the big joints and your back) have averaged ${deload.symptomLoad}/10 across this week's sessions after ${deload.streak} straight weeks of training. Every lift below is dropped about 10% and a set — take it, and come back at full load next week.`
        : `That's ${deload.streak} consecutive weeks of training. Every lift below is dropped about 10% and a set. This is programmed, not a bad day \u2014 the loads you left are waiting next week.` }),
      el("p.muted.small", { text: "Change the cadence, or switch it off, in Settings \u2192 Workout." }),
    ]));
  }

  // Exercises, as a focus stack: one open at a time. Six expanded cards is the
  // pile-up no amount of card-level tidying fixes, so everything but the lift
  // you're on collapses to a line — name, what it asks for, and a dot per set.
  const ctx = { deload: deload.due, symptoms: checkin };
  // The day's program, plus anything added on the floor today.
  const groups = exerciseGroups([...day.exercises, ...(draft.extras || [])]);
  const activeGroup = activeGroupIndex(groups, draft);

  view.appendChild(sessionProgress(draft, groups, activeGroup));
  // The clock: when the session lands, and (on the open lift) when this lift
  // does. Planned once per render, repainted every few seconds and on every ✓.
  const clock = sessionClock(draft, groups, activeGroup);
  view.appendChild(el("p.session-eta", { id: "session-eta" }));
  // The check-in rides at the top of the stack like a lift: open it to rate
  // today, or ignore it and the usual levels stand.
  view.appendChild(activeGroup === -1 ? checkinCard(draft, groups) : checkinSlot(draft));
  groups.forEach((group, gi) => {
    if (gi === activeGroup) {
      // A ⇄ superset opens as a unit: alternating between two lifts is the whole
      // point of the pairing, so hiding one of them would break it.
      const wrap = el("div.active-group" + (group.length > 1 ? ".superset" : ""));
      if (group.length > 1) wrap.appendChild(el("p.ss-lead.tiny", { text: `⇄ Superset ${group[0].exDef.ss} — alternate these two` }));
      wrap.appendChild(el("p.lift-eta", { id: "lift-eta" }));
      group.forEach(({ exDef, idx }) => wrap.appendChild(exerciseCard(exDef, draft, idx, ctx)));
      wrap.appendChild(advanceRow(draft, groups, gi));
      view.appendChild(wrap);
    } else {
      group.forEach(({ exDef }, mi) => view.appendChild(collapsedExercise(exDef, draft, groups, gi,
        mi === 0 ? clock.blocks[gi] : null)));
    }
  });
  view.appendChild(el("button.btn.ghost.full.add-exercise", { text: "＋ Add exercise", onclick: () => addExerciseFlow(draft) }));

  // Cooldown
  view.appendChild(collapsible("🧘 Cool-down", day.cooldown.map(warmItem), false));

  // Optional Apple Watch metrics
  view.appendChild(watchMetricsCard(draft));

  // Session note + finish
  view.appendChild(el("div.card", {}, [
    el("label.field-label", { text: "Session notes" }),
    el("textarea.input", {
      rows: 3, placeholder: "How did it feel? Anything to remember for next time?",
      value: draft.notes || "",
      oninput: (e) => { draft.notes = e.target.value; store.saveDraft(draft); },
    }),
  ]));

  view.appendChild(el("button.btn.primary.big.full", { text: "Finish & save workout", onclick: () => finishSession(draft, day) }));
  // spacer so the floating rest timer never covers the Finish button
  view.appendChild(el("div.session-spacer"));

  render(view);
  mountRestTimer();
  if (!restState.end) resumeRest();
  startClock(clock);
  if (freshEntry) restoreSessionScroll();
});

// ---------------------------------------------------------------------------
// THE CHECK-IN
//
// A list of what's actually hurting, each with today's 0–10, then energy and
// sleep. Chronic injuries arrive at their usual level, acute ones where they
// were last time, so on a normal day this is "glance, Start lifting". An acute
// one that's been quiet for two weeks asks whether it's healed.
// ---------------------------------------------------------------------------
// The 0–10 slider every check-in row uses. Its own look (thin track, filled
// to the value, a white thumb) rather than the platform's, so a row reads as
// one calm line; `--v` drives the fill.
function scoreSlider(value, { onChange, label = "" }) {
  const out = el("span.slider-val", { text: String(value) });
  const slider = el("input.slider.score-slider", {
    type: "range", min: 0, max: 10, step: 1, value, "aria-label": label,
    oninput: (e) => {
      const v = Number(e.target.value);
      out.textContent = String(v);
      slider.style.setProperty("--v", v);
      onChange(v);
    },
  });
  slider.style.setProperty("--v", value);
  return { out, slider };
}

const CHECKIN_ID = "checkin";

// The collapsed check-in row. Rated: what's up today. Not rated: that the
// usual levels are standing in — and if any of those is holding load, say so,
// because it changes the numbers below without being opened.
function checkinSlot(draft) {
  const live = store.liveCheckin(draft);
  const holding = live.injuries.filter((i) => i.score >= i.holdAt);
  let summary;
  if (draft.symptomsDone) {
    const up = live.injuries.filter((i) => i.score > 0).sort((a, b) => b.score - a.score)
      .map((i) => `${i.name} ${i.score}`);
    summary = up.length ? up.join(" · ") : "All quiet";
  } else {
    summary = "Optional · tap to rate today";
  }
  const row = el("div.stack-row.checkin-slot" + (draft.symptomsDone ? ".rated" : ""), {
    role: "button", tabindex: 0, "aria-label": "Open the check-in",
    onclick: () => { draft.activeId = CHECKIN_ID; store.saveDraft(draft); navigate("session"); },
  }, [
    el("span.checkin-icon", { text: draft.symptomsDone ? "✓" : "🩺" }),
    el("span.checkin-slot-text", {}, [
      el("span.checkin-slot-title", { text: "Check-in" }),
      el("span.checkin-slot-sub", { text: summary }),
    ]),
    holding.length ? el("span.pill.hold-pill.on", { text: `${holding.length} holding` }) : null,
    el("span.checkin-chev", { text: "›" }),
  ]);
  row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); row.click(); } });
  return row;
}

// The open check-in. Rows start at the usual level without writing it down;
// moving a slider, or tapping Done, is what makes it today's rating.
function checkinCard(draft, groups) {
  draft.symptoms = draft.symptoms || {};
  draft.injuries = draft.injuries || {};
  const defaults = store.checkinDefaults();
  const scoreOf = (id) => draft.injuries[id] ?? defaults[id] ?? 0;

  const card = el("div.card.symptom-check");
  card.appendChild(el("div.checkin-title", {}, [
    el("h2", { text: "Check-in" }),
    el("button.btn.ghost.small", { text: "Close", onclick: () => leave(false) }),
  ]));
  card.appendChild(el("p.muted.small", { text: "Long-term injuries start at their usual level — only move what's different today." }));

  const active = store.getInjuries();
  const fading = new Set(store.injuriesToFade().map((i) => i.id));
  card.appendChild(el("div.checkin-head", {}, [
    el("span.checkin-sub", { text: "Injuries" }),
    el("span.tiny.muted", { text: "0 none · 10 severe" }),
  ]));
  if (!active.length) card.appendChild(el("p.muted.small", { text: "Nothing on the list. Add one if something's bothering you." }));
  active.forEach((inj) => {
    // "Still bothering you?" sits right above the injury it's about.
    if (fading.has(inj.id)) card.appendChild(fadeAsk(inj, draft));
    card.appendChild(injuryRow(inj, draft, scoreOf(inj.id)));
  });
  card.appendChild(el("button.btn.ghost.full.add-injury", { text: "＋ Add an injury", onclick: async () => {
    const picked = await injuryPicker({ title: "Where does it hurt?" });
    if (!picked) return;
    const inj = saveInjuryPick(picked);
    draft.injuries[inj.id] = picked.score;
    store.saveDraft(draft);
    navigate("session");
  }}));
  if (active.some((i) => scoreOf(i.id) >= holdAt(i))) {
    card.appendChild(el("p.tiny.muted.hold-note", { text: "Holding load: the lifts that lean on that injury keep last session's weight today." }));
  }

  card.appendChild(el("div.checkin-head.readiness", {}, [
    el("span.checkin-sub", { text: "Readiness" }),
    el("span.tiny.muted", { text: "0 poor · 10 great" }),
  ]));
  SYMPTOMS.forEach((s) => {
    const val = draft.symptoms[s.id] ?? store.READINESS_DEFAULT;
    const { out, slider } = scoreSlider(val, { label: s.label, onChange: (v) => { draft.symptoms[s.id] = v; store.saveDraft(draft); } });
    card.appendChild(el("div.slider-row.checkin-row", {}, [
      el("div.row-head", {}, [el("span.row-name", { text: s.label }), el("span.row-spacer"), out]),
      slider,
    ]));
  });
  card.appendChild(el("button.btn.primary.big.full", { text: "Done — on to the lifts ›", onclick: () => leave(true) }));

  // Done confirms every row as shown; Close keeps only what was moved.
  function leave(done) {
    if (done) draft.symptomsDone = true;
    const next = groups.find((g) => !groupDone(draft, g)) || groups[0];
    draft.activeId = next ? next[0].exDef.id : null;
    store.saveDraft(draft);
    navigate("session");
  }
  return card;
}

function fadeAsk(inj, draft) {
  return el("div.fade-ask", {}, [
    el("p.small", {}, [el("span.fade-dot"), `Quiet for ${FADE_DAYS}+ days. Still bothering you?`]),
    el("div.fade-actions", {}, [
      el("button.btn.ghost.small", { text: "Still sore", onclick: () => { store.keepInjury(inj.id); navigate("session"); } }),
      el("button.btn.ghost.small.good-text", { text: "Healed · archive", onclick: () => {
        store.archiveInjury(inj.id); delete draft.injuries[inj.id]; store.saveDraft(draft);
        toast(`${injuryName(inj)} archived — it comes back with its history if it flares`); navigate("session");
      }}),
    ]),
  ]);
}

// One injury in the check-in: one head line (name, tags, score, ⋯), the note,
// the slider. Flared shows as a tag and a bar on the left, not a sentence.
function injuryRow(inj, draft, val = draft.injuries[inj.id] ?? 0) {
  const pill = el("span.pill.hold-pill", { text: inj.chronic ? "Angry" : "Flared" });
  const paint = (v) => row.classList.toggle("angry", v >= holdAt(inj));
  const { out, slider } = scoreSlider(val, { label: injuryName(inj), onChange: (v) => { draft.injuries[inj.id] = v; store.saveDraft(draft); paint(v); } });
  const editHost = el("div.injury-edit");
  const toggleEdit = () => {
    if (editHost.firstChild) { clear(editHost); editBtn.setAttribute("aria-expanded", "false"); return; }
    editHost.appendChild(injuryEditor(inj, draft));
    editBtn.setAttribute("aria-expanded", "true");
  };
  const editBtn = el("button.icon-btn.row-edit", { text: "⋯", title: "Edit injury", "aria-label": `Edit ${injuryName(inj)}`, "aria-expanded": "false", onclick: toggleEdit });
  const row = el("div.slider-row.checkin-row.injury-row", {}, [
    el("div.row-head", {}, [
      el("button.row-name", { text: injuryName(inj), onclick: toggleEdit }),
      inj.chronic ? el("span.chronic-badge", { text: "Chronic" }) : null,
      pill,
      el("span.row-spacer"),
      out,
      editBtn,
    ]),
    inj.note ? el("p.row-note", { text: inj.note }) : null,
    slider,
    editHost,
  ]);
  paint(val);
  return row;
}

function injuryEditor(inj, draft) {
  const note = el("input.input", { type: "text", value: inj.note || "", placeholder: "Note — e.g. QL, meniscus", maxlength: 80,
    onchange: (e) => { store.updateInjury(inj.id, { note: e.target.value }); navigate("session"); } });
  const chronic = el("input", { type: "checkbox", checked: !!inj.chronic,
    onchange: (e) => { store.updateInjury(inj.id, { chronic: e.target.checked }); navigate("session"); } });
  return el("div.drawer", {}, [
    el("label.toggle", {}, [chronic, el("span", { text: "Chronic — never fades, starts each check-in at its usual level, holds load at 4+" })]),
    el("div.modal-field", {}, [note]),
    el("div.fade-actions", {}, [
      el("button.btn.ghost.small", { text: "Healed — archive", onclick: async () => {
        if (!(await confirmDialog(`Archive ${injuryName(inj)}? It leaves the check-in; its history stays, and it comes back if it flares.`, { okText: "Archive" }))) return;
        store.archiveInjury(inj.id); delete draft.injuries[inj.id]; store.saveDraft(draft); navigate("session");
      }}),
      store.injuryHistory(inj.id).length ? null : el("button.btn.ghost.small.danger-text", { text: "Added by mistake", onclick: () => {
        store.deleteInjury(inj.id); delete draft.injuries[inj.id]; store.saveDraft(draft); navigate("session");
      }}),
    ]),
  ]);
}

// Turn a picker result into a record: a flare of an archived one comes back
// with its history, anything else is new.
function saveInjuryPick(picked, started = null) {
  if (picked.reviveId) {
    return store.reviveInjury(picked.reviveId, {
      score: picked.score, note: picked.note, chronic: picked.chronic, areas: picked.areas,
      ...(started || {}),
    });
  }
  return store.addInjury({ areas: picked.areas, note: picked.note, chronic: picked.chronic, score: picked.score, started });
}

// "I tweaked something" — same picker, and the lift it happened on is where
// the injury starts. The lift gets a pain flag too, so it holds next time.
async function tweakFlow(draft, entry, exDef, name) {
  const picked = await injuryPicker({ title: `What did you tweak on ${name}?` });
  if (!picked) return;
  const inj = saveInjuryPick(picked, {
    date: new Date().toISOString(), exerciseId: exDef.id,
    movementId: entry.variant || entry.movementId || exDef.movement, name,
  });
  draft.injuries = draft.injuries || {};
  draft.injuries[inj.id] = picked.score;
  entry.pain = true;
  entry.tweaked = inj.id;
  store.saveDraft(draft);
  toast(`${injuryName(inj)} added — lifts that load it hold from here`);
  navigate("session");
}

// ---- The body picker --------------------------------------------------------
// A muscle-map outline, front and back, in the spirit of the diagram on a gym
// machine: one smooth silhouette, each zone a soft shape over it, separated by
// thin gaps in the card colour. Tap a zone (the half you tap is the side),
// tap more than one if they hurt together, tap again to take one away.
//
// Geometry lives in a 200×420 box and is drawn for the viewer's LEFT half
// only; the right half is the mirror image (x → 200 − x). Facing you, the
// body's right is on your left; from behind, its left is.
//   e: [cx, cy, rx, ry, rotationDeg]   r: [x, y, w, h, radius]
//   c: a centre zone, drawn once on the midline
const SILHOUETTE_HALF =
  "M100 48 L92 50 C91 58 90 62 86 66 C74 68 60 70 54 76 C46 82 44 96 44 110 " +
  "C42 130 40 150 40 162 C37 185 34 205 33 228 C32 238 30 250 32 262 " +
  "C34 268 40 268 42 262 C44 250 44 238 45 230 C47 210 51 190 53 170 " +
  "C55 150 58 128 60 112 C63 140 70 160 70 178 C70 190 64 200 64 212 " +
  "C62 240 64 270 68 298 C66 320 68 350 72 382 C70 392 66 402 68 410 " +
  "L94 410 C94 400 92 392 90 384 C92 350 92 320 92 300 C94 270 98 240 98 222 L100 218 Z";

const FIGURE = {
  front: {
    near: "right", // the body side drawn on the viewer's left
    caption: "Facing you",
    zones: [
      { zone: "neck", c: true, e: [100, 58, 8, 7, 0] },
      { zone: "shoulder", e: [57, 86, 11, 15, 18] },
      { zone: "chest", e: [80, 95, 17, 13, 6] },
      { zone: "biceps", e: [50, 128, 7, 20, 8] },
      { zone: "elbow", e: [46, 160, 7, 6, 0] },
      { zone: "forearm", e: [42, 193, 7, 22, 8] },
      { zone: "wrist", e: [38, 244, 7, 16, 6] },
      { zone: "abs", c: true, r: [88, 112, 24, 64, 9] },
      { zone: "side", e: [72, 150, 6, 20, -6] },
      { zone: "hip", e: [77, 193, 10, 8, -28] },
      { zone: "groin", e: [92, 216, 5, 11, -10] },
      { zone: "thigh-front", e: [80, 252, 12, 32, 3] },
      { zone: "knee", e: [80, 298, 10, 9, 0] },
      { zone: "shin", e: [81, 340, 7, 30, 0] },
      { zone: "ankle", e: [81, 395, 10, 11, 0] },
    ],
  },
  back: {
    near: "left",
    caption: "From behind",
    zones: [
      { zone: "neck", c: true, e: [100, 57, 8, 7, 0] },
      { zone: "trap", e: [80, 71, 15, 6, 12] },
      { zone: "shoulder", e: [57, 86, 11, 15, 18] },
      { zone: "upper-back", e: [83, 102, 13, 15, 0] },
      { zone: "triceps", e: [50, 128, 7, 20, 8] },
      { zone: "elbow", e: [46, 160, 7, 6, 0] },
      { zone: "forearm", e: [42, 193, 7, 22, 8] },
      { zone: "wrist", e: [38, 244, 7, 16, 6] },
      { zone: "mid-back", e: [77, 138, 10, 20, -8] },
      { zone: "lower-back", e: [91, 168, 8, 14, 0] },
      { zone: "glute", e: [83, 202, 15, 14, 0] },
      { zone: "thigh-back", e: [80, 252, 12, 30, 3] },
      { zone: "knee", e: [80, 297, 10, 8, 0] },
      { zone: "calf", e: [80, 333, 10, 25, 0] },
      { zone: "ankle", e: [81, 395, 10, 11, 0] },
    ],
  },
};

// Every spot an area lights up on the outline: "both" lights both halves.
function spotKeys(areas) {
  const keys = new Set();
  for (const a of areas) {
    if (a.side === "both") { keys.add(`${a.zone}:left`); keys.add(`${a.zone}:right`); }
    else keys.add(areaKey(a));
  }
  return keys;
}

// Tap a spot: add that area, or take it away if it's already picked. Tapping
// the other side of a picked zone makes it "both"; tapping one half of a
// "both" leaves the other half.
function toggleArea(areas, zone, side) {
  const i = areas.findIndex((a) => a.zone === zone);
  if (i < 0) return [...areas, { zone, side }];
  const cur = areas[i];
  const rest = areas.filter((_, j) => j !== i);
  if (!side || cur.side === side) return rest;
  if (cur.side === "both") return [...rest.slice(0, i), { zone, side: side === "left" ? "right" : "left" }, ...rest.slice(i)];
  return [...rest.slice(0, i), { zone, side: "both" }, ...rest.slice(i)];
}

const sideText = (zone, side) => {
  const z = zoneById(zone);
  return side ? `${z.label} · ${side}` : z.label;
};

function bodyFigure(view, selected, injured, onPick) {
  const fig = FIGURE[view];
  const far = fig.near === "right" ? "left" : "right";
  const svg = svgEl("svg", { viewBox: "0 0 200 420", class: "body-figure", role: "group", "aria-label": `Body, ${fig.caption.toLowerCase()}` });
  svg.appendChild(svgEl("ellipse", { cx: 100, cy: 29, rx: 16, ry: 20, class: "body-base" }));
  svg.appendChild(svgEl("path", { d: SILHOUETTE_HALF, class: "body-base" }));
  svg.appendChild(svgEl("path", { d: SILHOUETTE_HALF, class: "body-base", transform: "matrix(-1 0 0 1 200 0)" }));

  // Centres, for the forgiving tap: a tap that lands between shapes goes to
  // the nearest zone, so the small joints stay easy to hit with a thumb.
  const centres = [];
  const shape = (def, side, mirror) => {
    const key = `${def.zone}:${side || ""}`;
    let node, cx, cy;
    if (def.r) {
      const [x, y, w, h, rad] = def.r;
      node = svgEl("rect", { x: mirror ? 200 - x - w : x, y, width: w, height: h, rx: rad });
      cx = (mirror ? 200 - x - w : x) + w / 2; cy = y + h / 2;
    } else {
      const [ex, ey, rx, ry, rot] = def.e;
      cx = mirror ? 200 - ex : ex; cy = ey;
      node = svgEl("ellipse", { cx, cy, rx, ry, transform: `rotate(${mirror ? -rot : rot} ${cx} ${cy})` });
    }
    const on = selected.has(key);
    node.setAttribute("class", "body-zone" + (on ? " sel" : "") + (injured.has(key) ? " has" : ""));
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-pressed", String(on));
    node.setAttribute("aria-label", sideText(def.zone, side));
    node.dataset.zone = def.zone;
    node.dataset.side = side || "";
    node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(def.zone, side); } });
    svg.appendChild(node);
    centres.push({ zone: def.zone, side, cx, cy });
  };
  for (const def of fig.zones) {
    if (def.c) { shape(def, null, false); continue; }
    shape(def, fig.near, false);
    shape(def, far, true);
  }
  // Side labels under each foot.
  svg.appendChild(svgEl("text", { x: 70, y: 419, class: "body-side", "text-anchor": "middle" }, fig.near === "right" ? "R" : "L"));
  svg.appendChild(svgEl("text", { x: 130, y: 419, class: "body-side", "text-anchor": "middle" }, far === "right" ? "R" : "L"));

  svg.addEventListener("click", (e) => {
    const hit = e.target && e.target.dataset && e.target.dataset.zone;
    if (hit) { onPick(hit, e.target.dataset.side || null); return; }
    const ctm = svg.getScreenCTM && svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    let best = null, bestD = 30 * 30;
    for (const c of centres) {
      const d = (c.cx - pt.x) ** 2 + (c.cy - pt.y) ** 2;
      if (d < bestD) { best = c; bestD = d; }
    }
    if (best) onPick(best.zone, best.side);
  });
  return svg;
}

// Resolves to { areas: [{ zone, side }], note, chronic, score, reviveId? } or
// null. One injury can cover several areas (the QL and the glute together).
function injuryPicker({ title }) {
  return new Promise((resolve) => {
    const st = { view: "back", areas: [], last: null, note: "", chronic: false, score: 3, reviveId: null };
    const active = store.getInjuries();
    const injured = spotKeys(active.flatMap(injuryAreas));
    const archived = store.archivedInjuries();
    const overlay = el("div.modal-overlay", { onclick: (e) => { if (e.target === overlay) done(null); } });
    const box = el("div.modal.injury-picker");
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    const setAreas = (areas, { reviveId } = {}) => {
      st.areas = areas;
      const match = reviveId ? store.getInjury(reviveId) : (areas.length ? store.archivedMatch(areas) : null);
      st.reviveId = match ? match.id : null;
      if (match) st.chronic = !!match.chronic;
      draw();
    };

    const draw = () => {
      const scroll = box.scrollTop;
      clear(box);
      const body = el("div.picker-body");
      box.appendChild(body);
      body.appendChild(el("h3.picker-title", { text: title }));

      if (archived.length && !st.areas.length) {
        body.appendChild(el("p.tiny.muted.picker-label", { text: "Back again?" }));
        body.appendChild(el("div.reason-chips", {}, archived.slice(0, 6).map((inj) => el("button.chip-btn", {
          text: injuryName(inj) + (inj.note ? ` · ${inj.note}` : ""),
          onclick: () => setAreas(injuryAreas(inj).map((a) => ({ ...a })), { reviveId: inj.id }),
        }))));
      }

      body.appendChild(el("div.picker-seg", {}, ["front", "back"].map((v) => el("button.picker-seg-btn" + (st.view === v ? ".active" : ""), {
        text: v === "front" ? "Front" : "Back", "aria-pressed": String(st.view === v), onclick: () => { st.view = v; draw(); },
      }))));
      body.appendChild(el("p.picker-readout", { text: st.last ? st.last : FIGURE[st.view].caption }));
      body.appendChild(bodyFigure(st.view, spotKeys(st.areas), injured, (zone, side) => {
        const z = zoneById(zone);
        const s = z.sided === false ? null : side;
        const next = toggleArea(st.areas, zone, s);
        st.last = next.length >= st.areas.length ? sideText(zone, s) : `${sideText(zone, s)} — removed`;
        setAreas(next);
      }));

      if (!st.areas.length) {
        body.appendChild(el("p.muted.small.center", { text: "Tap where it hurts. Tap more than one spot if they hurt together." }));
      } else {
        body.appendChild(el("div.picked-areas", {}, st.areas.map((a, i) => el("span.area-chip", {}, [
          el("span", { text: injuryName({ areas: [a] }) }),
          el("button.area-x", { text: "×", "aria-label": `Remove ${injuryName({ areas: [a] })}`, onclick: () => { st.last = null; setAreas(st.areas.filter((_, j) => j !== i)); } }),
        ]))));
        const keys = new Set(st.areas.map(areaKey));
        const already = active.find((i) => injuryAreas(i).some((a) => keys.has(areaKey(a))));
        if (already) body.appendChild(el("p.callout.warn", { text: `${injuryName(already)} is already on your list. This adds a separate injury — cancel and use its slider if it's the same one.` }));
        const revive = st.reviveId && store.getInjury(st.reviveId);
        if (revive) body.appendChild(el("p.callout", { text: `You had ${injuryName(revive)} before (healed ${fmtDate(revive.archivedAt)}). Saving brings it back with its history.` }));

        body.appendChild(el("input.input.picker-note", {
          type: "text", maxlength: 80, value: st.note, "aria-label": "Note",
          placeholder: revive && revive.note ? revive.note : "Note (optional) — e.g. QL, meniscus",
          oninput: (e) => { st.note = e.target.value; },
        }));
        const { out, slider } = scoreSlider(st.score, { label: "How bad right now", onChange: (v) => { st.score = v; } });
        body.appendChild(el("div.slider-row.checkin-row", {}, [
          el("div.row-head", {}, [el("span.row-name", { text: "How bad right now?" }), el("span.row-spacer"), out]),
          slider,
          el("div.slider-scale", {}, [el("span", { text: "none" }), el("span", { text: "severe" })]),
        ]));
        body.appendChild(el("label.toggle.picker-toggle", {}, [
          el("input", { type: "checkbox", checked: st.chronic, onchange: (e) => { st.chronic = e.target.checked; } }),
          el("span", {}, [el("strong", { text: "Chronic" }), el("span.muted", { text: " — long-term, never fully goes away" })]),
        ]));
      }

      box.appendChild(el("div.picker-actions", {}, [
        el("button.btn.ghost", { text: "Cancel", onclick: () => done(null) }),
        el("button.btn.primary", { text: st.reviveId ? "Bring it back" : "Add injury", disabled: !st.areas.length,
          onclick: () => done({ areas: st.areas, note: st.note, chronic: st.chronic, score: st.score, reviveId: st.reviveId }) }),
      ]));
      box.scrollTop = scroll;
    };
    draw();
    function done(v) { overlay.remove(); resolve(v); }
  });
}

function watchMetricsCard(draft) {
  draft.metrics = draft.metrics || {};
  const card = el("details.card.collapsible");
  card.appendChild(el("summary", { text: "⌚ Apple Watch numbers (optional)" }));
  const grid = el("div.metrics-grid");
  WATCH_METRICS.forEach((m) => {
    grid.appendChild(el("label.metric-field", {}, [
      el("span.field-label", { text: `${m.label} (${m.unit})` }),
      el("input.input", {
        type: "number", inputmode: "numeric", placeholder: m.placeholder,
        value: draft.metrics[m.id] ?? "",
        oninput: (e) => { draft.metrics[m.id] = e.target.value === "" ? null : Number(e.target.value); store.saveDraft(draft); },
      }),
    ]));
  });
  card.appendChild(grid);
  card.appendChild(el("p.muted.tiny", { text: "Glance at your Watch after the session and punch these in — they'll chart over time on the Progress tab." }));
  return card;
}

// What to do about each injury that's over its hold line today, and which of
// today's lifts it holds. Injury management only — no migraine/fatigue
// coddling (Tim trains through those).
const ZONE_ADVICE = {
  knee: "🎲 swap to the lower-impact options, keep squat/press depth shallow, and skip deep loaded bends today.",
  "thigh-front": "keep squat and lunge depth shallow, and 🎲 swap anything that bites.",
  hip: "give the Loosen-up routine extra time and keep your hips square on every hinge.",
  glute: "give the Loosen-up routine extra time and keep your hips square on every hinge.",
  "thigh-back": "shorten the hinge range, no stretch under load, and skip anything that pulls.",
  wrist: "WristWidget on, straps on rows and single-leg RDLs, neutral-grip dumbbells over the bar for pressing, hammer curls only, and skip the dead hang if it talks.",
  elbow: "straps on the pulls, neutral grips, hammer curls only, and step off the dead hang if it talks.",
  shoulder: "🎲 swap barbell presses to the neutral-grip DB versions and add an extra cuff/face-pull warm-up set.",
  "lower-back": "brace before every rep, straps on, 🎲 swap the deadlift and RDLs for a machine or chest-supported version, and leave the suitcase carry for another day.",
  neck: "chin tucks and the upper-trap stretch before you start; no shrugging into the face pulls.",
  trap: "chin tucks and the upper-trap stretch before you start; no shrugging into the face pulls, and go lighter on carries.",
  biceps: "no curls to failure today, straps on the pulls, and stop a rep short on anything that bites at the elbow crease.",
  triceps: "go lighter on pushdowns and presses, stop short of lockout if it pinches, and skip dips.",
  forearm: "straps on the pulls, neutral grips, and hammer curls only.",
  chest: "go lighter on presses and flys, stop short of the deep stretch at the bottom.",
  "upper-back": "keep rows controlled, no jerking off the floor, and give the face pulls an extra light warm-up set.",
  "mid-back": "go lighter on pulldowns and rows, and don't reach into the full stretch at the top.",
  side: "skip the loaded side bends and carries if they pull; Pallof presses light.",
  abs: "no hanging leg raises or ab-wheel today; brace gently rather than hard.",
  groin: "short lunges, no wide stances, and skip the adductor machine.",
  calf: "skip the calf raises, and no jumping or running in the warm-up.",
  shin: "bike over treadmill for the warm-up.",
  ankle: "bike over treadmill for the warm-up, and keep a flat shoe on for squats.",
};

function symptomAlerts(checkin, exercises = []) {
  const out = [];
  for (const inj of (checkin && checkin.injuries) || []) {
    if (inj.score < inj.holdAt) continue;
    const rec = store.getInjury(inj.id);
    // Several areas, several kinds of advice — each said once.
    const tips = [...new Set(injuryAreas(rec).map((a) => ZONE_ADVICE[a.zone]).filter(Boolean))];
    const advice = tips.length ? tips.join(" Also: ") : "flag ⚠︎ pain on any lift that aggravates it.";
    const held = exercises
      .filter((e) => liftFlags(e.flags, getMovement(e.movement)).some((f) => inj.flags.includes(f)))
      .map((e) => e.name);
    const name = inj.name.replace(/^./, (c) => c.toUpperCase());
    out.push(`${name} is at ${inj.score}/10 — ${advice}` +
      (held.length ? ` Holding load today: ${held.join(", ")}.` : " No lift today is tagged for it — flag ⚠︎ pain if one hurts."));
  }
  return out;
}

// A draft can outlive a program change (an exercise added to the day, an app
// update mid-workout), so a slot with no entry gets one rather than blowing up
// the whole session view.
function entryForSlot(draft, exDef) {
  let entry = draft.entries.find((e) => e.exerciseId === exDef.id);
  if (!entry) {
    entry = blankEntry(exDef);
    draft.entries.push(entry);
    store.saveDraft(draft);
  }
  return entry;
}

// An entry records BOTH the slot it filled and the movement performed in it.
// The movement is what history keys on; the slot only says what was programmed
// today. measure/loadMode are denormalized so an old session still reads
// correctly if the registry later changes.
function blankEntry(exDef) {
  const mv = getMovement(exDef.movement);
  return {
    exerciseId: exDef.id,
    movementId: exDef.movement,
    name: exDef.name,
    variant: null,
    measure: mv ? mv.measure : "reps",
    loadMode: mv ? mv.loadMode : "total",
    sets: Array.from({ length: exDef.sets }, () => ({ weight: null, amount: null, role: "work", done: false })),
    pain: false,
    note: "",
    ...(exDef.adhoc ? { adhoc: true, prescription: exDef.prescription || null } : {}),
  };
}

// The slot definition behind an entry: the program's, or one added today.
function exDefFor(draft, exerciseId) {
  return ((draft && draft.extras) || []).find((x) => x.id === exerciseId) || findExercise(exerciseId);
}

// ---------------------------------------------------------------------------
// THE FOCUS STACK
//
// The session renders one open exercise at a time. Which one is `draft.activeId`
// — persisted, so closing the app mid-session brings you back to the lift you
// were on rather than the top of the list.
// ---------------------------------------------------------------------------

// Exercises, grouped so a ⇄ superset pair opens together.
function exerciseGroups(exercises) {
  const groups = [];
  const bySs = {};
  exercises.forEach((exDef, idx) => {
    const item = { exDef, idx };
    if (exDef.ss && bySs[exDef.ss]) { bySs[exDef.ss].push(item); return; }
    const group = [item];
    if (exDef.ss) bySs[exDef.ss] = group;
    groups.push(group);
  });
  return groups;
}

// Which set rows in this entry have something logged in them.
function entryProgress(draft, exDef) {
  const entry = (draft.entries || []).find((e) => e.exerciseId === exDef.id);
  const sets = (entry && entry.sets) || [];
  const total = sets.length || Number(exDef.sets) || 3;
  // Skipped on purpose is finished with — the stack moves past it.
  if (entry && entry.skipped) return { total, done: total, skipped: true };
  return { total, done: sets.filter((x) => x.done || isLogged(x)).length };
}

const groupDone = (draft, group) => group.every(({ exDef }) => {
  const p = entryProgress(draft, exDef);
  return p.total > 0 && p.done >= p.total;
});

// Where to open: the athlete's last choice if it's still in this day, otherwise
// the first group with work left, otherwise the last one.
function activeGroupIndex(groups, draft) {
  if (draft.activeId === CHECKIN_ID) return -1; // the check-in is open
  if (draft.activeId) {
    const i = groups.findIndex((g) => g.some(({ exDef }) => exDef.id === draft.activeId));
    if (i >= 0) return i;
  }
  const next = groups.findIndex((g) => !groupDone(draft, g));
  return next >= 0 ? next : groups.length - 1;
}

function openGroup(draft, groups, gi) {
  const group = groups[Math.max(0, Math.min(gi, groups.length - 1))];
  draft.activeId = group[0].exDef.id;
  store.saveDraft(draft);
  navigate("session");
}

// One line at the top of the session: how far in you are, without counting cards.
function sessionProgress(draft, groups, activeGroup) {
  const done = groups.filter((g) => groupDone(draft, g)).length;
  const pct = groups.length ? Math.round((done / groups.length) * 100) : 0;
  return el("div.session-progress", {}, [
    el("span.tiny.muted", { text: activeGroup < 0 ? "Check-in" : `Lift ${activeGroup + 1} of ${groups.length}` }),
    el("span.prog-track", {}, [el("span.prog-fill", { style: `width:${pct}%` })]),
    el("span.tiny.muted", { text: `${done} done` }),
  ]);
}

// The collapsed row: name, what it's asking for (or what you did), set dots.
function collapsedExercise(exDef, draft, groups, gi, timing = null) {
  const entry = (draft.entries || []).find((e) => e.exerciseId === exDef.id);
  const movementId = (entry && (entry.variant || entry.movementId)) || exDef.movement;
  const movement = getMovement(movementId);
  const prescription = prescriptionFor(exDef, movement);
  const measure = (movement && movement.measure) || prescription.measure;
  const info = measureInfo(measure);
  const progress = entryProgress(draft, exDef);
  const complete = progress.total > 0 && progress.done >= progress.total;

  // Done → what you actually did. Not done → what it's going to ask for.
  const logged = (entry && store.loggedSets(entry.sets)) || [];
  const sugg = complete || isCustomMovement(movementId) ? null : store.suggestion(movementId, prescription, {
    symptoms: store.liveCheckin(draft), flags: exDef.flags || [],
  });
  const load = complete
    ? topWorkingLoad(logged, movement)
    : sugg && sugg.weight != null ? sugg.weight : null;
  const amount = complete
    ? Math.max(0, ...logged.map((x) => setAmount(x) || 0))
    : (sugg && sugg.amount != null ? sugg.amount : prescription.max);
  const summary = progress.skipped
    ? "⤼ skipped"
    : (load != null ? `${load} × ` : "") + (measure === "reps" ? amount : `${amount}${info.unit}`);

  const dots = el("span.set-dots", {}, Array.from({ length: progress.total }, (_, i) =>
    el("span.dot" + (i < progress.done ? ".on" : ""))));

  const row = el("div.stack-row" + (complete ? ".done" : "") + (progress.skipped ? ".skipped" : "") + (entry && entry.pain ? ".has-pain" : ""), {
    role: "button", tabindex: 0,
    onclick: () => openGroup(draft, groups, gi),
  }, [
    dots,
    el("span.stack-name", {}, [
      el("span", { text: movementName(movementId, exDef.name) }),
      exDef.ss ? el("span.ss-badge.tiny", { text: "⇄ " + exDef.ss }) : null,
      exDef.adhoc ? el("span.added-badge.tiny", { text: "＋ added" }) : null,
    ]),
    el("span.stack-rx" + (complete && !progress.skipped ? ".done" : ""), { text: summary }),
    // What it'll cost — on the first row of a superset, for the pair.
    !complete && !progress.skipped
      ? el("span.stack-time", timing
        ? { text: "~" + fmtDuration(timing.block.totalSec), title: clockTitle(timing.block, groups[gi].length > 1) }
        : { text: exDef.ss ? "⇄" : "", title: exDef.ss ? "Timed with its superset partner" : "" })
      : null,
  ]);
  row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); row.click(); } });
  return row;
}

// Move to the next lift. The one control that makes a stack feel like a session
// rather than a list.
function advanceRow(draft, groups, gi) {
  const last = gi >= groups.length - 1;
  return el("div.advance-row", {}, [
    gi > 0 ? el("button.btn.ghost.small", { text: "‹ Previous", onclick: () => openGroup(draft, groups, gi - 1) }) : el("span"),
    last
      ? el("span.muted.tiny", { text: "Last one — finish below." })
      : el("button.btn.primary.small", { text: "Next lift ›", onclick: () => openGroup(draft, groups, gi + 1) }),
  ]);
}

// ---------------------------------------------------------------------------
// THE SESSION CLOCK
//
// Every lift carries an m:ss estimate, the session carries a finish time, and
// the lift you're on carries the time on the clock you'll be done with it —
// fixed when you open it, so it's a promise you can race, and only pushed out
// when you run past it. The model lives in timing.js; this is the wiring: what
// each slot asks for today, and what the log says it really takes.
// ---------------------------------------------------------------------------

// One slot's plan: the movement actually being done, the grid as it stands,
// the ramp-up still in front of a heavy barbell lift, and its logged pace.
function liftPlanFor(exDef, draft, cal) {
  const entry = draft ? (draft.entries || []).find((e) => e.exerciseId === exDef.id) : null;
  const movementId = (entry && (entry.variant || entry.movementId)) || exDef.movement;
  const movement = getMovement(movementId);
  const prescription = prescriptionFor(exDef, movement);
  const sets = entry && entry.sets.length ? entry.sets.length : Number(exDef.sets) || 3;
  // Ramp-ups cost time even though they never count — unless they're already
  // rows in the grid, where `sets` has counted them.
  let rampSets = 0;
  if (!(entry && entry.sets.some((x) => x.role === "ramp")) && !isCustomMovement(movementId)) {
    const sugg = store.suggestion(movementId, prescription, {
      symptoms: draft ? store.liveCheckin(draft) : null, flags: exDef.flags || [],
    });
    const w = sugg && sugg.weight != null ? sugg.weight : (!(entry && entry.variant) ? exDef.start : null);
    if (w != null) rampSets = store.rampFor(movementId, w, prescription.measure).length;
  }
  return liftPlan({
    prescription, restSec: restSeconds(exDef.rest), sets, rampSets,
    paceSec: cal.paceSec[movementId] || null,
  });
}

function planBlocks(groups, draft) {
  const cal = store.timingCalibration();
  const changeoverSec = cal.changeoverSec || DEFAULT_CHANGEOVER_SEC;
  return groups.map((group) => ({
    group,
    block: blockPlan(group.map(({ exDef }) => liftPlanFor(exDef, draft, cal)), { changeoverSec }),
  }));
}

// The ✓ stamps (ms) logged in a block so far.
function groupTicks(draft, group) {
  const out = [];
  for (const { exDef } of group) {
    const entry = (draft.entries || []).find((e) => e.exerciseId === exDef.id);
    for (const x of (entry && entry.sets) || []) {
      const t = x.done && x.doneAt ? Date.parse(x.doneAt) : NaN;
      if (Number.isFinite(t)) out.push(t);
    }
  }
  return out;
}

const groupKey = (group) => group[0].exDef.id;

function clockTitle(block, superset) {
  const how = block.fromHistory ? "paced from your log" : "estimated from sets, reps and rest";
  return `${superset ? "Both lifts, alternating" : "This lift"}: ${block.rounds} round${block.rounds === 1 ? "" : "s"}, ` +
    `~${fmtDuration(block.pace)} each, incl. ~${fmtDuration(block.changeoverSec)} to get set up (${how})`;
}

// The Today card and Program page: the day's lifts priced up, and — when a
// draft for this day is open — where it'll land.
function dayClock(day, draft) {
  const groups = exerciseGroups([...day.exercises, ...((draft && draft.extras) || [])]);
  const planned = planBlocks(groups, draft);
  const est = {}, estTitle = {};
  planned.forEach(({ group, block }) => {
    est[groupKey(group)] = "~" + fmtDuration(block.totalSec);
    estTitle[groupKey(group)] = clockTitle(block, group.length > 1);
  });
  const totalSec = sessionTotalSec(planned.map((p) => p.block));
  let doneBy = null;
  if (draft) {
    const activeGroup = activeGroupIndex(groups, draft);
    doneBy = sessionDoneBy(planned.map(({ group, block }, gi) => ({
      block, done: groupDone(draft, group), active: gi === activeGroup,
      startedAt: draftLiftStart(draft, group), ticks: groupTicks(draft, group),
    })), { startedAt: Date.parse(draft.startedAt) || null });
  }
  return { est, estTitle, totalSec, doneBy };
}

function draftLiftStart(draft, group) {
  const t = draft.liftStarts && Date.parse(draft.liftStarts[groupKey(group)]);
  return Number.isFinite(t) ? t : null;
}

// The session view's clock: plans fixed for this render, ticks read live.
let liveClock = null;
let clockTimer = null;

function sessionClock(draft, groups, activeGroup) {
  const blocks = planBlocks(groups, draft);
  // Opening a lift starts its clock — but only when you opened it (the stack
  // landing on the first lift while you're still on the bike isn't a start),
  // only before its first ✓, and only once: going back and forth between
  // lifts doesn't reset the promise.
  const active = activeGroup >= 0 ? groups[activeGroup] : null;
  if (active && draft.activeId && !groupDone(draft, active) && !groupTicks(draft, active).length && !draftLiftStart(draft, active)) {
    draft.liftStarts = { ...(draft.liftStarts || {}), [groupKey(active)]: new Date().toISOString() };
    store.saveDraft(draft);
  }
  return { draft, groups, activeGroup, blocks };
}

function startClock(clock) {
  liveClock = clock;
  paintClock();
  clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    if (currentRoute().path !== "session") { clearInterval(clockTimer); liveClock = null; return; }
    paintClock();
  }, 10000);
}

function paintClock() {
  if (!liveClock) return;
  const { draft, groups, activeGroup, blocks } = liveClock;
  const now = Date.now();
  const startedAt = Date.parse(draft.startedAt) || null;
  const state = blocks.map(({ group, block }, gi) => ({
    block, done: groupDone(draft, group), active: gi === activeGroup,
    startedAt: draftLiftStart(draft, group), ticks: groupTicks(draft, group),
  }));
  const anyTick = state.some((b) => b.ticks.length);
  // While the warm-up is still owed, the open lift can't start before it ends.
  const warmLeft = anyTick ? 0 : Math.max(0, WARMUP_SEC - (startedAt ? (now - startedAt) / 1000 : 0));

  const sessionEl = document.getElementById("session-eta");
  if (sessionEl) {
    clear(sessionEl);
    if (state.every((b) => b.done)) {
      sessionEl.append("⏱ Lifts done — ", el("b", { text: `cool-down ~${fmtMinutes(COOLDOWN_SEC)}` }), ", then finish below.");
    } else {
      const end = sessionDoneBy(state, { startedAt, now });
      sessionEl.append("⏱ Session done ≈ ", el("b", { text: fmtClock(end) }),
        el("span.muted", { text: ` · ~${fmtMinutes((end - now) / 1000)} left` + (warmLeft > 0 ? " incl. warm-up" : "") }));
    }
  }

  const liftEl = document.getElementById("lift-eta");
  const cur = activeGroup >= 0 ? state[activeGroup] : null;
  if (liftEl && cur && cur.block) {
    clear(liftEl);
    liftEl.title = clockTitle(cur.block, groups[activeGroup].length > 1);
    const superset = groups[activeGroup].length > 1;
    if (cur.done) {
      const last = Math.max(...cur.ticks, 0);
      liftEl.append(`⏱ ${superset ? "Pair" : "Lift"} done` + (last ? ` at ${fmtClock(last)}` : ""),
        el("span.muted", { text: ` · planned ~${fmtDuration(cur.block.totalSec)}` }));
    } else {
      const doneBy = blockDoneBy(cur.block, { startedAt: cur.startedAt, ticks: cur.ticks, now: now + warmLeft * 1000 });
      const promised = cur.startedAt ? cur.startedAt + cur.block.totalSec * 1000 : null;
      liftEl.append(`⏱ ~${fmtDuration(cur.block.totalSec)} · done ≈ `, el("b", { text: fmtClock(doneBy) }));
      if (promised && doneBy - promised > 60000) {
        liftEl.append(el("span.muted", { text: ` (${fmtDuration((doneBy - promised) / 1000)} over)` }));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// THE EXERCISE CARD
//
// Rebuilt around the three moments a card actually serves, because it had grown
// ten equally-weighted zones and the one number you came for was competing with
// a paragraph explaining it:
//
//   DECIDE   (~8× a session)  the prescription. Load, range, sets, RPE, and —
//                             new — what topping the range earns you.
//   LOG     (~30× a session)  the grid, the ✓, the one tap of effort.
//   CONSULT (a few × a month) why this lift, how it's cued, what the number was
//                             based on, what you did last time, the swap.
//
// Decide is a single block at the top, Log sits directly under it, and every
// Consult element folds behind one row of chips or the ⋯ menu. Nothing was
// dropped in the move.
// ---------------------------------------------------------------------------

// "8–12 reps", "45s", "30yd" — the range as a unit, not a bare number.
function rangeText(prescription, measure, info) {
  const min = prescription && prescription.min > 0 ? prescription.min : null;
  const max = prescription && prescription.max > 0 ? prescription.max : null;
  if (max == null) return "";
  const span = min != null && min !== max ? `${min}–${max}` : String(max);
  return measure === "reps" ? `${span} reps` : `${span}${info.unit}`;
}

// What changes on the bar at this step, per side. "+ 25" you can act on;
// "45 + 25 per side" you have to diff against what's already loaded.
function plateMove(step, barbell) {
  if (!barbell) return "";
  if (!step.side || !step.side.length) return "empty bar";
  const list = (a) => a.join(" + ");
  if (step.remove && step.remove.length) return `⇄ ${list(step.remove)} off, ${list(step.add)} on`;
  if (step.add && step.add.length) return `+ ${list(step.add)}`;
  return "as loaded";
}

function rampRow(step, move, right) {
  return el("div.ramp-row" + (step.work ? ".work" : "") + (step.swap ? ".swap" : ""), {}, [
    el("span.ramp-load", { text: String(step.load) }),
    el("span.ramp-move", { text: move }),
    el("span.ramp-reps", { text: right }),
  ]);
}

// A chip that opens one drawer under the strip. One open at a time: two open
// drawers is the pile-up this redesign exists to remove.
function drawerChip(strip, host, label, build) {
  let open = false;
  const btn = el("button.chip-btn", { text: label, "aria-expanded": "false" });
  btn.addEventListener("click", () => {
    const wasOpen = open;
    strip.querySelectorAll(".chip-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));
    clear(host);
    open = false;
    if (!wasOpen) {
      btn.setAttribute("aria-expanded", "true");
      host.appendChild(build());
      open = true;
    }
  });
  return btn;
}

function exerciseCard(exDef, draft, idx, session = {}) {
  const entry = entryForSlot(draft, exDef);
  if (entry.skipped) return skippedCard(exDef, draft, entry, idx);

  // The movement actually being performed here — the slot's default, or
  // whatever 🎲 landed on. Everything below reads from this, not from the slot.
  const movementId = entry.variant || entry.movementId || exDef.movement;
  const movement = getMovement(movementId);
  const prescription = prescriptionFor(exDef, movement);
  const measure = (movement && movement.measure) || prescription.measure;
  const info = measureInfo(measure);
  const target = prescription.max;
  const card = el("div.card.exercise");

  // Everything the engine can't know from history alone: how the joints this
  // lift leans on feel today, and whether the calendar says deload (#7, #8).
  const custom = isCustomMovement(movementId);
  const sugg = custom ? null : store.suggestion(movementId, prescription, {
    symptoms: session.symptoms || store.liveCheckin(draft),
    flags: exDef.flags || [],
    scheduledDeload: !!session.deload,
  });
  // A deload only counts as one if he actually takes it — the flag is confirmed
  // against what he logs when the session is saved.
  if (sugg && (sugg.action === "deload" || sugg.action === "ramp")) {
    entry.deload = true; entry.deloadTo = sugg.weight; entry.deloadReason = sugg.reason;
  } else { delete entry.deload; delete entry.deloadTo; delete entry.deloadReason; }
  // A deload week cuts volume as well as load, so take the set off the card
  // rather than asking him to remember to. Only before anything is logged, and
  // only once — he can always tap "+ set" back.
  if (sugg && sugg.dropSet && !entry.deloadTrimmed && entry.sets.length > 2 && !entry.sets.some(isLogged)) {
    entry.sets.pop();
    entry.deloadTrimmed = true;
    store.saveDraft(draft);
  }
  const last = store.lastPerformance(movementId);
  // What was last done in this SLOT, whatever it was. Context only — a barbell
  // incline number never becomes a dumbbell shoulder-press suggestion (#2).
  const slotLast = last ? null : store.lastPerformanceInSlot(exDef.id);

  // A movement with no history of its own can still be seeded from a related
  // one (#12). Never mixed into `sugg`: a seed is a guess, not a data point.
  const seed = sugg ? null : store.seedFor(movementId, prescription);
  // Performed before, but nothing in it the engine can read as a working set.
  // That is not a first session, and saying it is sends you hunting for a bug
  // in the wrong place.
  const unreadable = sugg ? null : store.unreadableHistory(movementId);
  const startWeight = sugg && sugg.weight != null
    ? sugg.weight
    : seed ? seed.weight
    : custom && last ? topWorkingLoad(store.loggedSets(last.sets), null)
    : unreadable && unreadable.load ? unreadable.load
    : (!entry.variant && exDef.start != null ? exDef.start : null);
  const startAmount = sugg && sugg.amount != null ? sugg.amount : target;

  // Variety swap: cycle through the main lift + its listed alternatives.
  const displayName = movementName(movementId, entry.variantName || exDef.name);
  const swapOptions = [exDef.movement, ...(exDef.alternatives || [])];
  const swapTo = (next) => {
    entry.variant = next === exDef.movement ? null : next;
    entry.movementId = next;
    entry.variantName = null;
    const mv = getMovement(next);
    if (mv) { entry.measure = mv.measure; entry.loadMode = mv.loadMode; }
    // Swapping to a two-limbs-at-once movement retires the harder-side tap.
    if (!(mv && mv.unilateral)) recordHarderSide(entry, null);
    store.saveDraft(draft);
    navigate("session");
  };
  const doSwap = () => swapTo(swapOptions[(swapOptions.indexOf(movementId) + 1) % swapOptions.length]);

  // ---- Header. Name, the flags that change how you lift it, and one ⋯ for the
  // things you do to an exercise a few times a month.
  const menu = el("details.ex-menu", {}, [
    el("summary.icon-btn", { html: "⋯", title: "More" }),
    el("div.menu-sheet", {}, [
      swapOptions.length > 1 ? el("button.menu-item", { text: "🎲  Swap for variety", onclick: doSwap }) : null,
      el("a.menu-item", {
        text: "▶  How-to video",
        href: "https://www.youtube.com/results?search_query=" + encodeURIComponent("how to " + displayName + " proper form"),
        target: "_blank", rel: "noopener",
      }),
      entry.sets.length > 1 ? el("button.menu-item", { text: "–  Remove a set", onclick: () => {
        entry.sets.pop(); store.saveDraft(draft); navigate("session");
      }}) : null,
      entry.variant ? el("button.menu-item", { text: "↩  Back to " + exDef.name, onclick: () => swapTo(exDef.movement) }) : null,
      exDef.adhoc
        ? el("button.menu-item", { text: "✕  Remove from today", onclick: () => removeExtra(draft, exDef, entry) })
        : el("button.menu-item", { text: "⤼  Skip it today", onclick: () => skipFlow(draft, entry, displayName) }),
      // A reset without waiting for the weekly review: drop to ~80% and climb
      // back one step a week. For when a lift's been ground up too hard, or
      // something got tweaked.
      sugg && sugg.ramp
        ? el("button.menu-item", { text: "✕  End the rebuild", onclick: async () => {
            if (!(await confirmDialog(`End the ${displayName} rebuild? The app goes back to normal progression from your last session.`, { okText: "End it" }))) return;
            store.clearOverride(movementId); navigate("session");
          }})
        : sugg && sugg.weight != null && store.canResetLift(movementId) ? el("button.menu-item", { text: "↺  Reset this lift", onclick: async () => {
            const plan = store.resetPlan(movementId);
            if (!plan) { toast("Nothing logged to reset from yet"); return; }
            if (!(await confirmDialog(`Reset ${displayName}? Drop to ${plan.schedule[0]} ${units()} and climb back to ${plan.to} over ${plan.weeks} weeks (${plan.schedule.join(" → ")}) — one step a week, easy reps, RPE 7 at most. A pain flag or a flare day holds the step.`, { okText: "Start the rebuild" }))) return;
            const res = store.resetLift(movementId);
            if (res.error) toast(res.error); else { toast("Rebuild set — week 1 starts now"); navigate("session"); }
          }}) : null,
    ]),
  ]);

  card.appendChild(el("div.ex-head", {}, [
    el("div.ex-idx", { text: String(idx + 1) }),
    el("div.ex-title", {}, [
      el("div.title-row", {}, [
        el("h3", { text: displayName }),
        exDef.ss ? el("span.ss-badge", { text: "⇄ " + exDef.ss }) : null,
        exDef.learn ? el("span.learn-badge", { text: "🎥" }) : null,
        exDef.adhoc ? el("span.added-badge", { text: "＋ added" }) : null,
      ]),
      el("p.muted.tiny", { text: exDef.target + (entry.variant ? " · swapped from " + exDef.name : "") }),
    ]),
    menu,
  ]));

  // ---- DECIDE. The load at a glance, the range it lives in, and the terms.
  const rx = el("div.rx");
  if (startWeight != null) {
    rx.appendChild(el("span.rx-load", { text: String(startWeight) }));
    rx.appendChild(el("span.rx-unit", { text: loadLabel(movement, units()) }));
    rx.appendChild(el("span.rx-x", { text: "×" }));
  }
  rx.appendChild(el("span.rx-range", { text: rangeText(prescription, measure, info) || `${startAmount ?? target}` }));
  card.appendChild(rx);

  // Sets, effort and rest were a single grey run-on line under the title. They
  // are three separate facts you act on, so they get three separate cells.
  card.appendChild(el("div.rx-stats", {}, [
    el("span.stat", {}, [el("b", { text: String(entry.sets.length) }), el("span", { text: "sets" })]),
    sugg && sugg.rpeCap
      ? el("span.stat", {}, [el("b", { text: "RPE ≤" + sugg.rpeCap }), el("span", { text: "easy" })])
      : el("span.stat", {}, [el("b", { text: "RPE " + exDef.rpe }), el("span", { text: rpeHint(exDef.rpe) })]),
    el("span.stat", {}, [el("b", { text: exDef.rest }), el("span", { text: "rest" })]),
  ]));

  const goal = progressionTerms(sugg, { movement, prescription, units: units() });
  if (goal) card.appendChild(el("p.rx-goal", { text: goal }));
  // The review's word on this lift, where he'll read it between sets.
  if (sugg && sugg.coachNote) card.appendChild(el("p.rx-coach-note", { text: "📝 Coach: " + sugg.coachNote }));

  // The engine's verdict at a glance; the full reasoning and the audit trail are
  // one tap away, where they belong — you read them when you doubt the number.
  const drawerHost = el("div.drawer-host");
  if (sugg) {
    const why = el("button.why-line", { "aria-expanded": "false" }, [
      el("span.q", { text: "?" }),
      el("span", { text: sugg.headline || "Why this number" }),
    ]);
    let open = false;
    why.addEventListener("click", () => {
      open = !open;
      why.setAttribute("aria-expanded", String(open));
      clear(drawerHost);
      if (open) {
        drawerHost.appendChild(el("div.drawer", {}, [
          el("p", { text: sugg.note }),
          sugg.basis ? el("p.tiny.muted", { text: sugg.basis }) : null,
        ]));
      }
    });
    card.appendChild(why);
  } else {
    // No history for THIS movement. A seed from a related lift (#12) reads as an
    // estimate; with nothing to seed from, coach the weight pick instead.
    const amountHint = measure === "reps" ? `${target} reps` : `${target}${info.unit}`;
    card.appendChild(custom
      ? el("p.rx-seed", { text: last
          ? `Your own addition — no auto-progression, so pick the load. ${relDay(last.date)} you did ${store.loggedSets(last.sets).map((x) => setText(movement, x)).join(", ")}.`
          : "Your own addition — log what you do and it keeps its own history. There's no auto-progression for custom exercises." })
      : seed
      ? el("p.rx-seed", { text: "≈ " + seed.note })
      : unreadable
        ? el("p.rx-seed.unreadable", { text:
            `You did this ${relDay(unreadable.date)} (${unreadable.text}), but nothing in that session counts as a working set, ` +
            `so there's nothing to progress from. ` +
            (unreadable.flagged
              ? `${unreadable.flagged} set${unreadable.flagged === 1 ? " is" : "s are"} flagged as a possible typo — fix or confirm ${unreadable.flagged === 1 ? "it" : "them"} on the Progress tab.`
              : `Tap a set's role badge to mark one as work.`) })
        : el("p.rx-seed", { text: `First time on ${entry.variant ? displayName : "this one"} — pick a weight where ${amountHint} is genuinely hard, with a rep or two left. I'll suggest the load from next session.` }));
  }

  // ---- CONSULT. One strip, one drawer at a time.
  const strip = el("div.chip-strip");
  const ramp = store.rampFor(movementId, startWeight, measure);
  const barbell = !!(movement && movement.implement === "barbell");
  if (ramp.length) {
    // The chip carries the loads, because that's what you glance at between
    // sets. The drawer carries the plates, in load order, saying what changes
    // at each step — a ramp you can build without stripping the bar twice.
    const label = "🔥 " + ramp.map((r) => r.load).join(" · ");
    strip.appendChild(drawerChip(strip, drawerHost, label, () => {
      const box = el("div.drawer");
      const rows = el("div.ramp-rows");
      const workSide = barbell && startWeight != null ? (plateStack(startWeight) || {}).side || [] : null;
      ramp.forEach((r, i) => rows.appendChild(rampRow(r, plateMove(r, barbell), `× ${r.amount}`)));
      if (workSide) {
        const toWork = stackDelta(ramp[ramp.length - 1].side || [], workSide);
        rows.appendChild(rampRow({ load: startWeight, work: true },
          plateMove({ add: toWork.add, remove: toWork.remove, swap: toWork.remove.length > 0, side: workSide }, true),
          "work"));
      }
      box.appendChild(rows);
      if (workSide) box.appendChild(el("p.tiny", { text: `Working set: ${stackText(startWeight)}` }));
      box.appendChild(el("p.tiny.muted", {
        text: barbell
          ? "Loaded so the plates go on and stay on — a ⇄ is the one place something comes back off. Warm-up sets: easy speed, stop each one well short. They're marked as ramp-ups and never count toward your progression."
          : "Warm-up sets, not working sets — easy speed, stop each one well short. They're marked as ramp-ups and never count toward your progression.",
      }));
      return box;
    }));
  }
  if (barbell && startWeight != null && !ramp.length) {
    strip.appendChild(drawerChip(strip, drawerHost, "🏋️ Plates", () => el("div.drawer", {}, [
      el("p", { text: stackText(startWeight) || "Enter a weight for the plate math." }),
    ])));
  }
  if (last) {
    strip.appendChild(drawerChip(strip, drawerHost, "📈 Last", () => {
      const setStr = store.loggedSets(last.sets).map((x) => setText(movement, x)).join(", ");
      const lastHarder = harderSide(last.entry);
      return el("div.drawer", {}, [
        el("p", { text: `${relDay(last.date)}: ${setStr || "—"}` }),
        lastHarder ? el("p.tiny.balance", { text: `⇄ ${harderSideLabel(lastHarder)} side was the harder one` }) : null,
        last.entry && last.entry.note ? el("p.tiny.muted", { text: `"${last.entry.note}"` }) : null,
      ]);
    }));
  } else if (slotLast && slotLast.movementId && slotLast.movementId !== movementId) {
    strip.appendChild(drawerChip(strip, drawerHost, "📈 This slot", () => {
      const prevMv = getMovement(slotLast.movementId);
      return el("div.drawer", {}, [el("p", {
        text: `${relDay(slotLast.date)} you did ${movementName(slotLast.movementId, slotLast.entry.name)} here ` +
          `(${store.loggedSets(slotLast.sets).map((x) => setText(prevMv, x)).join(", ")}) — different movement, so that weight isn't carried over.`,
      })]);
    }));
  }
  if (!exDef.adhoc) strip.appendChild(drawerChip(strip, drawerHost, "📋 Cues", () => {
    const box = el("div.drawer");
    if (entry.variant) {
      box.appendChild(el("p", { text: `You swapped to ${displayName} — it fills the same slot as ${exDef.name}. The flags are why this slot is in your program.` }));
    } else {
      if (exDef.why) box.appendChild(el("p", { text: exDef.why }));
      if (exDef.cues && exDef.cues.length) box.appendChild(el("ul.cues", {}, exDef.cues.map((c) => el("li", { text: c }))));
      if (exDef.techNote) box.appendChild(el("p.tiny.muted", { text: "🎥 " + exDef.techNote }));
    }
    if (exDef.flags && exDef.flags.length) {
      box.appendChild(el("div.flags", {}, exDef.flags.map((f) => el("span.flag", { text: FLAG_LABELS[f] || f }))));
    }
    const altNames = alternativeNames(exDef);
    if (altNames.length) box.appendChild(el("p.tiny.muted", { text: "Swaps: " + altNames.join(" · ") }));
    if (exDef.ss) box.appendChild(el("p.tiny.muted", { text: `Optional superset (${exDef.ss}) — pair with the other ⇄ ${exDef.ss} move if you can hold both, otherwise straight sets.` }));
    return box;
  }));
  card.appendChild(strip);
  card.appendChild(drawerHost);

  // ---- LOG. Directly under the prescription, where it should always have been.
  const badges = [];
  const effortHost = el("div.effort");
  const ctx = {
    exDef, movement, measure, info, draft, entry, badges,
    unilateral: !!(movement && movement.unilateral),
    phWeight: startWeight, phAmount: startAmount,
    refreshRoles: () => {},
  };
  ctx.refreshRoles = () => {
    applyInferredRoles(entry.sets, prescription, movement);
    badges.forEach((b, i) => paintRoleBadge(b, entry.sets[i]));
    renderEffort(effortHost, ctx);
  };

  const setsWrap = el("div.sets");
  setsWrap.appendChild(el("div.set-row.set-header", {}, [
    el("span.set-col", { text: "Set" }),
    el("span.set-col", { text: loadLabel(movement, units()) }),
    el("span.set-col", { text: info.short }),
    el("span.set-col", { text: "Role" }),
    el("span.set-col", { text: "✓" }),
  ]));
  entry.sets.forEach((setData, si) => setsWrap.appendChild(setRow(ctx, setData, si)));
  card.appendChild(setsWrap);
  card.appendChild(effortHost);
  ctx.refreshRoles();

  // ---- Tools. What's left is exceptions: another set, a note, a pain flag.
  const noteHost = el("div.note-host");
  const showNote = () => {
    clear(noteHost);
    noteHost.appendChild(el("textarea.input.note-input", {
      rows: 2, placeholder: "form cues, how it felt, tweaks…", value: entry.note || "",
      oninput: (e) => { entry.note = e.target.value; store.saveDraft(draft); },
    }));
    noteHost.firstChild.focus();
  };
  const painBtn = el("button.btn.ghost.small" + (entry.pain ? ".on" : ""), {
    text: "⚠︎ pain",
    onclick: () => {
      entry.pain = !entry.pain;
      store.saveDraft(draft);
      painBtn.classList.toggle("on", entry.pain);
      card.classList.toggle("has-pain", entry.pain);
    },
  });
  card.appendChild(el("div.set-tools", {}, [
    el("button.btn.ghost.small", { text: "+ set", onclick: () => {
      entry.sets.push({ weight: entry.sets.at(-1)?.weight ?? null, amount: null, role: "work", done: false });
      store.saveDraft(draft); navigate("session");
    }}),
    el("button.btn.ghost.small", { text: "✎ note", onclick: showNote }),
    painBtn,
    el("button.btn.ghost.small", { text: "🩹 tweaked", title: "I tweaked something — add it to the injury list", onclick: () => tweakFlow(draft, entry, exDef, displayName) }),
    exDef.adhoc ? null : el("button.btn.ghost.small", { text: "⤼ skip", title: "Skip this one today, on purpose", onclick: () => skipFlow(draft, entry, displayName) }),
  ]));
  card.appendChild(noteHost);
  if (entry.note) showNote();
  if (entry.pain) card.classList.add("has-pain");

  return card;
}

// ---- Skipped on purpose --------------------------------------------------------
// Not the same as left blank. A skip carries the why ("cable station taken",
// "knee said no"), and the coach report reads it: a slot that keeps getting
// skipped for the same reason is a program change asking to be made.
const SKIP_REASONS = ["Equipment taken", "Out of time", "Pain / injury", "Too gassed", "Did it elsewhere"];

function skipDialog(name) {
  return new Promise((resolve) => {
    const input = el("input.input", { type: "text", placeholder: "Or type a reason…", maxlength: 120 });
    const overlay = el("div.modal-overlay", { onclick: (e) => { if (e.target === overlay) done(null); } });
    const go = el("button.btn.primary", { text: "Skip it", onclick: () => done(input.value.trim()) });
    const sync = () => { go.disabled = !input.value.trim(); };
    sync();
    input.addEventListener("input", sync);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) done(input.value.trim()); });
    overlay.appendChild(el("div.modal", {}, [
      el("p.modal-msg", { text: `Skip ${name} today — why?` }),
      el("div.reason-chips", {}, SKIP_REASONS.map((r) =>
        el("button.chip-btn", { text: r, onclick: () => done(r) }))),
      el("div.modal-field", {}, [input]),
      el("div.modal-actions", {}, [el("button.btn.ghost", { text: "Cancel", onclick: () => done(null) }), go]),
    ]));
    document.body.appendChild(overlay);
    function done(v) { overlay.remove(); resolve(v || null); }
  });
}

async function skipFlow(draft, entry, name) {
  const reason = await skipDialog(name);
  if (!reason) return;
  entry.skipped = true;
  entry.skipReason = reason;
  // Move on: the next lift with work left opens, exactly as finishing one would
  // — forward from here first, so a skip mid-session doesn't bounce you back up.
  const day = PROGRAM.days.find((d) => d.id === draft.dayId);
  const groups = exerciseGroups([...((day && day.exercises) || []), ...(draft.extras || [])]);
  const here = groups.findIndex((g) => g.some(({ exDef }) => exDef.id === entry.exerciseId));
  const order = [...groups.slice(here + 1), ...groups.slice(0, Math.max(0, here))];
  const next = order.find((g) => !groupDone(draft, g));
  draft.activeId = next ? next[0].exDef.id : entry.exerciseId;
  store.saveDraft(draft);
  toast(`Skipped — ${reason}`);
  navigate("session");
}

// A skipped lift's open card: what was skipped, why, and the way back.
function skippedCard(exDef, draft, entry, idx) {
  const movementId = entry.variant || entry.movementId || exDef.movement;
  const name = movementName(movementId, entry.variantName || exDef.name);
  const logged = store.loggedSets(entry.sets);
  return el("div.card.exercise.skipped", {}, [
    el("div.ex-head", {}, [
      el("div.ex-idx", { text: String(idx + 1) }),
      el("div.ex-title", {}, [
        el("div.title-row", {}, [el("h3", { text: name })]),
        el("p.muted.tiny", { text: exDef.target }),
      ]),
    ]),
    el("p.skip-reason", { text: "⤼ Skipped on purpose — " + (entry.skipReason || "no reason given") }),
    logged.length ? el("p.tiny.muted", { text: `Cut short after ${logged.length} set${logged.length === 1 ? "" : "s"} — those still count.` }) : null,
    el("div.set-tools", {}, [
      el("button.btn.ghost.small", { text: "↩ Undo skip", onclick: () => {
        delete entry.skipped; delete entry.skipReason;
        draft.activeId = exDef.id;
        store.saveDraft(draft); navigate("session");
      }}),
      el("button.btn.ghost.small", { text: "✎ Change reason", onclick: async () => {
        const reason = await skipDialog(name);
        if (!reason) return;
        entry.skipReason = reason; store.saveDraft(draft); navigate("session");
      }}),
    ]),
  ]);
}

// ---- Added on the day -----------------------------------------------------------
// The program is the plan, not a cage. Anything from the registry can be added
// (it keeps its own history and gets the engine's prescription), or a name typed
// in for something the registry doesn't know.
const PICKER_LIMIT = 60;

function pickerOptions() {
  const registry = Object.values(MOVEMENTS).map((mv) => ({
    id: mv.slug, name: mv.name, meta: [mv.implement, String(mv.pattern || "").replace(/-/g, " ")].filter(Boolean).join(" · "),
  }));
  const custom = store.loggedMovementIds().filter(isCustomMovement).map((id) => ({
    id, name: movementName(id), meta: "custom",
  }));
  return [...custom, ...registry].sort((a, b) => a.name.localeCompare(b.name));
}

function addExerciseDialog() {
  return new Promise((resolve) => {
    const all = pickerOptions();
    const input = el("input.input", { type: "search", placeholder: "Search, or type a new exercise…", autocomplete: "off" });
    const list = el("div.picker-list");
    const overlay = el("div.modal-overlay", { onclick: (e) => { if (e.target === overlay) done(null); } });
    const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const paint = () => {
      clear(list);
      const q = input.value.replace(/\s+/g, " ").trim();
      const words = norm(q).split(" ").filter(Boolean);
      const hits = all.filter((o) => { const hay = norm(o.name + " " + o.meta); return words.every((w) => hay.includes(w)); });
      if (q && !all.some((o) => norm(o.name) === norm(q))) {
        list.appendChild(el("button.picker-item.custom", { onclick: () => done({ id: customMovementId(q), name: q }) }, [
          el("span", { text: `＋ Add “${q}”` }),
          el("span.muted.tiny", { text: "custom exercise" }),
        ]));
      }
      hits.slice(0, PICKER_LIMIT).forEach((o) => list.appendChild(el("button.picker-item", { onclick: () => done(o) }, [
        el("span", { text: o.name }),
        el("span.muted.tiny", { text: o.meta }),
      ])));
      if (hits.length > PICKER_LIMIT) list.appendChild(el("p.muted.tiny.picker-more", { text: `${hits.length - PICKER_LIMIT} more — keep typing to narrow it down` }));
      if (!q && !hits.length) list.appendChild(el("p.muted.small", { text: "Type a name to add your own." }));
    };
    input.addEventListener("input", paint);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const first = list.querySelector(".picker-item"); if (first) first.click(); }
    });
    overlay.appendChild(el("div.modal.picker", {}, [
      el("p.modal-msg", { text: "Add an exercise to today" }),
      input,
      list,
      el("div.modal-actions", {}, [el("button.btn.ghost", { text: "Cancel", onclick: () => done(null) })]),
    ]));
    document.body.appendChild(overlay);
    paint();
    input.focus();
    function done(v) { overlay.remove(); resolve(v); }
  });
}

async function addExerciseFlow(draft) {
  const pick = await addExerciseDialog();
  if (!pick || !pick.id) return;
  const mv = getMovement(pick.id);
  // A movement the program already uses brings its slot's terms with it — the
  // range, effort, rest and injury flags were chosen for it on purpose.
  const slot = mv ? allExercises().find((e) => e.movement === mv.slug) : null;
  const exDef = {
    id: "x" + Date.now().toString(36),
    adhoc: true,
    movement: pick.id,
    name: mv ? mv.name : movementName(pick.id, pick.name),
    target: slot ? `${slot.target} · added today` : "Added today",
    sets: slot ? slot.sets : 3,
    prescription: prescriptionFor(slot, mv),
    rpe: slot ? slot.rpe : "8",
    rest: slot ? slot.rest : "90s",
    flags: slot ? (slot.flags || []) : [],
    alternatives: [],
  };
  draft.extras = [...(draft.extras || []), exDef];
  draft.entries.push(blankEntry(exDef));
  draft.activeId = exDef.id;
  store.saveDraft(draft);
  toast(`Added ${exDef.name}`);
  navigate("session");
}

async function removeExtra(draft, exDef, entry) {
  if (store.loggedSets(entry.sets).length &&
    !(await confirmDialog(`Remove ${exDef.name} from today? Its logged sets go with it.`, { okText: "Remove", danger: true }))) return;
  draft.extras = (draft.extras || []).filter((x) => x.id !== exDef.id);
  draft.entries = draft.entries.filter((e) => e.exerciseId !== exDef.id);
  if (draft.activeId === exDef.id) draft.activeId = null;
  store.saveDraft(draft);
  navigate("session");
}

// "RPE 8" means nothing on its own to anyone who hasn't memorised the scale.
// The program prescribes in RPE; the athlete thinks in reps left in the tank.
function rpeHint(rpe) {
  const rir = targetRir(rpe);
  return rir == null ? "effort" : `${rir} in the tank`;
}

// How one logged set reads in a list: "165×8↗", "L 50×10 · R 55×10 @9".
// Sides only appear when they were logged apart; the RPE only when it was given.
function setText(movement, set) {
  return formatSet(movement, set) + roleGlyph(set) + effortGlyph(set);
}

// Ramp-ups and back-offs are marked so a glance at a set list shows what was
// actually work. Work sets carry no glyph — they're the common case.
function roleGlyph(set) {
  if (set && set.failed) return "✗";
  const r = roleOf(set);
  return r === "ramp" ? "↗" : r === "backoff" ? "↘" : "";
}

// What the role you just picked means for the engine, said once, on the tap.
const ROLE_TOASTS = {
  ramp: "Ramp-up — ignored by the next suggestion",
  work: "Working set — this is what the suggestion reads",
  backoff: "Back-off — counted as fatigue, not as your working load",
};

const ROLE_TITLES = {
  ramp: "Ramp-up set — doesn't count toward progression",
  work: "Working set — this is what the load suggestion reads",
  backoff: "Back-off set — counted as fatigue, not as the working load",
};

function paintRoleBadge(badge, setData) {
  const role = roleOf(setData);
  badge.textContent = roleLabel(setData);
  badge.dataset.role = setData && setData.failed ? "failed" : role;
  badge.title = setData && setData.failed
    ? "Failed opener — you started here and had to come down. Tap to change."
    : ROLE_TITLES[role] + ". Tap to change.";
  badge.classList.toggle("locked", !!(setData && setData.roleLocked));
}

function setRow(ctx, setData, si) {
  const { info, draft, entry, badges } = ctx;
  const row = el("div.set-row");
  row.appendChild(el("span.set-col.set-num", { text: String(si + 1) }));

  const write = (patch) => {
    Object.assign(setData, patch);
    delete setData.confirmed;
    store.saveDraft(draft);
    ctx.refreshRoles();
  };
  const wInput = el("input.set-input", {
    type: "number", inputmode: "decimal",
    placeholder: ctx.phWeight != null ? String(ctx.phWeight) : "–",
    value: setData.weight ?? "",
    oninput: (e) => write({ weight: e.target.value === "" ? null : Number(e.target.value) }),
  });
  const aInput = el("input.set-input", {
    type: "number", inputmode: info.inputmode,
    placeholder: ctx.phAmount != null ? String(ctx.phAmount) : "–",
    value: setAmount(setData) ?? "",
    oninput: (e) => write({ amount: e.target.value === "" ? null : Number(e.target.value) }),
  });
  // Sanity-check on commit (blur/enter), never mid-keystroke: 140 × 120 is a
  // typo worth catching, but "1" on the way to "12" is not (#4).
  const recheck = () => checkSet(ctx, setData, { weight: wInput, amount: aInput });
  wInput.addEventListener("change", recheck);
  aInput.addEventListener("change", recheck);

  row.appendChild(el("span.set-col", {}, [wInput]));
  row.appendChild(el("span.set-col", {}, [aInput]));

  // Tapping the badge cycles the role and locks it, so inference stops
  // overwriting your call. A silent relabel isn't enough — the role decides
  // whether this set feeds the next suggestion at all, so say what it did.
  const badge = el("button.role-badge", {
    onclick: () => {
      setData.role = nextRole(roleOf(setData));
      setData.roleLocked = true;
      delete setData.failed;
      store.saveDraft(draft);
      paintRoleBadge(badge, setData);
      ctx.refreshRoles();
      toast(ROLE_TOASTS[roleOf(setData)]);
    },
  });
  badges[si] = badge;
  paintRoleBadge(badge, setData);
  row.appendChild(el("span.set-col", {}, [badge]));

  const check = el("button.set-check", { html: setData.done ? "✓" : "", "aria-label": "mark set done" });
  if (setData.done) check.classList.add("on");
  check.addEventListener("click", () => {
    setData.done = !setData.done;
    check.classList.toggle("on", setData.done);
    check.innerHTML = setData.done ? "✓" : "";
    // When the tick happened. Nothing in the app reads this to coach you — it
    // exists so the coach report can say how long an exercise actually took,
    // which is the only honest way to answer "where is there room for one more
    // thing?" on a 50-minute lunch break. Untick clears it: a stale stamp is
    // worse than none.
    if (setData.done) setData.doneAt = new Date().toISOString();
    else delete setData.doneAt;
    // Ticking a blank row means "did what it said": copy the previous set's
    // values (what you actually just did), so the set counts as logged and the
    // effort question appears. The greyed-out placeholder only when there's no
    // previous value to copy (first set, or the previous set was left blank).
    if (setData.done) {
      const prev = si > 0 ? entry.sets[si - 1] : null;
      if (setData.weight == null) {
        const pw = setLoad(prev);
        const w = pw != null ? pw : ctx.phWeight;
        if (w != null) { setData.weight = w; wInput.value = w; }
      }
      if (setAmount(setData) == null) {
        const pa = setAmount(prev);
        const a = pa != null ? pa : ctx.phAmount;
        if (a != null) { setData.amount = a; aInput.value = a; }
      }
    }
    store.saveDraft(draft);
    ctx.refreshRoles();
    if (setData.done) startRest(restSeconds(ctx.exDef && ctx.exDef.rest));
    paintClock();
  });
  row.appendChild(el("span.set-col", {}, [check]));
  return row;
}

// ---- Effort (#5) ------------------------------------------------------------
// One tap, on the last working set only — that's where the signal is, and a
// 50-minute session can't afford a question after every set. Re-rendered
// whenever roles change, so the chips follow the set that is currently "last
// working" as you log.
function renderEffort(host, ctx) {
  clear(host);
  const { entry, exDef } = ctx;
  const lastWork = lastWorkingIndex(entry.sets);
  const indices = entry.sets
    .map((s, i) => i)
    .filter((i) => i === lastWork || hasEffort(entry.sets[i]));
  if (!indices.length) return;
  indices.forEach((i) => host.appendChild(effortRow(ctx, i, i === lastWork)));
  if (ctx.unilateral) host.appendChild(harderSideRow(ctx));
  const wanted = targetRir(exDef && exDef.rpe);
  host.appendChild(el("p.muted.tiny", {
    text: wanted != null
      ? `Optional. Programmed RPE ${exDef.rpe} ≈ ${wanted} left in the tank — logging it is what lets the app tell "too light" from "at your limit".`
      : "Optional — how many more reps you could have done on that set.",
  }));
}

// The one left/right question worth a tap (#6): which side gave out first.
// Not per-side weights and reps — you load both sides the same and match the
// reps to the weaker one, so those numbers would read identical every session.
// Which side was the hard one is the part that actually moves.
function harderSideRow(ctx) {
  const { entry, draft } = ctx;
  const current = harderSide(entry);
  const chips = el("div.effort-chips", {}, HARDER_SIDES.map((side) => el("button", {
    class: "chip" + (current === side ? " on" : ""),
    text: side, title: `The ${SIDE_LABELS[side]} side was the harder one — tap again to clear`,
    onclick: () => {
      recordHarderSide(entry, current === side ? null : side);
      store.saveDraft(draft);
      ctx.refreshRoles();
    },
  })));
  return el("div.effort-row", {}, [
    el("div.effort-head", {}, [
      el("span.effort-label", { text: "Harder side" }),
      el("span.muted.tiny", { text: "if one gave out first" }),
    ]),
    chips,
    el("span.effort-read", { text: current ? `${harderSideLabel(current)} was harder` : "sides felt even" }),
  ]);
}

function effortRow(ctx, si, isLastWorking) {
  const { entry, draft } = ctx;
  const setData = entry.sets[si];
  const current = setRir(setData);
  const readout = el("span.effort-read", { text: current == null ? "not logged" : effortLabel(setData) });

  const chips = el("div.effort-chips", {}, RIR_CHOICES.map((rir) => el("button", {
    class: "chip" + (current === rir ? " on" : ""),
    text: RIR_LABELS[rir], title: RIR_HINTS[rir],
    onclick: () => {
      // Tapping the chip that's already on clears it — nothing is ever stuck.
      recordEffort(setData, current === rir ? null : rir);
      store.saveDraft(draft);
      ctx.refreshRoles();
    },
  })));

  // "Reps left in the tank" is the plain-language version of RPE. On a timed or
  // measured hold there are no reps to leave, so ask how much more he had.
  const question = ctx.measure === "reps" ? "reps left in the tank" : "how much more you had in you";
  return el("div.effort-row", {}, [
    el("div.effort-head", {}, [
      el("span.effort-label", { text: `Set ${si + 1} — ${question}` }),
      isLastWorking ? el("span.muted.tiny", { text: "last working set" }) : null,
    ]),
    chips,
    readout,
  ]);
}

// Warn, never block: the athlete is the authority on what he just did, so every
// check is one tap from "yes, that's right".
const WARNING_FIELDS = { "high-amount": "amount", "amount-jump": "amount", "high-weight": "weight", "load-jump": "weight" };

async function checkSet(ctx, setData, inputs) {
  if (setData.confirmed) return;
  const warning = validateSet(ctx.movement, setData, store.movementBests(ctx.entry.movementId))[0];
  if (!warning) { delete setData.suspect; return; }
  const keep = await confirmDialog(warning.message, { okText: "Yes, that's right", cancelText: "Let me fix it" });
  if (keep) {
    setData.confirmed = true;
    delete setData.suspect;
  } else {
    const field = WARNING_FIELDS[warning.code] || "amount";
    setData[field] = null;
    const input = inputs[field];
    if (input) { input.value = ""; input.focus(); }
  }
  store.saveDraft(ctx.draft);
  ctx.refreshRoles();
}

function warmItem(w) {
  return el("li.warm-item", {}, [
    el("span.warm-name", { text: w.name }),
    el("span.muted.small", { text: w.detail }),
  ]);
}

async function finishSession(draft, day) {
  const logged = draft.entries.some((e) => e.skipped || e.sets.some((s) => isLogged(s) || s.done));
  if (!logged) {
    if (!(await confirmDialog("Nothing was logged yet. Save an empty session anyway?", { okText: "Save empty" }))) return;
  }
  const session = {
    date: draft.date,
    completedAt: new Date().toISOString(),
    dayId: draft.dayId,
    dayName: draft.dayName,
    ...store.checkinRecord(draft),
    metrics: draft.metrics || {},
    entries: draft.entries.map((e) => {
      const movementId = e.variant || e.movementId;
      const mv = getMovement(movementId);
      const prescription = e.adhoc && e.prescription && (!mv || e.prescription.measure === mv.measure)
        ? e.prescription
        : prescriptionFor(exDefFor(draft, e.exerciseId), mv);
      const sets = e.sets.filter(isLogged);
      applyInferredRoles(sets, prescription, mv);
      // Anything still implausible and unconfirmed is flagged rather than
      // silently kept — the history view offers a one-tap correction (#4).
      const bests = store.movementBests(movementId);
      sets.forEach((set) => {
        if (set.confirmed) return;
        const warning = validateSet(mv, set, bests)[0];
        if (warning) set.suspect = warning.code; else delete set.suspect;
      });
      // A deload is only recorded if he took it. Suggesting one and then
      // loading the bar up anyway is a normal session, and the chart should
      // read it as one (#8).
      const tookDeload = !!e.deload && e.deloadTo != null &&
        (topWorkingLoad(sets, mv) == null || topWorkingLoad(sets, mv) <= e.deloadTo * 1.02);
      return {
        exerciseId: e.exerciseId,
        movementId,
        name: e.name,
        deload: tookDeload || undefined,
        deloadReason: (tookDeload && e.deloadReason) || undefined,
        variant: e.variant || null,
        variantName: e.variantName || null,
        prescription,
        measure: (mv && mv.measure) || e.measure || "reps",
        loadMode: (mv && mv.loadMode) || e.loadMode || "total",
        harderSide: harderSide(e),
        pain: e.pain,
        tweaked: e.tweaked || undefined,
        note: e.note,
        adhoc: e.adhoc || undefined,
        skipped: e.skipped || undefined,
        skipReason: (e.skipped && e.skipReason) || undefined,
        sets,
      };
    }),
    notes: draft.notes,
  };
  store.addSession(session);
  clearRest();
  pickedDayId = null; // done — Today goes back to the calendar's suggestion
  toast("Workout saved 💪");
  navigate("history");
}

// ---- Rest timer (floating) --------------------------------------------------
let restState = { end: 0, interval: null, duration: 90 };
// The running rest is persisted (end time, not seconds left) so closing the
// app, iOS reloading the PWA, or a hop to another screen doesn't lose it —
// reopening picks the countdown up where the wall clock says it should be.
const REST_KEY = "gymtools.rest";
function saveRest() {
  try { localStorage.setItem(REST_KEY, JSON.stringify({ end: restState.end, duration: restState.duration })); } catch (e) { /* ignore */ }
}
function clearRest() {
  clearInterval(restState.interval);
  restState.end = 0;
  try { localStorage.removeItem(REST_KEY); } catch (e) { /* ignore */ }
  const bar = document.getElementById("rest-timer");
  if (bar) bar.classList.remove("active");
}
function runRest() {
  const bar = document.getElementById("rest-timer");
  if (bar) bar.classList.add("active");
  tickRest();
  clearInterval(restState.interval);
  restState.interval = setInterval(tickRest, 250);
}
// Pick a persisted rest back up. One that ran out while the app was closed is
// dropped quietly — no stale beep on launch.
function resumeRest() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(REST_KEY) || "null"); } catch (e) { saved = null; }
  if (!saved || !(saved.end > Date.now())) { if (saved) clearRest(); return; }
  restState.end = saved.end;
  restState.duration = saved.duration || 90;
  runRest();
}
function adjustRest(ms) {
  restState.end += ms;
  saveRest();
  tickRest();
}
// The prescribed rest for the exercise wins; the setting is the fallback for
// anything that doesn't prescribe one (issue: every set rested 90s).
function startRest(sec) {
  const s = (Number(sec) > 0 ? Math.round(Number(sec)) : null) || store.getSettings().restTimerDefault || 90;
  restState.duration = s;
  restState.end = Date.now() + s * 1000;
  saveRest();
  runRest();
}
function tickRest() {
  const bar = document.getElementById("rest-timer");
  if (!bar) return;
  const remain = Math.max(0, restState.end - Date.now());
  const label = bar.querySelector(".rest-label");
  const fill = bar.querySelector(".rest-fill");
  const secs = Math.ceil(remain / 1000);
  if (label) label.textContent = `Rest ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  if (fill) fill.style.width = Math.min(100, 100 * remain / (restState.duration * 1000)) + "%";
  if (remain <= 0) {
    clearRest();
    if (store.getSettings().sound) beep();
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
  }
}
function mountRestTimer() {
  if (document.getElementById("rest-timer")) return;
  const bar = el("div", { id: "rest-timer", class: "rest-timer" }, [
    el("div.rest-fill"),
    el("div.rest-body", {}, [
      el("span.rest-label", { text: "Rest" }),
      el("div.rest-btns", {}, [
        el("button.rest-adj", { text: "-15", onclick: () => adjustRest(-15000) }),
        el("button.rest-adj", { text: "+15", onclick: () => adjustRest(15000) }),
        el("button.rest-adj", { text: "skip", onclick: () => adjustRest(Date.now() - restState.end) }),
      ]),
    ]),
  ]);
  document.body.appendChild(bar);
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; g.gain.value = 0.05;
    o.start(); o.stop(ctx.currentTime + 0.18);
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// MOBILITY (Loosen up)
// ---------------------------------------------------------------------------
route("mobility", () => {
  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [
    el("button.icon-btn", { html: "&larr;", title: "Back", onclick: () => navigate("today") }),
    el("h1.subhead-title", { text: MOBILITY_ROUTINE.name }),
  ]));
  view.appendChild(el("div.card", {}, [
    el("p", { text: MOBILITY_ROUTINE.blurb }),
  ]));
  const list = el("ol.mobility-list");
  MOBILITY_ROUTINE.steps.forEach((s) => {
    list.appendChild(el("li.mobility-item", {}, [
      el("div", {}, [
        el("span.warm-name", { text: s.name }),
        el("span.muted.small", { text: s.detail }),
      ]),
      el("a.icon-btn", { html: "▶", title: "How-to",
        href: "https://www.youtube.com/results?search_query=" + encodeURIComponent(s.name + " stretch how to"),
        target: "_blank", rel: "noopener" }),
    ]));
  });
  view.appendChild(el("div.card", {}, [list]));
  view.appendChild(el("p.muted.small.center", { text: "Give the right side extra time. Consistency beats intensity here." }));
  render(view);
});

// ---------------------------------------------------------------------------
// COACH REPORT (the bridge to Claude)
// ---------------------------------------------------------------------------
route("report", () => {
  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [
    el("button.icon-btn", { html: "&larr;", title: "Back", onclick: () => navigate("settings") }),
    el("h1.subhead-title", { text: "Coach report" }),
  ]));
  const text = store.coachReport();
  view.appendChild(el("div.card", {}, [
    el("p.muted.small", { text: "This is how your data reaches Claude. Copy it, paste it into a Claude conversation, and ask for a program update — roughly every 4 weeks, or whenever something stalls or hurts." }),
    el("button.btn.primary.full", { text: "📋 Copy to clipboard", onclick: () => copyText(text) }),
    el("pre.report", { text }),
  ]));
  render(view);
});

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied — paste it into a Claude chat");
  } catch (e) {
    const ta = el("textarea", { value: text });
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand("copy"); toast("Copied"); }
    catch (e2) { toast("Select the text below and copy manually"); }
    ta.remove();
  }
}

// ---------------------------------------------------------------------------
// PROGRAM (browse)
// ---------------------------------------------------------------------------
route("program", (param) => {
  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [
    el("h1.subhead-title", { text: "Your program" }),
  ]));
  view.appendChild(el("p.muted", { text: PROGRAM.name + " · updated " + PROGRAM.updated }));

  // principles
  const princ = el("details.card.principles");
  princ.appendChild(el("summary", { text: "How this program is built (worth a read)" }));
  PRINCIPLES.forEach((p) => princ.appendChild(el("div.princ", {}, [
    el("strong", { text: p.t }), el("p.muted.small", { text: p.d }),
  ])));
  view.appendChild(princ);

  // day tabs
  const tabs = el("div.tabs");
  PROGRAM.days.forEach((d) => {
    const active = (param || PROGRAM.days[0].id) === d.id;
    tabs.appendChild(el("button", { class: "tab" + (active ? " active" : ""), text: `Day ${d.id}`, onclick: () => navigate("program/" + d.id) }));
  });
  view.appendChild(tabs);

  const day = PROGRAM.days.find((d) => d.id === (param || "A")) || PROGRAM.days[0];
  view.appendChild(el("div.card.day-head", {}, [
    el("h2", { text: day.name }),
    el("p.muted", { text: day.focus }),
    el("p.muted.small", { text: dayScheduleLabel(day) }),
    day.optional && day.note ? el("p.optional-note", { text: "🎈 " + day.note }) : null,
    // Any day, any time — you don't have to wait for its slot on the calendar.
    el("button.btn.primary.full", { text: "Start this workout", onclick: () => startOrResume(day) }),
  ]));
  view.appendChild(collapsible("🔥 Warm-up", day.warmup.map(warmItem), false));
  day.exercises.forEach((e, i) => view.appendChild(programExercise(e, i)));
  view.appendChild(collapsible("🧘 Cool-down", day.cooldown.map(warmItem), false));

  render(view);
});

function dayScheduleLabel(day) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `Scheduled: ${names[day.dow]} · ≈ ${fmtMinutes(dayClock(day, null).totalSec)} · start it any day you like`;
}

function programExercise(e, i) {
  const card = el("div.card.prog-ex");
  card.appendChild(el("div.exercise-head", {}, [
    el("div.exercise-idx", { text: String(i + 1) }),
    el("div.exercise-title", {}, [
      el("div.title-row", {}, [
        el("h3", { text: e.name }),
        e.ss ? el("span.ss-badge", { text: "⇄ superset " + e.ss }) : null,
        e.learn ? el("span.learn-badge", { text: "🎥 technique" }) : null,
      ]),
      el("p.muted.small", { text: `${e.target} · ${e.sets}×${e.reps} · RPE ${e.rpe} · rest ${e.rest}` }),
    ]),
    el("a.icon-btn", { html: "▶", href: "https://www.youtube.com/results?search_query=" + encodeURIComponent("how to " + e.name + " proper form"), target: "_blank", rel: "noopener" }),
  ]));
  if (e.why) card.appendChild(el("p.why", { text: e.why }));
  if (e.cues && e.cues.length) card.appendChild(el("ul.cues", {}, e.cues.map((c) => el("li", { text: c }))));
  if (e.techNote) card.appendChild(el("p.barbell-note.small", { text: "🎥 " + e.techNote }));
  const progMv = getMovement(e.movement);
  if (progMv && progMv.implement === "barbell" && e.start != null) {
    const b = stackText(e.start);
    if (b) card.appendChild(el("div.plate-note", { text: `🏋️ Start ${e.start} lb → ${b}` }));
  }
  if (e.flags && e.flags.length) card.appendChild(el("div.flags", {}, e.flags.map((f) => el("span.flag", { text: FLAG_LABELS[f] || f }))));
  const altNames = alternativeNames(e);
  if (altNames.length) card.appendChild(el("p.muted.small", { text: "Swaps: " + altNames.join(" · ") }));
  return card;
}

// ---------------------------------------------------------------------------
// PROGRESS  (history + trends)
// ---------------------------------------------------------------------------
// The old screen was one long scroll: a single chart behind a dropdown, then
// symptoms, then every session ever. You could see one lift at a time and
// nothing about training as a whole. This is four tabs over the same data, led
// by the one number that answers "am I getting stronger" without picking a lift.

const PROGRESS_TABS = [
  { id: "overview", label: "Overview" },
  { id: "lifts", label: "Lifts" },
  { id: "body", label: "Body" },
  { id: "log", label: "Log" },
];
const TAB_KEY = "gymtools.progressTab";
let progressTab = (() => {
  try { return localStorage.getItem(TAB_KEY) || "overview"; } catch { return "overview"; }
})();
// Set by the route so anything on screen can switch tab without a full re-render.
let showProgressTab = (id) => { progressTab = id; };

const patternLabel = (p) => String(p || "other").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
const num = (n) => Math.round(n).toLocaleString();

// A signed percentage, coloured, with the arrow doing the talking.
function deltaPill(pct, { flat = "no change" } = {}) {
  const v = Math.round(pct * 10) / 10;
  const cls = v > 0 ? "up" : v < 0 ? "down" : "flat";
  const text = v === 0 ? flat : `${v > 0 ? "▲" : "▼"} ${Math.abs(v)}%`;
  return el("span.delta." + cls, { text });
}

route("history", () => {
  const sessions = store.getSessions();
  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [el("h1.subhead-title", { text: "Progress" })]));

  if (!sessions.length) {
    view.appendChild(el("div.card.empty", {}, [
      el("p", { text: "No sessions yet." }),
      el("button.btn.primary", { text: "Start today's workout", onclick: () => navigate("today") }),
    ]));
    render(view); return;
  }

  // Anything logged that can't be right gets surfaced above the tabs for
  // correction, rather than quietly skewing the charts (#4).
  const flagged = store.suspectSets();
  if (flagged.length) view.appendChild(dataCheckCard(flagged));

  const body = el("div.tab-body");
  const tabs = el("div.seg.seg-full", {}, PROGRESS_TABS.map((t) => el("button", {
    class: "seg-btn" + (t.id === progressTab ? " active" : ""),
    text: t.label,
    onclick: () => showProgressTab(t.id),
  })));
  const draw = () => {
    clear(body);
    ({ overview: overviewTab, lifts: liftsTab, body: bodyTab, log: logTab }[progressTab] || overviewTab)(body, sessions);
  };
  showProgressTab = (id) => {
    progressTab = id;
    try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* ignore */ }
    tabs.querySelectorAll(".seg-btn").forEach((b, i) => b.classList.toggle("active", PROGRESS_TABS[i].id === id));
    draw();
    scrollToY(0, "smooth");
  };
  view.appendChild(tabs);
  view.appendChild(body);
  draw();
  render(view);
});

// ---- Overview ---------------------------------------------------------------
function overviewTab(host, sessions) {
  host.appendChild(strengthCard());
  const goals = goalsCard();
  if (goals) host.appendChild(goals);

  const sum = store.trainingSummary();
  const prs = store.personalRecords({ limit: 30 });
  const prs30 = prs.filter((p) => Date.now() - Date.parse(p.date) <= 30 * 86400000);
  const volDelta = sum.volumePrev28 ? Math.round(((sum.volume28 / sum.volumePrev28) - 1) * 100) : null;
  host.appendChild(el("div.stat-grid", {}, [
    statTile(String(sum.last28), "sessions · 4 wks"),
    statTile(sum.streakWeeks ? `${sum.streakWeeks}w` : "—", "training streak"),
    statTile(num(sum.volume28), `${units()} lifted · 4 wks`),
    statTile(String(prs30.length), "PRs · 30 days"),
  ]));

  // Consistency. Volume per week with the skipped weeks left in.
  const weeks = store.weeklyTraining(8);
  if (weeks.length > 1) {
    const card = el("div.card", {}, [
      el("h3", { text: "Consistency" }),
      el("p.muted.small", { text: `Weekly volume · ${weeks.filter((w) => w.sessions).length} of the last ${weeks.length} weeks trained` }),
    ]);
    card.appendChild(barChart(weeks.map((w) => ({
      value: w.volume,
      label: new Date(w.weekStart).toLocaleDateString(undefined, { month: "numeric", day: "numeric" }),
      muted: w.deload,
    })), { color: "var(--accent2)" }));
    if (volDelta != null) {
      card.appendChild(el("p.muted.small", {
        text: `${num(sum.volume28)} ${units()} in the last 4 weeks — ${volDelta >= 0 ? "up" : "down"} ${Math.abs(volDelta)}% on the 4 before.`,
      }));
    }
    host.appendChild(card);
  }

  // What's moving and what isn't — the two lists worth acting on.
  const trends = store.movementTrends();
  const movers = trends.filter((t) => t.sessions >= 2 && t.deltaPct > 0).sort((a, b) => b.deltaPct - a.deltaPct).slice(0, 3);
  const stuck = trends.filter((t) => t.stalled);
  if (movers.length || stuck.length) {
    const card = el("div.card", {}, [el("h3", { text: "Moving / stuck" })]);
    movers.forEach((t) => card.appendChild(el("div.mini-row", {}, [
      el("span", { text: t.name }),
      deltaPill(t.deltaPct),
    ])));
    stuck.forEach((t) => card.appendChild(el("div.mini-row.warn-row", {}, [
      el("span", { text: `⚠︎ ${t.name}` }),
      el("span.muted.small", { text: t.deloadDue ? `stalled ${t.consecutive} — deload next` : "no gain last time" }),
    ])));
    if (!movers.length) card.appendChild(el("p.muted.small", { text: "Nothing with two sessions of the same lift yet." }));
    host.appendChild(card);
  }

  // Recent PRs.
  const card = el("div.card", {}, [el("h3", { text: "Recent records" })]);
  if (prs.length) {
    prs.slice(0, 5).forEach((p) => card.appendChild(el("div.mini-row", {}, [
      el("span", {}, [el("strong", { text: p.name }), el("span.muted.small", { text: " · " + relDay(p.date) })]),
      el("span.pr-value", { text: prValue(p) }),
    ])));
  } else {
    card.appendChild(el("p.muted", { text: "Beat a previous best on any lift and it lands here." }));
  }
  host.appendChild(card);

  // Balance across movement patterns — six charts' worth of "is my push
  // keeping up with my pull" in one block.
  const patterns = store.strengthByPattern().filter((p) => p.deltaPct !== 0 || p.lifts > 1);
  if (patterns.length > 1) {
    const pc = el("div.card", {}, [
      el("h3", { text: "Balance by pattern" }),
      el("p.muted.small", { text: "Average change since each lift's first session." }),
    ]);
    const span = Math.max(5, ...patterns.map((p) => Math.abs(p.deltaPct)));
    patterns.forEach((p) => {
      pc.appendChild(el("div.bar-row", {}, [
        el("span.bar-label", { text: patternLabel(p.pattern) }),
        el("span.bar-track", {}, [el("span", {
          class: "bar-fill" + (p.deltaPct < 0 ? " down" : ""),
          style: `width:${Math.max(2, (Math.abs(p.deltaPct) / span) * 100)}%`,
        })]),
        el("span.bar-value", { text: `${p.deltaPct > 0 ? "+" : ""}${p.deltaPct}%` }),
      ]));
    });
    host.appendChild(pc);
  }

  // The most recent session, so the tab still answers "what did I just do".
  host.appendChild(sectionTitle("Last session"));
  host.appendChild(sessionSummaryCard(sessions[0], false));
  host.appendChild(el("button.btn.ghost.wide", { text: "See all sessions", onclick: () => showProgressTab("log") }));
}

function prValue(p) {
  const info = measureInfo(p.measure);
  if (p.kind === "e1rm") return `${p.value}${units()} est. 1RM`;
  if (p.kind === "amount") return `${p.value}${info.unit || " " + info.short}`;
  return `${p.value}${units()}`;
}

// The headline: one index across every lift with an estimated 1RM.
function strengthCard() {
  const idx = store.strengthIndex();
  const card = el("div.card.strength-card", {}, [el("h3", { text: "Overall strength" })]);
  if (!idx.enough) {
    card.appendChild(el("p.muted", {
      text: idx.tracked
        ? "One more session on a lift you've already done and this starts moving."
        : "Log a few loaded sets and an overall strength trend appears here.",
    }));
    return card;
  }
  card.appendChild(el("div.strength-head", {}, [
    el("span.strength-value", { text: `${idx.deltaPct > 0 ? "+" : ""}${idx.deltaPct}%` }),
    el("div", {}, [
      el("p.muted.small", { text: `since ${fmtDate(idx.since, { month: "short", day: "numeric" })}` }),
      el("p.muted.small", { text: `${idx.tracked} lift${idx.tracked === 1 ? "" : "s"} in the index` }),
    ]),
  ]));
  card.appendChild(lineChart(idx.points, { color: "var(--accent)", fill: true, ends: true, height: 130 }));
  card.appendChild(el("p.small", { text: `${num(idx.total)} ${units()} of estimated 1RM across those lifts` }));
  card.appendChild(el("p.muted.tiny", {
    text: "Every lift with an honest 1RM estimate, each measured against its own history and averaged — " +
      "so it moves when you get stronger, not when the week's exercises change. Lifts you haven't trained in two months drop out.",
  }));
  const best = idx.lifts.filter((l) => l.active && l.sessions > 1);
  if (best.length) {
    const top = best[0], worst = best[best.length - 1];
    card.appendChild(el("p.muted.small", {
      text: best.length > 1
        ? `Best: ${top.name} ${top.deltaPct > 0 ? "+" : ""}${top.deltaPct}% · Worst: ${worst.name} ${worst.deltaPct > 0 ? "+" : ""}${worst.deltaPct}%`
        : `${top.name} ${top.deltaPct > 0 ? "+" : ""}${top.deltaPct}%`,
    }));
  }
  return card;
}

// Goals: where each one stands, the date it was promised for, and when it
// lands if the last eight weeks keep up. The definitions are in program.js.
const GOAL_PILLS = {
  done: ["done ✓", "ok"],
  "on-track": ["on pace", "ok"],
  behind: ["behind pace", "warn"],
  overdue: ["past its date", "warn"],
};
const monthYear = (iso) => fmtDate(iso, { month: "short", year: "numeric" });

function goalsCard() {
  const rows = store.goalsProgress();
  if (!rows.length) return null;
  const card = el("div.card.goals-card", {}, [el("h3", { text: "Goals" })]);
  rows.forEach((g) => card.appendChild(goalRow(g)));
  card.appendChild(el("p.muted.tiny", {
    text: "Lift goals are an estimated 1RM, so the working set shown counts and nothing needs a max test. " +
      "\"At this pace\" is a straight line through your last 8 weeks: a guide, not a promise.",
  }));
  return card;
}

function goalRow(g) {
  const pill = GOAL_PILLS[g.status];
  const row = el("div.goal-row", {}, [
    el("div.goal-head", {}, [
      el("strong", { text: g.title }),
      pill ? el("span.pill." + pill[1], { text: pill[0] }) : null,
    ].filter(Boolean)),
    el("span.bar-track", {}, [el("span", {
      class: "bar-fill" + (g.status === "done" ? " done" : ""),
      style: `width:${Math.max(2, g.pct)}%`,
    })]),
  ]);
  const line = (text) => row.appendChild(el("p.muted.small", { text }));

  if (g.kind === "weeks") {
    line(g.total ? `${g.hit} of ${g.total} week${g.total === 1 ? "" : "s"} since you set it` : "Starts counting once this week is done.");
    if (g.note) line(g.note);
    return row;
  }

  const unit = g.kind === "e1rm" ? ` ${units()} est. 1RM` : " reps";
  const same = g.equivalents ? ` · same as ${g.equivalents.map((e) => `${e.weight}×${e.reps}`).join(" or ")}` : "";
  if (g.status === "done") {
    line(`Hit ${fmtDate(g.achieved, { month: "short", day: "numeric", year: "numeric" })} · ${g.target}${unit}`);
    return row;
  }
  line(g.status === "untracked"
    ? `About ${g.current} now → ${g.target}${unit}. Log a set of ${g.movement} and this starts tracking.`
    : `${g.current} → ${g.target}${unit}${same}`);
  const pace = g.eta ? `at this pace ${monthYear(g.eta)}`
    : g.status === "no-trend" ? "no upward trend in the last 8 weeks yet"
    : g.status === "behind" ? "at this pace, years out" : "";
  line(`Target ${monthYear(g.by)}${pace ? " · " + pace : ""}`);
  if (g.note) line(g.note);
  return row;
}

// ---- Lifts ------------------------------------------------------------------
// Every lift at once, ranked, each with its own shape — instead of one chart
// hidden behind a <select> you had to page through to find the stalled one.
function liftsTab(host) {
  const trends = store.movementTrends();
  if (!trends.length) {
    host.appendChild(el("div.card", {}, [el("p.muted", { text: "Log a couple sessions and your lifts appear here." })]));
    return;
  }
  const sorts = [
    { id: "recent", label: "Recent", fn: (a, b) => (a.lastDate < b.lastDate ? 1 : -1) },
    { id: "gain", label: "Biggest gain", fn: (a, b) => b.deltaPct - a.deltaPct },
    { id: "stuck", label: "Stuck first", fn: (a, b) => (b.stalled - a.stalled) || (a.lastDate < b.lastDate ? 1 : -1) },
  ];
  let sortId = "recent";
  const list = el("div.lift-list");
  const bar = el("div.seg.seg-full.seg-sub", {}, sorts.map((s) => el("button", {
    class: "seg-btn" + (s.id === sortId ? " active" : ""), text: s.label,
    onclick: () => {
      sortId = s.id;
      bar.querySelectorAll(".seg-btn").forEach((b, i) => b.classList.toggle("active", sorts[i].id === s.id));
      fill();
    },
  })));
  const fill = () => {
    clear(list);
    trends.slice().sort(sorts.find((s) => s.id === sortId).fn).forEach((t) => list.appendChild(liftRow(t)));
  };
  host.appendChild(bar);
  host.appendChild(list);
  fill();
}

// The number on a row has to say what it is: 200 lb of estimated 1RM and 200 lb
// of session volume are not the same claim.
function liftValue(t, value) {
  const info = measureInfo(t.measure);
  if (t.key === "e1rm") return `${Math.round(value)}${units()} 1RM`;
  if (t.key === "bestAmount") return `${value}${info.unit || " " + info.short}`;
  return `${num(value)} ${units()} vol`;
}

function liftRow(t) {
  const row = el("details.card.lift-row");
  const badge = t.deloadDue ? el("span.pill.warn", { text: "deload due" })
    : t.stalled ? el("span.pill.warn", { text: "stalled" })
    : null;
  row.appendChild(el("summary.lift-head", {}, [
    el("div.lift-name", {}, [
      el("strong", { text: t.name }),
      el("p.muted.tiny", { text: `${t.sessions} session${t.sessions === 1 ? "" : "s"} · ${relDay(t.lastDate)}` }),
    ]),
    sparkline(t.points, { color: t.stalled ? "var(--warn)" : "var(--accent)" }),
    el("div.lift-nums", {}, [
      el("strong", { text: liftValue(t, t.latest) }),
      t.sessions > 1 ? deltaPill(t.deltaPct, { flat: "flat" }) : el("span.muted.tiny", { text: "first" }),
    ]),
    badge,
  ]));
  // The full chart is built only when the row is opened — a dozen lifts is a
  // dozen charts otherwise.
  let built = false;
  row.addEventListener("toggle", () => {
    if (!row.open || built) return;
    built = true;
    row.appendChild(liftDetail(t.movementId));
  });
  return row;
}

// The old dropdown chart, now the expanded state of a row.
function liftDetail(movementId) {
  const wrap = el("div.chart-host");
  const hist = store.movementHistory(movementId).filter((h) => h.sets > 0);
  const mv = getMovement(movementId);
  const info = measureInfo(hist.length ? hist[0].measure : "reps");
  // Epley only means something for loaded rep work below the rep ceiling.
  // Carries, planks and assisted work chart what they actually measure.
  const series = hist.some((h) => h.e1rm != null)
    ? { key: "e1rm", label: "Estimated 1-rep-max (working sets)", unit: units() }
    : hist[0] && hist[0].measure !== "reps"
      ? { key: "bestAmount", label: `Best working set (${info.label.toLowerCase()})`, unit: info.unit }
      : { key: "volume", label: "Working-set volume", unit: " " + units() };
  // A session can be missing the chosen series (all-high-rep work has no
  // e1RM) — those are gaps in the line, not zeroes.
  const rows = hist.filter((h) => h[series.key] != null);
  const points = rows.map((h) => ({ date: h.date, value: h[series.key] }));
  const deloads = hist.filter((h) => h.deload);
  wrap.appendChild(el("p.muted.small", { text: series.label }));
  wrap.appendChild(lineChart(points, { color: "var(--accent)", ends: true, fill: true, markers: deloads.map((d) => d.date) }));
  const latest = rows[rows.length - 1], first = rows[0];
  if (latest && first) {
    const delta = latest[series.key] - first[series.key];
    const top = latest.topWeight ? `top working set ${latest.topWeight}${units()} · ` : "";
    wrap.appendChild(el("p.muted.small", {
      text: `${points.length} data point${points.length === 1 ? "" : "s"} · ${top}${Math.round(latest[series.key])}${series.unit} ${delta >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(delta))} since start`,
    }));
  }
  if (mv && mv.measure !== "reps") {
    wrap.appendChild(el("p.muted.tiny", { text: `Measured in ${info.label.toLowerCase()} — no estimated 1RM for this one.` }));
  }
  // A dip the app asked for reads as a dip like any other on a line chart.
  // Name the deloads so a planned reset isn't mistaken for losing ground (#8).
  if (deloads.length) {
    wrap.appendChild(el("p.muted.tiny", {
      text: `○ Deload${deloads.length === 1 ? "" : "s"} on ${deloads.map((h) => fmtDate(h.date)).join(", ")} — a planned step back, not a regression.`,
    }));
  }
  // Where the engine currently thinks this lift stands (#8).
  const stall = store.movementStall(movementId);
  if (stall.stalled) {
    wrap.appendChild(el("p.warn-text.small", {
      text: stall.deloadDue
        ? `⚠️ Stalled ${stall.consecutive} sessions — the next suggestion drops the load ~10% and rebuilds.`
        : "⚠️ No gain last session in reps or load. One more and the app will deload it.",
    }));
  }
  return wrap;
}

// ---- Body -------------------------------------------------------------------
function bodyTab(host) {
  const bw = store.getBodyweight();
  if (bw.length) {
    host.appendChild(el("div.card", {}, [
      el("h3", { text: "Bodyweight" }),
      lineChart(bw.map((b) => ({ date: b.date, value: b.weight })), { color: "var(--accent2)", height: 110, ends: true, fill: true }),
      el("p.muted.small", { text: `Latest ${bw[bw.length - 1].weight} ${units()} · ${bw.length} entries · log one in Settings` }),
    ]));
  }

  // Injuries: the active ones, then the healed ones that have a history. An
  // archived injury keeps its chart, and a flare-up continues it.
  const symCard = el("div.card", {}, [el("h3", { text: "Injuries" })]);
  const withHist = (list) => list.map((inj) => ({ inj, hist: store.injuryHistory(inj.id) }));
  const injuryChart = ({ inj, hist }, archived) => {
    symCard.appendChild(el("p.muted.small", {}, [
      el("strong", { text: injuryName(inj) }),
      inj.note ? ` · ${inj.note}` : "",
      inj.chronic ? el("span.chronic-badge.tiny", { text: "chronic" }) : null,
      archived ? ` · healed ${fmtDate(inj.archivedAt)}` : "",
      inj.started && inj.started.name ? ` · tweaked on ${inj.started.name}` : "",
    ]));
    if (hist.length >= 2) symCard.appendChild(lineChart(hist, { color: archived ? "var(--muted)" : "var(--warn)", height: 80 }));
    else symCard.appendChild(el("p.muted.tiny", { text: hist.length ? `${hist[0].score}/10 so far` : "No scores yet." }));
  };
  withHist(store.getInjuries()).forEach((x) => injuryChart(x, false));
  const healed = withHist(store.archivedInjuries()).filter((x) => x.hist.length);
  if (healed.length) {
    symCard.appendChild(el("h4.muted.small", { text: "Healed" }));
    healed.forEach((x) => injuryChart(x, true));
  }
  if (symCard.children.length === 1) symCard.appendChild(el("p.muted", { text: "Nothing on the injury list. Add one from the check-in when something hurts." }));
  symCard.appendChild(el("p.muted.tiny", { text: "0 = none, 10 = worst. Add, edit or archive injuries from the pre-workout check-in." }));
  host.appendChild(symCard);

  // Migraine threshold insight
  const mig = store.migraineInsight();
  if (mig.ratedCount >= 1) {
    const mCard = el("div.card", {}, [el("h3", { text: "Migraine threshold" })]);
    if (mig.enough) {
      mCard.appendChild(el("p", { html: `Sessions that triggered a migraine averaged <strong>${mig.avgVolMigraine.toLocaleString()} ${units()}</strong> of volume; sessions that didn't averaged <strong>${mig.avgVolOk.toLocaleString()} ${units()}</strong>.` }));
      mCard.appendChild(el("p.muted.small", { text: mig.avgVolMigraine > mig.avgVolOk
        ? "Bigger/heavier sessions look like the trigger — we'll keep load under that line and back off when your neck score is up."
        : "No clear volume pattern yet — the trigger may be intensity or something outside the gym (alcohol, sleep). Keep logging." }));
    } else {
      mCard.appendChild(el("p.muted", { text: `Logged ${mig.migraineCount} migraine${mig.migraineCount === 1 ? "" : "s"} so far. Flag one from any session's card on the Today tab or the Log tab; once some sessions have a migraine and some don't, this shows what session load tends to set one off.` }));
    }
    host.appendChild(mCard);
  }

  const cardioMetrics = WATCH_METRICS.filter((m) => store.metricHistory(m.id).length);
  if (cardioMetrics.length) {
    const cCard = el("div.card", {}, [el("h3", { text: "Cardio & heart rate" })]);
    cardioMetrics.forEach((m) => {
      const hist = store.metricHistory(m.id);
      cCard.appendChild(el("p.muted.small", { text: `${m.label} (${m.unit})` }));
      cCard.appendChild(lineChart(hist, { color: "var(--accent2)", height: 90 }));
    });
    host.appendChild(cCard);
  }
}

// ---- Log --------------------------------------------------------------------
function logTab(host, sessions) {
  const sum = store.trainingSummary();
  host.appendChild(el("p.muted.small", {
    text: `${sum.total} session${sum.total === 1 ? "" : "s"} · ${sum.last28} in the last 4 weeks · last one ${relDay(sum.lastDate)}`,
  }));
  // Months are the natural chapter break once there's more than a few weeks.
  let month = null;
  sessions.forEach((s) => {
    const label = new Date(s.date).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    if (label !== month) { month = label; host.appendChild(sectionTitle(label)); }
    host.appendChild(sessionSummaryCard(s, true));
  });
}

// A logged number that almost certainly isn't real (140 × 120 reps) gets one
// tap to correct and one tap to keep. Until it's resolved it stays out of the
// charts, the bests, and the coach report.
function dataCheckCard(flagged) {
  const wrap = el("div.card.data-check");
  wrap.appendChild(el("h3", { text: `⚠︎ ${flagged.length} logged set${flagged.length === 1 ? "" : "s"} to check` }));
  wrap.appendChild(el("p.muted.small", { text: "These look like typos, so they're excluded from your charts and bests until you say otherwise." }));
  flagged.forEach((f) => {
    const info = measureInfo(f.measure);
    const row = el("div.check-row", {}, [
      el("div", {}, [
        el("strong", { text: `${f.name} — ${f.text}` }),
        el("p.muted.tiny", { text: `${fmtDate(f.date)} · set ${f.setIndex + 1}` }),
      ]),
      el("div.check-actions", {}, [
        el("button.btn.ghost.small", { text: "Fix", onclick: async () => {
          const v = await promptDialog(`What was the real number of ${info.short} for ${f.name}?`, {
            value: "", inputmode: info.inputmode, suffix: info.short,
          });
          if (v == null) return;
          store.fixSuspectSet(f.sessionId, f.entryIndex, f.setIndex, v);
          toast("Corrected");
          navigate("history");
        }}),
        el("button.btn.ghost.small", { text: "It's right", onclick: () => {
          store.confirmSuspectSet(f.sessionId, f.entryIndex, f.setIndex);
          toast("Kept as logged");
          navigate("history");
        }}),
      ]),
    ]);
    wrap.appendChild(row);
  });
  return wrap;
}

function sessionSummaryCard(s, withDelete) {
  const flagged = s.causedMigraine === true;
  const totalSets = (s.entries || []).reduce((n, e) => n + (e.sets || []).length, 0);
  const vol = store.sessionVolume(s);
  const painFlags = (s.entries || []).filter((e) => e.pain).length;
  const card = el("div.card.session-card");
  const head = el("div.session-head", {}, [
    el("div", {}, [
      el("strong", { text: s.dayName }),
      el("p.muted.small", { text: `${fmtDate(s.date)} · ${totalSets} sets · ${Math.round(vol).toLocaleString()} ${units()} volume` }),
    ]),
    el("div.session-badges", {}, [
      flagged ? el("span.pill.migraine", { text: "🤕" }) : null,
      worstInjury(s) != null ? severityBar(worstInjury(s), false) : null,
      painFlags ? el("span.pill.warn", { text: `⚠︎ ${painFlags}` }) : null,
    ]),
  ]);
  card.appendChild(head);

  // Migraines land hours later, so this is flagged after the fact rather than
  // asked about at the start of the next session: come back to the workout that
  // did it and say so, whenever you figure it out.
  const migraineBtn = el("button", {
    class: "btn ghost small migraine-toggle" + (flagged ? " on" : ""),
    "aria-pressed": flagged ? "true" : "false",
    text: flagged ? "🤕 Migraine logged — tap to undo" : "🤕 I got a migraine from this one",
    onclick: () => {
      store.setMigraine(s.id, !flagged);
      toast(flagged ? "Migraine cleared" : "Logged 🤕");
      refreshCurrent();
    },
  });
  // …but only while the answer is still open. A session old enough to have
  // settled clean keeps the toggle inside its details, so a long log isn't a
  // column of buttons asking a question that's already been answered.
  const pending = store.migraineState(s) !== false;
  if (pending) card.appendChild(migraineBtn);

  const det = el("details");
  det.appendChild(el("summary.muted.small", { text: "details" }));
  (s.entries || []).forEach((e, entryIndex) => {
    if (e.skipped && !(e.sets || []).length) {
      det.appendChild(el("div.log-line.skipped", {}, [
        el("span", { text: store.entryName(e) }),
        el("span.muted.small", { text: "⤼ skipped" + (e.skipReason ? " — " + e.skipReason : "") }),
      ]));
      return;
    }
    if (!e.sets || !e.sets.length) return;
    const mv = getMovement(e.movementId);
    const options = withDelete ? store.entryMovementOptions(e) : [];
    det.appendChild(el("div.log-line", { title: "↗ ramp-up · ↘ back-off · ✗ failed opener · @n RPE" }, [
      el("span", {}, [
        el("span", { text: (e.adhoc ? "＋ " : "") + store.entryName(e) + (e.pain ? " ⚠︎" : "") + (harderSide(e) ? ` (${harderSide(e)} harder)` : "") + (e.skipped ? " ⤼" : "") }),
        options.length ? el("button.link-btn.small", {
          text: " ✎", title: "Logged as the wrong exercise? Change it",
          onclick: () => changeEntryMovementFlow(s, entryIndex, e, options),
        }) : null,
      ]),
      el("span.muted.small", { text: e.sets.map((x) => setText(mv, x) + (x.suspect ? " ⚠︎" : "")).join(", ") + (e.skipped && e.skipReason ? ` · cut short — ${e.skipReason}` : "") }),
    ]));
  });
  if (s.metrics && WATCH_METRICS.some((m) => s.metrics[m.id] != null && s.metrics[m.id] !== "")) {
    const parts = WATCH_METRICS.filter((m) => s.metrics[m.id] != null && s.metrics[m.id] !== "")
      .map((m) => `${m.label} ${s.metrics[m.id]}${m.unit === "min" ? "m" : m.unit === "bpm" ? "" : m.unit === "kcal" ? "cal" : ""}`);
    det.appendChild(el("p.muted.small", { text: "⌚ " + parts.join(" · ") }));
  }
  if (s.notes) det.appendChild(el("p.muted.small.note", { text: "“" + s.notes + "”" }));
  if (!pending) det.appendChild(migraineBtn);
  if (s.symptoms || s.injuries) {
    const sc = el("div.sym-grid");
    Object.entries(s.injuries || {}).forEach(([id, v]) => {
      if (v == null) return;
      const inj = store.getInjury(id);
      sc.appendChild(el("div.sym-cell", {}, [el("span.muted.tiny", { text: inj ? injuryName(inj) : "Injury" }), severityBar(v, false)]));
    });
    SYMPTOMS.forEach((sym) => {
      if (!s.symptoms || s.symptoms[sym.id] == null) return;
      sc.appendChild(el("div.sym-cell", {}, [el("span.muted.tiny", { text: sym.label }), severityBar(s.symptoms[sym.id], sym.invert)]));
    });
    if (sc.children.length) det.appendChild(sc);
  }
  if (withDelete) {
    det.appendChild(el("button.btn.ghost.small.danger-text", { text: "Delete session", onclick: async () => {
      if (await confirmDialog("Delete this session permanently?", { okText: "Delete", danger: true })) {
        store.deleteSession(s.id); toast("Deleted"); navigate("history");
      }
    }}));
  }
  card.appendChild(det);
  return card;
}
// "I did assisted pull-ups, not pulldowns." Pick what it really was; if that
// crosses into an assisted movement, check what the numbers mean first.
async function changeEntryMovementFlow(session, entryIndex, entry, options) {
  const slug = await choiceDialog(
    `${fmtDate(session.date)}: this was logged as ${store.entryName(entry)}. What did you actually do?`,
    options.map((o) => ({ value: o, label: movementName(o, o) })),
  );
  if (!slug) return;
  const from = getMovement(entry.movementId);
  const to = getMovement(slug);
  let assistFrom = null;
  const loads = (entry.sets || []).map((x) => x.weight).filter((w) => w != null && w !== "");
  if (to && to.assisted && from && !from.assisted && loads.length) {
    const bw = store.getBodyweight().at(-1);
    const asAssist = await confirmDialog(
      `You wrote ${loads.join(", ")} ${units()}. Is that the assist you set on the machine, or the weight you actually pulled?`,
      { okText: "The assist", cancelText: "What I pulled" },
    );
    if (!asAssist) {
      const v = await promptDialog("Your bodyweight that day? The assist becomes bodyweight minus what you wrote.", {
        value: bw ? bw.weight : "", suffix: units(),
      });
      if (v == null) return;
      assistFrom = Number(v);
    }
  }
  store.changeEntryMovement(session.id, entryIndex, slug, { assistFrom });
  toast(`Now filed as ${movementName(slug, slug)}`);
  refreshCurrent();
}

function worstInjury(s) {
  const vals = Object.values(s.injuries || {}).filter((v) => v != null).map(Number);
  return vals.length ? Math.max(...vals) : null;
}

// ---------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------
route("settings", () => {
  const p = store.getProfile();
  const st = store.getSettings();
  const view = el("div.view");
  view.appendChild(el("header.subhead", {}, [el("h1.subhead-title", { text: "Settings" })]));

  // profile
  view.appendChild(el("div.card", {}, [
    el("h3", { text: "Profile" }),
    labeledInput("Name", el("input.input", { type: "text", value: p.name || "", oninput: (e) => store.setProfile({ name: e.target.value }) })),
    el("label.field-label", { text: "Units" }),
    el("div.seg", {}, ["lb", "kg"].map((u) => el("button", {
      class: "seg-btn" + (p.units === u ? " active" : ""), text: u,
      onclick: () => { store.setProfile({ units: u }); navigate("settings"); },
    }))),
  ]));

  // bodyweight
  const bw = store.getBodyweight();
  const bwCard = el("div.card", {}, [el("h3", { text: "Bodyweight" })]);
  const bwInput = el("input.input", { type: "number", inputmode: "decimal", placeholder: `Today's weight (${p.units})` });
  bwCard.appendChild(el("div.inline-form", {}, [
    bwInput,
    el("button.btn.primary", { text: "Log", onclick: () => {
      if (bwInput.value) { store.addBodyweight(bwInput.value); toast("Logged"); navigate("settings"); }
    }}),
  ]));
  if (bw.length) {
    bwCard.appendChild(lineChart(bw.map((b) => ({ date: b.date, value: b.weight })), { color: "var(--accent2)", height: 90 }));
    bwCard.appendChild(el("p.muted.small", { text: `Latest: ${bw.at(-1).weight} ${p.units} · ${bw.length} entries` }));
  }
  view.appendChild(bwCard);

  // workout prefs
  const deloadLabel = (n) => n ? `Deload every ${n} trained week${n === 1 ? "" : "s"}` : "Deload weeks: off";
  const deloadState = () => {
    const d = store.deloadStatus();
    if (!d.cadence) return "Nothing scheduled — the app still deloads a lift that stalls twice.";
    return d.due
      ? `You're due one now (${d.reason === "symptoms" ? "symptom load" : "cadence"}).`
      : `${d.streak} week${d.streak === 1 ? "" : "s"} in.`;
  };
  view.appendChild(el("div.card", {}, [
    el("h3", { text: "Workout" }),
    el("label.field-label", { text: `Default rest timer: ${st.restTimerDefault}s` }),
    el("input.slider", { type: "range", min: 30, max: 180, step: 15, value: st.restTimerDefault,
      oninput: (e) => { store.setSettings({ restTimerDefault: Number(e.target.value) }); e.target.previousSibling.textContent = `Default rest timer: ${e.target.value}s`; } }),
    el("label.toggle", {}, [
      el("input", { type: "checkbox", checked: st.sound, onchange: (e) => store.setSettings({ sound: e.target.checked }) }),
      el("span", { text: "Rest-timer sound" }),
    ]),
    el("label.field-label", { text: deloadLabel(st.deloadEveryWeeks) }),
    el("input.slider", { type: "range", min: 0, max: 8, step: 1, value: st.deloadEveryWeeks,
      oninput: (e) => { store.setSettings({ deloadEveryWeeks: Number(e.target.value) }); e.target.previousSibling.textContent = deloadLabel(Number(e.target.value)); } }),
    el("p.muted.tiny", { text: `Counted in weeks you actually trained, so a skipped week is its own rest. ${deloadState()}` }),
  ]));

  // cloud sync
  view.appendChild(cloudCard());

  // coaching bridge
  view.appendChild(el("div.card.coach-card", {}, [
    el("h3", { text: "🧑‍🏫 Coaching with Claude" }),
    el("p.muted.small", { text: "This app is your daily coach and logs everything. Every few weeks — or whenever a lift stalls or something hurts — send Claude your report to get an updated program. That's how the two connect." }),
    el("button.btn.primary", { text: "📋 Coach report", onclick: () => navigate("report") }),
  ]));

  // the return leg of the loop (#11): what the review sends back
  view.appendChild(overridesCard());

  // data
  view.appendChild(el("div.card", {}, [
    el("h3", { text: "Your data" }),
    el("p.muted.small", { text: "Everything is stored only on this device. Export regularly to back up or move to another phone." }),
    el("div.btn-col", {}, [
      el("button.btn.primary", { text: "⬇ Export backup (.json)", onclick: exportBackup }),
      el("button.btn.ghost", { text: "⬆ Import backup", onclick: importBackup }),
      el("button.btn.ghost.danger-text", { text: "Erase all data", onclick: async () => {
        if (await confirmDialog("Erase ALL sessions and settings on this device? This cannot be undone.", { okText: "Erase everything", danger: true })) {
          store.wipe(); toast("Wiped"); navigate("today");
        }
      }}),
    ]),
  ]));

  // about
  view.appendChild(el("div.card.disclaimer", {}, [
    el("h3", { text: "A note on safety" }),
    el("p.muted.small", { text: DISCLAIMER }),
  ]));
  view.appendChild(versionFooter());

  render(view);
});

// The review's corrections coming back in (#11). The report asks Claude to end
// with a block of adjustment lines; this is where they land. Each one steers a
// single movement's NEXT session and then retires itself, so a correction can
// never quietly outlive the evidence it was based on.
function overridesCard() {
  const live = store.getOverrides();
  const ids = Object.keys(live);
  const card = el("div.card", {}, [
    el("h3", { text: "✎ Coach adjustments" }),
    el("p.muted.small", { text: "Paste the adjustment block from your coach report review. One movement per line — \"Barbell Bench Press: 155 x 8 — take the jump\", \"Face Pull: — chin tucked\" for a note that keeps the app's numbers, or \"Barbell Row: clear\" to drop one. Each applies to that lift's next session only — except a rebuild: \"Barbell Box Squat: ramp 135 → 185 over 4 weeks — tweaked back\" (or \"reset 80% over 4 weeks\") drops the lift and climbs back one step a week." }),
  ]);
  const ta = el("textarea.input.report-input", { rows: 4, placeholder: "Barbell Bench Press: 155 x 8 — you left 3 in the tank" });
  card.appendChild(ta);
  card.appendChild(el("button.btn.primary", { text: "Apply adjustments", onclick: () => {
    const res = store.applyOverrideText(ta.value);
    if (res.errors.length) toast(`Couldn't read: ${res.errors[0]}`);
    else if (!res.applied.length && !res.cleared.length) toast("Nothing to apply");
    else toast(`${res.applied.length} set, ${res.cleared.length} cleared`);
    if (res.applied.length || res.cleared.length) navigate("settings");
  }}));
  if (ids.length) {
    card.appendChild(el("h4.mt", { text: "In effect" }));
    ids.forEach((id) => {
      const ov = live[id];
      const rb = ov.ramp ? store.rebuildFor(id) : null;
      card.appendChild(el("div.override-row", {}, [
        el("span.small", {
          text: rb ? `${movementName(id, id)} → ↺ rebuild ${rb.schedule.join(" → ")} ${units()} · ${rb.step} of ${rb.weeks} weeks done` :
            ov.weight == null && ov.amount == null ? `${movementName(id, id)} → 📝 note only` :
            `${movementName(id, id)} → ${ov.weight == null ? "—" : ov.weight + " " + units()}` +
            (ov.amount == null ? "" : ` × ${ov.amount}`) +
            (ov.engineWeight != null ? ` (app said ${ov.engineWeight})` : ""),
        }),
        ov.note ? el("span.muted.tiny", { text: ov.note }) : null,
        el("button.icon-btn", { html: "✕", title: "Remove", onclick: () => { store.clearOverride(id); navigate("settings"); } }),
      ]));
    });
  } else {
    card.appendChild(el("p.muted.tiny", { text: "None in effect — every suggestion is the app's own." }));
  }
  return card;
}

function versionFooter() {
  const wrap = el("div.version-footer");
  const status = el("span.update-status");
  wrap.appendChild(el("p.muted.tiny.center", {}, [
    `gymtools ${APP_VERSION} · ${BUILD_DATE} · `, status,
  ]));

  // Compare the running version against the freshly-fetched one.
  status.textContent = "checking…";
  fetch("./js/version.js", { cache: "no-store" })
    .then((r) => r.text())
    .then((t) => {
      const m = t.match(/APP_VERSION\s*=\s*"([^"]+)"/);
      const latest = m ? m[1] : null;
      if (!latest) { status.textContent = ""; return; }
      if (latest === APP_VERSION) { status.textContent = "✓ up to date"; }
      else { status.textContent = `update ${latest} available — reopen the app`; status.classList.add("update-avail"); }
    })
    .catch(() => { status.textContent = ""; });

  // Live changelog from the repo's recent commits — loaded only when expanded.
  const details = el("details.card.changelog");
  details.appendChild(el("summary", { text: "Recent changes" }));
  const list = el("div.changelog-list");
  details.appendChild(list);
  let loaded = false;
  details.addEventListener("toggle", () => {
    if (!details.open || loaded) return;
    loaded = true;
    list.appendChild(el("p.muted.small", { text: "Loading…" }));
    fetch("https://api.github.com/repos/timkindberg/gymtools/commits?per_page=15", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("http " + r.status))))
      .then((commits) => {
        clear(list);
        commits.forEach((c) => {
          const msg = ((c.commit && c.commit.message) || "").split("\n")[0];
          const date = c.commit && c.commit.author && c.commit.author.date;
          list.appendChild(el("div.change-item", {}, [
            el("span.change-msg", { text: msg }),
            date ? el("span.muted.tiny", { text: relDay(date) }) : null,
          ]));
        });
        if (!commits.length) list.appendChild(el("p.muted.small", { text: "No changes found." }));
      })
      .catch(() => { clear(list); loaded = false; list.appendChild(el("p.muted.small", { text: "Couldn't load recent changes (offline, or GitHub rate-limited)." })); });
  });
  wrap.appendChild(details);
  return wrap;
}

function exportBackup() {
  const blob = new Blob([store.exportData()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: `gymtools-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Backup downloaded");
}
function importBackup() {
  const input = el("input", { type: "file", accept: "application/json,.json" });
  input.addEventListener("change", async () => {
    const file = input.files[0]; if (!file) return;
    try {
      const text = await file.text();
      const merge = await confirmDialog("Merge with existing data (keeps both), or replace everything with the file?", { okText: "Merge", cancelText: "Replace" });
      store.importData(text, { merge });
      toast("Imported"); navigate("history");
    } catch (e) { toast("Import failed — invalid file"); }
  });
  input.click();
}

function cloudCard() {
  const card = el("div.card.cloud-card", {}, [el("h3", { text: "☁️ Cloud sync" })]);
  if (!sync.configured()) {
    card.appendChild(el("p.muted.small", { text: "Not configured — running local-only." }));
    return card;
  }
  if (cloudUser) {
    card.appendChild(el("p.muted.small", { html: `Signed in as <strong>${cloudUser.email || "you"}</strong>. Your data backs up and syncs across your devices automatically.` }));
    card.appendChild(el("p.muted.tiny", { text: "Status: " + cloudStatus }));
    card.appendChild(el("div.btn-col", {}, [
      el("button.btn.ghost", { text: "Sync now", onclick: () => mergeWithCloud() }),
      el("button.btn.ghost.danger-text", { text: "Sign out (data stays on this device)", onclick: async () => {
        await sync.signOut(); cloudUser = null; cloudStatus = "local"; cloudView = { email: "", password: "" };
        toast("Signed out"); navigate("settings");
      } }),
    ]));
    return card;
  }
  card.appendChild(el("p.muted.small", { text: "Sign in with an email + password to back up and sync across devices. No confirmation emails — just pick a password you'll remember. Your data stays private (only you can read it)." }));
  const emailInput = el("input.input", { type: "email", inputmode: "email", autocapitalize: "off", autocomplete: "username", placeholder: "you@email.com", value: cloudView.email });
  emailInput.addEventListener("input", (e) => { cloudView.email = e.target.value; });
  const pwInput = el("input.input", { type: "password", autocomplete: "current-password", placeholder: "password (8+ characters)", value: cloudView.password || "" });
  pwInput.addEventListener("input", (e) => { cloudView.password = e.target.value; });
  card.appendChild(emailInput);
  card.appendChild(pwInput);

  const doAuth = async (mode) => {
    const email = (cloudView.email || "").trim();
    const pw = cloudView.password || "";
    if (!email || !pw) { toast("Enter your email and a password"); return; }
    try {
      cloudUser = mode === "signup" ? await sync.signUp(email, pw) : await sync.signInPassword(email, pw);
      cloudView = { email: "", password: "" };
      toast("Signed in ☁️");
      await mergeWithCloud();
      navigate("settings");
    } catch (e) {
      const msg = (e && e.message) || "";
      if (msg === "no-session") toast("Turn off 'Confirm email' in Supabase, then try again.");
      else if (/already/i.test(msg)) toast("That account exists — use Sign in.");
      else if (/invalid|credential/i.test(msg)) toast("Wrong email or password.");
      else toast("Sign-in failed: " + msg);
    }
  };

  card.appendChild(el("div.btn-col", {}, [
    el("button.btn.primary", { text: "Sign in", onclick: () => doAuth("signin") }),
    el("button.btn.ghost.small", { text: "First time here? Create account", onclick: () => doAuth("signup") }),
  ]));
  return card;
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------
// Plate math for a barbell total (standard 45 lb bar, symmetric loading).
function statTile(value, label) {
  return el("div.stat-tile", {}, [el("span.stat-value", { text: value }), el("span.stat-label", { text: label })]);
}
function sectionTitle(text) { return el("h2.section-title", { text }); }
function labeledInput(label, input) {
  return el("div.field", {}, [el("label.field-label", { text: label }), input]);
}
function collapsible(title, items, open) {
  const d = el("details.card.collapsible", open ? { open: true } : {});
  d.appendChild(el("summary", { text: title }));
  d.appendChild(el("ul.warm-list", {}, items));
  return d;
}

function render(view) {
  clear(app);
  app.appendChild(view);
}

// ---------------------------------------------------------------------------
// Navigation + boot
// ---------------------------------------------------------------------------
const NAV = [
  { path: "today", label: "Today", icon: "🏠" },
  { path: "program", label: "Program", icon: "📋" },
  { path: "history", label: "Progress", icon: "📈" },
  { path: "settings", label: "Settings", icon: "⚙️" },
];
function buildNav() {
  const nav = document.getElementById("nav");
  clear(nav);
  NAV.forEach((n) => {
    nav.appendChild(el("button", { class: "nav-btn", dataset: { path: n.path }, onclick: () => navigate(n.path) }, [
      el("span.nav-icon", { text: n.icon }),
      el("span.nav-label", { text: n.label }),
    ]));
  });
}
// A workout in progress, and you're looking at some other screen (on purpose
// or because a thumb caught the nav bar): one tap takes you back to it, from
// anywhere, at the set you were on.
function resumePill(path) {
  let pill = document.getElementById("resume-pill");
  const show = path !== "session" && !!store.loadDraft();
  if (!show) { if (pill) pill.remove(); return; }
  if (pill) return;
  pill = el("button.resume-pill", { id: "resume-pill", text: "▶ Back to your workout", onclick: () => navigate("session") });
  document.body.appendChild(pill);
}

function highlightNav(path) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.path === path || (path === "session" && b.dataset.path === "today"));
  });
}

initPortraitLock();
store.onSave(schedulePush); // push local changes to the cloud when signed in
buildNav();
// Cold start with no route of its own (home-screen icon, a relaunch): pick up
// where you left off — the workout you were mid-way through, at your scroll
// position, or whatever screen you were last reading. A URL that names a
// screen (a link, a bookmark) always wins over the memory.
if (["", "#", "#/"].includes(location.hash)) {
  const back = lastRoute();
  if (back && back !== "today") location.hash = "/" + back;
}
startRouter((path, param) => {
  rememberRoute(path, param);
  highlightNav(path);
  resumePill(path);
  // The rest timer lives outside #app, so make sure it never lingers on a
  // non-workout screen. It stays persisted, though: coming back to the
  // session picks the countdown back up.
  if (path !== "session") {
    const bar = document.getElementById("rest-timer");
    if (bar) bar.classList.remove("active");
    clearInterval(restState.interval);
    restState.end = 0;
  }
  prevRoutePath = path;
});

// PWA: register the service worker for offline use, and check for updates
// whenever the app is brought back to the foreground so it stays current.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    }).catch((e) => console.warn("SW failed", e));
  });
}

// Kick off cloud sync if the user has signed in before (no-op otherwise).
initCloud();
