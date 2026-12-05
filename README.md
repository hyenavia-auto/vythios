# Vythios — konverter file di browser

Web app statis. Nol dependency npm, nol backend, nol upload: semua konversi jalan di browser.
https://hyenavia-auto.github.io/vythios/

## Format

| Input | Bisa jadi |
|---|---|
| Gambar PNG/JPG/WebP/GIF/BMP/AVIF/SVG | WebP, PNG, JPG (kualitas diatur), PDF, ICO |
| Audio MP3/M4A/OGG/WAV/FLAC/Opus | WAV 16-bit PCM, MP3 128 kbps |
| PDF | Word (.docx), TXT, PNG (halaman 1) |
| Word .docx | TXT, HTML |
| Excel .xlsx | CSV, JSON |
| CSV / TSV | JSON, XLSX, CSV ⇄ TSV |
| JSON | CSV, TSV, XML, XLSX, minify, pretty |
| XML | JSON |
| Markdown .md | HTML, TXT |
| HTML | TXT |
| Subtitle .srt / .vtt | SRT ⇄ VTT |
| file apa pun | base64 (.txt) |

## Batasan jujur

- **PDF → Word hanya teks.** Gambar, tabel, kolom, tata letak hilang. PDF hasil scan → Word kosong
  (tidak ada lapisan teks). Konversi yang mempertahankan layout butuh engine lain.
- **XLSX**: hanya sheet pertama, tanpa formula/gaya/merged cell. Angka dan teks ikut, tanggal jadi
  nomor seri Excel.
- **DOCX → HTML/TXT**: paragraf dan teks saja, tanpa gambar/tabel/gaya.
- **Markdown → HTML**: subset (heading, bold/italic, inline code, code block, list, quote, link, hr).
- **MP3**: CBR 128 kbps tanpa tag ID3; audio keluar mengikuti sample rate AudioContext (biasanya 48 kHz).
- CDN dipakai 2x dan hanya saat perlu: pdf.js (baca PDF), lamejs (tulis MP3). Format lain 100% offline.
- Belum didukung: video, PPTX, ZIP, OCR, HEIC, AVIF encode, PDF merge/split.

## Pakai lokal

```bash
python -m http.server 8080     # http://localhost:8080
```

## Test

`selftest.html` — 48 assert di browser: gambar, audio (WAV+MP3), JSON/CSV/TSV/XML, Markdown/HTML,
subtitle, zip, docx, xlsx, PDF tulis-render-baca. Judul tab jadi `PASS n` atau `FAIL n`.

## Isi

```
index.html     UI + drag&drop + unduh
konversi.js    core konversi (dipakai UI dan selftest)
selftest.html  assert test
```
