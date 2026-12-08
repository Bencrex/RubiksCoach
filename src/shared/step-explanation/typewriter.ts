export const EXPLANATION_TIMING = {
  character: 38,
  sentenceHold: 800,
} as const;

export type ExplanationPhase = "typing" | "reading" | "hidden";

export function abortableDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
  });
}

export interface ExplanationTextHooks {
  write: (text: string) => void;
  complete: (sentence: string) => void;
  clear: () => void;
  sound: (typing: boolean) => void;
}

// Shared cadence and sentence replacement for every step. The final sentence
// stays readable until the step calls clear after its own goal animation.
// Clearing is immediate: the next sentence and its sound start without an
// exit animation or a blank pause between sentences.
export async function playExplanationText(
  hooks: ExplanationTextHooks,
  signal: AbortSignal,
  {
    sentences,
    reducedMotion = false,
    wait = abortableDelay,
  }: {
    sentences: readonly string[];
    reducedMotion?: boolean;
    wait?: typeof abortableDelay;
  },
): Promise<void> {
  try {
    signal.throwIfAborted();
    for (let sentenceIndex = 0; sentenceIndex < sentences.length; sentenceIndex++) {
      const sentence = sentences[sentenceIndex];
      hooks.write("");
      hooks.sound(true);
      if (reducedMotion) {
        hooks.write(sentence);
      } else {
        let visible = "";
        for (const character of sentence) {
          signal.throwIfAborted();
          visible += character;
          hooks.write(visible);
          await wait(EXPLANATION_TIMING.character, signal);
        }
      }
      hooks.sound(false);
      hooks.complete(sentence);
      await wait(EXPLANATION_TIMING.sentenceHold, signal);
      if (sentenceIndex < sentences.length - 1) {
        hooks.clear();
        signal.throwIfAborted();
      }
    }
  } finally {
    hooks.sound(false);
  }
}
