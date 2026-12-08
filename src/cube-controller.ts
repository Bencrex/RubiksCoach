import { randomScrambleForEvent } from "cubing/scramble";
import type { TwistyPlayer } from "cubing/twisty";
import { cubeDataToPattern, cubePatternToData } from "./cube-state.js";
import { CORNER_POSITIONS, pieceFocusMask, rotationToFocus, unseenCornerPosition, type PieceOrbit } from "./piece-focus.js";

export interface CubeUIState {
  busy: boolean;
  status: string;
  error: boolean;
  focusStatus: string;
  hasFocus: boolean;
}

export function initialCubeUIState(): CubeUIState {
  return { busy: true, status: "", error: false, focusStatus: "", hasFocus: false };
}

// cubing.js owns the 3D player; Svelte owns the surrounding interface.
export class CubeController {
  readonly twistyPlayer: TwistyPlayer;
  state = initialCubeUIState();
  private readonly onStateChange: (state: CubeUIState) => void;
  private controlsObserver?: MutationObserver;
  focusedPiece: { orbit: PieceOrbit; piece: number } | null = null;
  private busy = true;
  private moveQueue: Promise<void> = Promise.resolve();
  private destroyed = false;

  constructor(twistyPlayer: TwistyPlayer, onStateChange: (state: CubeUIState) => void) {
    this.twistyPlayer = twistyPlayer;
    this.onStateChange = onStateChange;
    // cubing.js creates its controls lazily when the player enters the viewport.
    const removeExtraControls = () => {
      const buttons = this.twistyPlayer.buttons?.buttons;
      if (!buttons) return false;
      this.twistyPlayer.contentWrapper.querySelector("twisty-scrubber")?.remove();
      this.twistyPlayer.contentWrapper.style.gridTemplateRows = "7fr minmax(2em, 1fr)";
      buttons.fullscreen.remove();
      buttons["twizzle-link"].remove();
      return true;
    };
    if (!removeExtraControls()) {
      this.controlsObserver = new MutationObserver(() => {
        if (removeExtraControls()) this.controlsObserver?.disconnect();
      });
      this.controlsObserver.observe(this.twistyPlayer.contentWrapper, { childList: true });
    }
  }

  destroy() {
    this.destroyed = true;
    this.controlsObserver?.disconnect();
    this.twistyPlayer.pause();
  }

  // The explanation renders its own goal cube. Freeze this player while
  // keeping its setup, timeline, camera, and existing focus untouched.
  async presentExplanation(present: () => Promise<void>) {
    if (this.busy || this.destroyed) return;
    this.setBusy(true);
    const playback = this.twistyPlayer.experimentalModel.playingInfo.get();
    this.twistyPlayer.pause();
    try {
      await this.moveQueue;
      this.twistyPlayer.pause();
      await present();
    } finally {
      if (!this.destroyed) {
        if ((await playback).playing) this.twistyPlayer.play();
        this.setBusy(false);
      }
    }
  }

  private updateState(patch: Partial<CubeUIState>) {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.state);
  }

  setBusy(busy: boolean) {
    this.busy = busy;
    this.updateState({ busy });
  }

  clearHighlight() {
    this.focusedPiece = null;
    this.twistyPlayer.experimentalModel.twistySceneModel.stickeringMaskRequest.set(null);
    this.updateState({ hasFocus: false, focusStatus: "" });
  }

  highlightUnseenCorner() {
    return this.focusPiece("CORNERS");
  }

  // Other pieces can be focused later, e.g. app.focusPiece("EDGES", 8).
  // Positions use cubing.js order; omitting a corner position selects the
  // completely hidden corner relative to the current camera.
  async focusPiece(orbit: PieceOrbit, position?: number) {
    if (this.busy) return;
    this.setBusy(true);
    this.twistyPlayer.pause();
    const model = this.twistyPlayer.experimentalModel;
    const previousTempo = await model.tempoScale.get();
    try {
      await this.moveQueue;
      model.catchUpMove.set({ move: null, amount: 0 });
      const pattern = await model.currentPattern.get();
      const view = await model.twistySceneModel.orbitCoordinates.get();
      const sourcePosition = position ?? (orbit === "CORNERS" ? unseenCornerPosition(view) : -1);
      const rotation = rotationToFocus(pattern, orbit, sourcePosition);
      const piece = pattern.patternData[orbit].pieces[sourcePosition];
      this.focusedPiece = { orbit, piece };
      this.twistyPlayer.experimentalStickeringMaskOrbits = pieceFocusMask(pattern, orbit, piece);
      this.twistyPlayer.cameraLatitude = 35;
      this.twistyPlayer.cameraLongitude = 45;
      const focusStatus = orbit === "CORNERS"
        ? `Ecke ${CORNER_POSITIONS[sourcePosition]} im Fokus → oben vorne rechts. Die anderen Steine sind abgedunkelt.`
        : "Der ausgewählte Stein ist im Fokus. Die anderen Steine sind abgedunkelt.";
      this.updateState({ hasFocus: true, focusStatus });
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.twistyPlayer.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });

      if (rotation.toString()) {
        if (!(await model.coarseTimelineInfo.get()).atEnd) {
          const setup = pattern.experimentalToTransformation();
          if (!setup) throw new Error("Der aktuelle Zustand konnte nicht übernommen werden.");
          model.setupTransformation.set(setup);
          this.twistyPlayer.alg = "";
        }
        const start = (await model.timeRange.get()).end;
        const { alg } = await model.alg.get();
        this.twistyPlayer.alg = alg.concat(rotation);
        if (reducedMotion) {
          this.twistyPlayer.jumpToEnd();
        } else {
          this.twistyPlayer.timestamp = start;
          this.twistyPlayer.tempoScale = 3;
          await model.currentPattern.get();
          this.twistyPlayer.play();
          await new Promise<void>((resolve, reject) => {
            const check = async () => {
              try {
                if ((await model.coarseTimelineInfo.get()).atEnd) resolve();
                else window.requestAnimationFrame(() => void check());
              } catch (error) { reject(error); }
            };
            window.requestAnimationFrame(() => void check());
          });
        }
      }
      this.twistyPlayer.pause();
      await model.currentPattern.get();
      this.updateState({ error: false, status: "Der ausgewählte Stein ist jetzt vorne sichtbar und hervorgehoben." });
    } catch (error) {
      this.clearHighlight();
      this.showError(error);
    } finally {
      this.twistyPlayer.tempoScale = previousTempo;
      this.setBusy(false);
    }
  }

  applyMove(move: string): Promise<void> {
    if (this.busy) return Promise.resolve();
    this.twistyPlayer.pause();
    // Keep every click, including clicks arriving while the model is updating.
    this.moveQueue = this.moveQueue.then(async () => {
      const model = this.twistyPlayer.experimentalModel;
      if (!(await model.coarseTimelineInfo.get()).atEnd) {
        // After rewinding, start a new sequence from the displayed state.
        const current = await model.currentPattern.get();
        const setup = current.experimentalToTransformation();
        if (!setup) throw new Error("Der aktuelle Zustand konnte nicht übernommen werden.");
        model.catchUpMove.set({ move: null, amount: 0 });
        model.setupTransformation.set(setup);
        this.twistyPlayer.alg = "";
        this.twistyPlayer.jumpToStart();
      }
      this.twistyPlayer.experimentalAddMove(move, { cancel: false });
      await model.currentPattern.get();
      this.updateState({ error: false, status: `Zug ${move} ausgeführt.` });
    }).catch((error) => this.showError(error));
    return this.moveQueue;
  }

  showError(error: unknown) {
    this.updateState({ error: true, status: error instanceof Error ? error.message : String(error) });
    console.error(error);
  }

  async getCurrentCubeData(): Promise<string> {
    this.twistyPlayer.pause();
    await this.moveQueue;
    const model = this.twistyPlayer.experimentalModel;
    model.catchUpMove.set({ move: null, amount: 0 });
    const pattern = await model.currentPattern.get();
    this.twistyPlayer.pause();
    return cubePatternToData(pattern);
  }

  async saveCurrentCubeState() {
    if (this.busy) return;
    this.setBusy(true);
    this.twistyPlayer.pause();
    try {
      // Include all move buttons pressed before Save, even during a fast burst.
      const data = await this.getCurrentCubeData();
      const response = await fetch(new URL("./api/save-cube-state", document.baseURI), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data }),
      });
      if (!response.ok) {
        if (response.status === 404 || response.status === 405) {
          throw new Error("Zum Speichern im Projektordner den Server mit npm run dev neu starten.");
        }
        throw new Error(`Saved.txt konnte nicht gespeichert werden (HTTP ${response.status}).`);
      }
      this.updateState({ error: false, status: "Aktueller Würfelzustand in src/Saved.txt gespeichert." });
    } catch (error) {
      this.showError(error);
    } finally {
      this.setBusy(false);
    }
  }

  private async applyStateData(text: string) {
    await this.moveQueue;
    const pattern = await cubeDataToPattern(text);
    const setup = pattern.experimentalToTransformation();
    if (!setup) throw new Error("Der Startzustand konnte nicht umgewandelt werden.");

    this.twistyPlayer.pause();
    this.clearHighlight();
    this.twistyPlayer.experimentalModel.catchUpMove.set({ move: null, amount: 0 });
    this.twistyPlayer.alg = "";
    // Moves are applied to this custom start state, including manual input.
    this.twistyPlayer.experimentalModel.setupTransformation.set(setup);
    this.twistyPlayer.jumpToStart();
    await this.twistyPlayer.experimentalModel.currentPattern.get();
  }

  async loadStateFromData(text: string) {
    this.setBusy(true);
    this.updateState({ error: false, status: "Übernehme die eingegebenen Farben …" });
    try {
      await this.applyStateData(text);
      this.updateState({ status: "Dein eingegebener Würfelzustand wurde übernommen." });
    } catch (error) {
      this.showError(error);
    } finally {
      this.setBusy(false);
    }
  }

  async loadStateFromFile() {
    this.setBusy(true);
    this.updateState({ error: false, status: "Lade Startzustand aus data.txt …" });
    try {
      await this.moveQueue;
      const response = await fetch(new URL("./data.txt", document.baseURI), {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`data.txt konnte nicht geladen werden (HTTP ${response.status}).`);
      }
      await this.applyStateData(await response.text());
      this.updateState({ status: "Startzustand aus data.txt geladen." });
    } catch (error) {
      this.showError(error);
    } finally {
      this.setBusy(false);
    }
  }

  async updateScramble() {
    this.setBusy(true);
    this.updateState({ error: false, status: "Erzeuge zufälligen Scramble …" });
    try {
      await this.moveQueue;
      const scramble = await randomScrambleForEvent("333");
      this.twistyPlayer.pause();
      this.clearHighlight();
      this.twistyPlayer.experimentalModel.catchUpMove.set({ move: null, amount: 0 });
      this.twistyPlayer.experimentalModel.setupTransformation.set(null);
      this.twistyPlayer.alg = scramble;
      this.twistyPlayer.jumpToEnd();
      this.updateState({ status: "Würfel zufällig gemischt." });
    } catch (error) {
      this.showError(error);
    } finally {
      this.setBusy(false);
    }
  }
}

