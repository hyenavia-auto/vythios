# Vythios — file converter in the browser

Static web app. Zero npm dependencies, zero backend, zero upload: every conversion runs in your browser.
https://hyenavia-auto.github.io/vythios/

## Formats

| Input | Can become |
|---|---|
| Images PNG/JPG/WebP/GIF/BMP/AVIF/SVG | WebP, PNG, JPG (adjustable quality), PDF, ICO |
| Audio MP3/M4A/OGG/WAV/FLAC/Opus | WAV 16-bit PCM, MP3 128 kbps |
| Video MP4/MOV/MKV/WebM | GIF (320px, 10 fps), MP3 |
| PDF | Word (.docx), TXT, PNG (page 1) |
| Word .docx | TXT, HTML |
| Excel .xlsx | CSV, JSON |
| CSV / TSV | JSON, XLSX, CSV ⇄ TSV |
| JSON | CSV, TSV, XML, XLSX, minify, pretty |
| XML | JSON |
| Markdown .md | HTML, TXT |
| HTML | TXT |
| Subtitles .srt / .vtt | SRT ⇄ VTT |
| any file | base64 (.txt) |

## Honest limits

- **PDF → Word is text only.** Images, tables, columns and layout are lost. A scanned PDF produces an
  empty .docx (there is no text layer). Layout-preserving conversion needs a different engine.
- **XLSX**: first sheet only, no formulas/styles/merged cells. Numbers and text survive, dates become
  Excel serial numbers.
- **DOCX → HTML/TXT**: paragraphs and text only, no images/tables/styles.
- **Markdown → HTML**: subset (headings, bold/italic, inline code, code block, lists, quotes, links, hr).
- **MP3**: CBR 128 kbps, no ID3 tags; output follows the AudioContext sample rate (usually 48 kHz).
- **Video → GIF/MP3** uses ffmpeg.wasm: the ~32 MB core downloads once on first use, then stays cached.
  Slow on a 2-core machine (~1.5 min for a 5 s clip). Re-encoding video (→ MP4/WebM) is deliberately not
  offered: the x264/VP8 encoders in the single-thread wasm build exhaust the tab's memory.
- CDNs are used only when needed: pdf.js (read PDF), lamejs (write MP3), ffmpeg core (video). Everything
  else works offline.
- Not supported: PPTX, ZIP, OCR, HEIC, AVIF encoding, video re-encoding.

## PDF editor (`editor.html`)

A second page for working on a PDF before/without converting it: reorder, rotate, duplicate, delete and
merge pages, insert blank pages, place text, highlight rectangles, freehand pen, stamp a signature image,
fill AcroForm fields, retype existing text (the `Replace` tool covers the old line and draws the new one at
the same baseline), and split a page range out to a new file. Export extras: page numbers (`1 / N`),
a diagonal watermark, text extraction to `.txt`, and any page as PNG. Everything is vector: placed text
stays selectable and searchable.

Same rules as the converter — no upload, no server. pdf.js renders the pages, pdf-lib does page ops and
writes the result; both load from CDN on first use.

Limits: one PDF at a time (merge appends whole files, no cross-file page drag), no redaction (black boxes
cover, the text underneath stays in the file — same for `Replace`: the original line is hidden, not deleted),
replacement text is always Helvetica at the source size with no reflow, so a longer string overruns its
neighbours and a shorter one leaves the covered box visible on a coloured background, no OCR, and page
thumbnails are capped at 110 px wide on phones.

## Run locally

```bash
python -m http.server 8080     # http://localhost:8080
```

`selftest.html` runs 48 assertions in the browser; open it and the tab title reports `PASS n` / `FAIL n`.
`editortest.html` runs 19 more for the PDF editor core (page ops, blanks, marks, forms, numbers, watermark, text, split, merge).
Video tests are opt-in because they download the ffmpeg core: `selftest.html?ffmpeg` (needs `_t/sample.mp4`).
