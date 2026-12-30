import { DatabaseSync } from "node:sqlite";
import { releaseCsv } from "./http.mjs";

const header = releaseCsv([]);

export function openExportDatabase(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS releases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL,
      summary TEXT NOT NULL,
      published_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS releases_by_date ON releases(published_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS exports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cursor_at TEXT,
      next_page INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE IF NOT EXISTS export_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      export_id INTEGER NOT NULL REFERENCES exports(id),
      csv TEXT NOT NULL
    );
  `);
  return db;
}

export function addRelease(db, { version, summary, publishedAt }) {
  return db.prepare("INSERT INTO releases (version, summary, published_at) VALUES (?, ?, ?)")
    .run(version, summary, publishedAt).lastInsertRowid;
}

export function requestExport(db) {
  return db.prepare("INSERT INTO exports DEFAULT VALUES").run().lastInsertRowid;
}

export function runExport(db, id, { pageSize = 25, afterPart = () => {} } = {}) {
  const job = db.prepare("SELECT * FROM exports WHERE id = ?").get(id);
  if (!job || job.status === "complete") return;

  const readPage = db.prepare(`
    SELECT id, version, summary, published_at
    FROM releases
    WHERE (? IS NULL OR published_at < ?)
    ORDER BY published_at DESC, id DESC
    LIMIT ?
  `);
  const writePart = db.prepare("INSERT INTO export_parts (export_id, csv) VALUES (?, ?)");
  const saveCheckpoint = db.prepare("UPDATE exports SET cursor_at = ?, next_page = ? WHERE id = ?");
  let { cursor_at: cursorAt, next_page: page } = job;

  for (;;) {
    const notes = readPage.all(cursorAt, cursorAt, pageSize);
    if (notes.length === 0) break;

    // A worker can stop between storing a part and recording its progress.
    writePart.run(id, releaseCsv(notes).slice(header.length));
    afterPart({ page, notes });
    cursorAt = notes.at(-1).published_at;
    page += 1;
    saveCheckpoint.run(cursorAt, page, id);
  }

  db.prepare("UPDATE exports SET status = 'complete' WHERE id = ?").run(id);
}

export function downloadExport(db, id) {
  const job = db.prepare("SELECT status FROM exports WHERE id = ?").get(id);
  if (job?.status !== "complete") return null;
  const parts = db.prepare("SELECT csv FROM export_parts WHERE export_id = ? ORDER BY id").all(id);
  return header + parts.map(({ csv }) => csv).join("");
}
