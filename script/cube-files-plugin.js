import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRequestHandler } from "./local-server.js";

const sourceDir = fileURLToPath(new URL("../src/", import.meta.url));

// Reuse the existing, tested local file API without intercepting Vite assets.
export function cubeFilesPlugin() {
  const handleRequest = createRequestHandler({ sourceDir, buildDir: sourceDir });
  const paths = new Set(["/data.txt", "/Saved.txt", "/api/save-cube-state"]);

  function configure(server) {
    server.middlewares.use((request, response, next) => {
      const pathname = new URL(request.url, "http://localhost").pathname;
      if (paths.has(pathname)) void handleRequest(request, response);
      else next();
    });
  }

  return {
    name: "rubikscoach-cube-files",
    configureServer: configure,
    configurePreviewServer: configure,
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "data.txt",
        source: await readFile(new URL("../src/data.txt", import.meta.url)),
      });
    },
  };
}
