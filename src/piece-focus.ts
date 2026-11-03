import { Alg } from "cubing/alg";
import type { KPattern } from "cubing/kpuzzle";
import type { TwistyPlayerConfig } from "cubing/twisty";

export type PieceOrbit = "CORNERS" | "EDGES" | "CENTERS";
export const CORNER_POSITIONS = ["URF", "UBR", "ULB", "UFL", "DFR", "DLF", "DBL", "DRB"];
type FocusMask = Exclude<TwistyPlayerConfig["experimentalStickeringMaskOrbits"], string | undefined>;

// The camera longitude is measured from F towards R. The opposite signs
// identify the corner whose three faces point away from the current camera.
export function unseenCornerPosition(view: { latitude: number; longitude: number }): number {
  const longitude = view.longitude * Math.PI / 180;
  const vertical = view.latitude >= 0 ? "D" : "U";
  const horizontal = Math.sin(longitude) >= 0 ? "L" : "R";
  const depth = Math.cos(longitude) >= 0 ? "B" : "F";
  return CORNER_POSITIONS.findIndex((faces) =>
    [vertical, horizontal, depth].every((face) => faces.includes(face)),
  );
}

// Search only the 24 whole-cube orientations. No face turns or solver are
// involved. Target 0 is URF for corners, UF for edges, and U for centers.
export function rotationToFocus(pattern: KPattern, orbit: PieceOrbit, position: number): Alg {
  const count = pattern.patternData[orbit]?.pieces.length;
  if (!Number.isInteger(position) || position < 0 || position >= count) {
    throw new Error("Ungültige Steinposition für den Fokus.");
  }
  const queue = [{ transformation: pattern.kpuzzle.identityTransformation(), alg: new Alg() }];
  const seen = new Set<string>();
  const rotations = ["x", "x'", "x2", "y", "y'", "y2", "z", "z'", "z2"];
  while (queue.length) {
    const { transformation, alg } = queue.shift()!;
    const key = transformation.transformationData.CENTERS.permutation.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    if (transformation.transformationData[orbit].permutation[0] === position) return alg;
    for (const move of rotations) {
      queue.push({ transformation: transformation.applyMove(move), alg: alg.concat(move) });
    }
  }
  throw new Error("Der Stein konnte nicht in die Fokusposition gedreht werden.");
}

// Masks address a piece's identity, not its current position. The highlight
// therefore follows the same physical piece through subsequent moves.
export function pieceFocusMask(pattern: KPattern, orbit: PieceOrbit, piece: number): FocusMask {
  return {
    orbits: Object.fromEntries(pattern.kpuzzle.definition.orbits.map((definition) => [
      definition.orbitName,
      { pieces: Array.from({ length: definition.numPieces }, (_, index) => ({
        facelets: Array.from({ length: definition.numOrientations }, () => ({
          mask: definition.orbitName === orbit && index === piece ? "regular" : "ignored",
          hintMask: "invisible",
        })),
      })) },
    ])),
  };
}
