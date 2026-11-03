<script lang="ts">
  import CubeEditor from "./CubeEditor.svelte";
  import CubeViewer from "./CubeViewer.svelte";

  let data = $state<string | undefined>();
  let view = $state<"entry" | "viewer">("entry");
</script>

<main>
  <header class="app-header"><h1>RubiksCoach</h1><span>Dein Würfel. Schritt für Schritt.</span></header>
  {#if view === "entry"}
    <CubeEditor {data} oncomplete={(nextData) => { data = nextData; view = "viewer"; }} />
  {:else if data}
    <CubeViewer {data} onedit={(nextData) => { data = nextData; view = "entry"; }} />
  {/if}
</main>
