export type CubeFace = "U" | "L" | "F" | "R" | "B" | "D";
export type CubeColor = 1 | 2 | 3 | 4 | 5 | 6;
export type CubeNet = Record<CubeFace, (CubeColor | null)[]>;

export const CUBE_COLORS: { value: CubeColor; name: string; hex: string }[] = [
  { value: 6, name: "Weiß", hex: "#ffffff" },
  { value: 5, name: "Orange", hex: "#ff7814" },
  { value: 2, name: "Grün", hex: "#20c568" },
  { value: 3, name: "Rot", hex: "#f44049" },
  { value: 4, name: "Blau", hex: "#3883f9" },
  { value: 1, name: "Gelb", hex: "#ffd51b" },
];

export const CUBE_FACES: { face: CubeFace; name: string; color: CubeColor; colorName: string }[] = [
  { face: "U", name: "oben", color: 6, colorName: "Weiß" },
  { face: "L", name: "links", color: 5, colorName: "Orange" },
  { face: "F", name: "vorne", color: 2, colorName: "Grün" },
  { face: "R", name: "rechts", color: 3, colorName: "Rot" },
  { face: "B", name: "hinten", color: 4, colorName: "Blau" },
  { face: "D", name: "unten", color: 1, colorName: "Gelb" },
];

export function createCubeNet(): CubeNet {
  const net = {} as CubeNet;
  for (const { face, color } of CUBE_FACES) {
    net[face] = Array(9).fill(null);
    net[face][4] = color;
  }
  return net;
}

// Each face is viewed from outside. Map its rows/columns to the existing C++
// file order: six interleaved faces D,F,R,B,L,U for every (x,y) pair.
export function netStickerDataIndex(face: CubeFace, sticker: number): number {
  const row = Math.floor(sticker / 3);
  const column = sticker % 3;
  switch (face) {
    case "D": return 6 * (3 * column + row);
    case "F": return 6 * (3 * column + 2 - row) + 1;
    case "R": return 6 * (3 * column + 2 - row) + 2;
    case "B": return 6 * (3 * (2 - column) + 2 - row) + 3;
    case "L": return 6 * (3 * (2 - column) + 2 - row) + 4;
    case "U": return 6 * (3 * column + 2 - row) + 5;
  }
}

export function cubeNetToData(net: CubeNet): string {
  const data: number[] = Array(54);
  for (const { face } of CUBE_FACES) {
    if (net[face].length !== 9) throw new Error("Jede Seite braucht genau neun Farbfelder.");
    net[face].forEach((color, sticker) => {
      if (!Number.isInteger(color) || color === null || color < 1 || color > 6) {
        throw new Error("Bitte färbe zuerst alle 54 Felder ein.");
      }
      data[netStickerDataIndex(face, sticker)] = color;
    });
  }
  return data.join("");
}

export function cubeDataToNet(text: string): CubeNet {
  const data = text.trim();
  if (!/^[1-6]{54}$/.test(data)) throw new Error("Der Würfelzustand braucht genau 54 Farbwerte.");
  const net = createCubeNet();
  for (const { face } of CUBE_FACES) {
    net[face] = Array.from({ length: 9 }, (_, sticker) =>
      Number(data[netStickerDataIndex(face, sticker)]) as CubeColor,
    );
  }
  return net;
}
