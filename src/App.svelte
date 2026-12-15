<script lang="ts">
  import CubeEditor from "./CubeEditor.svelte";
  import CubeViewer from "./CubeViewer.svelte";
  import type { WhiteCornersResume } from "./Cube_Solution_Steps/White Corners/white-corners.js";

  let data = $state<string | undefined>();
  let view = $state<"entry" | "viewer">("entry");
  let resume = $state<WhiteCornersResume>();
</script>

<main>
  <header class="app-header"><h1>RubiksCoach</h1><span>Dein Würfel. Schritt für Schritt.</span></header>
  {#if view === "entry"}
    <CubeEditor {data} oncomplete={(nextData) => { data = nextData; view = "viewer"; }} />
  {:else if data}
    <CubeViewer {data} {resume} onedit={(nextData, checkpoint) => { data = nextData; resume = checkpoint; view = "entry"; }} />
  {/if}
</main>
