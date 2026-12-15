<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { cube3x3x3 } from "cubing/puzzles";
  import { TwistyPlayer } from "cubing/twisty";
  import type { CubeController } from "../../cube-controller.js";
  import { ExplanationText, ElectricHum, abortableDelay, playExplanationText, type ExplanationPhase } from "../../shared/step-explanation/index.js";
  import { createStickerPulse, STICKER_PULSE_TIMING } from "../../shared/cube-animation/sticker-pulse.js";
  import { playWhiteCornersExplanation, whiteCornersGoalMask, whiteCornersPracticeMask, orientWhiteCornersPractice, type WhiteCornersResume } from "./white-corners.js";
  import { createAlgorithmPlayback } from "./algorithm-playback.js";

  let { controller, disabled, resume, onedit, children }: {
    controller: CubeController | undefined;
    disabled: boolean;
    resume?: WhiteCornersResume;
    onedit: () => void;
    children: Snippet;
  } = $props();

  type Action = "none" | "first" | "repeat" | "check" | "done";
  let active = $state(false);
  let phase = $state<ExplanationPhase>("typing");
  let goalVisible = $state(false);
  let lessonVisible = $state(false);
  let visibleText = $state("");
  let announcement = $state("");
  let reducedMotion = $state(false);
  let action = $state<Action>("none");
  let hand = $state<"right" | "left">("right");
  let playing = $state(false);
  let round = $state(1);
  let repeating = $state(false);
  let continuationSeconds = $state(0);
  let success = $state(false);
  let resumeStarted = false;
  let choose: ((answer: "continue" | "edit") => void) | undefined;
  let previewHost: HTMLDivElement;
  let panel = $state<HTMLDivElement>();
  let trigger: HTMLButtonElement;
  let preview: TwistyPlayer | undefined;
  let controlsObserver: MutationObserver | undefined;
  let stickerPulse: ReturnType<typeof createStickerPulse> | undefined;
  let aborter: AbortController | undefined;
  let hum: ElectricHum | undefined;
  const statusLabel = $derived(goalVisible ? "ZIELANSICHT" : success ? "GESCHAFFT" : lessonVisible ? (hand === "right" ? "RECHTSHANDALGORITHMUS" : "LINKSHANDALGORITHMUS") : "WEISSE ECKEN");

  $effect(() => {
    if (resume === "right-check" && controller && !disabled && !resumeStarted) {
      resumeStarted = true;
      untrack(() => void start(true));
    }
  });

  onMount(() => {
    const cancel = () => { hum?.stop(); aborter?.abort(); };
    const cancelWhenHidden = () => { if (document.hidden) cancel(); };
    document.addEventListener("visibilitychange", cancelWhenHidden);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancelWhenHidden);
      window.removeEventListener("pagehide", cancel);
      cancel();
      removePreview();
    };
  });

  function removePreview() {
    controlsObserver?.disconnect();
    controlsObserver = undefined;
    stickerPulse?.dispose();
    stickerPulse = undefined;
    preview?.pause();
    preview?.remove();
    preview = undefined;
  }

  function textHooks() {
    return {
      write: (text: string) => { phase = "typing"; visibleText = text; },
      complete: () => { phase = "reading"; },
      clear: () => { visibleText = ""; phase = "hidden"; },
      sound: (typing: boolean) => hum?.setTyping(typing),
    };
  }

  function read(text: string) { visibleText = text; phase = "reading"; }

  async function narrate(sentences: readonly string[], signal: AbortSignal) {
    await playExplanationText(textHooks(), signal, { sentences, reducedMotion });
  }

  async function waitForContinuation(signal: AbortSignal) {
    try {
      for (let seconds = 5; seconds > 0; seconds--) {
        signal.throwIfAborted();
        continuationSeconds = seconds;
        await abortableDelay(1000, signal);
      }
    } finally { continuationSeconds = 0; }
  }

  async function waitForAction(nextAction: Action, signal: AbortSignal) {
    signal.throwIfAborted();
    action = nextAction;
    try {
      return await new Promise<"continue" | "edit">((resolve, reject) => {
        const abort = () => { choose = undefined; reject(signal.reason); };
        signal.addEventListener("abort", abort, { once: true });
        choose = (answer) => {
          choose = undefined;
          signal.removeEventListener("abort", abort);
          resolve(answer);
        };
      });
    } finally { action = "none"; }
  }

  function makePreview() {
    const player = new TwistyPlayer({
      puzzle: "3x3x3", visualization: "3D", background: "none",
      controlPanel: "none", viewerLink: "none", hintFacelets: "none",
      experimentalDragInput: "none", experimentalMovePressInput: "none",
      cameraLatitude: 35, cameraLongitude: 35,
    });
    player.style.width = "100%";
    player.style.height = "100%";
    preview = player;
    previewHost.append(player);
    return player;
  }

  function preparePracticeControls(player: TwistyPlayer) {
    player.controlPanel = "bottom-row";
    const trimControls = () => {
      const buttons = player.buttons?.buttons;
      if (!buttons) return false;
      player.contentWrapper.querySelector("twisty-scrubber")?.remove();
      player.contentWrapper.style.gridTemplateRows = "7fr minmax(2em, 1fr)";
      buttons.fullscreen.remove();
      buttons["twizzle-link"].remove();
      return true;
    };
    if (!trimControls()) {
      controlsObserver = new MutationObserver(() => {
        if (trimControls()) controlsObserver?.disconnect();
      });
      controlsObserver.observe(player.contentWrapper, { childList: true });
    }
  }

  async function ready(player: TwistyPlayer, signal: AbortSignal) {
    const deadline = Date.now() + 10000;
    while (true) {
      signal.throwIfAborted();
      const canvases = await player.experimentalCurrentCanvases();
      if (canvases.length && canvases.every((canvas) => canvas.width > 0 && canvas.height > 0)) {
        await player.experimentalCurrentThreeJSPuzzleObject();
        signal.throwIfAborted();
        return;
      }
      if (Date.now() > deadline) throw new Error("Die Würfelanimation konnte nicht geladen werden.");
      await abortableDelay(50, signal);
    }
  }

  async function pulsePlayer(player: TwistyPlayer, signal: AbortSignal, count: number) {
    const puzzle = await player.experimentalCurrentThreeJSPuzzleObject();
    const vantages = Array.from(await player.experimentalCurrentVantages());
    signal.throwIfAborted();
    stickerPulse = createStickerPulse(puzzle, () => { for (const vantage of vantages) vantage.scheduleRender(); });
    for (let i = 0; i < count; i++) {
      stickerPulse.setDimmed(false);
      await abortableDelay(STICKER_PULSE_TIMING.bright, signal);
      if (!reducedMotion) stickerPulse.setDimmed(true);
      await abortableDelay(STICKER_PULSE_TIMING.dimmed, signal);
    }
    stickerPulse.dispose();
    stickerPulse = undefined;
  }

  async function practice(player: TwistyPlayer, signal: AbortSignal) {
    await waitForAction("first", signal);
    repeating = false;
    playing = true;
    player.controlPanel = "bottom-row";
    try {
      await createAlgorithmPlayback(player, { hand, mode: "first", signal, onCue: read, onProgress: (next) => { round = next; } });
    } finally { playing = false; }
    await waitForContinuation(signal);
    await narrate([
      "Wir wiederholen den Algorithmus fünf Mal.",
      "Danach sieht der Würfel wieder wie am Anfang aus.",
      "Weiter geht’s, fünf Wiederholungen fehlen noch.",
    ], signal);
    await waitForAction("repeat", signal);
    repeating = true;
    playing = true;
    try {
      await createAlgorithmPlayback(player, { hand, mode: "repeat", signal, onCue: read, onProgress: (next) => { round = next; } });
    } finally { playing = false; }
  }

  async function start(atCheck = false) {
    const app = controller;
    if (!app || disabled || active) return;
    active = true;
    goalVisible = lessonVisible = success = false;
    continuationSeconds = 0;
    action = "none";
    hand = "right";
    visibleText = announcement = "";
    phase = "typing";
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const run = new AbortController();
    aborter = run;
    const sound = new ElectricHum();
    hum = sound;
    let editRequested = false;
    try {
      await app.presentExplanation(async () => {
        await tick();
        run.signal.throwIfAborted();
        panel?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "nearest" });
        const kpuzzle = await cube3x3x3.kpuzzle();
        run.signal.throwIfAborted();
        if (!atCheck) {
          const goal = makePreview();
          goal.id = "white-corners-goal";
          goal.experimentalStickeringMaskOrbits = whiteCornersGoalMask(kpuzzle);
          goal.setAttribute("aria-label", "Zielstellung: weiße Fläche und erste Schicht gelöst, übrige Schichten grau");
          await playWhiteCornersExplanation({
            ...textHooks(),
            showGoal: async () => {
              await ready(goal, run.signal);
              const puzzle = await goal.experimentalCurrentThreeJSPuzzleObject();
              const vantages = Array.from(await goal.experimentalCurrentVantages());
              run.signal.throwIfAborted();
              stickerPulse = createStickerPulse(puzzle, () => { for (const vantage of vantages) vantage.scheduleRender(); });
              goalVisible = true;
              announcement = "Zielstellung: Die weiße Fläche und die erste Schicht sind gelöst.";
              await tick();
            },
            pulse: (dim) => stickerPulse?.setDimmed(dim),
            restore: () => { goalVisible = false; },
          }, run.signal, { reducedMotion });
          removePreview();
        }
        const pattern = orientWhiteCornersPractice(await app.twistyPlayer.experimentalModel.currentPattern.get());
        run.signal.throwIfAborted();
        const lesson = makePreview();
        preparePracticeControls(lesson);
        lesson.id = "white-corners-practice";
        lesson.setAttribute("aria-label", "Übungswürfel: Weiß unten, Gelb oben und Grün vorne");
        lesson.experimentalModel.setupTransformation.set(pattern.experimentalToTransformation());
        lesson.experimentalStickeringMaskOrbits = whiteCornersPracticeMask(kpuzzle, !atCheck);
        await ready(lesson, run.signal);
        lessonVisible = true;
        if (!atCheck) {
          await narrate([
            "Du erlernst jetzt einen Algorithmus, um die weißen Ecken zu lösen.",
            "Dafür musst du den Zauberwürfel wie in der Grafik ausrichten.",
            "Orientiere dich dabei an den Mittelsteinen.",
          ], run.signal);
          read("Richte den Zauberwürfel wie in der Grafik aus. Orientiere dich dabei an den Mittelsteinen.");
          // Same cadence as the goal view; five pulses keep the centers blinking for five seconds.
          await pulsePlayer(lesson, run.signal, 5);
          // Keep the instruction visible and allow time to finish and assess the orientation.
          await abortableDelay(5000, run.signal);
          // Extend the pause by five seconds and show when the lesson will continue.
          await waitForContinuation(run.signal);
          lesson.experimentalStickeringMaskOrbits = whiteCornersPracticeMask(kpuzzle);
          await narrate([
            "Wir fangen mit dem Rechtshandalgorithmus an. Dieser beinhaltet vier Drehungen.",
            "Mach die Drehungen jetzt mit.",
          ], run.signal);
          await practice(lesson, run.signal);
        }
        read("Kurzer Check: Sieht dein Würfel wieder wie am Anfang aus?");
        if (await waitForAction("check", run.signal) === "edit") {
          editRequested = true;
          return;
        }
        hand = "left";
        lesson.controlPanel = "none";
        await narrate([
          "Weiter geht es mit dem Linkshandalgorithmus.",
          "Dieser funktioniert sehr ähnlich wie der Rechtshandalgorithmus.",
          "Mach die Drehungen jetzt mit.",
        ], run.signal);
        await practice(lesson, run.signal);
        success = true;
        await narrate(["Sehr gut, du hast alle Algorithmen erlernt, um die weißen Ecken zu lösen."], run.signal);
        await waitForAction("done", run.signal);
        announcement = "Rechtshandalgorithmus und Linkshandalgorithmus gelernt.";
      });
    } catch (error) {
      if (!run.signal.aborted) app.showError(error);
    } finally {
      run.abort();
      sound.stop();
      removePreview();
      hum = undefined;
      aborter = undefined;
      choose = undefined;
      goalVisible = lessonVisible = playing = success = false;
      continuationSeconds = 0;
      action = "none";
      active = false;
      if (!editRequested && trigger?.isConnected && document.activeElement === document.body && !document.hidden) trigger.focus({ preventScroll: true });
    }
    if (editRequested) onedit();
  }
</script>

<button bind:this={trigger} id="white-corners" class="white-corners-trigger" type="button" disabled={disabled || active} onclick={() => void start()}>
  <span class="trigger-mark" aria-hidden="true">◇</span>
  Weiße Ecken
  <span class="trigger-arrow" aria-hidden="true">↗</span>
</button>

<div class="white-corners-presentation" class:active class:goal-visible={goalVisible} class:lesson-visible={lessonVisible} class:reduced-motion={reducedMotion} class:success>
  {#if active}
    <ExplanationText bind:element={panel} text={visibleText} {phase} stepLabel="LÖSUNGSSCHRITT 02" {statusLabel} />
  {/if}
  <div class="cube-stage">
    <div class="original-cube" inert={active} aria-hidden={goalVisible || lessonVisible}>
      {@render children()}
    </div>
    <div bind:this={previewHost} class="goal-cube" aria-hidden={!goalVisible && !lessonVisible} inert={!playing}>
      {#if goalVisible}<span class="goal-orbit" aria-hidden="true"></span>{/if}
    </div>
    {#if goalVisible}<p class="goal-caption" aria-hidden="true"><span></span> DEIN ZIEL · ERSTE SCHICHT</p>{/if}
    {#if lessonVisible}
      <p class="orientation-caption">Weiß unten · Gelb oben · Grün vorne</p>
      {#if continuationSeconds > 0}
        <div class="continuation-countdown" role="timer" aria-label={`Fortsetzung in ${continuationSeconds} Sekunden`}>
          <span>Fortsetzung in:</span>
          <strong>{continuationSeconds}</strong>
        </div>
      {/if}
      {#if playing && repeating}<p class="practice-progress" role="status">Wiederholung {round} von 5</p>{/if}
      {#if action === "first" || action === "repeat"}
        <div class="practice-overlay">
          <button class="primary-button" id="practice-start" type="button" onclick={() => choose?.("continue")}>
            {action === "repeat" ? "Fünf Mal wiederholen" : hand === "right" ? "Züge mitmachen" : "Starte Algorithmus"}
          </button>
        </div>
      {/if}
      {#if success}<div class="success-aura" aria-hidden="true"><span>✓</span></div>{/if}
    {/if}
  </div>
  {#if playing}<p class="playback-help">Mit den Knöpfen unter dem Würfel kannst du pausieren und zurückspulen.</p>{/if}
  {#if action === "check"}
    <div class="check-actions">
      <button id="next-algorithm" class="primary-button" type="button" onclick={() => choose?.("continue")}>Nächsten Algorithmus lernen</button>
      <button id="practice-edit" class="secondary-button" type="button" onclick={() => choose?.("edit")}>Mein Würfel sieht anders aus</button>
    </div>
  {:else if action === "done"}
    <button id="practice-done" class="primary-button" type="button" onclick={() => choose?.("continue")}>Fertig</button>
  {/if}
  {#if active}<button class="close-lesson" type="button" onclick={() => aborter?.abort()}>Lerneinheit schließen</button>{/if}
</div>
<span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</span>

<style>
  button#white-corners.white-corners-trigger {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.85rem 1rem;
    border: 1px solid #78ddd65c;
    background: linear-gradient(110deg, #163b3a, #252f32);
    color: #e8fffc;
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  button#white-corners.white-corners-trigger:enabled:hover { background: linear-gradient(110deg, #20504e, #293d40); border-color: #84f5e6; }
  .trigger-mark { color: #a3fff0; font-size: 1.55rem; line-height: 1; text-shadow: 0 0 12px #80ffe580; }
  .trigger-arrow { margin-left: auto; color: #a3d8d1; font-size: 1.1rem; }
  .white-corners-presentation { min-width: 0; }
  .cube-stage { position: relative; isolation: isolate; }
  .original-cube { transition: opacity 240ms ease; }
  .active .original-cube { pointer-events: none; }
  .goal-visible .original-cube { opacity: 0; }
  .lesson-visible .original-cube { opacity: 0; }
  .goal-cube { position: absolute; inset: 0; z-index: 1; visibility: hidden; opacity: 0; pointer-events: none; transition: opacity 240ms ease; }
  .goal-visible .goal-cube { visibility: visible; opacity: 1; }
  .lesson-visible .goal-cube { visibility: visible; opacity: 1; pointer-events: auto; }
  .orientation-caption { position: absolute; top: 0; left: 0; right: 0; margin: 0.6rem 0; z-index: 2; text-align: center; color: #b6e9df; font-size: 0.72rem; pointer-events: none; }
  .continuation-countdown { position: absolute; top: 2.1rem; right: 0.7rem; z-index: 2; display: grid; justify-items: center; gap: 0.1rem; padding: 0.35rem 0.5rem; border-radius: 0.4rem; background: #192221cc; color: #b6d4cf; font-size: 0.65rem; line-height: 1.4; pointer-events: none; }
  .continuation-countdown strong { color: #e6fff7; font-size: 1.1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .practice-progress { position: absolute; left: 0; right: 0; bottom: 3.2rem; z-index: 2; margin: 0; text-align: center; color: #e6fff7; font-size: 0.75rem; pointer-events: none; }
  .practice-overlay { position: absolute; inset: 2.4rem 0 3rem; z-index: 3; display: grid; place-items: center; background: #19222188; border-radius: 12px; }
  .practice-overlay button { min-width: 0; max-width: calc(100% - 2rem); box-shadow: 0 8px 30px #0006; }
  .check-actions { display: grid; justify-items: center; gap: 0.5rem; margin-top: 0.5rem; }
  button.secondary-button { font-size: 0.8rem; background: transparent; border-color: transparent; color: #b6d4cf; }
  .playback-help { margin: 0.4rem 0; color: #b6d4cf; text-align: center; font-size: 0.75rem; line-height: 1.5; }
  button.close-lesson { display: block; margin: 0.75rem auto 0; background: transparent; border-color: transparent; color: #a4b9b6; font-size: 0.72rem; }
  .success-aura { position: absolute; inset: 12% 3% 18%; z-index: 2; border: 2px solid #98ffe67a; border-radius: 50%; box-shadow: 0 0 35px #98ffe642, inset 0 0 30px #98ffe626; pointer-events: none; animation: success-glow 1.4s ease-in-out infinite alternate; }
  .success-aura span { position: absolute; right: 8%; top: 2%; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: #98ffe6; color: #17362f; font-size: 1.3rem; }
  @keyframes success-glow { to { box-shadow: 0 0 55px #98ffe65c, inset 0 0 35px #98ffe62b; } }
  .goal-orbit { position: absolute; inset: 18% 5%; z-index: -1; border-radius: 50%; background: radial-gradient(ellipse, #9cffe21f, transparent 65%); filter: blur(15px); animation: goal-breathe 1s ease-in-out infinite; }
  .goal-caption { position: absolute; left: 0; right: 0; bottom: 0.3rem; z-index: 2; display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin: 0; color: var(--coach-explanation-label); font: 0.62rem/1.5 ui-monospace, monospace; letter-spacing: 0.13em; pointer-events: none; }
  .goal-caption span { width: 4px; height: 4px; border-radius: 50%; background: #b5ffe9; box-shadow: 0 0 10px #b5ffe9; }
  @keyframes goal-breathe { 50% { opacity: 0.35; transform: scale(0.93); } }
  .reduced-motion .goal-orbit { animation: none; }
  .reduced-motion .success-aura { animation: none; }
  .reduced-motion .original-cube, .reduced-motion .goal-cube { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .goal-orbit { animation: none; }
    .success-aura { animation: none; }
    .original-cube, .goal-cube { transition: none; }
  }
</style>
