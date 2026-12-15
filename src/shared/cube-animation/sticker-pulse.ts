import type { Color, Mesh, MeshBasicMaterial, Object3D } from "three";

export const STICKER_PULSE_BRIGHTNESS = 0.7;
// Shared by every blinking phase so they all run at the same speed.
export const STICKER_PULSE_TIMING = { bright: 750, dimmed: 250 } as const;

// cubing.js's built-in "dim" palette uses different brightness ratios for
// white, red, green, etc. Clone the regular sticker materials of this preview
// and use one ratio for all colors, including white. Never modify the shared
// cubing.js materials used by the user's original cube.
export function createStickerPulse(puzzle: Object3D, render: () => void) {
  const materials = new Map<MeshBasicMaterial, { material: MeshBasicMaterial; color: Color }>();
  const assignments: { mesh: Mesh; original: MeshBasicMaterial; material: MeshBasicMaterial }[] = [];
  let disposed = false;

  puzzle.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const original = mesh.material as MeshBasicMaterial;
    if (!original.isMeshBasicMaterial || !original.visible) return;
    // Every regular cubing.js sticker color has a full-strength channel.
    // Ignored gray stickers and black foundations have none and stay steady.
    if (Math.max(original.color.r, original.color.g, original.color.b) < 0.99) return;
    let local = materials.get(original);
    if (!local) {
      local = { material: original.clone(), color: original.color.clone() };
      materials.set(original, local);
    }
    mesh.material = local.material;
    assignments.push({ mesh, original, material: local.material });
  });

  return {
    setDimmed(dimmed: boolean) {
      if (disposed) return;
      const brightness = dimmed ? STICKER_PULSE_BRIGHTNESS : 1;
      for (const { material, color } of materials.values()) material.color.copy(color).multiplyScalar(brightness);
      render();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const { mesh, original, material } of assignments) {
        if (mesh.material === material) mesh.material = original;
      }
      for (const { material } of materials.values()) material.dispose();
      render();
    },
  };
}
