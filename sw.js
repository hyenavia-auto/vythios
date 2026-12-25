/* Service worker: shell cache-first, halaman network-first (biar update tidak tertahan).
   Yang sengaja TIDAK di-cache: core ffmpeg.wasm (~30 MB) dari CDN — byte-nya diverifikasi
   hash di konversi.js, jadi tidak perlu salinan lokal. */
const V='vy13';
const SHELL = ['./', 'index.html', 'convert.html', 'editor.html', 'texttools.html', 'imagetools.html',
  'qr.html', 'ziptool.html', 'pdftool.html', 'redact.html', 'audiotools.html', 'recorder.html',
  'diff.html', 'tts.html', 'videotool.html', 'ocr.html', 'bgremove.html',
  'konversi.js', 'editor.js', 'texttools.js', 'imagetools.js', 'qr.js', 'pdftools.js', 'audiotools.js',
  'difftools.js', 'ttstools.js', 'ocrtools.js', 'bgremove.js',
  'assets/base.css', 'assets/tool.css', 'assets/hub.css', 'assets/icons.svg', 'assets/theme.js', 'assets/wallpaper-light.svg', 'assets/wallpaper-dark.svg',
  'assets/fonts/archivo-latin-var.woff2', 'assets/cdn.js', 'assets/zip.js', 'assets/vendor/qrcode.js',
  'assets/vendor/jsQR.js', 'assets/logo-80.png', 'assets/icon-32.png', 'manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});

const skip = url => url.includes('/@ffmpeg/core') || url.includes('/@ffmpeg/core-mt');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range') || skip(req.url)) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (!req.url.includes('?')) (await caches.open(V)).put(req, res.clone());
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match('index.html'));
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') (await caches.open(V)).put(req, res.clone());
    return res;
  })());
});
