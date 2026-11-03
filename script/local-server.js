import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

export function createRequestHandler({ sourceDir, buildDir }) {
  const roots = [resolve(buildDir), resolve(sourceDir)];
  const savedPath = resolve(sourceDir, "Saved.txt");
  const temporaryPath = `${savedPath}.tmp`;
  let saveQueue = Promise.resolve();

  function json(response, status, body) {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  }

  async function save(request, response) {
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      json(response, 405, { error: "Zum Speichern wird POST benötigt." });
      return;
    }
    const origin = request.headers.origin;
    if (origin && origin !== `http://${request.headers.host}`) {
      json(response, 403, { error: "Speichern ist nur aus dieser lokalen App erlaubt." });
      return;
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += Buffer.byteLength(chunk);
      if (size > 1024) {
        json(response, 413, { error: "Die Speicherdaten sind zu groß." });
        return;
      }
      chunks.push(Buffer.from(chunk));
    }
    let data;
    try {
      ({ data } = JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch {
      json(response, 400, { error: "Ungültige Speicherdaten." });
      return;
    }
    if (typeof data !== "string" || !/^[1-6]{54}$/.test(data) ||
      [1, 2, 3, 4, 5, 6].some((color) => [...data].filter((value) => Number(value) === color).length !== 9)) {
      json(response, 400, { error: "Erwartet werden 54 Farbwerte, jede Farbe genau 9-mal." });
      return;
    }

    // Serialize saves and replace the previous file only after a complete write.
    const pendingSave = saveQueue.then(async () => {
      try {
        await writeFile(temporaryPath, data, "utf8");
        await rename(temporaryPath, savedPath);
      } finally {
        await unlink(temporaryPath).catch(() => {});
      }
    });
    saveQueue = pendingSave.catch(() => {});
    await pendingSave;
    json(response, 200, { file: "Saved.txt" });
  }

  return async function handleRequest(request, response) {
    response.setHeader("Cache-Control", "no-store");
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (pathname === "/api/save-cube-state") {
        await save(request, response);
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.setHeader("Allow", "GET, HEAD");
        json(response, 405, { error: "Diese Methode wird nicht unterstützt." });
        return;
      }
      const relativePath = `.${pathname.endsWith("/") ? `${pathname}index.html` : pathname}`;
      for (const root of roots) {
        const path = resolve(root, relativePath);
        if (!path.startsWith(`${root}${sep}`)) {
          json(response, 403, { error: "Ungültiger Dateipfad." });
          return;
        }
        try {
          const contents = await readFile(path);
          response.writeHead(200, { "Content-Type": MIME_TYPES[extname(path)] ?? "application/octet-stream" });
          response.end(request.method === "HEAD" ? undefined : contents);
          return;
        } catch (error) {
          if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
        }
      }
      json(response, 404, { error: "Datei nicht gefunden." });
    } catch (error) {
      console.error(error);
      json(response, 500, { error: "Saved.txt konnte nicht im Projektordner gespeichert werden." });
    }
  };
}

export function createLocalServer(options) {
  return createServer(createRequestHandler(options));
}
