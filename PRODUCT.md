# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People with a one-off or private file task who do not want to install software or hand documents to a server: convert or compress a file, edit or redact a PDF, trim an image or audio clip, pull text out of a scan, compare two texts, make a QR code, or pack a ZIP. Working from the product copy in the repo; no further audience segmentation has been confirmed.

## Product Purpose

Vythios is a browser toolbox that does the whole job in the current tab. Success is a visitor picking a real tool, finishing the task, and downloading the result without an upload, server, or account.

## Positioning

Every byte of input is processed on the device by client-side code (with one explicit exception: the C++ to EXE tool uses the visitor's own GitHub token and Actions runner). The product is deterministic tooling, not an AI service, and it states its limits plainly.

## Operating Context

Static site served from GitHub Pages at `https://hyenavia-auto.github.io/vythios/`, installable as a PWA with a service worker. Zero npm dependencies; libraries are vendored same-origin under `assets/vendor/`, except the hash-pinned ffmpeg.wasm core from jsDelivr. The hub is `index.html`; the 15 tool pages are `convert.html`, `editor.html`, `pdftool.html`, `redact.html`, `ziptool.html`, `imagetools.html`, `texttools.html`, `qr.html`, `audiotools.html`, `recorder.html`, `ocr.html`, `videotool.html`, `tts.html`, `diff.html`, `cpp.html`.

## Capabilities and Constraints

- 15 working tools across Files, Image, Audio, Text, QR and Code; search and category filters on the hub.
- No uploads, no server, no accounts. Files never leave the tab except C++ source explicitly sent to the visitor's own GitHub Actions run.
- All existing tool behaviour, element IDs, scripts, and self-tests must keep working: `selftest.html` (58), `toolstest.html` (37), `w2test.html` (18), `w3test.html` (14, 15 with `?video`), `editortest.html` (27).
- Must work at 390px mobile width with no horizontal overflow, and remain keyboard operable.
- Service worker shell version must be bumped for the redesign so cached assets refresh.
- New visual assets must stay local and lightweight; the interface copy is English, conversation with the owner is Indonesian.

## Brand Commitments

- Name and wordmark: **Vythios.** with the gold/amber dot.
- The owner chose a typographic wordmark plus original hand-drawn SVG illustrations for this redesign, replacing the glossy PNG mark in the site chrome.
- The owner supplied and made binding `DESIGN.md` (stored at `.impeccable/briefs/retro-desktop-DESIGN.md`): a PostHog-inspired retro desktop workspace, warm beige paper ground, soft white application window, charcoal type, brand yellow-orange tactile actions, hand-drawn illustrations. Old `brand.md` dark-glass rules are anti-reference for this redesign.
- Voice: honest, technical, no overselling; state limits plainly.
- Hub content uses real Vythios tools, categories (Files / Image / Audio / Text / QR / Code) and search. No invented pricing, docs, company links, customer counts, or testimonials.

## Evidence on Hand

- Real product: 15 working tools and test pages in this repo; README, `brand.md`, existing HTML/JS/CSS.
- Source: `https://github.com/hyenavia-auto/vythios`; live site `https://hyenavia-auto.github.io/vythios/`.
- Brand raster assets remain under `assets/` (`logo.png`, icons, `og.png`) but are not used as the primary site chrome after this redesign.
- Absent and not to be fabricated: customer logos, testimonials, metrics, pricing tiers, press mentions.

## Product Principles

1. Local first: the default processing path never sends input anywhere.
2. Show the real tool: every card, shortcut and preview opens a working page.
3. State the limit next to the promise.
4. One desktop, many tools: the hub makes the catalogue explorable without hiding the working controls.
5. Offline-capable and dependency-light: static files, vendored engines, no build step.

## Accessibility & Inclusion

Working build standard: WCAG AA text contrast, visible keyboard focus, semantic controls, keyboard-operable shortcuts, reduced-motion respect, touch targets large enough on mobile, and a 390px layout with zero horizontal overflow.
