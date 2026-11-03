import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import test from "node:test";
import { cubeFilesPlugin } from "../script/cube-files-plugin.js";

function middlewareFor(hook) {
  let middleware;
  const plugin = cubeFilesPlugin();
  plugin[hook]({ middlewares: { use(handler) { middleware = handler; } } });

  async function request(url, method = "GET") {
    const input = Object.assign(Readable.from([]), {
      url, method, headers: { host: "localhost:1234" },
    });
    return new Promise((resolve) => {
      const output = {
        headers: {}, status: 200,
        setHeader(name, value) { this.headers[name] = value; },
        writeHead(status, headers = {}) { this.status = status; Object.assign(this.headers, headers); },
        end(body) { resolve({ status: this.status, headers: this.headers, body }); },
      };
      middleware(input, output, () => resolve({ next: true }));
    });
  }

  return request;
}

for (const hook of ["configureServer", "configurePreviewServer"]) {
  test(`${hook} serves fresh cube data and routes the save API`, async () => {
    const request = middlewareFor(hook);
    const response = await request("/data.txt?v=1");
    assert.equal(response.status, 200);
    assert.equal(response.headers["Cache-Control"], "no-store");
    assert.equal(response.body.toString(), await readFile(new URL("../src/data.txt", import.meta.url), "utf8"));
    assert.equal((await request("/data.txt", "HEAD")).body, undefined);
    const save = await request("/api/save-cube-state");
    assert.equal(save.status, 405);
    assert.equal(save.headers.Allow, "POST");
  });

  test(`${hook} leaves HTML, Svelte modules and Vite internals to Vite`, async () => {
    const request = middlewareFor(hook);
    for (const path of ["/", "/src/App.svelte", "/@vite/client", "/assets/index.js", "/anything-else.txt"]) {
      assert.deepEqual(await request(path), { next: true });
    }
  });
}

test("the production build includes data.txt in the original format", async () => {
  const assets = [];
  await cubeFilesPlugin().generateBundle.call({ emitFile(asset) { assets.push(asset); } });
  assert.equal(assets.length, 1);
  assert.equal(assets[0].type, "asset");
  assert.equal(assets[0].fileName, "data.txt");
  assert.equal(assets[0].source.toString(), await readFile(new URL("../src/data.txt", import.meta.url), "utf8"));
});
