import { createServer } from "node:http";

function csvField(value) {
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

export function releaseCsv(rows) {
  return ["version,summary", ...rows.map((row) => `${csvField(row.version)},${csvField(row.summary)}`)]
    .join("\r\n") + "\r\n";
}

function sendJson(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body) + "\n");
}

export function makeServer(db) {
  return createServer(async (request, response) => {
    const path = (request.url ?? "").split("?", 1)[0];
    if (request.method !== "GET" || !["/health", "/releases", "/releases.csv"].includes(path)) {
      console.info("route not found", { method: request.method, path });
      sendJson(response, 404, { error: "not found" });
      return;
    }

    try {
      if (path === "/health") {
        await db.query("SELECT 1 FROM releases LIMIT 1");
        sendJson(response, 200, { status: "ok" });
        return;
      }

      const { rows } = await db.query(
        "SELECT version, summary FROM releases ORDER BY version LIMIT 100",
      );
      if (path === "/releases.csv") {
        response.writeHead(200, {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="release-notes.csv"',
        });
        response.end(releaseCsv(rows));
        return;
      }
      sendJson(response, 200, { releases: rows });
    } catch (error) {
      console.error("release database unavailable", { code: error.code });
      sendJson(response, 503, { error: "database unavailable" });
    }
  });
}
