# Investigate a release-notes export

The release-notes app has a background worker for long CSV downloads. It reads releases from SQLite in pages, writes parts of the file, then serves the finished CSV. The SQL store and HTTP endpoints are part of the demo. The data is fictional.

## Support ticket

> Some longer release-notes exports are missing rows. We’ve also seen duplicates after retrying an export. A download should contain exactly the releases that were visible when we requested it, in newest-first order, with each release appearing once. Retrying that export should give us the same file.

## Reproduce and investigate

Use Node.js 22.13 or later and Python 3. `npm test` runs the app’s existing tests. `npm run experiment -- --help` lists the controls for a fresh, local HTTP export. You can change the size and timing of the sample data, and simulate a worker interruption. `--output PATH` saves the actual CSV for inspection.

Release notes in this app are immutable once published. The worker reads a page at a time and can resume after an interruption. Keep that behavior when fixing it.
