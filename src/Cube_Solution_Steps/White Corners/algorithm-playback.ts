import { Alg, Move, Pause } from "cubing/alg";
import type { ExperimentalMillisecondTimestamp, TwistyPlayer } from "cubing/twisty";

export type AlgorithmHand = "right" | "left";
export type AlgorithmPlaybackMode = "first" | "repeat";

export interface AlgorithmPlaybackOptions {
  hand: AlgorithmHand;
  mode: AlgorithmPlaybackMode;
  signal: AbortSignal;
  onCue: (text: string) => void;
  onProgress?: (round: number) => void;
}

export interface AlgorithmPlaybackCue {
  text: string;
  move: string;
  round: number;
  start: number;
  moveStart: number;
  moveEnd: number;
  end: number;
}

const MOVES = {
  right: [
    { move: "R", text: "Rechte Ebene hoch" },
    { move: "U", text: "Obere Ebene nach links" },
    { move: "R'", text: "Rechte Ebene runter" },
    { move: "U'", text: "Obere Ebene nach rechts" },
  ],
  left: [
    { move: "L'", text: "Linke Ebene hoch" },
    { move: "U'", text: "Obere Ebene nach rechts" },
    { move: "L", text: "Linke Ebene runter" },
    { move: "U", text: "Obere Ebene nach links" },
  ],
} as const;

const TIMING = { cue: 1000, move: 1400, gap: 600 } as const;
const REPEAT_ROUNDS = 5;
const FINAL_REPEAT_DURATION_SCALE = 0.75;

// Native pauses put each instruction before its move. Text and animation
// share this timeline, including when the user pauses, steps, or rewinds.
export function buildAlgorithmPlaybackPlan(hand: AlgorithmHand, mode: AlgorithmPlaybackMode) {
  const rounds = mode === "first" ? 1 : REPEAT_ROUNDS;
  const cues: AlgorithmPlaybackCue[] = [];
  const timeline: { animLeaf: Move | Pause; start: ExperimentalMillisecondTimestamp; end: ExperimentalMillisecondTimestamp }[] = [];
  const tokens: string[] = [];
  let timestamp = 0;
  const append = (animLeaf: Move | Pause, duration: number) => {
    tokens.push(animLeaf.toString());
    timeline.push({ animLeaf, start: timestamp as ExperimentalMillisecondTimestamp, end: (timestamp + duration) as ExperimentalMillisecondTimestamp });
    timestamp += duration;
  };
  for (let round = 1; round <= rounds; round++) {
    // Start at the introductory pace and shorten each round evenly, from 12 to 9 seconds.
    // Scale reading time, movement, and the following pause together to keep the rhythm.
    const scale = mode === "first" ? 1 : 1 - (1 - FINAL_REPEAT_DURATION_SCALE) * (round - 1) / (rounds - 1);
    for (const instruction of MOVES[hand]) {
      const start = timestamp;
      append(new Pause(), TIMING.cue * scale);
      const moveStart = timestamp;
      append(new Move(instruction.move), TIMING.move * scale);
      const moveEnd = timestamp;
      append(new Pause(), TIMING.gap * scale);
      cues.push({ ...instruction, round, start, moveStart, moveEnd, end: timestamp });
    }
  }
  return { algorithm: tokens.join(" "), cues, timeline, duration: timestamp, rounds };
}

export function cueIndexAtTimestamp(cues: readonly AlgorithmPlaybackCue[], timestamp: number): number {
  if (!cues.length) return -1;
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (cues[middle].start <= timestamp) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

export async function createAlgorithmPlayback(player: TwistyPlayer, options: AlgorithmPlaybackOptions): Promise<void> {
  const { signal, onCue, onProgress } = options;
  signal.throwIfAborted();
  const plan = buildAlgorithmPlaybackPlan(options.hand, options.mode);
  const model = player.experimentalModel;
  let cancelled = false;
  let removeTimelineListener: (() => void) | undefined;
  let abortPlayback: (() => void) | undefined;
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
  const assertActive = () => { if (cancelled) throw signal.reason; signal.throwIfAborted(); };
  const handleAbort = () => {
    cancelled = true;
    player.pause();
    abortPlayback?.();
    rejectAbort(signal.reason);
  };
  signal.addEventListener("abort", handleAbort, { once: true });

  const run = async () => {
    player.pause();
    const startingPattern = await model.currentPattern.get();
    assertActive();
    const setup = startingPattern.experimentalToTransformation();
    if (!setup) throw new Error("Der aktuelle Würfelzustand konnte nicht übernommen werden.");
    player.alg = new Alg(plan.algorithm);
    model.setupTransformation.set(setup);
    model.animationTimelineLeavesRequest.set(plan.timeline);
    player.tempoScale = 1;
    player.timestamp = "start";
    const range = await model.timeRange.get();
    assertActive();
    player.timestamp = range.start;
    const initial = await model.detailedTimelineInfo.get();
    assertActive();
    if (!Number.isFinite(range.end) || range.end <= range.start) {
      throw new Error("Die Algorithmusanimation konnte nicht vorbereitet werden.");
    }
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let started = false;
      let previousCue = -1;
      let previousRound = -1;
      const settle = (error?: unknown) => {
        if (settled) return;
        settled = true;
        if (error !== undefined) reject(error);
        else resolve();
      };
      abortPlayback = () => settle(signal.reason);
      const update = (timestamp: number) => {
        if (settled || cancelled) return;
        try {
          const index = cueIndexAtTimestamp(plan.cues, Math.max(0, timestamp - range.start));
          const cue = plan.cues[index];
          if (cue && index !== previousCue) { previousCue = index; onCue(cue.text); }
          if (cancelled) return;
          if (cue && cue.round !== previousRound) { previousRound = cue.round; onProgress?.(cue.round); }
          if (started && timestamp >= range.end - 0.001) settle();
        } catch (error) { settle(error); }
      };
      const listener = (info: Awaited<ReturnType<typeof model.detailedTimelineInfo.get>>) => update(info.timestamp);
      removeTimelineListener = () => model.detailedTimelineInfo.removeFreshListener(listener);
      model.detailedTimelineInfo.addFreshListener(listener);
      update(initial.timestamp);
      if (cancelled) { settle(signal.reason); return; }
      if (settled) return;
      started = true;
      try { player.play(); } catch (error) { settle(error); }
    });
  };
  try {
    await Promise.race([run(), aborted]);
    assertActive();
  } finally {
    player.pause();
    removeTimelineListener?.();
    abortPlayback = undefined;
    signal.removeEventListener("abort", handleAbort);
  }
}
