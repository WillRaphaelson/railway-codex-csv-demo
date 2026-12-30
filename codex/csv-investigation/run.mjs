import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { makeExportServer } from "../../src/export-api.mjs";
import { addRelease, openExportDatabase } from "../../src/export-worker.mjs";

const { values } = parseArgs({
  options: {
    rows: { type: "string", default: "9" },
    "page-size": { type: "string", default: "25" },
    "timestamp-group": { type: "string", default: "1" },
    "insert-after-page": { type: "string" },
    "interrupt-after-page": { type: "string" },
    output: { type: "string" },
    help: { type: "boolean" },
  },
});

if (values.help) {
  console.log(`Run a local HTTP export against a fresh set of fictional release notes.

npm run experiment -- [options]
  --rows N                   Number of notes at the start of the export
  --page-size N              Maximum notes per page
  --timestamp-group N        Number of notes sharing each timestamp
  --insert-after-page N      Publish a backdated note after this part is stored
  --interrupt-after-page N   Stop once after this part is stored and retry
  --output PATH              Save the CSV from the download endpoint

Part numbers in these options start at 1.`);
  process.exit(0);
}

function integer(name, minimum) {
  if (values[name] === undefined) return undefined;
  const value = Number(values[name]);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`--${name} must be an integer >= ${minimum}`);
  }
  return value;
}

const count = integer("rows", 0);
const pageSize = integer("page-size", 1);
const groupSize = integer("timestamp-group", 1);
const insertAt = integer("insert-after-page", 1);
const interruptAt = integer("interrupt-after-page", 1);
const db = openExportDatabase();
const publishedAt = (seconds) => new Date(Date.UTC(2026, 0, 15) + seconds * 1_000).toISOString();
const sample = ["Invoices, exports and more.", "Export history\nis now searchable.", '"Paid" filter 🧪'];

for (let index = 0; index < count; index += 1) {
  addRelease(db, {
    version: `1.0.${index + 1}`,
    summary: sample[index % sample.length],
    publishedAt: publishedAt(Math.floor(index / groupSize)),
  });
}

const expected = db.prepare("SELECT version, summary FROM releases ORDER BY published_at DESC, id DESC")
  .all().map(({ version, summary }) => [version, summary]);
let inserted = false;
let interrupted = false;
const options = {
  pageSize,
  afterPart({ page }) {
    const part = page + 1;
    if (part === insertAt && !inserted) {
      inserted = true;
      addRelease(db, {
        version: "late-release",
        summary: "Published after the customer requested the export.",
        publishedAt: publishedAt(-1),
      });
    }
    if (part === interruptAt && !interrupted) {
      interrupted = true;
      throw new Error("Worker stopped after storing an export part.");
    }
  },
};

const server = makeExportServer(db, options);
server.listen(0, "127.0.0.1");
await once(server, "listening");

try {
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = await fetch(base + "/exports", { method: "POST" });
  const { id } = await request.json();
  const run = () => fetch(`${base}/exports/${id}/run`, { method: "POST" });

  let response = await run();
  const attempts = [response.status];
  await response.text();
  if (response.status === 503 && interrupted) {
    response = await run();
    attempts.push(response.status);
    await response.text();
  }
  if (!response.ok) throw new Error(`Worker returned HTTP ${response.status}`);

  const download = await fetch(`${base}/exports/${id}.csv`);
  if (!download.ok) throw new Error(`Download returned HTTP ${download.status}`);
  const csv = await download.text();
  if (values.output) await writeFile(values.output, csv);

  const parsed = spawnSync("python3", ["-c",
    "import csv, io, json, sys; print(json.dumps(list(csv.reader(io.StringIO(sys.stdin.read(), newline='')))))",
  ], { input: csv, encoding: "utf8" });
  if (parsed.status !== 0) throw new Error(parsed.stderr || "Python could not parse the CSV.");
  const [header, ...rows] = JSON.parse(parsed.stdout);
  const counts = new Map();
  for (const [version] of rows) counts.set(version, (counts.get(version) ?? 0) + 1);
  const expectedVersions = new Set(expected.map(([version]) => version));

  const matches = JSON.stringify([header, ...rows]) === JSON.stringify([["version", "summary"], ...expected]);
  console.log(JSON.stringify({
    expected: expected.length,
    exported: rows.length,
    missing: expected.filter(([version]) => !counts.has(version)).map(([version]) => version),
    unexpected: [...counts.keys()].filter((version) => !expectedVersions.has(version)),
    duplicated: [...counts].filter(([, total]) => total > 1).map(([version, total]) => ({ version, total })),
    attempts,
    inserted,
    interrupted,
    matches,
  }, null, 2));
  if (!matches) process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}
