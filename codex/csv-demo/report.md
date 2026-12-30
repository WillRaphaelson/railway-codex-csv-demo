Use the Railway skill and CLI to create a fresh, isolated sandbox in my Railway test project, [project name]. Clone https://github.com/WillRaphaelson/railway-codex-csv-demo.git into it, and use the sandbox for the app setup, edits, and tests.

The release-notes CSV downloads successfully. When I open it in a spreadsheet, I see extra columns and rows. Start the sample app with its included data and reproduce the problem over HTTP before changing the code. Fix the exporter and add a regression test for commas, line breaks, and quotation marks. Check that empty exports still contain the header and that /releases still returns the same JSON.

Bring back the original and corrected downloads, the patch, and the test results. Once those are saved, remove the sandbox you created.
