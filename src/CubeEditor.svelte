<script lang="ts" module>
  import { CUBE_COLORS, CUBE_FACES, netStickerDataIndex, type CubeColor, type CubeFace, type CubeNet } from "./cube-net.js";

  interface Sticker { face: CubeFace; sticker: number }
  interface Issue { text: string; stickers: Sticker[] }

  // Walk around the cube first, then tilt it. "up" is the neighbour that must
  // be on top so that the cube in the hand matches the sticker order in cube-net.
  const STEPS: { face: CubeFace; up: CubeFace }[] = [
    { face: "F", up: "U" }, { face: "R", up: "U" }, { face: "B", up: "U" },
    { face: "L", up: "U" }, { face: "U", up: "B" }, { face: "D", up: "F" },
  ];
  const AROUND: CubeFace[] = ["F", "R", "B", "L"];
  const NORMALS: Record<CubeFace, number[]> = {
    R: [1, 0, 0], L: [-1, 0, 0], U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, -1], B: [0, 0, 1],
  };

  const colorName = (color: CubeColor | null) => CUBE_COLORS.find(({ value }) => value === color)?.name ?? "leer";
  const colorHex = (color: CubeColor | null) => CUBE_COLORS.find(({ value }) => value === color)?.hex ?? "transparent";
  const homeNormal = (color: CubeColor) => NORMALS[CUBE_FACES.find((face) => face.color === color)!.face];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const handedness = ([a, b, c]: number[][]) => dot(a, [
    b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0],
  ]);

  // Group the stickers of each edge and corner by their position in the cube.
  const PIECES: Sticker[][] = (() => {
    const pieces = new Map<string, Sticker[]>();
    for (const { face } of CUBE_FACES) {
      for (let sticker = 0; sticker < 9; sticker++) {
        const index = Math.floor(netStickerDataIndex(face, sticker) / 6);
        const a = Math.floor(index / 3);
        const b = index % 3;
        const position = { D: [a, 0, b], F: [a, b, 0], R: [2, b, a], B: [a, b, 2], L: [0, b, a], U: [a, 2, b] }[face].join();
        pieces.set(position, [...pieces.get(position) ?? [], { face, sticker }]);
      }
    }
    return [...pieces.values()].filter((stickers) => stickers.length > 1);
  })();

  function listNames(names: string[]): string {
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} und ${names.at(-1)}`;
  }

  // Only report what is certain: an edge or corner is checked once it is complete.
  function findIssues(net: CubeNet): Issue[] {
    const issues: Issue[] = [];
    const all = CUBE_FACES.flatMap(({ face }) => net[face].map((color, sticker) => ({ face, sticker, color })));
    for (const { value, name } of CUBE_COLORS) {
      const stickers = all.filter(({ color }) => color === value);
      if (stickers.length > 9) issues.push({
        text: `${name} kommt ${stickers.length}-mal vor, erlaubt sind nur 9 Felder. Vergleiche die markierten Felder mit deinem Würfel.`,
        stickers: stickers.filter(({ sticker }) => sticker !== 4),
      });
    }
    const seen = new Map<string, Sticker[]>();
    for (const stickers of PIECES) {
      const colors = stickers.map(({ face, sticker }) => net[face][sticker]);
      if (!colors.every((color) => color !== null)) continue;
      const kind = stickers.length === 2 ? "Kante" : "Ecke";
      const place = `${kind} zwischen den Seiten ${listNames(stickers.map(({ face }) => colorName(net[face][4])))}`;
      const repeated = colors.find((color, index) => colors.indexOf(color) !== index);
      if (repeated) {
        issues.push({ text: `${place}: ${colorName(repeated)} kann an einem Stein nur einmal vorkommen.`, stickers });
        continue;
      }
      const opposite = colors.flatMap((a, i) => colors.slice(i + 1).map((b) => [a, b]))
        .find(([a, b]) => dot(homeNormal(a), homeNormal(b)) === -1);
      if (opposite) {
        issues.push({ text: `${place}: ${listNames(opposite.map(colorName))} können nicht am selben Stein sein.`, stickers });
        continue;
      }
      if (stickers.length === 3 && handedness(stickers.map(({ face }) => NORMALS[face])) !== handedness(colors.map(homeNormal))) {
        issues.push({ text: `${place}: Die drei Farben stimmen, aber ihre Reihenfolge nicht. Wahrscheinlich sind zwei davon vertauscht.`, stickers });
        continue;
      }
      const key = [...colors].sort().join();
      const twin = seen.get(key);
      if (twin) issues.push({
        text: `Die ${kind} mit ${listNames(colors.map(colorName))} ist zweimal eingetragen. Am Würfel gibt es sie nur einmal.`,
        stickers: [...twin, ...stickers],
      });
      else seen.set(key, stickers);
    }
    return issues;
  }

  // Whole-cube rotation that shows "to" in front after "from" was in front.
  function turnBetween(from: CubeFace, to: CubeFace): string {
    const around = (quarters: number) => ["", "y", "y2", "y'"][(quarters + 4) % 4];
    const start = AROUND.indexOf(from);
    const end = AROUND.indexOf(to);
    if (from === to) return "";
    if (start >= 0 && end >= 0) return around(end - start);
    if (start >= 0) return `${around(-start)} ${to === "U" ? "x'" : "x"}`.trim();
    if (end >= 0) return `${from === "U" ? "x" : "x'"} ${around(end)}`.trim();
    return "x2";
  }

  // Imported cubes may be rotated, so find the rotation matching their centers.
  function centerRotation(net: CubeNet): string | undefined {
    const turns: Record<string, Record<CubeFace, CubeFace>> = {
      x: { F: "D", U: "F", B: "U", D: "B", L: "L", R: "R" },
      y: { F: "R", L: "F", B: "L", R: "B", U: "U", D: "D" },
    };
    const solved = Object.fromEntries(CUBE_FACES.map(({ face, color }) => [face, color])) as Record<CubeFace, CubeColor>;
    const queue = [{ centers: solved, moves: [] as string[] }];
    const seen = new Set<string>();
    for (const { centers, moves } of queue) {
      const key = Object.values(centers).join();
      if (seen.has(key)) continue;
      seen.add(key);
      if (CUBE_FACES.every(({ face }) => centers[face] === net[face][4])) return moves.join(" ");
      for (const [move, source] of Object.entries(turns)) {
        queue.push({
          centers: Object.fromEntries(CUBE_FACES.map(({ face }) => [face, centers[source[face]]])) as Record<CubeFace, CubeColor>,
          moves: [...moves, move],
        });
      }
    }
    return undefined;
  }
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { TwistyPlayer } from "cubing/twisty";
  import { cubeDataToPattern } from "./cube-state.js";
  import { createCubeNet, cubeDataToNet, cubeNetToData } from "./cube-net.js";

  type Stage = "hold" | "paint" | "overview";

  let { data, oncomplete }: { data?: string; oncomplete: (data: string) => void } = $props();
  // The editor owns its draft until it is submitted or unmounted.
  let net = $state(untrack(() => data ? cubeDataToNet(data) : createCubeNet()));
  let stage = $state<Stage>(untrack(() => data ? "overview" : "hold"));
  // Once every side was entered, each side leads straight back to the overview.
  let reviewing = $state(untrack(() => Boolean(data)));
  let step = $state(0);
  let held = $state<CubeFace | null>(null);
  let turnFrom = $state<CubeFace>("F");
  let replay = $state(0);
  let selectedColor = $state<CubeColor>(6);
  let history = $state<(Sticker & { previous: CubeColor | null })[]>([]);
  let showMissing = $state(false);
  let confirmReset = $state(false);
  let busy = $state(false);
  let error = $state("");
  let notice = $state("");
  let section: HTMLElement;
  let heading: HTMLHeadingElement;
  let resetButton = $state<HTMLButtonElement>();
  let keepButton = $state<HTMLButtonElement>();

  let current = $derived(STEPS[step]);
  let frontName = $derived(colorName(net[current.face][4]));
  let upName = $derived(colorName(net[current.up][4]));
  let turn = $derived(turnBetween(turnFrom, current.face));
  let filled = $derived(Object.values(net).flat().filter((color) => color !== null).length);
  let counts = $derived(CUBE_COLORS.map((color) => ({
    ...color, count: Object.values(net).flat().filter((value) => value === color.value).length,
  })));
  let issues = $derived(findIssues(net));
  let marked = $derived(new Set(issues.flatMap(({ stickers }) => stickers.map(({ face, sticker }) => face + sticker))));
  let visibleIssues = $derived(stage === "overview" ? issues : issues.filter(({ stickers }) => stickers.some(({ face }) => face === current.face)));

  const missing = (face: CubeFace) => net[face].filter((color) => color === null).length;
  const stepOf = (face: CubeFace) => STEPS.findIndex((entry) => entry.face === face);
  const missingText = (count: number) => count === 1 ? "Ein Feld ist noch leer." : `${count} Felder sind noch leer.`;

  async function show(nextStage: Stage) {
    stage = nextStage;
    showMissing = confirmReset = false;
    error = notice = "";
    await tick();
    heading?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  }

  function openSide(face: CubeFace) {
    step = stepOf(face);
    // No need to explain the grip again if the cube is still held that way.
    if (held === face) return show("paint");
    turnFrom = held ?? "F";
    return show("hold");
  }

  function confirmHold() {
    held = current.face;
    return show("paint");
  }

  function next() {
    if (reviewing) return show("overview");
    if (missing(current.face)) {
      showMissing = true;
      return;
    }
    if (step < STEPS.length - 1) return openSide(STEPS[step + 1].face);
    reviewing = true;
    return show("overview");
  }

  function paint(sticker: number) {
    const { face } = current;
    const previous = net[face][sticker];
    if (previous === selectedColor) return;
    history.push({ face, sticker, previous });
    net[face][sticker] = selectedColor;
    if (!missing(face)) showMissing = false;
    error = notice = "";
  }

  async function undo() {
    const last = history.pop();
    if (!last) return;
    net[last.face][last.sticker] = last.previous;
    // Show the side that changed, except in the overview where all are visible.
    if (stage !== "overview" && (stage !== "paint" || current.face !== last.face)) {
      step = stepOf(last.face);
      await show("paint");
    }
    error = "";
    notice = `Rückgängig gemacht: Seite ${colorName(net[last.face][4])}, Zeile ${Math.floor(last.sticker / 3) + 1}, Spalte ${last.sticker % 3 + 1} ist wieder ${colorName(last.previous)}.`;
  }

  async function askReset() {
    confirmReset = true;
    await tick();
    keepButton?.focus();
  }

  async function cancelReset() {
    confirmReset = false;
    await tick();
    resetButton?.focus();
  }

  function reset() {
    net = createCubeNet();
    history = [];
    reviewing = false;
    step = 0;
    held = null;
    turnFrom = "F";
    return show("hold");
  }

  async function loadFile() {
    busy = true;
    error = "";
    try {
      const response = await fetch(new URL("./data.txt", document.baseURI), { cache: "no-store" });
      if (!response.ok) throw new Error(`data.txt konnte nicht geladen werden (HTTP ${response.status}).`);
      net = cubeDataToNet(await response.text());
      history = [];
      held = null;
      reviewing = true;
      await show("overview");
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  async function submit() {
    error = "";
    if (filled < 54) {
      const sides = STEPS.filter(({ face }) => missing(face)).map(({ face }) => colorName(net[face][4]));
      error = `${missingText(54 - filled)} Ergänze die ${sides.length === 1 ? "Seite" : "Seiten"} ${listNames(sides)}.`;
      return;
    }
    if (centerRotation(net) === undefined) {
      error = "Die Mittelsteine passen nicht zu einem echten Würfel. Leere die Eingabe und beginne neu.";
      return;
    }
    if (issues.length) {
      error = "Einige Felder passen noch nicht zusammen. Prüfe zuerst die Hinweise oben.";
      return;
    }
    busy = true;
    try {
      const nextData = cubeNetToData(net);
      await cubeDataToPattern(nextData);
      oncomplete(nextData);
    } catch {
      // Every piece exists, so only the cube as a whole can be wrong and no
      // single sticker can honestly be blamed.
      error = "Alle Steine gibt es, aber so lässt sich der Würfel nicht lösen. Meist ist ein Stein verdreht oder zwei sind vertauscht. Vergleiche jede Seite noch einmal mit deinem Würfel. Stimmt alles, wurde er vielleicht falsch zusammengesetzt.";
    } finally {
      busy = false;
    }
  }

  // Shows only the centers: this explains the grip and is not a preview.
  function gripCube(node: HTMLElement, options: { setup: string; alg: string; replay: number }) {
    const pieces = (count: number, facelets: number, mask: "regular" | "ignored") => ({
      pieces: Array.from({ length: count }, () => ({ facelets: Array.from({ length: facelets }, () => ({ mask, hintMask: "invisible" as const })) })),
    });
    const player = new TwistyPlayer({
      puzzle: "3x3x3", visualization: "3D", background: "none", controlPanel: "none",
      viewerLink: "none", hintFacelets: "none", experimentalDragInput: "none",
      experimentalMovePressInput: "none", cameraLatitude: 28, cameraLongitude: 22, tempoScale: 0.6,
      experimentalStickeringMaskOrbits: {
        orbits: { EDGES: pieces(12, 2, "ignored"), CORNERS: pieces(8, 3, "ignored"), CENTERS: pieces(6, 1, "regular") },
      },
    });
    player.style.width = player.style.height = "100%";
    node.append(player);
    const play = ({ setup, alg }: typeof options) => {
      player.pause();
      player.experimentalSetupAlg = setup;
      player.alg = alg;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        player.jumpToEnd();
      } else {
        player.jumpToStart();
        if (alg) player.play();
      }
    };
    play(options);
    return {
      update: play,
      destroy() { player.pause(); player.remove(); },
    };
  }
</script>

{#snippet issueList()}
  {#if visibleIssues.length}
    <ul class="issues">
      {#each visibleIssues.slice(0, 3) as issue}
        <li>
          <p>{issue.text}</p>
          {#if issue.stickers.length <= 6}
            <div class="issue-sides">
              {#each STEPS.filter(({ face }) => (stage === "overview" || face !== current.face) && issue.stickers.some((entry) => entry.face === face)) as { face }}
                <button type="button" disabled={busy} onclick={() => void openSide(face)}>Seite {colorName(net[face][4])} prüfen</button>
              {/each}
            </div>
          {/if}
        </li>
      {/each}
      {#if visibleIssues.length > 3}<li>Danach gibt es noch {visibleIssues.length - 3} weitere Hinweise.</li>{/if}
    </ul>
  {/if}
{/snippet}

<section bind:this={section} class="cube-editor" aria-labelledby="editor-title" aria-busy={busy}>
  <div class="editor-heading">
    <p class="eyebrow">Schritt 1 · {stage === "overview" ? "Übersicht" : `Seite ${step + 1} von ${STEPS.length}`}</p>
    <h2 bind:this={heading} id="editor-title" tabindex="-1">
      {#if stage === "hold"}{frontName} zeigt zu dir, {upName} ist oben
      {:else if stage === "paint"}Seite {frontName} einfärben
      {:else}Stimmt alles mit deinem Würfel überein?{/if}
    </h2>
    {#if stage === "hold"}
      <p>Halte deinen Würfel wie im Bild. Achte nur auf die Mittelsteine und drehe immer den ganzen Würfel.</p>
    {:else if stage === "paint"}
      <p>Wähle eine Farbe und tippe auf die passenden Felder.</p>
    {:else}
      <p>Tippe auf eine Seite, um sie zu ändern.</p>
    {/if}
  </div>

  {#if stage === "hold"}
    <div class="grip-cube" role="img" aria-label={`Würfel von vorne: Mittelstein ${frontName} zeigt zu dir, Mittelstein ${upName} ist oben.`}
      use:gripCube={{ setup: `${centerRotation(net) ?? ""} ${turnBetween("F", turnFrom)}`.trim(), alg: turn, replay }}></div>
    <div class="step-actions">
      <button id="confirm-hold" class="primary-button" type="button" disabled={busy} onclick={() => void confirmHold()}>Ich halte ihn so</button>
      <div class="editor-actions">
        {#if reviewing}
          <button type="button" disabled={busy} onclick={() => void show("overview")}>Zur Übersicht</button>
        {:else if step > 0}
          <button type="button" disabled={busy} onclick={() => void openSide(STEPS[step - 1].face)}>Zurück</button>
        {/if}
        {#if turn}<button id="replay-turn" type="button" disabled={busy} onclick={() => { replay++; }}>Drehung wiederholen</button>{/if}
      </div>
    </div>
  {:else if stage === "paint"}
    <fieldset class="color-picker" aria-label="Farbe auswählen" disabled={busy}>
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
    </fieldset>

    <fieldset class="side" data-face={current.face} aria-label={`Seite ${frontName}, ${upName} ist oben`} disabled={busy}>
      <p class="up-hint" style:--up-color={colorHex(net[current.up][4])}><span aria-hidden="true">↑</span> {upName} ist oben</p>
      <div class="sticker-grid">
        {#each net[current.face] as color, sticker}
          {@const wrong = marked.has(current.face + sticker)}
          <button
            type="button"
            class="sticker"
            class:empty={color === null}
            class:missing={showMissing && color === null}
            class:wrong
            style:--sticker-color={colorHex(color)}
            data-sticker={sticker}
            data-value={color ?? ""}
            aria-label={`Zeile ${Math.floor(sticker / 3) + 1}, Spalte ${sticker % 3 + 1}: ${colorName(color)}${sticker === 4 ? ", Mittelstein" : ""}${wrong ? ", bitte prüfen" : ""}`}
            title={sticker === 4 ? "Mittelstein – gibt die Seitenfarbe vor" : `Mit ${colorName(selectedColor)} färben`}
            disabled={sticker === 4}
            onclick={() => paint(sticker)}
          >{#if wrong}<span class="mark" aria-hidden="true">!</span>{/if}</button>
        {/each}
      </div>
    </fieldset>

    <div role="status" aria-live="polite">
      {#if showMissing}<p class="missing-message">{missingText(missing(current.face))}</p>{/if}
      {@render issueList()}
    </div>

    <div class="step-actions">
      <button id="next-side" class="primary-button" type="button" disabled={busy} onclick={() => void next()}>
        {reviewing || step === STEPS.length - 1 ? "Zur Übersicht" : "Weiter"}
      </button>
      <div class="editor-actions">
        {#if !reviewing && step > 0}<button type="button" disabled={busy} onclick={() => void openSide(STEPS[step - 1].face)}>Zurück</button>{/if}
        <button type="button" disabled={busy} onclick={() => void show("hold")}>Haltung zeigen</button>
      </div>
    </div>
  {:else}
    <div class="overview">
      {#each STEPS as { face, up }}
        {@const empty = missing(face)}
        {@const wrong = net[face].some((_, sticker) => marked.has(face + sticker))}
        <button type="button" class="overview-side" class:wrong={wrong || empty > 0} data-face={face} disabled={busy} onclick={() => void openSide(face)}>
          <strong>{colorName(net[face][4])}</strong>
          <span class="overview-up">{colorName(net[up][4])} oben</span>
          <span class="mini-grid" aria-hidden="true">
            {#each net[face] as color, sticker}
              <span class:empty={color === null} style:--sticker-color={colorHex(color)}>{#if marked.has(face + sticker)}<span class="mark">!</span>{/if}</span>
            {/each}
          </span>
          <span class="overview-state">{empty ? `${empty} leer` : wrong ? "Bitte prüfen" : "Ausgefüllt"}</span>
        </button>
      {/each}
    </div>
    <div role="status" aria-live="polite">{@render issueList()}</div>
    <div class="step-actions">
      {#if error}<p id="entry-error" class="error-message" role="alert">{error}</p>{/if}
      <button id="show-cube" class="primary-button" type="button" disabled={busy} onclick={() => void submit()}>
        {busy ? "Würfel wird geprüft …" : "Würfel in 3D ansehen"}
      </button>
    </div>
  {/if}

  <div class="entry-footer">
    {#if error && stage !== "overview"}<p id="entry-error" class="error-message" role="alert">{error}</p>{/if}
    <p id="entry-progress"><strong>{filled} von 54</strong> Feldern ausgefüllt</p>
    {#if confirmReset}
      <div class="confirm-reset" role="group" aria-labelledby="confirm-reset-text">
        <p id="confirm-reset-text">Wirklich alle Farben löschen? Das lässt sich nicht rückgängig machen.</p>
        <div class="editor-actions">
          <button bind:this={keepButton} type="button" onclick={() => void cancelReset()}>Behalten</button>
          <button id="confirm-reset" type="button" disabled={busy} onclick={() => void reset()}>Alles löschen</button>
        </div>
      </div>
    {:else}
      <div class="editor-actions">
        <button id="undo-entry" type="button" disabled={busy || !history.length} onclick={() => void undo()}>Rückgängig</button>
        <button bind:this={resetButton} id="reset-entry" type="button" disabled={busy} onclick={() => void askReset()}>Eingabe leeren</button>
        <button id="load-entry" type="button" disabled={busy} onclick={() => void loadFile()}>data.txt laden</button>
      </div>
    {/if}
    <span class="sr-only" role="status" aria-live="polite">{notice}</span>
  </div>
</section>

<style>
  .editor-heading { margin-bottom: 1rem; }
  h2:focus { outline: none; }
  .grip-cube { width: min(100%, 20rem); height: 17rem; margin: 0 auto; }
  .color-picker { margin-bottom: 1rem; }
  .side { width: min(100%, 17rem); min-width: 0; margin: 0 auto; padding: 0; border: 0; }
  .up-hint { margin: 0 0 0.6rem; padding-bottom: 0.4rem; border-bottom: 6px solid var(--up-color); text-align: center; font-size: 0.9rem; }
  .side .sticker-grid { gap: 0.5rem; }
  .sticker { position: relative; }
  .sticker.empty { border-color: #8b8b80; }
  .sticker.missing { border: 2px dashed #ffc2c5; }
  .sticker.wrong { box-shadow: inset 0 0 0 4px #26251f; }
  .mark { position: absolute; inset: 0; display: grid; place-items: center; width: 1.7rem; height: 1.7rem; margin: auto; border-radius: 50%; background: #26251f; color: #fff; font-size: 1.1rem; font-weight: 700; line-height: 1; }
  .missing-message { margin: 1rem 0 0; text-align: center; color: #ffc2c5; }
  .issues { display: grid; gap: 0.6rem; max-width: 30rem; margin: 1rem auto 0; padding: 0.8rem 1rem; list-style: none; border: 1px solid #ba6264; border-radius: 8px; background: #482c2d; color: #ffdcde; font-size: 0.9rem; line-height: 1.5; }
  .issues p { margin: 0; }
  .issue-sides { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem; }
  .step-actions { display: grid; justify-items: center; gap: 0.6rem; margin-top: 1.1rem; }
  .entry-footer { margin-top: 1.5rem; padding-top: 1rem; border-top: 1px solid #3d3d38; }
  .confirm-reset { display: grid; gap: 0.7rem; text-align: center; }
  .confirm-reset p { margin: 0; line-height: 1.5; }
  .overview { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; max-width: 32rem; margin: 0 auto; }
  .cube-editor button.overview-side { display: grid; justify-items: center; gap: 0.3rem; min-width: 0; padding: 0.6rem 0.4rem; }
  .cube-editor button.overview-side.wrong { border-color: #ff9da2; }
  .overview-up, .overview-state { color: #bdbdb5; font-size: 0.75rem; }
  .overview-side.wrong .overview-state { color: #ffc2c5; }
  .mini-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; width: min(100%, 6rem); }
  .mini-grid > span { position: relative; aspect-ratio: 1; border: 1px solid transparent; border-radius: 4px; background: var(--sticker-color); }
  .mini-grid > span.empty { border: 1px dashed #8b8b80; }
  .mini-grid .mark { width: 1rem; height: 1rem; font-size: 0.7rem; }
</style>
