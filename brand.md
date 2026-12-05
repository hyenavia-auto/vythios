# Brand Vythios

Nama: **Vythios** — dari "vy" (via/vein) + "-thios"; tidak punya arti kamus, jadi bebas diisi makna.
Selalu ditulis **Vythios** dengan titik emas sesudahnya saat tampil sebagai wordmark: `Vythios.`

Tagline utama: **Konversi file di browser.**
Tagline pendukung: *tanpa upload, tanpa server, tanpa akun.*

## Logo

`assets/logo.svg` — huruf V tunggal di dalam kotak rounded, gradien amber → merah → teal, satu garis
"urat" terang di kaki kiri V. Huruf V = konversi (dua jalur bertemu satu titik), urat = proses yang
terlihat. Vena juga merujuk ke "vein" pada nama.

- Versi kecil (16–48 px): pakai PNG hasil render, jangan SVG, karena stroke 70 menyempit jadi <2 px.
- Jangan tambah teks di dalam mark; wordmark selalu di luar, di sebelah kanan.
- Ruang aman di sekitar mark = 25% sisi mark.

## Warna

| Peran | Hex | Pakai |
|---|---|---|
| Latar | `#0b0d0e` | dasar halaman |
| Panel | `#14181a` / `#1a1f22` | kartu, baris |
| Garis | `#262d30` | border, pemisah |
| Teks | `#e9eef1` | judul, isi |
| Teks redup | `#8d979d` | metadata, hint |
| Aksen | `#f5c451` | CTA, chip aktif, wordmark titik |
| Sukses | `#6ee7a8` | status hemat/berhasil |
| Gagal | `#ff7b72` | status error |

Warna per jenis file hanya untuk badge/thumbnail: gambar `#f5c451`, audio `#6ee7a8`, video `#b388ff`,
pdf `#ff7b72`, docx `#7cb2ff`, xlsx `#4ecdc4`, json `#c792ea`, csv `#35c8b5`, xml `#ffb37a`,
md `#9fe870`, html `#ff9f6b`, subtitle `#ffd166`.

Aturan: **satu aksen** (`#f5c451`) untuk aksi; warna jenis tidak boleh dipakai di tombol.

## Tipografi

- UI: `system-ui, Segoe UI, sans-serif`
- Angka, ekstensi, chip, kode: `ui-monospace, Consolas, monospace`
- Judul `26px/700`, isi `14px/400`, metadata `12–12.5px`, chip `10px/600` huruf besar semua.

## Nada bicara

Jujur dan teknis, tanpa menjual berlebihan. Sebut batasan apa adanya ("PDF → Word hanya teks").
Hindari kata "gratis tanpa batas", "revolusioner", "AI-powered" — mesinnya deterministik, bukan AI.

## Aset

| File | Ukuran | Pakai |
|---|---|---|
| `assets/logo.svg` | — | header, sumber semua ikon |
| `assets/icon-512.png` | 512 | PWA, maskable |
| `assets/icon-192.png` | 192 | PWA |
| `assets/apple-touch-icon.png` | 180 | iOS home screen |
| `assets/icon-48.png`, `icon-32.png`, `icon-16.png` | — | favicon di dalam .ico |
| `assets/favicon.ico` | 16+32+48 | tab browser |
| `assets/og.png` | 1200×630 | pratinjau tautan (OG/Twitter) |

Semua PNG dirender dari `assets/logo.svg` lewat canvas, bukan digambar ulang manual — kalau logo
berubah, render ulang, jangan edit PNG.
