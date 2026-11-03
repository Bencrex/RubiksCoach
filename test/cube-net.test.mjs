import assert from "node:assert/strict";
import test from "node:test";
import { cube3x3x3 } from "cubing/puzzles";
import { createCubeNet, cubeDataToNet, cubeNetToData } from "../src/cube-net.ts";
import { cubeDataToPattern, cubePatternToData } from "../src/cube-state.ts";

const kpuzzle = await cube3x3x3.kpuzzle();
const solved = "123456".repeat(9);

test("starts with six centers and refuses incomplete input", () => {
  const net = createCubeNet();
  assert.deepEqual(Object.values(net).map((stickers) => stickers[4]), [6, 5, 2, 3, 4, 1]);
  assert.equal(Object.values(net).flat().filter((value) => value !== null).length, 6);
  assert.throws(() => cubeNetToData(net), /54 Felder/);
});

test("converts six uniformly colored faces into the existing solved-state format", async () => {
  const net = {
    U: Array(9).fill(6), L: Array(9).fill(5), F: Array(9).fill(2),
    R: Array(9).fill(3), B: Array(9).fill(4), D: Array(9).fill(1),
  };
  assert.equal(cubeNetToData(net), solved);
  assert.ok((await cubeDataToPattern(cubeNetToData(net))).isIdentical(kpuzzle.defaultPattern()));
});

test("a hand-entered right turn has the correct outside-view column orientation", async () => {
  const net = {
    U: [6, 6, 2, 6, 6, 2, 6, 6, 2],
    L: Array(9).fill(5),
    F: [2, 2, 1, 2, 2, 1, 2, 2, 1],
    R: Array(9).fill(3),
    B: [6, 4, 4, 6, 4, 4, 6, 4, 4],
    D: [1, 1, 4, 1, 1, 4, 1, 1, 4],
  };
  const expected = kpuzzle.defaultPattern().applyMove("R");
  assert.ok((await cubeDataToPattern(cubeNetToData(net))).isIdentical(expected));
  assert.deepEqual(cubeDataToNet(cubePatternToData(expected)), net);
});

test("a hand-entered front turn orients the top, bottom and side rows correctly", async () => {
  const net = {
    U: [6, 6, 6, 6, 6, 6, 5, 5, 5],
    L: [5, 5, 1, 5, 5, 1, 5, 5, 1],
    F: Array(9).fill(2),
    R: [6, 3, 3, 6, 3, 3, 6, 3, 3],
    B: Array(9).fill(4),
    D: [3, 3, 3, 1, 1, 1, 1, 1, 1],
  };
  assert.ok((await cubeDataToPattern(cubeNetToData(net))).isIdentical(kpuzzle.defaultPattern().applyMove("F")));
});

test("all 54 sticker positions survive asymmetric sequences and whole-cube rotations", async () => {
  for (const alg of ["R U F' L2 D B'", "x y R U2 F' D B2 L' z", "M U M' U2 M U M'"]) {
    const pattern = kpuzzle.defaultPattern().applyAlg(alg);
    const data = cubePatternToData(pattern);
    const exported = cubeNetToData(cubeDataToNet(data));
    assert.equal(exported, data);
    assert.ok((await cubeDataToPattern(exported)).isIdentical(pattern));
  }
});

test("rejects missing stickers, invalid colors and malformed imports", () => {
  const net = cubeDataToNet(solved);
  net.U[0] = 7;
  assert.throws(() => cubeNetToData(net), /54 Felder/);
  net.U = [6];
  assert.throws(() => cubeNetToData(net), /neun Farbfelder/);
  for (const data of ["", solved.slice(1), solved + "1", solved.replace("1", "0")]) {
    assert.throws(() => cubeDataToNet(data), /54 Farbwerte/);
  }
});
