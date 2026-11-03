import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { createRequestHandler } from "../script/local-server.js";

const solved = "123456".repeat(9);
const moved = "123456123456124456123456123456142536123456123456132356";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "rubikscoach-server-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sourceDir = join(root, "src");
  const buildDir = join(root, "build");
  await mkdir(sourceDir);
  await mkdir(buildDir);
  await writeFile(join(sourceDir, "data.txt"), solved);
  const handle = createRequestHandler({ sourceDir, buildDir });

  async function request({ method = "POST", url = "/api/save-cube-state", body = JSON.stringify({ data: moved }), headers = {} } = {}) {
    const input = Readable.from([Buffer.from(body)]);
    Object.assign(input, { method, url, headers: { host: "localhost:1234", origin: "http://localhost:1234", ...headers } });
    const output = {
      headers: {},
      status: 200,
      body: undefined,
      setHeader(name, value) { this.headers[name] = value; },
      writeHead(status, newHeaders = {}) { this.status = status; Object.assign(this.headers, newHeaders); },
      end(body) { this.body = body; },
    };
    await handle(input, output);
    return output;
  }
  return { sourceDir, buildDir, request };
}

test("saves beside data.txt, updates the same Saved.txt, and preserves input files", async (t) => {
  const { sourceDir, request } = await fixture(t);
  // A manually created lowercase file is separate on case-sensitive systems.
  await writeFile(join(sourceDir, "saved.txt"), "existing user file");
  const first = await request({ body: JSON.stringify({ data: solved }) });
  assert.equal(first.status, 200);
  assert.equal(await readFile(join(sourceDir, "Saved.txt"), "utf8"), solved);
  const second = await request();
  assert.equal(second.status, 200);
  assert.deepEqual(JSON.parse(second.body), { file: "Saved.txt" });
  assert.equal(await readFile(join(sourceDir, "Saved.txt"), "utf8"), moved);
  assert.equal(await readFile(join(sourceDir, "data.txt"), "utf8"), solved);
  assert.equal(await readFile(join(sourceDir, "saved.txt"), "utf8"), "existing user file");
  assert.deepEqual((await readdir(sourceDir)).sort(), ["Saved.txt", "data.txt", "saved.txt"]);
});

test("rejects invalid data and keeps the last saved state", async (t) => {
  const { sourceDir, request } = await fixture(t);
  await request();
  for (const body of ["not JSON", "null", JSON.stringify({ data: "123" }), JSON.stringify({ data: "1".repeat(54) }), JSON.stringify({ data: moved + "\n" })]) {
    assert.equal((await request({ body })).status, 400);
    assert.equal(await readFile(join(sourceDir, "Saved.txt"), "utf8"), moved);
  }
  assert.equal((await request({ body: "a".repeat(1025) })).status, 413);
});

test("rejects other methods and requests from other websites", async (t) => {
  const { sourceDir, request } = await fixture(t);
  const wrongMethod = await request({ method: "GET" });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.Allow, "POST");
  assert.equal((await request({ headers: { origin: "https://example.com" } })).status, 403);
  await assert.rejects(access(join(sourceDir, "Saved.txt")), { code: "ENOENT" });
});

test("returns an error when the file cannot be replaced and cleans up the temporary file", async (t) => {
  t.mock.method(console, "error", () => {});
  const { sourceDir, request } = await fixture(t);
  await mkdir(join(sourceDir, "Saved.txt"));
  const response = await request();
  assert.equal(response.status, 500);
  assert.match(JSON.parse(response.body).error, /nicht.*gespeichert/);
  await assert.rejects(access(join(sourceDir, "Saved.txt.tmp")), { code: "ENOENT" });
});

test("serves the actual saved file and compiled assets", async (t) => {
  const { buildDir, request } = await fixture(t);
  await writeFile(join(buildDir, "main.js"), "export {};");
  await request();
  const saved = await request({ method: "GET", url: "/Saved.txt" });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.toString(), moved);
  assert.equal(saved.headers["Content-Type"], "text/plain; charset=utf-8");
  assert.equal(saved.headers["Cache-Control"], "no-store");
  const asset = await request({ method: "GET", url: "/main.js" });
  assert.equal(asset.status, 200);
  assert.equal(asset.body.toString(), "export {};");
  assert.equal((await request({ method: "HEAD", url: "/Saved.txt" })).body, undefined);
  assert.equal((await request({ method: "GET", url: "/missing" })).status, 404);
});

test("does not accept a target filename or expose files outside the served folders", async (t) => {
  const { sourceDir, request } = await fixture(t);
  assert.equal((await request({ body: JSON.stringify({ data: moved, file: "data.txt" }) })).status, 200);
  assert.equal(await readFile(join(sourceDir, "data.txt"), "utf8"), solved);
  assert.equal((await request({ method: "GET", url: "/..%2f..%2fsecret.txt" })).status, 403);
});
