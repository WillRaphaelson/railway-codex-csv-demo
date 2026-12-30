import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addRelease, downloadExport, openExportDatabase, requestExport, runExport } from "./export-worker.mjs";
import { releaseCsv } from "./http.mjs";

function publish(db, version, publishedAt = "2026-01-02") {
  const note = { version, summary: 'Fix, "quoted"\n🧪', publishedAt };
  addRelease(db, note);
  return note;
}

test("timestamp ties span pages in descending id order", (context) => {
  const db = openExportDatabase();
  context.after(() => db.close());
  const tied = ["first", "second", "third"].map((version) => publish(db, version));
  const older = publish(db, "older", "2026-01-01");
  const id = requestExport(db);
  runExport(db, id, { pageSize: 2 });
  assert.equal(downloadExport(db, id), releaseCsv([...tied.reverse(), older]));
});

test("each request freezes membership before the first page and between pages", (context) => {
  const db = openExportDatabase();
  context.after(() => db.close());
  const empty = requestExport(db);
  const original = publish(db, "original");
  const id = requestExport(db);
  publish(db, "before-run", "2026-01-01");
  runExport(db, empty);
  assert.equal(downloadExport(db, empty), releaseCsv([]));
  runExport(db, id, { pageSize: 1, afterPart: () => publish(db, "late", "2025-12-31") });
  assert.equal(downloadExport(db, id), releaseCsv([original]));
});

test("reopening resumes at the next page and completed retries preserve bytes", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "exports-"));
  const path = join(directory, "db.sqlite");
  let db = openExportDatabase(path);
  context.after(() => {
    db.close();
    rmSync(directory, { recursive: true });
  });
  const notes = ["one", "two", "three", "four", "five"].map((version) => publish(db, version));
  const id = requestExport(db);
  const pages = [];
  assert.throws(() => runExport(db, id, { pageSize: 2, afterPart({ page }) {
    pages.push(page);
    if (page === 1) throw new Error("stop");
  } }), /stop/);
  assert.equal(downloadExport(db, id), null);
  db.close();
  db = openExportDatabase(path);
  publish(db, "late", "2026-01-01");
  runExport(db, id, { pageSize: 2, afterPart: ({ page }) => pages.push(page) });
  assert.deepEqual(pages, [0, 1, 2]);
  const csv = downloadExport(db, id);
  assert.equal(csv, releaseCsv(notes.reverse()));
  runExport(db, id, { afterPart: assert.fail });
  assert.equal(downloadExport(db, id), csv);
});

test("a failed part insert rolls back its checkpoint", (context) => {
  const db = openExportDatabase();
  context.after(() => db.close());
  const note = publish(db, "one");
  const id = requestExport(db);
  db.exec(`CREATE TRIGGER stop BEFORE INSERT ON export_parts
    BEGIN SELECT RAISE(ABORT, 'write failed'); END`);
  assert.throws(() => runExport(db, id), /write failed/);
  db.exec("DROP TRIGGER stop");
  runExport(db, id);
  assert.equal(downloadExport(db, id), releaseCsv([note]));
});
