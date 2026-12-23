/* Image toolkit core: transform (crop/rotate/flip/resize), strip metadata, EXIF baca,
   palette, image -> base64 data URL, favicon pack (ICO multi-size + PNG + webmanifest).
   Canvas + zipStore; tanpa dependency. Dipakai imagetools.html dan toolstest.html. */
window.ImageTools = (() => {
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

  async function decode(file) {
    try {
      const src = await createImageBitmap(file);
      return { src, done: () => src.close && src.close() };
    } catch {
      const url = URL.createObjectURL(file), img = new Image();
      try {
        await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('the browser cannot read this image')); img.src = url; });
      } catch (e) { URL.revokeObjectURL(url); throw e; }
      return { src: img, done: () => URL.revokeObjectURL(url) };
    }
  }

  const toBlob = (c, mime, quality) => new Promise((res, rej) =>
    c.toBlob(b => b ? res(b) : rej(new Error('image encoding failed')), mime, quality));

  const mimeFor = (file, format) => {
    if (format && format !== 'same') {
      const m = MIME[format];
      if (!m) throw new Error('unsupported output format');
      return m;
    }
    const ext = (file.name?.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
    if (MIME[ext]) return MIME[ext];
    if (file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp') return file.type;
    return 'image/png';
  };

  async function info(file) {
    const { src, done } = await decode(file);
    try {
      const width = src.width || src.naturalWidth, height = src.height || src.naturalHeight;
      return { width, height, type: mimeFor(file, 'same') };
    } finally { done(); }
  }

  // opts: { rotate:0|90|180|270, flipH, flipV, crop:{x,y,w,h}|null, width, height, format:'same'|'png'|'jpg'|'webp', quality }
  // width/height = ukuran FINAL setelah rotasi; salah satu 0 -> ikut rasio.
  async function transform(file, opts = {}) {
    const { src, done } = await decode(file);
    try {
      const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
      if (!w0 || !h0) throw new Error('image has no dimensions');
      let cx = 0, cy = 0, cw = w0, ch = h0;
      if (opts.crop) {
        const c = opts.crop;
        cx = Math.min(w0 - 1, Math.max(0, Math.round(+c.x || 0)));
        cy = Math.min(h0 - 1, Math.max(0, Math.round(+c.y || 0)));
        cw = Math.min(w0 - cx, Math.max(1, Math.round(+c.w || (w0 - cx))));
        ch = Math.min(h0 - cy, Math.max(1, Math.round(+c.h || (h0 - cy))));
      }
      const rotate = ((Math.round(+opts.rotate || 0) % 360) + 360) % 360;
      if (![0, 90, 180, 270].includes(rotate)) throw new Error('rotate must be 0, 90, 180 or 270');
      const baseW = rotate % 180 ? ch : cw, baseH = rotate % 180 ? cw : ch;
      let W = Math.round(+opts.width || 0), H = Math.round(+opts.height || 0);
      if (!W && !H) { W = baseW; H = baseH; }
      else if (W && !H) H = Math.max(1, Math.round(W * baseH / baseW));
      else if (!W && H) W = Math.max(1, Math.round(H * baseW / baseH));
      W = Math.max(1, Math.min(16384, W)); H = Math.max(1, Math.min(16384, H));
      const mime = mimeFor(file, opts.format);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
      x.translate(W / 2, H / 2);
      x.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
      x.rotate(rotate * Math.PI / 180);
      const dw = rotate % 180 ? H : W, dh = rotate % 180 ? W : H;
      x.drawImage(src, cx, cy, cw, ch, -dw / 2, -dh / 2, dw, dh);
      const blob = await toBlob(c, mime, opts.quality ?? 0.92);
      return { blob, width: W, height: H, type: mime };
    } finally { done(); }
  }

  const strip = (file, quality = 0.92) => transform(file, { format: 'same', quality });

  // ---------- EXIF (JPEG APP1 / TIFF) ----------
  function parseExif(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
    let o = 2, tiff = -1;
    while (o + 4 <= bytes.length) {
      if (bytes[o] !== 0xFF) break;
      const m = bytes[o + 1];
      if (m === 0xFF) { o++; continue; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { o += 2; continue; }
      if (m === 0xDA || m === 0xD9) break;
      const len = (bytes[o + 2] << 8) | bytes[o + 3];
      if (len < 2) break;
      if (m === 0xE1 && len >= 8 && bytes[o + 4] === 0x45 && bytes[o + 5] === 0x78 && bytes[o + 6] === 0x69 && bytes[o + 7] === 0x66) { tiff = o + 10; break; }
      o += 2 + len;
    }
    if (tiff < 0 || tiff + 8 > bytes.length) return null;
    const le = bytes[tiff] === 0x49;
    if (!le && bytes[tiff] !== 0x4D) return null;
    const u16 = p => le ? bytes[p] | (bytes[p + 1] << 8) : (bytes[p] << 8) | bytes[p + 1];
    const u32 = p => le
      ? (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0
      : ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    const i32 = p => le
      ? (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24))
      : ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]);
    if (u16(tiff + 2) !== 42) return null;
    const TS = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const read = (e, count, type) => {
      const size = (TS[type] || 1) * count;
      if (size > bytes.length) return undefined;
      const p = size <= 4 ? e : tiff + u32(e);
      if (p < 0 || p + size > bytes.length) return undefined;
      if (type === 2) {
        let s = '';
        for (let i = 0; i < count && bytes[p + i]; i++) s += String.fromCharCode(bytes[p + i]);
        return s.trim();
      }
      const vals = [];
      for (let i = 0; i < count; i++) {
        const q = p + i * (TS[type] || 1);
        if (type === 1 || type === 7) vals.push(bytes[q]);
        else if (type === 3) vals.push(u16(q));
        else if (type === 4) vals.push(u32(q));
        else if (type === 9) vals.push(i32(q));
        else if (type === 5) vals.push(u32(q) / (u32(q + 4) || 1));
        else if (type === 10) vals.push(i32(q) / (i32(q + 4) || 1));
        else return undefined;
      }
      return count === 1 && type !== 2 ? vals[0] : vals;
    };
    const ifd = off => {
      const map = new Map(), n = u16(tiff + off);
      for (let i = 0; i < n; i++) {
        const e = tiff + off + 2 + i * 12;
        if (e + 12 > bytes.length) break;
        map.set(u16(e), { type: u16(e + 2), count: u32(e + 4), e: e + 8 });
      }
      return map;
    };
    const val = (map, tag) => { const it = map.get(tag); return it ? read(it.e, it.count, it.type) : undefined; };
    const out = {};
    const set = (k, v) => {
      if (v === undefined || v === null || v === '') return;
      if (Array.isArray(v) && !v.length) return;
      out[k] = v;
    };
    const ifd0 = ifd(u32(tiff + 4));
    set('make', val(ifd0, 0x010F)); set('model', val(ifd0, 0x0110));
    set('software', val(ifd0, 0x0131)); set('dateTime', val(ifd0, 0x0132));
    set('orientation', val(ifd0, 0x0112));
    const eo = val(ifd0, 0x8769);
    if (typeof eo === 'number' && eo > 0) {
      const ex = ifd(eo);
      set('dateOriginal', val(ex, 0x9003)); set('exposure', val(ex, 0x829A));
      set('fNumber', val(ex, 0x829D)); set('iso', val(ex, 0x8827));
      set('focalLength', val(ex, 0x920A)); set('lens', val(ex, 0xA434));
    }
    const go = val(ifd0, 0x8825);
    if (typeof go === 'number' && go > 0) {
      const g = ifd(go), lat = val(g, 2), latRef = val(g, 1), lon = val(g, 4), lonRef = val(g, 3);
      if (Array.isArray(lat) && lat.length === 3 && Array.isArray(lon) && lon.length === 3) {
        const d3 = (a, ref) => { let d = a[0] + a[1] / 60 + a[2] / 3600; if (ref === 'S' || ref === 'W') d = -d; return Math.round(d * 1e6) / 1e6; };
        out.gps = { lat: d3(lat, latRef), lon: d3(lon, lonRef) };
      }
    }
    return Object.keys(out).length ? out : null;
  }

  async function exif(input) {
    let b;
    if (input instanceof Uint8Array) b = input;
    else if (input instanceof ArrayBuffer) b = new Uint8Array(input);
    else b = new Uint8Array(await input.arrayBuffer());
    try { return parseExif(b); } catch { return null; }
  }

  // ---------- palette ----------
  async function palette(file, n = 6) {
    const { src, done } = await decode(file);
    try {
      const c = document.createElement('canvas'); c.width = 96; c.height = 96;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(src, 0, 0, 96, 96);
      const d = x.getImageData(0, 0, 96, 96).data, buckets = new Map();
      let total = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += r; e.g += g; e.b += b; buckets.set(key, e); total++;
      }
      if (!total) throw new Error('image has no visible pixels');
      return [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, n).map(e => {
        const r = Math.round(e.r / e.n), g = Math.round(e.g / e.n), b = Math.round(e.b / e.n);
        return { hex: '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''), rgb: [r, g, b], share: Math.round(e.n / total * 1000) / 10 };
      });
    } finally { done(); }
  }

  async function toDataUrl(file) {
    const b = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    const ext = (file.name?.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
    const mime = file.type || MIME[ext] || ({ gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon' }[ext]) || 'application/octet-stream';
    return `data:${mime};base64,${btoa(bin)}`;
  }

  // ---------- favicon pack ----------
  function makeIco(pngs) {                    // pngs: [{size, bytes}] PNG-encoded (ICO modern)
    const parts = [];
    const head = new DataView(new ArrayBuffer(6));
    head.setUint16(2, 1, true); head.setUint16(4, pngs.length, true);
    parts.push(new Uint8Array(head.buffer));
    let off = 6 + 16 * pngs.length;
    const dir = new DataView(new ArrayBuffer(16 * pngs.length));
    pngs.forEach((p, i) => {
      const o = i * 16, dim = p.size >= 256 ? 0 : p.size;
      dir.setUint8(o, dim); dir.setUint8(o + 1, dim);
      dir.setUint8(o + 2, 0); dir.setUint8(o + 3, 0);
      dir.setUint16(o + 4, 1, true); dir.setUint16(o + 6, 32, true);
      dir.setUint32(o + 8, p.bytes.length, true); dir.setUint32(o + 12, off, true);
      off += p.bytes.length;
    });
    parts.push(new Uint8Array(dir.buffer), ...pngs.map(p => p.bytes));
    const total = parts.reduce((a, b) => a + b.length, 0), out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  async function faviconPack(file) {
    if (!window.zipStore) throw new Error('zipStore not loaded');
    const { src, done } = await decode(file);
    try {
      const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
      if (!w0 || !h0) throw new Error('image has no dimensions');
      const render = async size => {
        const c = document.createElement('canvas'); c.width = c.height = size;
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
        const k = Math.min(size / w0, size / h0);
        const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
        x.drawImage(src, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
        return new Uint8Array(await (await toBlob(c, 'image/png')).arrayBuffer());
      };
      const icoSizes = [16, 32, 48, 64];
      const icoPng = [];
      for (const s of icoSizes) icoPng.push({ size: s, bytes: await render(s) });
      const pngs = {};
      for (const s of [16, 32, 180, 192, 512]) pngs[s] = await render(s);
      const manifest = JSON.stringify({
        name: 'Site', short_name: 'Site',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      }, null, 2);
      const enc = new TextEncoder();
      const entries = [
        { name: 'favicon.ico', data: makeIco(icoPng) },
        { name: 'favicon-16.png', data: pngs[16] }, { name: 'favicon-32.png', data: pngs[32] },
        { name: 'apple-touch-icon.png', data: pngs[180] },
        { name: 'icon-192.png', data: pngs[192] }, { name: 'icon-512.png', data: pngs[512] },
        { name: 'site.webmanifest', data: enc.encode(manifest) },
      ];
      return new Blob([window.zipStore(entries)], { type: 'application/zip' });
    } finally { done(); }
  }

  return { info, transform, strip, exif, parseExif, palette, toDataUrl, faviconPack, makeIco };
})();
