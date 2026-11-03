import assert from "node:assert/strict";
import test from "node:test";
import { cube3x3x3 } from "cubing/puzzles";
import { pieceFocusMask, rotationToFocus, unseenCornerPosition } from "../src/piece-focus.ts";

const kpuzzle = await cube3x3x3.kpuzzle();
const pattern = kpuzzle.defaultPattern().applyAlg("R U F' L2 D B x y");

test("identifies the fully hidden corner in every camera octant", () => {
  for (const [latitude, longitude, corner] of [
    [35, 45, 6], [35, 135, 5], [35, 225, 4], [35, 315, 7],
    [-35, 45, 2], [-35, 135, 3], [-35, 225, 0], [-35, 315, 1],
  ]) {
    assert.equal(unseenCornerPosition({ latitude, longitude }), corner);
    assert.equal(unseenCornerPosition({ latitude, longitude: longitude - 720 }), corner);
  }
});

for (const { orbitName, numPieces } of kpuzzle.definition.orbits) {
  test(`can bring every ${orbitName} piece to the visible focus position`, () => {
    for (let position = 0; position < numPieces; position++) {
      const alg = rotationToFocus(pattern, orbitName, position);
      const result = pattern.applyAlg(alg);
      assert.equal(result.patternData[orbitName].pieces[0], pattern.patternData[orbitName].pieces[position]);
      assert.ok([...alg.childAlgNodes()].every((move) => "xyz".includes(move.family)));
      assert.ok(result.applyAlg(alg.invert()).isIdentical(pattern));
    }
  });
}

test("highlights all three stickers of the chosen physical piece only", () => {
  const piece = pattern.patternData.CORNERS.pieces[6];
  const mask = pieceFocusMask(pattern, "CORNERS", piece);
  for (const [orbit, { pieces }] of Object.entries(mask.orbits)) {
    for (let index = 0; index < pieces.length; index++) {
      const expected = orbit === "CORNERS" && index === piece ? "regular" : "ignored";
      assert.ok(pieces[index].facelets.every((facelet) => facelet.mask === expected && facelet.hintMask === "invisible"));
    }
  }
  assert.equal(mask.orbits.CORNERS.pieces[piece].facelets.length, 3);
  const rotated = pattern.applyAlg(rotationToFocus(pattern, "CORNERS", 6));
  assert.equal(rotated.patternData.CORNERS.pieces[0], piece);
  assert.deepEqual(pieceFocusMask(rotated.applyMove("R"), "CORNERS", piece), mask);
});

test("rejects nonexistent positions", () => {
  for (const position of [-1, 8, 1.5, NaN]) {
    assert.throws(() => rotationToFocus(pattern, "CORNERS", position), /Ungültige Steinposition/);
  }
});
