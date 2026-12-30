# Railway Sandbox CSV demo

The [export investigation](codex/csv-investigation/README.md) covers the background worker and its scenario controls.

A small release-notes API for a Codex debugging exercise. The starting exporter deliberately mishandles commas, line breaks, and quotes in CSV fields. The three fictional release notes in the fixture make the bug visible in a downloaded file.

## Give Codex the ticket

Open a Codex chat with GPT-6.3 Astra selected. Install the Railway plugin for its `use-railway` skill and sign in to the Railway CLI on the machine running Codex. Replace `[project name]` in the [support ticket](codex/csv-demo/report.md) with a Railway test project you can use, then paste the ticket into Codex.

## Sample app

`npm start` runs the fixture-backed server on `127.0.0.1:3000`. It serves the same release notes as JSON at `/releases` and as a CSV attachment at `/releases.csv`. Run `npm test` for the HTTP test suite and `python3 codex/csv-demo/verify.py PATH_TO_CSV` to compare a download with the fixture.

The [CSV comparison](codex/csv-demo/images/railway-csv-before-after.jpg) and [test results](codex/csv-demo/images/railway-codex-test-results.jpg) are from the demo run.
