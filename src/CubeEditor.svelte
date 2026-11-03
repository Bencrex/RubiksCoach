<script lang="ts">
  import { untrack } from "svelte";
  import { cubeDataToPattern } from "./cube-state.js";
  import {
    CUBE_COLORS, CUBE_FACES, createCubeNet, cubeDataToNet, cubeNetToData,
    type CubeColor, type CubeFace,
  } from "./cube-net.js";

  let { data, oncomplete }: { data?: string; oncomplete: (data: string) => void } = $props();
  // The editor owns its draft until it is submitted or unmounted.
  let net = $state(untrack(() => data ? cubeDataToNet(data) : createCubeNet()));
  let selectedColor = $state<CubeColor>(6);
  let activeFace = $state<CubeFace>("F");
  let activeSticker = $state<number | null>(null);
  let busy = $state(false);
  let error = $state("");
  let filled = $derived(Object.values(net).flat().filter((color) => color !== null).length);
  let counts = $derived(CUBE_COLORS.map((color) => ({
    ...color, count: Object.values(net).flat().filter((value) => value === color.value).length,
  })));
  let selectedName = $derived(CUBE_COLORS.find((color) => color.value === selectedColor)!.name);
  let topColor = $derived(CUBE_COLORS.find((color) => color.value === net.U[4])!.name);
  let frontColor = $derived(CUBE_COLORS.find((color) => color.value === net.F[4])!.name);

  function paint(face: CubeFace, sticker: number) {
    net[face][sticker] = selectedColor;
    activeFace = face;
    activeSticker = sticker;
    error = "";
  }

  function reset() {
    net = createCubeNet();
    activeSticker = null;
    error = "";
  }

  async function loadFile() {
    busy = true;
    error = "";
    try {
      const response = await fetch(new URL("./data.txt", document.baseURI), { cache: "no-store" });
      if (!response.ok) throw new Error(`data.txt konnte nicht geladen werden (HTTP ${response.status}).`);
      net = cubeDataToNet(await response.text());
      activeSticker = null;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  async function submit() {
    busy = true;
    error = "";
    try {
      const nextData = cubeNetToData(net);
      await cubeDataToPattern(nextData);
      oncomplete(nextData);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }
</script>

<section class="cube-editor" aria-labelledby="editor-title">
  <div class="editor-heading">
    <p class="eyebrow">Schritt 1 · Würfel erfassen</p>
    <h2 id="editor-title">Wie sieht dein Würfel aus?</h2>
    <p>Halte {topColor} nach oben und {frontColor} nach vorne. Wähle eine Farbe und tippe auf die passenden Felder.</p>
  </div>

  <fieldset class="color-picker" disabled={busy} aria-describedby="palette-help">
    <legend>Farbe auswählen</legend>
    <div class="palette">
      {#each counts as color}
        <button
          type="button"
          class="color-choice"
          class:selected={selectedColor === color.value}
          class:overfull={color.count > 9}
          style:--sticker-color={color.hex}
          data-color={color.value}
          aria-pressed={selectedColor === color.value}
          aria-label={`${color.name} auswählen, ${color.count} von 9 Feldern`}
          onclick={() => { selectedColor = color.value; }}
        >
          <span class="color-swatch" aria-hidden="true"></span>
          <span>{color.name}</span>
          <span class="color-count">{color.count}/9</span>
        </button>
      {/each}
    </div>
    <p id="palette-help">Gewählt: <strong>{selectedName}</strong>. Die Mittelsteine geben die Seiten vor.</p>
  </fieldset>

  <div class="cube-net" aria-label="Aufgefaltetes Würfelnetz mit sechs Seiten" aria-busy={busy}>
    {#each CUBE_FACES as face}
      {@const centerColor = CUBE_COLORS.find((color) => color.value === net[face.face][4])!.name}
      <fieldset class="net-face" class:active={activeFace === face.face} data-face={face.face} disabled={busy}>
        <legend><strong>{centerColor}</strong> {face.name}</legend>
        <div class="sticker-grid">
          {#each net[face.face] as color, sticker}
            {@const colorInfo = CUBE_COLORS.find((entry) => entry.value === color)}
            <button
              type="button"
              class="sticker"
              class:empty={color === null}
              class:current={activeFace === face.face && activeSticker === sticker}
              style:--sticker-color={colorInfo?.hex ?? "transparent"}
              data-sticker={sticker}
              data-value={color ?? ""}
              aria-label={`${centerColor} ${face.name}, Zeile ${Math.floor(sticker / 3) + 1}, Spalte ${sticker % 3 + 1}: ${colorInfo?.name ?? "leer"}${sticker === 4 ? ", Mittelstein" : ""}`}
              title={sticker === 4 ? "Mittelstein – gibt die Seitenfarbe vor" : `Mit ${selectedName} färben`}
              disabled={sticker === 4}
              onclick={() => paint(face.face, sticker)}
            ><span class="sr-only">{colorInfo?.name ?? "Leer"}</span></button>
          {/each}
        </div>
      </fieldset>
    {/each}
  </div>

  <div class="entry-footer">
    <p id="entry-progress" role="status" aria-live="polite"><strong>{filled} von 54</strong> Feldern ausgefüllt</p>
    {#if error}<p id="entry-error" class="error-message" role="alert">{error}</p>{/if}
    <button id="show-cube" class="primary-button" type="button" disabled={busy} onclick={() => void submit()}>
      {busy ? "Würfel wird geprüft …" : "Würfel in 3D ansehen"}
    </button>
    <div class="editor-actions">
      <button id="reset-entry" type="button" disabled={busy} onclick={reset}>Eingabe leeren</button>
      <button id="load-entry" type="button" disabled={busy} onclick={() => void loadFile()}>data.txt laden</button>
    </div>
  </div>
</section>
