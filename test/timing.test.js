import test from "node:test";
import assert from "node:assert/strict";

import {
  setWorkSec, liftPlan, blockPlan, blockDoneBy, sessionDoneBy, sessionTotalSec,
  fmtDuration, fmtMinutes, WARMUP_SEC, COOLDOWN_SEC,
} from "../js/timing.js";
import { repRange, timeRange, distanceRange } from "../js/measures.js";
import { restSeconds } from "../js/program.js";

const S = 1000;

test("a set's work scales with reps, sides, time and distance", () => {
  assert.equal(setWorkSec(repRange(8, 8)), 15 + 28);
  assert.equal(setWorkSec(repRange(8, 8, { perSide: true })), 15 + 56);
  assert.equal(setWorkSec(timeRange(20, 40)), 15 + 30);
  assert.equal(setWorkSec(distanceRange(40, 40, { perSide: true })), 15 + 80);
});

test("a straight-set lift: changeover + first set + (sets-1) rounds of work+rest", () => {
  const lift = liftPlan({ prescription: repRange(8, 8), restSec: restSeconds("90s"), sets: 3 });
  const b = blockPlan([lift], { changeoverSec: 90 });
  assert.equal(b.pace, 43 + 90);
  assert.equal(b.activeSec, 43 + 2 * 133);
  assert.equal(b.totalSec, 90 + 43 + 2 * 133);
  assert.equal(b.fromHistory, false);
});

test("ramp-up sets cost time, at a shorter rest", () => {
  const lift = liftPlan({ prescription: repRange(5, 8), restSec: 150, sets: 4, rampSets: 3 });
  const plain = blockPlan([liftPlan({ prescription: repRange(5, 8), restSec: 150, sets: 4 })]);
  const ramped = blockPlan([lift]);
  assert.equal(ramped.activeSec - plain.activeSec, 3 * (15 + 4 * 3.5 + 60));
});

test("a logged pace replaces the model's", () => {
  const lift = liftPlan({ prescription: repRange(8, 8), restSec: 90, sets: 3, paceSec: 200 });
  const b = blockPlan([lift], { changeoverSec: 60 });
  assert.equal(b.pace, 200);
  assert.equal(b.fromHistory, true);
});

test("a superset round is both sets of work plus the longer rest", () => {
  const a = liftPlan({ prescription: repRange(10, 10), restSec: 45, sets: 3 });
  const b = liftPlan({ prescription: repRange(10, 10), restSec: 60, sets: 3 });
  const blk = blockPlan([a, b], { changeoverSec: 90 });
  assert.equal(blk.rounds, 3);
  assert.equal(blk.ticks, 6);
  assert.equal(blk.pace, a.workSec + b.workSec + 60);
  // Cheaper than the two done back to back.
  const apart = blockPlan([a]).totalSec + blockPlan([b]).totalSec;
  assert.ok(blk.totalSec < apart);
});

test("opening a lift fixes its finish; ticks then move it, and running long pushes it out", () => {
  const blk = blockPlan([liftPlan({ prescription: repRange(8, 8), restSec: 90, sets: 3 })], { changeoverSec: 90 });
  const t0 = 1_000_000_000_000;
  // Opened, nothing ticked, still on time: the promise stands.
  assert.equal(blockDoneBy(blk, { startedAt: t0, ticks: [], now: t0 + 30 * S }), t0 + blk.totalSec * S);
  // Two of three sets ticked: one round to go from the last ✓.
  const last = t0 + 300 * S;
  assert.equal(blockDoneBy(blk, { startedAt: t0, ticks: [t0 + 170 * S, last], now: last + 10 * S }), last + blk.pace * S);
  // Resting way too long: next set starts no earlier than now.
  const late = last + 600 * S;
  assert.equal(blockDoneBy(blk, { startedAt: t0, ticks: [t0 + 170 * S, last], now: late }), late + blk.firstWork * S);
  // All three ticked: done at the last ✓.
  assert.equal(blockDoneBy(blk, { ticks: [1, 2, 3].map((i) => t0 + i * S), now: t0 + 9 * S }), t0 + 3 * S);
});

test("the session's finish: warm-up until the first ✓, the open lift, the rest, the cool-down", () => {
  const mk = (sets) => blockPlan([liftPlan({ prescription: repRange(8, 8), restSec: 90, sets })], { changeoverSec: 90 });
  const blocks = [mk(3), mk(3), mk(2)];
  const t0 = 1_000_000_000_000;
  assert.equal(sessionTotalSec(blocks), WARMUP_SEC + COOLDOWN_SEC + blocks.reduce((s, b) => s + b.totalSec, 0));

  // Just started: the whole day from now.
  const fresh = sessionDoneBy(blocks.map((block, i) => ({ block, active: i === 0, ticks: [] })), { startedAt: t0, now: t0 });
  assert.equal(fresh, t0 + (WARMUP_SEC + blocks[0].activeSec + blocks[1].totalSec + blocks[2].totalSec + COOLDOWN_SEC) * S);

  // First lift done, second open and on time: done lifts cost nothing.
  const now = t0 + 20 * 60 * S;
  const mid = sessionDoneBy([
    { block: blocks[0], done: true, ticks: [t0 + 60 * S] },
    { block: blocks[1], active: true, startedAt: now, ticks: [] },
    { block: blocks[2], ticks: [] },
  ], { startedAt: t0, now });
  assert.equal(mid, now + (blocks[1].totalSec + blocks[2].totalSec + COOLDOWN_SEC) * S);
});

test("durations read as m:ss to the quarter-minute, sessions in minutes", () => {
  assert.equal(fmtDuration(399), "6:45");
  assert.equal(fmtDuration(45), "0:45");
  assert.equal(fmtMinutes(52 * 60 + 20), "52 min");
  assert.equal(fmtMinutes(65 * 60), "1 h 05");
});
