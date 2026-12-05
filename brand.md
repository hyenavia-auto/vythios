# Vythios brand

Name: **Vythios** — "vy" (via/vein) + "-thios"; no dictionary meaning, so it can carry whatever we give it.
Always written **Vythios**, with a gold dot after it when used as a wordmark: `Vythios.`

Main tagline: **File conversion in the browser.**
Supporting line: *no upload, no server, no account.*

## Logo

The mark is a **3D glossy V** on a rounded-square navy → violet gradient, wrapped by a thin glowing
ribbon that runs gold at the lower-left and magenta at the upper-right, with a four-point gold sparkle.
The ribbon reads as an orbit: files going in and coming back out converted.

- Raster art: `assets/logo.png` (1024×1024, transparent outside the squircle). There is no SVG version —
  do not try to trace it, the shading and glow will not survive.
- Small sizes (16–48 px) use the pre-rendered PNGs; the 1024 master is never shipped into the header
  slot directly at small sizes.
- In any composite (OG card, docs), clip the mark to a rounded rectangle before drawing it, otherwise
  the rim glow shows as a faint square halo on dark backgrounds.
- Clear space around the mark = 20% of the mark's side.

## Colour

| Role | Hex | Use |
|---|---|---|
| Background | `#0b0d0e` | page base |
| Panel | `#14181a` / `#1a1f22` | cards, rows |
| Line | `#262d30` | borders, dividers |
| Ink | `#e9eef1` | headings, body |
| Dim ink | `#8d979d` | metadata, hints |
| Accent | `#f5c451` | CTAs, active chip, wordmark dot |
| Brand violet | `#b388ff` | video badge, mark glow |
| Brand magenta | `#ff6eb4` | OG ambience only, never on controls |
| Success | `#6ee7a8` | smaller-output state |
| Failure | `#ff7b72` | error state |

Per-type colours are for badges/thumbnails only: image `#f5c451`, audio `#6ee7a8`, video `#b388ff`,
pdf `#ff7b72`, docx `#7cb2ff`, xlsx `#4ecdc4`, json `#c792ea`, csv `#35c8b5`, xml `#ffb37a`,
md `#9fe870`, html `#ff9f6b`, subtitle `#ffd166`.

Rule: **one accent** (`#f5c451`) for actions. The logo's violet/magenta stay in the mark and in ambient
light; they never become button colours.

## Typography

- UI: `system-ui, Segoe UI, sans-serif`
- Numbers, extensions, chips, code: `ui-monospace, Consolas, monospace`
- Heading `26px/700`, body `14px/400`, metadata `12–12.5px`, chips `10px/600` uppercase.

## Voice

Honest and technical, no overselling. State limits plainly ("PDF → Word extracts text only").
Avoid "unlimited free", "revolutionary", "AI-powered" — the engine is deterministic, not AI.

## Assets

| File | Size | Use |
|---|---|---|
| `assets/logo.png` | 1024 | master mark, source for every icon |
| `assets/icon-512.png` | 512 | PWA, maskable |
| `assets/icon-192.png` | 192 | PWA |
| `assets/apple-touch-icon.png` | 180 | iOS home screen |
| `assets/icon-48.png`, `icon-32.png`, `icon-16.png` | — | favicon entries inside the .ico |
| `assets/favicon.ico` | 16+32+48 | browser tab |
| `assets/og.png` | 1200×630 | link preview (OG/Twitter) |

All icons are downscales of `assets/logo.png` (LANCZOS). When the mark changes, regenerate them —
never edit the small PNGs by hand.

## Theme

Glass only. There is no light or flat mode: translucent panels sit on five drifting colour blobs, so the
blur has something to work with. A flat dark background would turn every panel into a grey box.
