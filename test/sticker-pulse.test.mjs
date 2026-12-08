import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, BoxGeometry } from "three";
import { createStickerPulse, STICKER_PULSE_BRIGHTNESS } from "../src/shared/cube-animation/sticker-pulse.ts";

function fixture() {
  const puzzle = new Group();
  const plane = new PlaneGeometry();
  const box = new BoxGeometry();
  const originals = [0xffffff, 0x00ff00, 0xff0000, 0xff8800, 0x2266ff, 0xffff00].map((color) => new MeshBasicMaterial({ color }));
  const gray = new MeshBasicMaterial({ color: 0x666666 });
  const black = new MeshBasicMaterial({ color: 0 });
  const stickers = originals.flatMap((material) => [new Mesh(plane, material), new Mesh(plane, material)]);
  const grayStickers = Array.from({ length: 33 }, () => new Mesh(plane, gray));
  const foundation = new Mesh(box, black);
  puzzle.add(...stickers, ...grayStickers, foundation);
  return { puzzle, originals, stickers, gray, grayStickers, foundation };
}

test("white and every colored sticker use the same brightness ratio while gray stays steady", () => {
  const { puzzle, originals, stickers, gray, grayStickers, foundation } = fixture();
  const baseColors = originals.map((material) => material.color.clone());
  const grayColor = gray.color.clone();
  const pulse = createStickerPulse(puzzle, () => {});
  pulse.setDimmed(true);

  stickers.forEach((sticker, index) => {
    const base = baseColors[Math.floor(index / 2)];
    for (const channel of ["r", "g", "b"]) {
      assert.ok(Math.abs(sticker.material.color[channel] - base[channel] * STICKER_PULSE_BRIGHTNESS) < 1e-12);
    }
  });
  assert.ok(grayStickers.every((sticker) => sticker.material === gray));
  assert.ok(gray.color.equals(grayColor));
  assert.equal(foundation.material.color.getHex(), 0);
  originals.forEach((material, index) => assert.ok(material.color.equals(baseColors[index]), "shared main-cube material is untouched"));

  // Repeated dim calls must always start from the original color.
  pulse.setDimmed(true);
  assert.equal(stickers[0].material.color.r, STICKER_PULSE_BRIGHTNESS);
  pulse.setDimmed(false);
  stickers.forEach((sticker, index) => assert.ok(sticker.material.color.equals(baseColors[Math.floor(index / 2)])));
  pulse.dispose();
});

test("preview clones are local and disposal restores assignments without disposing shared materials", () => {
  const { puzzle, originals, stickers } = fixture();
  const otherCubeSticker = new Mesh(new PlaneGeometry(), originals[0]);
  let sharedDisposals = 0;
  let cloneDisposals = 0;
  originals.forEach((material) => material.addEventListener("dispose", () => sharedDisposals++));
  const pulse = createStickerPulse(puzzle, () => {});
  const clones = new Set(stickers.map((sticker) => sticker.material));
  assert.equal(clones.size, originals.length);
  clones.forEach((material) => material.addEventListener("dispose", () => cloneDisposals++));
  pulse.setDimmed(true);
  assert.equal(otherCubeSticker.material.color.getHex(), 0xffffff);
  pulse.dispose();
  pulse.dispose();
  pulse.setDimmed(true);
  assert.equal(cloneDisposals, originals.length);
  assert.equal(sharedDisposals, 0);
  stickers.forEach((sticker, index) => assert.equal(sticker.material, originals[Math.floor(index / 2)]));
  assert.equal(otherCubeSticker.material.color.getHex(), 0xffffff);
});
