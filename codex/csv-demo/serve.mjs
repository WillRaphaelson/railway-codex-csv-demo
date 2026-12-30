import { readFile } from "node:fs/promises";
import { makeServer } from "../../src/http.mjs";

const fixture = new URL("./releases.json", import.meta.url);
const rows = JSON.parse(await readFile(fixture, "utf8"));
const server = makeServer({ query: async () => ({ rows }) });

server.listen(3000, "127.0.0.1", () => {
  console.log("Release-notes demo listening at http://127.0.0.1:3000");
});
