import assert from "node:assert/strict";
import test from "node:test";
import { cube3x3x3 } from "cubing/puzzles";
import {
  playWhiteCornersExplanation,
  whiteCornersGoalMask,
  WHITE_CORNERS_SENTENCES,
} from "../src/Cube_Solution_Steps/White Corners/white-corners.ts";
import { abortableDelay } from "../src/shared/step-explanation/typewriter.ts";

const kpuzzle = await cube3x3x3.kpuzzle();

test("goal colors the complete solved white layer and grays both remaining layers", () => {
  const mask = whiteCornersGoalMask(kpuzzle);
  for (const [orbit, firstLayer] of [["CORNERS", 4], ["EDGES", 4], ["CENTERS", 1]]) {
    mask.orbits[orbit].pieces.forEach((piece, index) => {
      assert.ok(piece.facelets.every((facelet) => facelet.mask === (index < firstLayer ? "regular" : "ignored")));
      assert.ok(piece.facelets.every((facelet) => facelet.hintMask === "invisible"));
    });
  }
  const facelets = Object.values(mask.orbits).flatMap(({ pieces }) => pieces.flatMap(({ facelets }) => facelets));
  assert.equal(facelets.length, 54);
  assert.equal(facelets.filter(({ mask }) => mask === "regular").length, 21);
  assert.equal(facelets.filter(({ mask }) => mask === "ignored").length, 33);
});

function timeline() {
  const events = [];
  const hooks = Object.fromEntries(["write", "complete", "clear", "sound", "pulse", "restore"].map((name) => [
    name, (value) => events.push([name, value]),
  ]));
  hooks.showGoal = async () => { events.push(["goal"]); };
  const wait = async (ms, signal) => { signal.throwIfAborted(); events.push(["wait", ms]); };
  return { events, hooks, wait };
}

test("types the requested text before showing the goal, then restores the cube", async () => {
  const { events, hooks, wait } = timeline();
  await playWhiteCornersExplanation(hooks, new AbortController().signal, { wait });
  const completed = events.findIndex(([name]) => name === "complete");
  const goal = events.findIndex(([name]) => name === "goal");
  const restore = events.findIndex(([name]) => name === "restore");
  assert.deepEqual(events[completed], ["complete", WHITE_CORNERS_SENTENCES[0]]);
  assert.ok(completed < goal && goal < restore);
  assert.equal(events.slice(0, goal).filter(([name, value]) => name === "sound" && value).length, 1);
  assert.equal(events.filter(([name, value]) => name === "pulse" && value).length, 3);
  assert.equal(events.slice(goal, restore).filter(([name]) => name === "wait").reduce((ms, [, duration]) => ms + duration, 0), 4140);
  assert.deepEqual(events.at(-2), ["sound", false]);
  assert.deepEqual(events.at(-1), ["restore", undefined]);
});

test("types letters, spaces and punctuation with the same 38ms interval", async () => {
  const { events, hooks, wait } = timeline();
  const sentence = "A B,.!?";
  await playWhiteCornersExplanation(hooks, new AbortController().signal, { sentences: [sentence], wait });
  const completed = events.findIndex(([name]) => name === "complete");
  const typingWaits = events.slice(0, completed).filter(([name]) => name === "wait");
  assert.deepEqual(typingWaits, Array.from(sentence, () => ["wait", 38]));
  assert.deepEqual(events.filter(([name]) => name === "write").map(([, text]) => text), ["", "A", "A ", "A B", "A B,", "A B,.", "A B,.!", sentence]);
});

test("a sentence clears instantly and the next sentence starts with sound without an exit delay", async () => {
  const { events, hooks, wait } = timeline();
  await playWhiteCornersExplanation(hooks, new AbortController().signal, { sentences: ["Erster Satz.", "Zweiter Satz."], wait });
  const firstCompleted = events.findIndex(([name]) => name === "complete");
  const cleared = events.findIndex(([name]) => name === "clear");
  const secondStarted = events.findIndex(([name, text], index) => index > firstCompleted && name === "write" && text === "Z");
  assert.ok(firstCompleted < cleared && cleared < secondStarted);
  assert.deepEqual(events[cleared - 1], ["wait", 800]);
  assert.deepEqual(events.slice(cleared, secondStarted + 1), [
    ["clear", undefined], ["write", ""], ["sound", true], ["write", "Z"],
  ]);
  const finalClear = events.findLastIndex(([name]) => name === "clear");
  assert.deepEqual(events.slice(finalClear + 1), [["sound", false], ["restore", undefined]]);
});

test("reduced motion presents the full sentence and holds a steady goal without flashes", async () => {
  const { events, hooks, wait } = timeline();
  await playWhiteCornersExplanation(hooks, new AbortController().signal, { reducedMotion: true, wait });
  assert.deepEqual(events.filter(([name]) => name === "write"), [["write", ""], ["write", WHITE_CORNERS_SENTENCES[0]]]);
  assert.equal(events.filter(([name, value]) => name === "pulse" && value).length, 0);
});

test("abort during the goal always restores the original and silences audio", async () => {
  const { events, hooks, wait } = timeline();
  const run = new AbortController();
  hooks.showGoal = async () => { run.abort(); };
  await assert.rejects(playWhiteCornersExplanation(hooks, run.signal, { wait }), { name: "AbortError" });
  assert.deepEqual(events.slice(-2), [["sound", false], ["restore", undefined]]);
});

test("a renderer failure restores the original and silences audio", async () => {
  const { events, hooks, wait } = timeline();
  hooks.showGoal = async () => { throw new Error("renderer unavailable"); };
  await assert.rejects(playWhiteCornersExplanation(hooks, new AbortController().signal, { wait }), /renderer unavailable/);
  assert.deepEqual(events.slice(-2), [["sound", false], ["restore", undefined]]);
});

test("aborting a pending delay immediately cancels it", async () => {
  const run = new AbortController();
  const pending = abortableDelay(10_000, run.signal);
  run.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.throws(() => abortableDelay(10_000, run.signal), { name: "AbortError" });
});
