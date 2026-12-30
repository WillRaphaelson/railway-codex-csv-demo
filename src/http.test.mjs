import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { makeServer } from "./http.mjs";

async function start(t, query) {
  const server = makeServer({ query });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("health checks the releases table", async (t) => {
  const base = await start(t, async (sql) => {
    assert.match(sql, /FROM releases/);
    return { rows: [] };
  });
  const response = await fetch(base + "/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("GET /releases returns the rows from PostgreSQL", async (t) => {
  const release = { version: "1.0.0", summary: "Example release." };
  const base = await start(t, async () => ({ rows: [release] }));
  const response = await fetch(base + "/releases");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { releases: [release] });
});

test("a database error fails readiness and leaves detail out of the response", async (t) => {
  const base = await start(t, async () => {
    throw Object.assign(new Error("internal server details"), { code: "42P01" });
  });
  const response = await fetch(base + "/health");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "database unavailable" });
});

test("a misconfigured probe path produces a 404", async (t) => {
  const base = await start(t, async () => assert.fail("unexpected database call"));
  assert.equal((await fetch(base + "/readyz")).status, 404);
});

test("GET /releases.csv escapes commas, line breaks and quotes in both fields", async (t) => {
  const rows = [
    { version: "1,2", summary: 'Invoices, "paid"\nnow searchable.' },
    { version: '3"4', summary: "First\rSecond" },
  ];
  const base = await start(t, async () => ({ rows }));
  const response = await fetch(base + "/releases.csv");
  assert.equal(response.status, 200);
  assert.equal(
    await response.text(),
    'version,summary\r\n"1,2","Invoices, ""paid""\nnow searchable."\r\n"3""4","First\rSecond"\r\n',
  );
});

test("GET /releases.csv returns only the header for an empty export", async (t) => {
  const base = await start(t, async () => ({ rows: [] }));
  const response = await fetch(base + "/releases.csv");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "version,summary\r\n");
});
