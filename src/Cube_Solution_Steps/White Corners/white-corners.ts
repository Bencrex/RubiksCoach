import type { KPattern, KPuzzle } from "cubing/kpuzzle";
import type { TwistyPlayerConfig } from "cubing/twisty";
import { STICKER_PULSE_TIMING } from "../../shared/cube-animation/sticker-pulse.ts";
import { abortableDelay, playExplanationText, type ExplanationTextHooks } from "../../shared/step-explanation/typewriter.ts";

export const WHITE_CORNERS_SENTENCES = [
  "Das nächste Ziel ist es die gesamte erste Schicht zu lösen",
] as const;

type GoalMask = Exclude<TwistyPlayerConfig["experimentalStickeringMaskOrbits"], string | undefined>;

export type WhiteCornersResume = "right-check";

// Match the centers rather than assuming that input was entered upright.
// White is underneath, yellow above, and green in front for both algorithms.
export function orientWhiteCornersPractice(pattern: KPattern): KPattern {
  const target = [5, 3, 2, 1, 4, 0];
  const queue = [pattern];
  const seen = new Set<string>();
  for (let index = 0; index < queue.length; index++) {
    const candidate = queue[index];
    const centers = candidate.patternData.CENTERS.pieces;
    const key = centers.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    if (centers.every((piece, i) => piece === target[i])) return candidate;
    queue.push(candidate.applyMove("x"), candidate.applyMove("y"));
  }
  throw new Error("Der Würfel konnte nicht an den Mittelsteinen ausgerichtet werden.");
}

export function whiteCornersPracticeMask(kpuzzle: KPuzzle, centersOnly = false): GoalMask {
  return {
    orbits: Object.fromEntries(kpuzzle.definition.orbits.map((orbit) => [orbit.orbitName, {
      pieces: Array.from({ length: orbit.numPieces }, () => ({
        facelets: Array.from({ length: orbit.orbitName === "CENTERS" ? 1 : orbit.numOrientations }, () => ({
          mask: centersOnly && orbit.orbitName !== "CENTERS" ? "dim" : "regular",
          hintMask: "invisible",
        })),
      })),
    }])),
  };
}

// Masks address solved piece identities. Keep every sticker of the first
// layer colored, not just its white stickers. "ignored" is neutral gray.
export function whiteCornersGoalMask(kpuzzle: KPuzzle): GoalMask {
  const faces: Record<string, string[]> = {
    CORNERS: ["URF", "UBR", "ULB", "UFL", "DFR", "DLF", "DBL", "DRB"],
    EDGES: ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"],
    CENTERS: ["U", "L", "F", "R", "B", "D"],
  };
  return {
    orbits: Object.fromEntries(kpuzzle.definition.orbits.map((orbit) => [orbit.orbitName, {
      pieces: faces[orbit.orbitName].map((piece) => ({
        facelets: [...piece].map(() => ({
          mask: piece.includes("U") ? "regular" : "ignored",
          hintMask: "invisible",
        })),
      })),
    }])),
  };
}

export interface ExplanationHooks extends ExplanationTextHooks {
  showGoal: () => Promise<void>;
  pulse: (dimFirstLayer: boolean) => void;
  restore: () => void;
}

// Text, sound, and cube animation share a single abortable timeline. More
// sentences can be supplied later; each disappears before the next starts.
export async function playWhiteCornersExplanation(
  hooks: ExplanationHooks,
  signal: AbortSignal,
  {
    reducedMotion = false,
    sentences = WHITE_CORNERS_SENTENCES as readonly string[],
    wait = abortableDelay,
  }: {
    reducedMotion?: boolean;
    sentences?: readonly string[];
    wait?: typeof abortableDelay;
  } = {},
): Promise<void> {
  try {
    await playExplanationText(hooks, signal, { sentences, reducedMotion, wait });

    signal.throwIfAborted();
    await hooks.showGoal();
    signal.throwIfAborted();
    // Six faster pulses over six seconds. All colored first-layer
    // stickers pulse together; the two gray layers remain steady.
    for (let pulse = 0; pulse < 6; pulse++) {
      hooks.pulse(false);
      await wait(STICKER_PULSE_TIMING.bright, signal);
      if (!reducedMotion) hooks.pulse(true);
      await wait(STICKER_PULSE_TIMING.dimmed, signal);
    }
    hooks.pulse(false);
    hooks.restore();
    hooks.clear();
  } finally {
    hooks.sound(false);
    hooks.restore();
  }
}
