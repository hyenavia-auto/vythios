# Vythios — file converter in the browser

Static web app. Zero npm dependencies, zero backend, zero upload: every conversion runs in your browser.
https://hyenavia-auto.github.io/vythios/

## Formats

| Input | Can become |
|---|---|
| Images PNG/JPG/WebP/GIF/BMP/AVIF/SVG | WebP, PNG, JPG (adjustable quality), PDF, ICO; **compress** (same format, quality slider + Max px + Max KB target size) |
| Audio MP3/M4A/OGG/WAV/FLAC/Opus | WAV 16-bit PCM, MP3 (64–320 kbps); optional **trim** start–end in seconds |
| Video MP4/MOV/MKV/WebM | GIF (320px, 10 fps), MP3 |
| PDF | Word (.docx), TXT, PNG (page 1), **pngs** (every page as PNG in one ZIP) |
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

- **Image compress**: keeps the format (PNG stays PNG, JPG stays JPG, WebP stays WebP). The Quality slider
  sets the encoder quality (no effect on PNG; lossless), **Max px** limits the longest side (0 = keep
  original) and **Max KB** is a target size: quality drops first (PNG only: dimensions), then the
  longest side shrinks ×0.8 per step until the file fits. If it cannot fit even at tiny sizes you get
  the smallest attempt, not an error. A PNG only gets smaller if Max px / Max KB resizes it or the
  pixels compress better; other image types fall back to JPG.
- **Audio trim**: `Trim start–end` in seconds applies to WAV and MP3 output (0 = file start/end).
  End before start is an error. MP3 is CBR at the chosen kbps (default 128), no ID3 tags.
- **PDF → pngs**: 2× scale (144 dpi), pages named `page-01.png`, … inside a ZIP. Large PDFs mean
  many canvases rendered one at a time — slow, and memory-heavy past ~100 pages.
- **PDF → Word is text only.** Images, tables, columns and layout are lost. A scanned PDF produces an
  empty .docx (there is no text layer). Layout-preserving conversion needs a different engine.
- **XLSX**: first sheet only, no formulas/styles/merged cells. Numbers and text survive, dates become
  Excel serial numbers.
- **DOCX → HTML/TXT**: paragraphs and text only, no images/tables/styles.
- **Markdown → HTML**: subset (headings, bold/italic, inline code, code block, lists, quotes, links, hr).
- **MP3**: CBR 128 kbps, no ID3 tags; output follows the AudioContext sample rate (usually 48 kHz).
- **Video → GIF/MP3** uses ffmpeg.wasm: the ~30 MB core downloads on first use (each time, it is not cached)
  and must match a pinned SHA-256. Slow on a 2-core machine (~1.5 min for a 5 s clip). Re-encoding video
  (→ MP4/WebM) is deliberately not offered: the x264/VP8 encoders in the single-thread wasm build exhaust
  the tab's memory.
- Third-party code: pdf.js, pdf-lib and lamejs are pinned and served from `assets/vendor/` (same origin, no
  CDN in the trust path). The only remaining CDN download is the 30 MB ffmpeg core for video; its bytes are
  checked against a pinned SHA-256 before they are executed, and it is deliberately left out of the service
  worker cache. Everything else works offline: `sw.js` precaches the shell, and the vendored libraries are
  cached on first use, so the whole app — including the PDF editor — reopens with the network off.
- **Download all** bundles the finished files into a single `.zip` (store, no compression) instead of
  triggering one download prompt per file.
- Not supported: PPTX, ZIP input, OCR, HEIC, AVIF encoding, video re-encoding.

## PDF editor (`editor.html`)

A second page for working on a PDF before/without converting it: reorder (drag thumbnails, or ↑ ↓),
rotate, duplicate, delete and merge pages, insert blank pages, place text, highlight rectangles, freehand
pen, stamp a signature image, fill AcroForm fields, retype existing text (the `Replace` tool covers the old
line and draws the new one at the same baseline), and split one or several page ranges out to a new file
(`1-3, 4, 5-9` → one PDF, or a `.zip` when more than one range is typed). Export extras: page numbers
(`1 / N`), a diagonal watermark, text extraction to `.txt`, any page as PNG, and `Compress`, which rebuilds
every page as a JPEG. Everything placed on the page stays vector: text is selectable and searchable.

Also: drop several PDFs at once to append them to the working document, and press `1`–`6` for a tool,
`←`/`→` to change page, `Del` to drop the current page, `Ctrl+Z` to undo the last annotation.

Same rules as the converter — no upload, no server. pdf.js renders the pages, pdf-lib does page ops and
writes the result; both are served from `assets/vendor/` and load on first use.

Limits: one PDF at a time (merge appends whole files, no cross-file page drag), no redaction (black boxes
cover, the text underneath stays in the file — same for `Replace`: the original line is hidden, not deleted),
replacement text is always Helvetica at the source size with no reflow, so a longer string overruns its
neighbours and a shorter one leaves the covered box visible on a coloured background, `Compress` is lossy
and turns text into an image (a small text PDF can grow), no OCR, and page thumbnails are capped at 110 px
wide on phones.

## Run locally

```bash
python -m http.server 8080     # http://localhost:8080
```

`selftest.html` runs 49 assertions in the browser; open it and the tab title reports `PASS n` / `FAIL n`.
`editortest.html` runs 27 more for the PDF editor core (page ops, blanks, marks, forms, numbers, watermark,
text, replace, compress, split, merge).
Video tests are opt-in because they download the ffmpeg core: `selftest.html?ffmpeg` (needs `_t/sample.mp4`).
