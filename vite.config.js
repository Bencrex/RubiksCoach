import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { cubeFilesPlugin } from "./script/cube-files-plugin.js";

export default defineConfig({
  plugins: [svelte(), cubeFilesPlugin()],
  base: "./",
  // cubing.js resolves its search worker relative to the original module URL.
  // Keep those modules intact in development so scrambling can load the worker.
  optimizeDeps: { exclude: ["cubing"] },
  server: { host: "127.0.0.1", port: 1234, strictPort: true },
  preview: { host: "127.0.0.1", port: 1234, strictPort: true },
  build: {
    outDir: "dist/web",
    target: "es2022",
    // The search worker also imports shared cubing.js modules. Keep them
    // independent of the mounted Svelte app and DOM-based preload helpers.
    modulePreload: false,
    rollupOptions: {
      output: {
        manualChunks: {
          cubing: ["cubing/alg", "cubing/kpuzzle", "cubing/puzzles", "cubing/scramble", "cubing/twisty"],
        },
      },
    },
  },
});
