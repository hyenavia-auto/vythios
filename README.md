# Vythios — browser toolbox

Static web app. Zero npm dependencies, zero backend, zero upload: every tool runs in your browser.
https://hyenavia-auto.github.io/vythios/

The home page (`index.html`) is a searchable hub. The converter now lives at `convert.html`.

| Page | What it does |
|---|---|
| `index.html` | Tool hub: grid, search, category filters |
| `convert.html` | Converter + image compress (formats below) |
| `editor.html` | PDF editor |
| `imagetools.html` | Resize, crop, rotate, flip, EXIF, strip, palette, base64, favicon pack |
| `bgremove.html` | Remove background: on-device AI (U2Net-p) or manual brush / erase-by-color → transparent PNG |
| `texttools.html` | JSON/CSV, Base64, URL, SHA-256, UUID, password, case, counts |
| `qr.html` | Generate (text/URL/Wi-Fi/vCard) and scan QR codes |
| `ziptool.html` | Create ZIP archives and extract existing ones |
| `pdftool.html` | Merge, split, reorder/extract, rotate, number, watermark PDFs; images → PDF |
| `redact.html` | True PDF redaction: draw black boxes, pages flattened so the text is gone |
| `audiotools.html` | Waveform view, region trim, merge, normalize → WAV or MP3 |
| `recorder.html` | Microphone → WAV/MP3, webcam → PNG/JPG, screen → WebM |
| `diff.html` | Compare two texts: side-by-side or unified diff, word-level highlights, .diff export |
| `tts.html` | Read text aloud with browser/OS voices; rate, pitch, volume, pause/stop |
| `videotool.html` | Trim a video without re-encoding (ffmpeg.wasm), or save a PNG/JPG frame |
| `ocr.html` | OCR images and PDF pages to editable text (Tesseract.js, English) |
| `cpp.html` | C++ → Windows .exe via GitHub Actions (needs your own PAT) |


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
- Third-party code: pdf.js, pdf-lib, lamejs, qrcode-generator (MIT) and jsQR (Apache-2.0) are pinned and
  served from `assets/vendor/` (same origin, no CDN in the trust path). The only remaining CDN download is
  the 30 MB ffmpeg core for video; its bytes are checked against a pinned SHA-256 before they are executed,
  and it is deliberately left out of the service worker cache. Everything else works offline: `sw.js`
  precaches the shell, and the vendored libraries are cached on first use, so the whole app — including the
  PDF editor and tool pages — reopens with the network off.
- **Download all** bundles the finished files into a single `.zip` (store, no compression) instead of
  triggering one download prompt per file.
- Not supported: PPTX, HEIC, OCR, AVIF encoding, video re-encoding. The converter itself does not take ZIP
  input — use the ZIP tool to extract one.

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

Limits: one PDF at a time (merge appends whole files, no cross-file page drag), no true redaction in the
editor — use `redact.html` for flattened redaction (the editor's black boxes and `Replace` only cover text,
the original stays in the file), no password-protected PDFs in the editor,
replacement text is always Helvetica at the source size with no reflow, so a longer string overruns its
neighbours and a shorter one leaves the covered box visible on a coloured background, `Compress` is lossy
and turns text into an image (a small text PDF can grow), no OCR, and page thumbnails are capped at 110 px
wide on phones.

## Tool pages (Wave 1)

All five pages share `assets/tool.css` and each core is standalone (`texttools.js`, `imagetools.js`,
`qr.js`, plus `assets/zip.js` which now owns both `zipStore` and `unzipAll`). No uploads, no accounts.

- **Text toolkit** (`texttools.html`): JSON pretty/minify/validate, JSON ⇄ CSV (first row is the header,
  top-level array of objects; RFC 4180-style quotes, commas and newlines handled; values become strings),
  Base64 UTF-8 encode/decode, Base64URL encode, URL encode/decode, SHA-256 hex (WebCrypto; needs https or
  localhost), UUID v4, passwords (4–256 chars, optional symbols, one char from each active set), case
  conversions (upper, lower, title, sentence, camel, Pascal, snake, kebab), live char/word/line/byte count.
  No JSON5/comments, no streaming for multi-megabyte inputs.
- **Image toolkit** (`imagetools.html`): crop (free X/Y/W/H fields or centered 1:1, 4:3, 16:9, 3:4, 9:16
  presets) → rotate 0/90/180/270 and flip → resize (blank = original, optional keep-ratio) → PNG/JPG/WebP.
  EXIF viewer reads JPEG APP1 only (make, model, lens, software, dates, orientation, exposure, aperture, ISO,
  focal length, GPS) — PNG/WebP are reported as having none. **Strip metadata** re-encodes the pixels via
  canvas, so EXIF/GPS is dropped and EXIF orientation is baked into the dimensions (other lossless metadata
  such as PNG text chunks is also gone; the re-encode is lossy for JPG/WebP). Favicon pack returns a ZIP with
  `favicon.ico` (PNG entries 16/32/48/64), `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png` (180),
  `icon-192.png`, `icon-512.png` and a minimal `site.webmanifest`; non-square images are letterboxed on a
  transparent square. Palette: top 6 colours from a 4-bit-per-channel histogram of a 96×96 downsample, with
  share %. Base64 outputs a `data:` URL for the original bytes (no re-encode). Formats the browser cannot
  decode (HEIC, etc.) are rejected; very large images are bounded only by canvas memory.
- **QR tool** (`qr.html`): generates PNG (4/8/12/16 px modules, ECC L/M/Q/H) and SVG from plain text, URL
  (adds `https://` when the scheme is missing), Wi-Fi credentials (`WIFI:` string, escaping `\ ; , : "` and
  `H:true` for hidden networks) or vCard 3.0 contacts. Scans via the native `BarcodeDetector` when the
  browser has it, otherwise the bundled jsQR; accepts drag-picked images and live camera frames (camera
  needs permission and a secure context, and stops automatically when a code is found). Black-on-white only,
  no logo embedding; very dense payloads simply produce bigger QR versions, up to the generator's limit.
- **ZIP tool** (`ziptool.html`): creates archives from picked files — store-only (no compression), flat
  filenames with `(2)` suffixes on collisions — and extracts existing ZIPs (store and deflate via
  DecompressionStream) showing each entry with a download button, base filename only. Encrypted ZIPs,
  ZIP64 (>4 GB or >65,535 entries) and split archives are not supported; extraction is in memory, so very
  large archives are limited by available RAM.

## Tool pages (Wave 2)

Wave 2 adds a PDF suite, an audio toolkit and a recorder, built on the same stack — `assets/tool.css` for
chrome, one standalone core file per toolkit (`pdftools.js`, `audiotools.js`), pdf-lib/pdf.js/lamejs from
`assets/vendor/`. Still no uploads, no accounts, no server.

- **PDF toolkit** (`pdftool.html`): reorder, extract or delete pages with an order string (`3, 1-2`; repeat
  a page, skip pages, ranges `3-5`), rotate all saved pages, add page numbers (`1 / N`), stamp a watermark,
  split into one PDF per comma chunk (downloaded as a ZIP) and merge several PDFs in list order. Images → PDF
  embeds PNG/JPEG as-is (other decodable types are converted to WebP first), one per page, either fitting the
  page or placed on A4 with white margins (max 2000 px on the long side). Copies text and vector content
  untouched; annotations, bookmarks and form fields are not preserved by page copies. Encrypted PDFs must be
  unlocked first.
- **Redact PDF** (`redact.html`): drag boxes on each page, render quality 1.5× or 2×, then saving rasterizes
  every page (JPEG q0.9), paints the boxes black in pixels and writes a new image-only PDF. The text under a
  box does not exist in the output — but neither does any other text: the whole file becomes images, so it is
  no longer selectable/searchable and gets larger. That is the deliberate trade for real redaction.
- **Audio toolkit** (`audiotools.html`): waveform canvas, drag to select the region to keep, numeric
  start/end in seconds, Play region (AudioContext), optional normalize, export WAV 16-bit PCM or MP3
  (64–320 kbps CBR). Merge joins files in list order, resampling mixed sample rates to the highest one and
  widening mono to stereo when any file is stereo; normalize scales the final mix so its loudest peak sits
  near full scale. Decoding uses the browser's codecs and resamples to the AudioContext rate (usually
  48 kHz); only formats the browser can decode work, and long files are held in memory as float PCM.
- **Recorder** (`recorder.html`): microphone recording (MediaRecorder) is decoded and re-encoded locally to
  WAV 16-bit PCM or MP3; webcam preview with Capture → PNG/JPEG at the camera's native resolution; screen
  share recording → WebM (VP9/VP8, video only, no system audio). Needs https or localhost and browser
  permission; streams are stopped on Stop and on leaving the page. Screen recordings keep going if you stop
  sharing while recording; the resulting WebM is playable in Chromium browsers (Safari may not decode VP9/VP8
  MediaRecorder WebM).

## Tool pages (Wave 3)

Wave 3 adds OCR, video trim/frame, text-to-speech and a diff viewer, built on the same stack — `assets/tool.css`
for chrome, one standalone core file per toolkit (`ocrtools.js`, `ttstools.js`, `difftools.js`, plus video helpers
exported from `konversi.js`). OCR assets are vendored under `assets/vendor/tesseract/`; the ffmpeg core still
comes hash-pinned from jsDelivr (fetched on first use). Still no uploads, no accounts, no server.

- **OCR** (`ocr.html`): PNG/JPG/WebP/BMP/GIF or PDF input. Tesseract.js 6.0.1 + WASM core 6.0.0 + English
  tessdata_fast 4.1.0 model, ~6 MB vendored and cached after the first run. PDFs are rendered page by page at
  2× (capped at 3000 px) and each page is OCR'd sequentially; the text box is editable and can be copied or
  downloaded as `.txt`. English only, no layout/tables/handwriting recovery; rotated or low-contrast scans may
  come out imperfect. PDFs are not previewed, only the first image file is.
- **Video trim & frame** (`videotool.html`): trim a clip with ffmpeg.wasm stream copy (`-c copy`) — no re-encode,
  so it is fast and lossless but cuts snap to the nearest keyframe; output keeps the input codec/container (MP4,
  M4V, MOV, WebM, MKV, OGV, AVI). Frame export grabs one frame at a chosen time as PNG or JPG (960×540 sample
  works fine). First use downloads the ~30 MB ffmpeg core from jsDelivr after SHA-256 verification; large or
  long videos are limited by browser/WASM memory.
- **Text to speech** (`tts.html`): Web Speech API only — no audio file is produced or downloaded. Text is split
  into ~180-character chunks queued as separate utterances; pick a browser/OS voice, adjust rate (0.5–2×),
  pitch (0–2) and volume (0–100%), with Speak/Pause/Resume/Stop. Voices and availability depend on the browser
  and OS (Chrome/Edge on Windows expose SAPI voices; headless Chromium refuses speech without a user gesture).
- **Diff viewer** (`diff.html`): paste text or load `.txt` files; line diff via Myers, CRLF normalised, one
  trailing newline ignored. Side-by-side view pairs deletions/additions with line numbers, unified view shows
  context hunks, word-level inline highlights mark changed words, and the unified patch can be copied or
  downloaded as `.diff`. Very large edit distances (>3000) are rejected with a "compare smaller sections"
  message instead of hanging the tab.

- **Remove background** (`bgremove.html`): load a PNG/JPG/WebP and either press **Remove background**
  (U2Net-p small ONNX model, 4.5 MB, on ONNX Runtime Web 1.20.1 WASM, both vendored under `assets/models/`
  and `assets/vendor/ort/`) or edit by hand: **Brush erase**, **Brush restore** (paints the original pixels
  back) and **Erase by color** (flood fill from the clicked pixel with a tolerance slider, 4-connected).
  Manual tools work with or without the AI pass and can be mixed; **Reset to original** restores all pixels.
  Output is a transparent PNG at the loaded image's size (longest side capped at 4096 px). First AI use
  downloads ~16 MB (engine 11.2 MB + model 4.5 MB); the browser caches both. Inference is single-threaded
  WASM (no COOP/COEP headers on GitHub Pages), so it blocks the tab while running: about 15 s for the
  first AI run on a 2-core laptop, 2–3 s on later runs once the compiled WASM is cached; faster CPUs do better. Mask quality is approximate on hair, glass, fur and busy
  backgrounds; edges stay soft/feathered. Model: U2Net (Xuebin Qin et al., Apache-2.0), runtime: ONNX Runtime
  (MIT). Nothing is uploaded and no remote AI API is called.

### Roadmap (locked waves)

Waves 1–3 are done (above). Deliberately out of scope for all waves: accounts/cloud, exchange rates, remote AI APIs,
any backend.

## Run locally

```bash
python -m http.server 8080     # http://localhost:8080
```

`selftest.html` runs 58 assertions for the converter core in the browser; open it and the tab title reports
`PASS n` / `FAIL n`. `editortest.html` runs 27 more for the PDF editor core (page ops, blanks, marks, forms,
numbers, watermark, text, replace, compress, split, merge). `toolstest.html` runs 37 assertions for the
Wave 1 core files (text toolkit, image toolkit incl. EXIF strip + palette + favicon pack, ZIP deflate
extract, QR encode → decode roundtrip). `w2test.html` runs 18 assertions for the Wave 2 cores (page-order
parsing, organize, split ZIP, merge, images → PDF, raster redaction, WAV/MP3 encode, trim, normalize,
resample, concat). `w3test.html` runs 14 assertions for the Wave 3 cores (diff ops/stats/side rows/inline/hunks,
TTS chunking/voices and a stubbed sequential-speak queue, OCR on canvas + PNG + two-page PDF, video trim/frame
argument validation); with `?video` it runs 15, adding real FFmpeg trim/frame checks on a synthetic WebM clip.
`bgremovetest.html` runs 9 assertions for the background-removal helpers (flood erase, tolerance, soft brush
erase/restore, edge clipping, alpha mask apply).
Video tests are opt-in because they download the ffmpeg core: `selftest.html?ffmpeg` (needs `_t/sample.mp4`) and
`w3test.html?video` (synthesises a WebM clip in a canvas and records it with MediaRecorder).
