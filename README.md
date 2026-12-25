# L-FOS: Lean Fabrication Optimization System

Rebar schedules (BBS) by hand, from Excel or from a scaled PDF drawing, with cutting plans that use off-cuts first, stock and wastage tracking, clash checks and revision comparison.

## Web copy
GitHub Pages serves this folder as it is, at https://saybgroup.github.io/l-fos/. People sign in with their BuildTrace email and password, and each person sees only their own data, on any computer. It needs an internet connection.

Set up once:
1. Run `setup/lfos_database.sql` in the Supabase project named in `config.js`.
2. In this repository's Settings, under Pages, choose Deploy from a branch, then `main` and `/ (root)`.

Pushing to `main` updates the web copy. The copy on claude.ai is separate, with its own data. Use Download backup and Load backup in Setup to move a project between them.

To run it on one computer without an account, empty the two values in `config.js`, run `python3 -m http.server 8000` here and open http://localhost:8000. No project data is stored in this repository.

## Files
- `engine.js`: all calculations. Test with `node --test test/engine.test.js`.
- `app.js`: screens and storage.
- `cloud.js`, `config.js`: sign-in and online saving for the web copy.
- `index.html`, `style.css`: page and styling.
- `examples/example-drawing.pdf`: a made-up drawing for trying the PDF reading.
- `pdf.min.js`, `pdf.worker.min.js` (pdfjs-dist 3.11.174, Apache 2.0) and `exceljs.min.js` (4.4.0, MIT): third-party libraries, unchanged.

## Check before fabricating
Each bar carries its own shape code system: UK (BS 8666), South Africa (SANS 282) or US (typical bend shapes).
- UK 2020 formulas come from suppliers' charts and UK 2005 formulas agree with a published detailing manual.
- South African and US charts show shapes without length formulas, so those lengths are worked out from the bar geometry. Codes marked "Not confirmed" in the app have not been checked against a standard or a fabricator's table.

Check lengths against your own copy of the standard.
