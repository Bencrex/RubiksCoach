import type { KPuzzle } from "cubing/kpuzzle";
import type { TwistyPlayerConfig } from "cubing/twisty";
import { abortableDelay, playExplanationText, type ExplanationTextHooks } from "../../shared/step-explanation/typewriter.ts";

export const WHITE_CORNERS_SENTENCES = [
  "Das nächste Ziel ist es die gesamte erste Schicht zu lösen",
] as const;

type GoalMask = Exclude<TwistyPlayerConfig["experimentalStickeringMaskOrbits"], string | undefined>;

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
    // Three pulses over 4.14 seconds (15% longer). All colored first-layer
    // stickers pulse together; the two gray layers remain steady.
    for (let pulse = 0; pulse < 3; pulse++) {
      hooks.pulse(false);
      await wait(1035, signal);
      if (!reducedMotion) hooks.pulse(true);
      await wait(345, signal);
    }
    hooks.pulse(false);
    hooks.restore();
    hooks.clear();
  } finally {
    hooks.sound(false);
    hooks.restore();
  }
}
