<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import { cube3x3x3 } from "cubing/puzzles";
  import { TwistyPlayer } from "cubing/twisty";
  import type { CubeController } from "../../cube-controller.js";
  import { ExplanationText, ElectricHum, abortableDelay, type ExplanationPhase } from "../../shared/step-explanation/index.js";
  import { createStickerPulse } from "../../shared/cube-animation/sticker-pulse.js";
  import { playWhiteCornersExplanation, whiteCornersGoalMask } from "./white-corners.js";

  let { controller, disabled, children }: {
    controller: CubeController | undefined;
    disabled: boolean;
    children: Snippet;
  } = $props();

  let active = $state(false);
  let phase = $state<ExplanationPhase>("typing");
  let goalVisible = $state(false);
  let visibleText = $state("");
  let announcement = $state("");
  let reducedMotion = $state(false);
  let previewHost: HTMLDivElement;
  let panel = $state<HTMLDivElement>();
  let trigger: HTMLButtonElement;
  let preview: TwistyPlayer | undefined;
  let stickerPulse: ReturnType<typeof createStickerPulse> | undefined;
  let aborter: AbortController | undefined;
  let hum: ElectricHum | undefined;

  onMount(() => {
    const cancel = () => {
      hum?.stop();
      aborter?.abort();
    };
    const cancelWhenHidden = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener("visibilitychange", cancelWhenHidden);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancelWhenHidden);
      window.removeEventListener("pagehide", cancel);
      aborter?.abort();
      hum?.stop();
      stickerPulse?.dispose();
      preview?.pause();
      preview?.remove();
    };
  });

  async function start() {
    const app = controller;
    if (!app || disabled || active) return;
    active = true;
    goalVisible = false;
    visibleText = "";
    announcement = "";
    phase = "typing";
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const run = new AbortController();
    aborter = run;
    const sound = new ElectricHum();
    hum = sound;

    try {
      await app.presentExplanation(async () => {
        await tick();
        run.signal.throwIfAborted();
        panel?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "nearest" });
        const kpuzzle = await cube3x3x3.kpuzzle();
        run.signal.throwIfAborted();
        const regular = whiteCornersGoalMask(kpuzzle);
        const goal = new TwistyPlayer({
          puzzle: "3x3x3",
          visualization: "3D",
          background: "none",
          controlPanel: "none",
          viewerLink: "none",
          hintFacelets: "none",
          experimentalStickeringMaskOrbits: regular,
          experimentalDragInput: "none",
          experimentalMovePressInput: "none",
          cameraLatitude: 35,
          cameraLongitude: 35,
        });
        goal.id = "white-corners-goal";
        goal.style.width = "100%";
        goal.style.height = "100%";
        goal.setAttribute("aria-label", "Zielstellung: weiße Fläche und erste Schicht gelöst, übrige Schichten grau");
        preview = goal;
        previewHost.append(goal);
        // Warm the renderer while the text types, so the reveal has no blank
        // frame. Keep the original player mounted underneath the preview.
        const ready = (async () => {
          while (true) {
            run.signal.throwIfAborted();
            const canvases = await goal.experimentalCurrentCanvases();
            if (canvases.length > 0 && canvases.every((canvas) => canvas.width > 0 && canvas.height > 0)) {
              await goal.experimentalCurrentThreeJSPuzzleObject();
              return null;
            }
            await abortableDelay(50, run.signal);
          }
        })().catch((error: unknown) => ({ error }));
        await playWhiteCornersExplanation({
          write: (text) => { phase = "typing"; visibleText = text; },
          complete: () => { phase = "reading"; },
          clear: () => { visibleText = ""; phase = "hidden"; },
          sound: (typing) => sound.setTyping(typing),
          showGoal: async () => {
            const result = await Promise.race([
              ready,
              abortableDelay(8000, run.signal).then(() => { throw new Error("Die Zielanimation konnte nicht geladen werden."); }),
            ]);
            if (result) throw result.error;
            run.signal.throwIfAborted();
            const puzzle = await goal.experimentalCurrentThreeJSPuzzleObject();
            const vantages = Array.from(await goal.experimentalCurrentVantages());
            run.signal.throwIfAborted();
            stickerPulse = createStickerPulse(puzzle, () => {
              for (const vantage of vantages) vantage.scheduleRender();
            });
            goalVisible = true;
            announcement = "Zielstellung: Die weiße Fläche ist vollständig gelöst. Die Seitenfarben der ersten Schicht passen zusammen.";
            await tick();
          },
          pulse: (dim) => { stickerPulse?.setDimmed(dim); },
          restore: () => { goalVisible = false; },
        }, run.signal, { reducedMotion });
      });
      if (!run.signal.aborted) announcement = "Dein ursprünglicher Würfel ist wieder da.";
    } catch (error) {
      if (!run.signal.aborted) app.showError(error);
    } finally {
      // Also cancel the renderer timeout if it lost the Promise.race.
      run.abort();
      sound.stop();
      stickerPulse?.dispose();
      stickerPulse = undefined;
      preview?.pause();
      preview?.remove();
      preview = undefined;
      hum = undefined;
      aborter = undefined;
      goalVisible = false;
      active = false;
      if (trigger?.isConnected && document.activeElement === document.body && !document.hidden) trigger.focus({ preventScroll: true });
    }
  }
</script>

<button bind:this={trigger} id="white-corners" class="white-corners-trigger" type="button" disabled={disabled || active} onclick={() => void start()}>
  <span class="trigger-mark" aria-hidden="true">◇</span>
  Weiße Ecken
  <span class="trigger-arrow" aria-hidden="true">↗</span>
</button>

<div class="white-corners-presentation" class:active class:goal-visible={goalVisible} class:reduced-motion={reducedMotion}>
  {#if active}
    <ExplanationText
      bind:element={panel}
      text={visibleText}
      {phase}
      stepLabel="LÖSUNGSSCHRITT 02"
      statusLabel={goalVisible ? "ZIELANSICHT" : "WEISSE ECKEN"}
    />
  {/if}

  <div class="cube-stage">
    <div class="original-cube" inert={active} aria-hidden={goalVisible}>
      {@render children()}
    </div>
    <div bind:this={previewHost} class="goal-cube" aria-hidden={!goalVisible} inert>
      {#if goalVisible}<span class="goal-orbit" aria-hidden="true"></span>{/if}
    </div>
    {#if goalVisible}<p class="goal-caption" aria-hidden="true"><span></span> DEIN ZIEL · ERSTE SCHICHT</p>{/if}
  </div>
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
  .goal-cube { position: absolute; inset: 0; z-index: 1; visibility: hidden; opacity: 0; pointer-events: none; transition: opacity 240ms ease; }
  .goal-visible .goal-cube { visibility: visible; opacity: 1; }
  .goal-orbit { position: absolute; inset: 18% 5%; z-index: -1; border-radius: 50%; background: radial-gradient(ellipse, #9cffe21f, transparent 65%); filter: blur(15px); animation: goal-breathe 1.38s ease-in-out infinite; }
  .goal-caption { position: absolute; left: 0; right: 0; bottom: 0.3rem; z-index: 2; display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin: 0; color: var(--coach-explanation-label); font: 0.62rem/1.5 ui-monospace, monospace; letter-spacing: 0.13em; pointer-events: none; }
  .goal-caption span { width: 4px; height: 4px; border-radius: 50%; background: #b5ffe9; box-shadow: 0 0 10px #b5ffe9; }
  @keyframes goal-breathe { 50% { opacity: 0.35; transform: scale(0.93); } }
  .reduced-motion .goal-orbit { animation: none; }
  .reduced-motion .original-cube, .reduced-motion .goal-cube { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .goal-orbit { animation: none; }
    .original-cube, .goal-cube { transition: none; }
  }
</style>
