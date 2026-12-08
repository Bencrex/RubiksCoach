<script lang="ts">
  import type { ExplanationPhase } from "./typewriter.js";
  import "./theme.css";

  let { text, phase, stepLabel, statusLabel, element = $bindable() }: {
    text: string;
    phase: ExplanationPhase;
    stepLabel: string;
    statusLabel: string;
    element?: HTMLDivElement;
  } = $props();
</script>

<div bind:this={element} class="mission-panel" data-phase={phase}>
  <div class="mission-meta" aria-hidden="true">
    <span><span class="signal-light"></span> {stepLabel}</span>
    <span>{statusLabel}</span>
  </div>
  <p class="mission-text" aria-hidden="true">
    {#if phase !== "hidden"}
      {#each Array.from(text) as character}
        <span class="letter">{character}</span>
      {/each}
      {#if phase === "typing"}<span class="cursor"></span>{/if}
    {/if}
  </p>
  <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{phase === "reading" ? text : ""}</span>
</div>

<style>
  .mission-panel {
    position: relative;
    padding: 1.1rem 1.1rem 0.9rem;
    overflow: hidden;
    border: 1px solid var(--coach-explanation-border);
    border-radius: 12px;
    background: var(--coach-explanation-background);
    box-shadow: var(--coach-explanation-shadow);
  }
  .mission-meta { display: flex; justify-content: space-between; gap: 0.5rem; color: var(--coach-explanation-muted); font: 0.58rem/1.5 ui-monospace, monospace; letter-spacing: 0.1em; }
  .mission-meta > span:first-child { display: flex; align-items: center; gap: 0.45rem; color: var(--coach-explanation-label); }
  .signal-light { width: 5px; height: 5px; background: var(--coach-accent); border-radius: 50%; box-shadow: 0 0 9px color-mix(in srgb, var(--coach-accent) 60%, transparent); }
  .mission-text { min-height: 4.5em; margin: 0.95rem 0 0.8rem; color: var(--coach-explanation-text); font: 500 clamp(1.05rem, 3.8vw, 1.45rem)/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: -0.035em; white-space: pre-wrap; overflow-wrap: anywhere; }
  .cursor { display: inline-block; width: 0.42em; height: 1em; margin-left: 0.18em; vertical-align: -0.1em; background: var(--coach-explanation-cursor); }
</style>
