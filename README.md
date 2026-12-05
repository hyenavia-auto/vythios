# Konversi — konverter file di browser

Aplikasi web statis. Nol dependency, nol backend, nol upload: semua konversi jalan di browser
memakai API native (Canvas, WebAudio).

## Pakai

Buka `index.html` langsung, atau host folder ini di mana saja (GitHub Pages / Netlify / Cloudflare Pages).

```bash
# lokal
python -m http.server 8080     # lalu buka http://localhost:8080
```

## Format

| Jenis input | Bisa jadi |
|---|---|
| Gambar PNG/JPG/WebP/GIF/BMP/AVIF/SVG | WebP, PNG, JPG (kualitas bisa diatur) |
| Audio MP3/M4A/OGG/WAV/FLAC | WAV 16-bit PCM |
| JSON | CSV, minify, pretty |
| CSV | JSON |
| file apa pun | base64 (.txt) |

Catatan:
- Audio keluar di sample rate AudioContext (biasanya 48 kHz) — file 8 kHz jadi lebih besar.
- Video, PDF, DOCX, arsip ZIP belum didukung. Butuh engine tambahan (ffmpeg.wasm ~30 MB, pdf-lib, dsb).
  Kalau perlu, itu tahap berikutnya.
- Konversi gambar mempertahankan ukuran asli; resize/kompresi batch belum ada.

## Test

`selftest.html` — 19 assert, berjalan di browser (butuh HTTP atau file://, keduanya jalan).
Buka file itu, judul tab jadi `PASS 19` atau `FAIL n`.

## Isi

```
index.html     UI + drag&drop + unduh
konversi.js    core konversi (dipakai UI dan selftest)
selftest.html  assert test
```
