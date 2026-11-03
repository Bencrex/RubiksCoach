import { KPattern, type KPatternData } from "cubing/kpuzzle";
import { cube3x3x3 } from "cubing/puzzles";

// array4d[x][y][z][face], as in the C++ program. Interior entries stay 0.
export type CubeArray = number[][][][];

const FACE_INDEX = { D: 0, F: 1, R: 2, B: 3, L: 4, U: 5 } as const;
type Face = keyof typeof FACE_INDEX;

// cubing.js piece order and sticker order (including corner handedness).
const ORBIT_FACELETS = {
  EDGES: ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"],
  CORNERS: ["URF", "UBR", "ULB", "UFL", "DFR", "DLF", "DBL", "DRB"],
  CENTERS: ["U", "L", "F", "R", "B", "D"],
};

function createCubeArray(): CubeArray {
  return Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () =>
      Array.from({ length: 3 }, () => Array(6).fill(0)),
    ),
  );
}

export function parseCubeData(text: string): CubeArray {
  const data = text.trim();
  if (!/^[1-6]{54}$/.test(data)) {
    throw new Error("data.txt muss genau 54 Ziffern von 1 bis 6 enthalten.");
  }
  for (let color = 1; color <= 6; color++) {
    if ([...data].filter((value) => Number(value) === color).length !== 9) {
      throw new Error(`Farbe ${color} muss genau 9-mal vorkommen.`);
    }
  }

  const array4d = createCubeArray();

  // Same loop order and assignments as in the C++ loader.
  let i = 0;
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 3; y++) {
      array4d[x][0][y][0] = Number(data[i]); // down
      array4d[x][y][0][1] = Number(data[i + 1]); // front
      array4d[2][y][x][2] = Number(data[i + 2]); // right
      array4d[x][y][2][3] = Number(data[i + 3]); // back
      array4d[0][y][x][4] = Number(data[i + 4]); // left
      array4d[x][2][y][5] = Number(data[i + 5]); // up
      i += 6;
    }
  }
  return array4d;
}

function pieceCoordinates(facelets: string): [number, number, number] {
  const x = facelets.includes("R") ? 2 : facelets.includes("L") ? 0 : 1;
  const y = facelets.includes("U") ? 2 : facelets.includes("D") ? 0 : 1;
  const z = facelets.includes("B") ? 2 : facelets.includes("F") ? 0 : 1;
  return [x, y, z];
}

function readPieceColors(array4d: CubeArray, facelets: string): number[] {
  const [x, y, z] = pieceCoordinates(facelets);
  return [...facelets].map((face) => array4d[x][y][z][FACE_INDEX[face as Face]]);
}

export function cubePatternToArray(pattern: KPattern): CubeArray {
  const array4d = createCubeArray();
  for (const [orbit, definitions] of Object.entries(ORBIT_FACELETS)) {
    const { pieces, orientation } = pattern.patternData[orbit];
    definitions.forEach((position, index) => {
      const [x, y, z] = pieceCoordinates(position);
      const homeFaces = definitions[pieces[index]];
      // Center rotation does not affect its color; modulo 1 also handles it.
      [...homeFaces].forEach((homeFace, sticker) => {
        const targetFace = position[(sticker + orientation[index]) % position.length] as Face;
        array4d[x][y][z][FACE_INDEX[targetFace]] = FACE_INDEX[homeFace as Face] + 1;
      });
    });
  }
  return array4d;
}

export function cubePatternToData(pattern: KPattern): string {
  const array4d = cubePatternToArray(pattern);
  const values: number[] = [];
  // Exact inverse of the six C++ assignments, including the x/y loop order.
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 3; y++) {
      values.push(
        array4d[x][0][y][0], // down
        array4d[x][y][0][1], // front
        array4d[2][y][x][2], // right
        array4d[x][y][2][3], // back
        array4d[0][y][x][4], // left
        array4d[x][2][y][5], // up
      );
    }
  }
  return values.join("");
}

function permutationParity(pieces: number[]): number {
  let parity = 0;
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      if (pieces[i] > pieces[j]) parity ^= 1;
    }
  }
  return parity;
}

function validateReachablePattern(pattern: KPattern): void {
  // Normalize rotated cubes before checking parity. This also checks that the
  // six centers describe a rotation of a cube, rather than a mirrored scheme.
  const queue = [pattern];
  const seen = new Set<string>();
  let normalized: KPattern | undefined;
  while (queue.length) {
    const candidate = queue.shift()!;
    const centers = candidate.patternData.CENTERS.pieces;
    const key = centers.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    if (centers.every((piece, i) => piece === i)) {
      normalized = candidate;
      break;
    }
    queue.push(candidate.applyMove("x"), candidate.applyMove("y"));
  }
  if (!normalized) {
    throw new Error("Die Mittelsteine bilden keine gültige Würfelausrichtung.");
  }

  const { EDGES, CORNERS } = normalized.patternData;
  if (EDGES.orientation.reduce((sum, value) => sum + value, 0) % 2 !== 0) {
    throw new Error("Ungültiger Zustand: Eine einzelne Kante ist gekippt.");
  }
  if (CORNERS.orientation.reduce((sum, value) => sum + value, 0) % 3 !== 0) {
    throw new Error("Ungültiger Zustand: Die Eckendrehungen passen nicht zusammen.");
  }
  if (permutationParity(EDGES.pieces) !== permutationParity(CORNERS.pieces)) {
    throw new Error("Ungültiger Zustand: Kanten- und Eckenvertauschungen passen nicht zusammen.");
  }
}

export async function cubeDataToPattern(text: string): Promise<KPattern> {
  const array4d = parseCubeData(text);
  const kpuzzle = await cube3x3x3.kpuzzle();
  const patternData: KPatternData = {};

  for (const [orbit, definitions] of Object.entries(ORBIT_FACELETS)) {
    const pieces: number[] = [];
    const orientation: number[] = [];
    const homeColors = definitions.map((faces) =>
      [...faces].map((face) => FACE_INDEX[face as Face] + 1),
    );

    for (const position of definitions) {
      const colors = readPieceColors(array4d, position);
      let found = false;
      for (let piece = 0; piece < definitions.length && !found; piece++) {
        for (let twist = 0; twist < colors.length; twist++) {
          if (homeColors[piece].every((color, f) => colors[(f + twist) % colors.length] === color)) {
            pieces.push(piece);
            orientation.push(twist);
            found = true;
            break;
          }
        }
      }
      if (!found) {
        throw new Error(`Ungültige Farbkombination bei ${position}: ${colors.join(", ")}.`);
      }
    }
    if (new Set(pieces).size !== definitions.length) {
      throw new Error(`Ein Stein kommt mehrfach vor (${orbit}).`);
    }
    patternData[orbit] = { pieces, orientation };
  }

  // The file stores colors, so the orientation of a center is unknown.
  patternData.CENTERS.orientationMod = [1, 1, 1, 1, 1, 1];
  const pattern = new KPattern(kpuzzle, patternData);
  validateReachablePattern(pattern);
  return pattern;
}
