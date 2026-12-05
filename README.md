# Vythios — konverter file di browser

Web app statis. Nol dependency npm, nol backend, nol upload: semua konversi jalan di browser.
https://hyenavia-auto.github.io/vythios/

## Pakai

Buka `index.html` langsung, atau host folder ini di mana saja (GitHub Pages / Netlify / Cloudflare Pages).

```bash
python -m http.server 8080     # http://localhost:8080
```

## Format

| Input | Bisa jadi |
|---|---|
| Gambar PNG/JPG/WebP/GIF/BMP/AVIF/SVG | WebP, PNG, JPG (kualitas diatur), PDF |
| PDF | Word (.docx), TXT, PNG (halaman 1) |
| Word .docx | TXT, HTML |
| Audio MP3/M4A/OGG/WAV/FLAC | WAV 16-bit PCM |
| JSON | CSV, minify, pretty |
| CSV | JSON |
| file apa pun | base64 (.txt) |

Catatan penting:
- **PDF -> Word hanya mengambil teks.** Gambar, tabel, kolom, dan tata letak asli tidak ikut.
  PDF hasil scan (isinya gambar) menghasilkan Word kosong. Konversi yang mempertahankan layout butuh engine lain.
- PDF dibaca via pdf.js dari CDN jsDelivr — butuh internet pada konversi PDF pertama.
- DOCX dan PDF ditulis sendiri (zip store + XML/PDF minimal), tanpa library.
- Audio keluar di sample rate AudioContext (biasanya 48 kHz).
- Belum didukung: video, XLSX, PPTX, ZIP, OCR. Video butuh ffmpeg.wasm (~30 MB).

## Test

`selftest.html` — 32 assert di browser: gambar, audio, JSON/CSV, zip, docx tulis-baca, PDF tulis-render-baca.
Judul tab jadi `PASS 32` atau `FAIL n`.

## Isi

```
index.html     UI + drag&drop + unduh
konversi.js    core konversi (dipakai UI dan selftest)
selftest.html  assert test
```
