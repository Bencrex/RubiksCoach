import assert from "node:assert/strict";
import test from "node:test";
import { cube3x3x3 } from "cubing/puzzles";
import { buildAlgorithmPlaybackPlan, cueIndexAtTimestamp, createAlgorithmPlayback } from "../src/Cube_Solution_Steps/White Corners/algorithm-playback.ts";
import { orientWhiteCornersPractice, whiteCornersPracticeMask } from "../src/Cube_Solution_Steps/White Corners/white-corners.ts";

const kpuzzle = await cube3x3x3.kpuzzle();
const scrambled = kpuzzle.defaultPattern().applyAlg("F R U2 B' L D2 R'");

for (const hand of ["right", "left"]) {
  test(`${hand}: one introductory round plus five gently accelerating rounds restores an arbitrary cube`, () => {
    const first = buildAlgorithmPlaybackPlan(hand, "first");
    const repeat = buildAlgorithmPlaybackPlan(hand, "repeat");
    assert.equal(first.cues.length, 4);
    assert.equal(repeat.cues.length, 20);
    assert.deepEqual(first.cues.map(({ move }) => move), hand === "right" ? ["R", "U", "R'", "U'"] : ["L'", "U'", "L", "U"]);
    assert.ok(scrambled.applyAlg(first.algorithm).applyAlg(repeat.algorithm).isIdentical(scrambled));
    assert.equal(first.duration, 12000);
    assert.equal(repeat.duration, 52500);
    for (const plan of [first, repeat]) {
      for (const cue of plan.cues) {
        assert.ok(cue.start < cue.moveStart && cue.moveStart < cue.moveEnd && cue.moveEnd < cue.end);
      }
      for (let i = 1; i < plan.timeline.length; i++) assert.equal(plan.timeline[i - 1].end, plan.timeline[i].start);
    }
  });

  test(`${hand}: repetitions start at the introductory pace and gradually shorten from 12 to 9 seconds`, () => {
    const first = buildAlgorithmPlaybackPlan(hand, "first");
    const repeat = buildAlgorithmPlaybackPlan(hand, "repeat");
    const expectedDurations = [12000, 11250, 10500, 9750, 9000];
    for (let round = 1; round <= repeat.rounds; round++) {
      const cues = repeat.cues.filter((cue) => cue.round === round);
      assert.equal(cues.at(-1).end - cues[0].start, expectedDurations[round - 1]);
      const scale = expectedDurations[round - 1] / first.duration;
      cues.forEach((cue, index) => {
        const introductoryCue = first.cues[index];
        assert.equal(cue.moveStart - cue.start, (introductoryCue.moveStart - introductoryCue.start) * scale);
        assert.equal(cue.moveEnd - cue.moveStart, (introductoryCue.moveEnd - introductoryCue.moveStart) * scale);
        assert.equal(cue.end - cue.moveEnd, (introductoryCue.end - introductoryCue.moveEnd) * scale);
      });
    }
  });
}

test("cue boundaries and rewinding select the correct instruction and round", () => {
  const { cues } = buildAlgorithmPlaybackPlan("left", "repeat");
  for (let i = 0; i < cues.length; i++) {
    assert.equal(cueIndexAtTimestamp(cues, cues[i].start), i);
    assert.equal(cueIndexAtTimestamp(cues, cues[i].end - 0.1), i);
  }
  const fourthRoundStart = cues.find((cue) => cue.round === 4).start;
  assert.equal(cues[cueIndexAtTimestamp(cues, fourthRoundStart)].round, 4);
  assert.equal(cues[cueIndexAtTimestamp(cues, 100)].round, 1);
});

test("orientation follows centers on every input rotation without changing pieces", () => {
  const target = orientWhiteCornersPractice(scrambled);
  const queue = [scrambled];
  const seen = new Set();
  for (let i = 0; i < queue.length; i++) {
    const pattern = queue[i];
    const key = pattern.patternData.CENTERS.pieces.join();
    if (seen.has(key)) continue;
    seen.add(key);
    assert.ok(orientWhiteCornersPractice(pattern).isIdentical(target));
    queue.push(pattern.applyMove("x"), pattern.applyMove("y"));
  }
  assert.equal(seen.size, 24);
  assert.deepEqual(target.patternData.CENTERS.pieces, [5, 3, 2, 1, 4, 0]);
});

test("orientation highlights only centers and restores every sticker for practice", () => {
  for (const centersOnly of [true, false]) {
    for (const [orbit, { pieces }] of Object.entries(whiteCornersPracticeMask(kpuzzle, centersOnly).orbits)) {
      const expected = centersOnly && orbit !== "CENTERS" ? "dim" : "regular";
      assert.ok(pieces.every(({ facelets }) => facelets.every(({ mask }) => mask === expected)));
    }
  }
});

function fakePlayer() {
  let timestamp = 0;
  let timeline = [];
  const listeners = new Set();
  const setup = { experimentalToTransformation: () => ({}) };
  const player = {
    plays: 0,
    pauses: 0,
    pause() { this.pauses++; },
    play() { this.plays++; },
    set timestamp(value) { timestamp = typeof value === "number" ? value : 0; },
    experimentalModel: {
      currentPattern: { get: async () => setup },
      setupTransformation: { set() {} },
      animationTimelineLeavesRequest: { set(value) { timeline = value; } },
      timeRange: { get: async () => ({ start: 0, end: timeline.at(-1).end }) },
      detailedTimelineInfo: {
        get: async () => ({ timestamp }),
        addFreshListener(fn) { listeners.add(fn); },
        removeFreshListener(fn) { listeners.delete(fn); },
      },
    },
  };
  return {
    player, listeners,
    seek(value) { timestamp = value; for (const fn of listeners) fn({ timestamp }); },
    end() { this.seek(timeline.at(-1).end); },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test("native pause and seek do not restart playback; end removes the listener", async () => {
  const fake = fakePlayer();
  const cues = [];
  let finished = false;
  const pending = createAlgorithmPlayback(fake.player, {
    hand: "right", mode: "first", signal: new AbortController().signal,
    onCue: (text) => cues.push(text),
  }).then(() => { finished = true; });
  await flush();
  assert.equal(fake.player.plays, 1);
  fake.player.pause();
  fake.seek(4500);
  assert.equal(cues.at(-1), "Obere Ebene nach links");
  fake.seek(0);
  assert.equal(cues.at(-1), "Rechte Ebene hoch");
  await flush();
  assert.equal(finished, false);
  assert.equal(fake.player.plays, 1);
  fake.end();
  await pending;
  assert.equal(fake.listeners.size, 0);
});

test("abort cancels a paused playback and removes its timeline listener", async () => {
  const fake = fakePlayer();
  const run = new AbortController();
  const pending = createAlgorithmPlayback(fake.player, {
    hand: "left", mode: "repeat", signal: run.signal, onCue() {},
  });
  await flush();
  fake.player.pause();
  run.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(fake.listeners.size, 0);
});
