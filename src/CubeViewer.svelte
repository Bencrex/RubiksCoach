<script lang="ts">
  import { onMount } from "svelte";
  import "cubing/twisty";
  import type { TwistyAlgViewer, TwistyPlayer } from "cubing/twisty";
  import { CubeController, initialCubeUIState } from "./cube-controller.js";
  import WhiteCorners from "./Cube_Solution_Steps/White Corners/WhiteCorners.svelte";
  import type { WhiteCornersResume } from "./Cube_Solution_Steps/White Corners/white-corners.js";

  let { data, resume, onedit }: {
    data: string;
    resume?: WhiteCornersResume;
    onedit: (data: string, checkpoint?: WhiteCornersResume) => void;
  } = $props();
  let player: TwistyPlayer;
  let algViewer: TwistyAlgViewer;
  let controller = $state.raw<CubeController>();
  let uiState = $state(initialCubeUIState());

  const faces = [
    { move: "R", label: "Rechts" }, { move: "L", label: "Links" },
    { move: "U", label: "Oben" }, { move: "D", label: "Unten" },
    { move: "F", label: "Vorne" }, { move: "B", label: "Hinten" },
  ];
  const turns = [
    { suffix: "", label: "90° im Uhrzeigersinn" },
    { suffix: "'", label: "90° gegen den Uhrzeigersinn" },
    { suffix: "2", label: "180°" },
  ];

  onMount(() => {
    algViewer.twistyPlayer = player;
    const app = new CubeController(player, (nextState) => { uiState = nextState; });
    controller = app;
    globalThis.app = app;
    void app.loadStateFromData(data);
    return () => {
      app.destroy();
      if (globalThis.app === app) globalThis.app = undefined;
    };
  });

  async function editState(checkpoint?: WhiteCornersResume) {
    if (!controller || uiState.busy) return;
    controller.setBusy(true);
    try {
      onedit(await controller.getCurrentCubeData(), checkpoint);
    } catch (error) {
      controller.showError(error);
    } finally {
      controller.setBusy(false);
    }
  }
</script>

<section class="cube-viewer" aria-labelledby="viewer-title">
  <div class="editor-heading">
    <p class="eyebrow">Schritt 2 · Würfel ansehen</p>
    <h2 id="viewer-title">Dein Würfel in 3D</h2>
    <p>Ziehe am Würfel, um ihn von allen Seiten anzusehen.</p>
  </div>
  <button id="edit-cube" type="button" disabled={uiState.busy} onclick={() => void editState()}>Farben im 2D-Raster bearbeiten</button>
  <WhiteCorners {controller} {resume} disabled={uiState.busy} onedit={() => void editState("right-check")}>
    <twisty-player bind:this={player} id="main-player" viewer-link="none"></twisty-player>
  </WhiteCorners>
  <fieldset id="move-controls" disabled={uiState.busy} aria-describedby="move-help">
    <legend>Würfel drehen</legend>
    <div class="move-grid">
      {#each turns as turn}
        {#each faces as face}
          <button type="button" data-move={face.move + turn.suffix} title={`${face.label}: ${turn.label}`} onclick={() => void controller?.applyMove(face.move + turn.suffix)}>{face.move}{turn.suffix}</button>
        {/each}
      {/each}
    </div>
    <p id="move-help">Ohne Zusatz: 90° im Uhrzeigersinn.<br>' = gegen den Uhrzeigersinn, 2 = 180°.<br>Jeweils beim Blick auf die gewählte Seite.</p>
  </fieldset>
  <div class="actions">
    <button id="load-data" type="button" disabled={uiState.busy} onclick={() => void controller?.loadStateFromFile()}>data.txt laden</button>
    <button id="random-scramble" type="button" disabled={uiState.busy} onclick={() => void controller?.updateScramble()}>Zufällig mischen</button>
    <button id="save-state" type="button" disabled={uiState.busy} onclick={() => void controller?.saveCurrentCubeState()}>Würfelzustand speichern</button>
    <button id="highlight-unseen" type="button" disabled={uiState.busy} onclick={() => void controller?.highlightUnseenCorner()}>Verdeckte Ecke hervorheben</button>
    <button id="clear-highlight" type="button" disabled={uiState.busy || !uiState.hasFocus} onclick={() => controller?.clearHighlight()}>Hervorhebung aufheben</button>
  </div>
  <p id="focus-status" role="status" hidden={!uiState.hasFocus}>{uiState.focusStatus}</p>
  <p id="load-status" role="status" aria-live="polite" data-error={String(uiState.error)}>{uiState.status}</p>
  <div inert={uiState.busy}>
    <twisty-alg-viewer bind:this={algViewer}></twisty-alg-viewer>
  </div>
</section>
