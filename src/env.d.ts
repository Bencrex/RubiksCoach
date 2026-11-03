import type { HTMLAttributes } from "svelte/elements";
import type { TwistyAlgViewer, TwistyPlayer } from "cubing/twisty";
import type { CubeController } from "./cube-controller.js";

declare module "svelte/elements" {
  interface SvelteHTMLElements {
    "twisty-player": HTMLAttributes<TwistyPlayer> & { "viewer-link"?: string };
    "twisty-alg-viewer": HTMLAttributes<TwistyAlgViewer>;
  }
}

declare global {
  var app: CubeController | undefined;
}
