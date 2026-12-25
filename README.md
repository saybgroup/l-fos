# L-FOS: Lean Fabrication Optimization System

Rebar schedules (BBS) by hand, from Excel or from a scaled PDF drawing, with cutting plans that use off-cuts first, stock and wastage tracking, clash checks and revision comparison.

## Run it
No build step. From this folder run `python3 -m http.server 8000` and open http://localhost:8000. Run this way, data is saved in that browser only. The hosted copy on claude.ai keeps its data in its own database. No project data is stored in this repository.

## Files
- `engine.js`: all calculations. Test with `node --test test/engine.test.js`.
- `app.js`: screens and storage.
- `index.html`, `style.css`: page and styling.
- `examples/example-drawing.pdf`: a made-up drawing for trying the PDF reading.
- `pdf.min.js`, `pdf.worker.min.js` (pdfjs-dist 3.11.174, Apache 2.0) and `exceljs.min.js` (4.4.0, MIT): third-party libraries, unchanged.

## Check before fabricating
The BS 8666 length formulas came from a supplier's chart, not from the standard. Check them against your own copy.
