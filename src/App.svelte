<script lang="ts">
  import { onMount } from "svelte";
  import "cubing/twisty";
  import type { TwistyAlgViewer, TwistyPlayer } from "cubing/twisty";
  import { CubeController, initialCubeUIState } from "./cube-controller.js";

  let player: TwistyPlayer;
  let algViewer: TwistyAlgViewer;
  let controller: CubeController | undefined;
  let state = $state(initialCubeUIState());

  const faces = [
    { move: "R", label: "Rechts" },
    { move: "L", label: "Links" },
    { move: "U", label: "Oben" },
    { move: "D", label: "Unten" },
    { move: "F", label: "Vorne" },
    { move: "B", label: "Hinten" },
  ];
  const turns = [
    { suffix: "", label: "90° im Uhrzeigersinn" },
    { suffix: "'", label: "90° gegen den Uhrzeigersinn" },
    { suffix: "2", label: "180°" },
  ];

  onMount(() => {
    algViewer.twistyPlayer = player;
    const app = new CubeController(player, (nextState) => { state = nextState; });
    controller = app;
    // Preserve the existing browser-console helpers.
    globalThis.app = app;
    void app.loadStateFromFile();

    return () => {
      app.destroy();
      if (globalThis.app === app) globalThis.app = undefined;
    };
  });
</script>

<h1>My Cubing App</h1>
<twisty-player bind:this={player} id="main-player" viewer-link="none"></twisty-player>
<fieldset id="move-controls" disabled={state.busy} aria-describedby="move-help">
  <legend>Würfel drehen</legend>
  <div class="move-grid">
    {#each turns as turn}
      {#each faces as face}
        <button
          type="button"
          data-move={face.move + turn.suffix}
          title={`${face.label}: ${turn.label}`}
          onclick={() => void controller?.applyMove(face.move + turn.suffix)}
        >{face.move}{turn.suffix}</button>
      {/each}
    {/each}
  </div>
  <p id="move-help">Ohne Zusatz: 90° im Uhrzeigersinn.<br>' = gegen den Uhrzeigersinn, 2 = 180°.<br>Jeweils beim Blick auf die gewählte Seite.</p>
</fieldset>
<div class="actions">
  <button id="load-data" type="button" disabled={state.busy} onclick={() => void controller?.loadStateFromFile()}>data.txt laden</button>
  <button id="random-scramble" type="button" disabled={state.busy} onclick={() => void controller?.updateScramble()}>Zufällig mischen</button>
  <button id="save-state" type="button" disabled={state.busy} onclick={() => void controller?.saveCurrentCubeState()}>Save Current Cube State</button>
  <button id="highlight-unseen" type="button" disabled={state.busy} onclick={() => void controller?.highlightUnseenCorner()}>Highlight Unseen Corner</button>
  <button id="clear-highlight" type="button" disabled={state.busy || !state.hasFocus} onclick={() => controller?.clearHighlight()}>Clear Highlight</button>
</div>
<p id="focus-status" role="status" hidden={!state.hasFocus}>{state.focusStatus}</p>
<p id="load-status" role="status" aria-live="polite" data-error={String(state.error)}>{state.status}</p>
<twisty-alg-viewer bind:this={algViewer}></twisty-alg-viewer>
