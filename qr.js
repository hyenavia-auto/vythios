/* QR core: generate (qrcode-generator, MIT, assets/vendor/qrcode.js) + decode
   (BarcodeDetector native bila ada, fallback jsQR, Apache-2.0, assets/vendor/jsQR.js).
   Dipakai qr.html dan toolstest.html. */
window.QRTools = (() => {
  function matrix(text, ecc = 'M') {
    if (typeof window.qrcode !== 'function') throw new Error('QR encoder library not loaded');
    text = String(text ?? '');
    if (!text) throw new Error('text is empty');
    const qr = window.qrcode(0, ecc);          // 0 = auto version
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount(), grid = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
      grid.push(row);
    }
    return grid;
  }

  function svg(text, opts = {}) {
    const cell = opts.cell || 8, margin = opts.margin ?? 4, grid = matrix(text, opts.ecc || 'M');
    const dark = opts.dark || '#000', light = opts.light || '#fff';
    const n = grid.length, size = (n + margin * 2) * cell;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
      if (grid[r][c]) d += `M${(c + margin) * cell} ${(r + margin) * cell}h${cell}v${cell}h-${cell}z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges">` +
      `<rect width="100%" height="100%" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }

  async function png(text, opts = {}) {
    const cell = opts.cell || 8, margin = opts.margin ?? 4, grid = matrix(text, opts.ecc || 'M');
    const dark = opts.dark || '#000000', light = opts.light || '#ffffff';
    const n = grid.length, c = document.createElement('canvas');
    c.width = c.height = (n + margin * 2) * cell;
    const x = c.getContext('2d');
    x.fillStyle = light; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = dark;
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++)
      if (grid[r][col]) x.fillRect((col + margin) * cell, (r + margin) * cell, cell, cell);
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('PNG encoding failed')), 'image/png'));
  }

  // input: File/Blob, canvas, ImageBitmap, atau HTMLImageElement
  async function decode(input) {
    let src = input, close = null;
    if (input instanceof Blob) {
      try {
        src = await createImageBitmap(input); close = () => src.close && src.close();
      } catch {
        const url = URL.createObjectURL(input), img = new Image();
        try {
          await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('the browser cannot read this image')); img.src = url; });
        } catch (e) { URL.revokeObjectURL(url); throw e; }
        src = img; close = () => URL.revokeObjectURL(url);
      }
    }
    try {
      const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
      if (!w || !h) throw new Error('image has no dimensions');
      const k = Math.min(1, 1600 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, 0, 0, c.width, c.height);
      if (window.BarcodeDetector) {
        try {
          const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c);
          if (codes && codes.length) return { text: codes[0].rawValue, via: 'BarcodeDetector' };
        } catch { /* native tidak tersedia untuk format ini -> fallback */ }
      }
      if (typeof window.jsQR !== 'function') throw new Error('QR decoder library not loaded');
      const img = x.getImageData(0, 0, c.width, c.height);
      const hit = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      if (!hit) throw new Error('no QR code found in image');
      return { text: hit.data, via: 'jsQR' };
    } finally { if (close) close(); }
  }

  function wifi({ ssid, pass = '', type = 'WPA', hidden = false }) {
    if (!ssid) throw new Error('Wi-Fi name (SSID) is required');
    if (!pass) type = 'nopass';
    const esc = s => String(s).replace(/([\\;,":])/g, '\\$1');
    return `WIFI:T:${esc(type)};S:${esc(ssid)};${pass ? 'P:' + esc(pass) + ';' : ''}${hidden ? 'H:true;' : ''};`;
  }

  function vcard({ name, org = '', title = '', phone = '', email = '', url = '', note = '' }) {
    if (!name) throw new Error('name is required');
    const esc = s => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + esc(name) + ';;;;', 'FN:' + esc(name)];
    if (org) lines.push('ORG:' + esc(org));
    if (title) lines.push('TITLE:' + esc(title));
    if (phone) lines.push('TEL;TYPE=CELL:' + esc(phone));
    if (email) lines.push('EMAIL:' + esc(email));
    if (url) lines.push('URL:' + esc(url));
    if (note) lines.push('NOTE:' + esc(note));
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  return { matrix, svg, png, decode, wifi, vcard };
})();
