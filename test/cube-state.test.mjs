import assert from "node:assert/strict";
import test from "node:test";
import { cube3x3x3 } from "cubing/puzzles";
import { cubeDataToPattern, cubePatternToArray, cubePatternToData, parseCubeData } from "../src/cube-state.ts";

const solved = "123456".repeat(9);
// Keep the original example as a fixture: src/data.txt is user-editable.
const example = "123456123456124456123456123456142536123456123456132356";
const kpuzzle = await cube3x3x3.kpuzzle();

// Independent reference: rotate 54 stickers geometrically, without using the
// importer's piece tables or cubing.js to produce the input data.
const faceNames = "DFRBLU";
const normals = [[0, -1, 0], [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0]];
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
function rotate(vector, axis) {
  const cross = [
    axis[1] * vector[2] - axis[2] * vector[1],
    axis[2] * vector[0] - axis[0] * vector[2],
    axis[0] * vector[1] - axis[1] * vector[0],
  ];
  return cross.map((value, i) => value + axis[i] * dot(axis, vector));
}

function dataAfter(alg) {
  const stickers = [];
  for (let face = 0; face < 6; face++) {
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (dot([x, y, z], normals[face]) === 1) {
            stickers.push({ position: [x, y, z], normal: [...normals[face]], color: face + 1 });
          }
        }
      }
    }
  }
  for (const token of alg.split(/\s+/).filter(Boolean)) {
    const [, move, suffix] = token.match(/^([UDFBRL]w?|[MESxyz])([2']?)$/);
    const referenceFace = { M: "L", E: "D", S: "F", x: "R", y: "U", z: "F" }[move] ?? move[0];
    const axis = normals[faceNames.indexOf(referenceFace)];
    const turns = suffix === "2" ? 2 : suffix === "'" ? 3 : 1;
    for (let turn = 0; turn < turns; turn++) {
      for (const sticker of stickers) {
        const layer = dot(sticker.position, axis);
        const selected = "xyz".includes(move) || ("MES".includes(move) ? layer === 0 : move.endsWith("w") ? layer >= 0 : layer === 1);
        if (selected) {
          sticker.position = rotate(sticker.position, axis);
          sticker.normal = rotate(sticker.normal, axis);
        }
      }
    }
  }

  const data = Array(54);
  for (const { position, normal, color } of stickers) {
    const face = normals.findIndex((n) => n.every((value, i) => value === normal[i]));
    const [x, y, z] = position.map((value) => value + 1);
    const group = face === 0 || face === 5 ? 3 * x + z : face === 2 || face === 4 ? 3 * z + y : 3 * x + y;
    data[6 * group + face] = color;
  }
  return data.join("");
}

function cycleStickers(data, indices) {
  const result = [...data];
  indices.forEach((index, i) => { result[index] = data[indices[(i + 1) % indices.length]]; });
  return result.join("");
}

test("loads the solved state and tolerates a BOM and trailing newline", async () => {
  assert.ok((await cubeDataToPattern(`\uFEFF${solved}\r\n`)).isIdentical(kpuzzle.defaultPattern()));
});

test("preserves the C++ coordinates and leaves interior entries empty", () => {
  const array = parseCubeData(example);
  assert.equal(array[1][2][0][1], 4); // front at UF
  assert.equal(array[2][2][1][2], 2); // right at UR
  assert.equal(array[1][2][2][3], 5); // back at UB
  assert.equal(array[0][2][1][4], 3); // left at UL
  assert.deepEqual(array[1][1][1], [0, 0, 0, 0, 0, 0]);
  assert.equal(array.flat(3).filter((value) => value !== 0).length, 54);
});

test("loads the original example with the expected piece permutations", async () => {
  const pattern = await cubeDataToPattern(example);
  assert.deepEqual(pattern.patternData.EDGES.pieces, [2, 0, 3, 1, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(pattern.patternData.CORNERS.pieces, [1, 0, 2, 3, 4, 5, 6, 7]);
  assert.ok(Object.values(pattern.patternData).every((orbit) => orbit.orientation.every((o) => o === 0)));
  assert.ok(pattern.experimentalToTransformation().toKPattern().isIdentical(pattern));
});

for (const move of ["U", "D", "F", "B", "R", "L", "M", "E", "S", "x", "y", "z", "Rw", "Uw", "Fw"]) {
  for (const suffix of ["", "'", "2"]) {
    const alg = move + suffix;
    test(`matches geometric sticker rotation for ${alg}`, async () => {
      const imported = await cubeDataToPattern(dataAfter(alg));
      assert.ok(imported.isIdentical(kpuzzle.defaultPattern().applyAlg(alg)), alg);
      assert.equal(cubePatternToData(kpuzzle.defaultPattern().applyAlg(alg)), dataAfter(alg));
    });
  }
}

for (const alg of [
  "R U R' U' F2 D L2 B' R2 U2",
  "F R U R' U' F'",
  "x y R U2 F' D B2 L' z",
  "M U M' U2 M U M'",
  "Rw U Fw' D2 L B' Uw2 R'",
]) {
  test(`matches a combined sequence: ${alg}`, async () => {
    const pattern = kpuzzle.defaultPattern().applyAlg(alg);
    assert.ok((await cubeDataToPattern(dataAfter(alg))).isIdentical(pattern));
    assert.equal(cubePatternToData(pattern), dataAfter(alg));
  });
}

test("exports solved and imported states without changing the format", async () => {
  assert.equal(cubePatternToData(kpuzzle.defaultPattern()), solved);
  const pattern = await cubeDataToPattern(example);
  assert.equal(cubePatternToData(pattern), example);
  assert.deepEqual(cubePatternToArray(pattern), parseCubeData(example));
});

test("exports moves from an imported state and can load the saved data again", async () => {
  const pattern = (await cubeDataToPattern(example)).applyAlg("R F U' L2 D B'");
  const data = cubePatternToData(pattern);
  assert.match(data, /^[1-6]{54}$/);
  assert.notEqual(data, example);
  assert.ok((await cubeDataToPattern(data)).isIdentical(pattern));
});

test("moves continue from the imported start state", async () => {
  const start = await cubeDataToPattern(example);
  const moves = "R U F' D2 L B";
  const result = kpuzzle.defaultPattern().applyTransformation(
    start.experimentalToTransformation().applyTransformation(kpuzzle.algToTransformation(moves)),
  );
  assert.ok(result.isIdentical(start.applyAlg(moves)));
});

test("rejects malformed input and incorrect color counts", async () => {
  for (const data of ["", solved.slice(1), solved + "1", solved.replace("1", "0"), solved.replace("2", "X"), `${solved.slice(0, 6)}\n${solved.slice(6)}`]) {
    await assert.rejects(cubeDataToPattern(data), /54 Ziffern/);
  }
  await assert.rejects(cubeDataToPattern(solved.replace("1", "2")), /9-mal/);
});

test("rejects a flipped edge, twisted or mirrored corner, and incorrect parity", async () => {
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [23, 31])), /Kante ist gekippt/);
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [41, 14, 49])), /Eckendrehungen/);
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [14, 49])), /Farbkombination/);
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [31, 32])), /vertauschungen/);
});

test("rejects duplicate pieces and impossible centers", async () => {
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [10, 44])), /mehrfach/);
  await assert.rejects(cubeDataToPattern(cycleStickers(solved, [24, 29])), /Mittelsteine/);
});
