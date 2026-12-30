import { createServer } from "node:http";
import { downloadExport, requestExport, runExport } from "./export-worker.mjs";

function json(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value) + "\n");
}

export function makeExportServer(db, options) {
  return createServer((request, response) => {
    if (request.method === "POST" && request.url === "/exports") {
      json(response, 202, { id: requestExport(db) });
      return;
    }

    const worker = /^\/exports\/(\d+)\/run$/.exec(request.url);
    if (request.method === "POST" && worker) {
      try {
        runExport(db, Number(worker[1]), options);
        json(response, 200, { status: "complete" });
      } catch (error) {
        json(response, 503, { error: error.message });
      }
      return;
    }

    const file = /^\/exports\/(\d+)\.csv$/.exec(request.url);
    if (request.method === "GET" && file) {
      const csv = downloadExport(db, Number(file[1]));
      if (csv !== null) {
        response.writeHead(200, {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="release-notes.csv"',
        });
        response.end(csv);
        return;
      }
    }

    json(response, 404, { error: "export not available" });
  });
}
