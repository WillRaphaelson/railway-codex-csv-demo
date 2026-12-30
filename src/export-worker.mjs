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
      cursor_id INTEGER,
      max_release_id INTEGER NOT NULL,
      next_page INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE IF NOT EXISTS export_parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      export_id INTEGER NOT NULL REFERENCES exports(id),
      csv TEXT NOT NULL
    );
  `);
  const columns = db.prepare("PRAGMA table_info(exports)").all();
  if (!columns.some(({ name }) => name === "cursor_id")) {
    db.exec("ALTER TABLE exports ADD COLUMN cursor_id INTEGER");
  }
  if (!columns.some(({ name }) => name === "max_release_id")) {
    db.exec("ALTER TABLE exports ADD COLUMN max_release_id INTEGER");
  }
  return db;
}

export function addRelease(db, { version, summary, publishedAt }) {
  return db.prepare("INSERT INTO releases (version, summary, published_at) VALUES (?, ?, ?)")
    .run(version, summary, publishedAt).lastInsertRowid;
}

export function requestExport(db) {
  return db.prepare(`
    INSERT INTO exports (max_release_id) SELECT COALESCE(MAX(id), 0) FROM releases
  `).run().lastInsertRowid;
}

export function runExport(db, id, { pageSize = 25, afterPart = () => {} } = {}) {
  const job = db.prepare("SELECT * FROM exports WHERE id = ?").get(id);
  if (!job || job.status === "complete") return;
  if (job.max_release_id === null) throw new Error("Missing request snapshot; request a new export.");

  const readPage = db.prepare(`
    SELECT id, version, summary, published_at
    FROM releases
    WHERE id <= ? AND (? IS NULL OR (published_at, id) < (?, ?))
    ORDER BY published_at DESC, id DESC
    LIMIT ?
  `);
  const writePart = db.prepare("INSERT INTO export_parts (export_id, csv) VALUES (?, ?)");
  const saveCheckpoint = db.prepare(`
    UPDATE exports SET cursor_at = ?, cursor_id = ?, next_page = next_page + 1
    WHERE id = ? AND next_page = ? AND status = 'pending'
  `);
  let { cursor_at: cursorAt, cursor_id: cursorId, next_page: page } = job;

  for (;;) {
    const notes = readPage.all(job.max_release_id, cursorAt, cursorAt, cursorId, pageSize);
    if (notes.length === 0) break;

    const csv = releaseCsv(notes).slice(header.length);
    const last = notes.at(-1);
    cursorAt = last.published_at;
    cursorId = last.id;
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!saveCheckpoint.run(cursorAt, cursorId, id, page).changes) {
        throw new Error("Export progress changed; retry the export.");
      }
      writePart.run(id, csv);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    afterPart({ page, notes });
    page += 1;
  }

  db.prepare("UPDATE exports SET status = 'complete' WHERE id = ?").run(id);
}

export function downloadExport(db, id) {
  const job = db.prepare("SELECT status FROM exports WHERE id = ?").get(id);
  if (job?.status !== "complete") return null;
  const parts = db.prepare("SELECT csv FROM export_parts WHERE export_id = ? ORDER BY id").all(id);
  return header + parts.map(({ csv }) => csv).join("");
}
