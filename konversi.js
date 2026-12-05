/* Core konversi file. 100% client-side, nol dependency. */
const Konversi = (() => {
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

  const loadImg = (url) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('gambar tidak bisa dibaca browser'));
    img.src = url;
  });

  async function image(file, target = 'png', quality = 0.92) {
    const mime = IMG[target.toLowerCase()] || IMG.png;
    let src, url;
    try { src = await createImageBitmap(file); }
    catch { url = URL.createObjectURL(file); src = await loadImg(url); }
    const c = document.createElement('canvas');
    c.width = src.width || src.naturalWidth;
    c.height = src.height || src.naturalHeight;
    const x = c.getContext('2d');
    if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(src, 0, 0);
    if (url) URL.revokeObjectURL(url);
    if (src.close) src.close();
    return await new Promise((res, rej) =>
      c.toBlob(b => b ? res(b) : rej(new Error('encode gambar gagal')), mime, quality));
  }

  // Audio apa pun yang bisa didekode browser -> WAV 16-bit PCM.
  // ponytail: output ikut sample rate AudioContext (biasanya 48k), file rate rendah jadi lebih besar.
  async function audioToWav(file) {
    const buf = await file.arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let ab;
    try { ab = await ctx.decodeAudioData(buf); }
    catch { throw new Error('audio tidak bisa didekode browser'); }
    finally { ctx.close && ctx.close(); }
    return wav(ab);
  }

  function wav(ab) {
    const ch = ab.numberOfChannels, n = ab.length, sr = ab.sampleRate;
    const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true);
    dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, n * ch * 2, true);
    const chans = Array.from({ length: ch }, (_, i) => ab.getChannelData(i));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
    return new Blob([dv.buffer], { type: 'audio/wav' });
  }

  // CSV datar saja (koma, kutip ganda). ponytail: pakai parser library kalau butuh newline dalam sel / delimiter lain.
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length && !(r.length === 1 && r[0] === ''));
  }

  const cellOut = v => {
    const s = v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  function jsonToCsv(text) {
    let data = JSON.parse(text);
    if (!Array.isArray(data)) data = [data];
    if (!data.length) return '';
    const keys = [...new Set(data.flatMap(o => Object.keys(o || {})))];
    const lines = [keys.map(cellOut).join(',')];
    for (const o of data) lines.push(keys.map(k => cellOut(o ? o[k] : '')).join(','));
    return lines.join('\n');
  }

  function csvToJson(text) {
    const rows = parseCsv(text);
    if (!rows.length) return '[]';
    const head = rows[0];
    const out = rows.slice(1).map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
    return JSON.stringify(out, null, 2);
  }

  const prettyJson = text => JSON.stringify(JSON.parse(text), null, 2);
  const minJson = text => JSON.stringify(JSON.parse(text));

  const fileToBase64 = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  const base64ToBlob = (text, mime = 'application/octet-stream') => {
    const bin = atob(text.trim().replace(/^data:[^,]*,/, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  };

  // Tujuan yang tersedia per jenis file.
  const KINDS = {
    image: { label: 'gambar', targets: ['webp', 'png', 'jpg'] },
    audio: { label: 'audio', targets: ['wav'] },
    json: { label: 'json', targets: ['csv', 'min', 'pretty'] },
    csv: { label: 'csv', targets: ['json'] },
    text: { label: 'lain', targets: ['base64', 'txt'] },
  };

  function kindOf(file) {
    const t = (file.type || '').toLowerCase(), n = (file.name || '').toLowerCase();
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('audio/') || (t.startsWith('video/') && !n.endsWith('.gif'))) return 'audio';
    if (n.endsWith('.json') || t.includes('json')) return 'json';
    if (n.endsWith('.csv')) return 'csv';
    return 'text';
  }

  // Dispatcher tunggal: dipakai UI dan selftest.
  async function convert(file, target, quality) {
    const k = kindOf(file), t = (target || KINDS[k].targets[0]).toLowerCase();
    const name = file.name.replace(/\.[^.]+$/, '');
    if (k === 'image') {
      const ext = t === 'jpeg' ? 'jpg' : t;
      return { name: `${name}.${ext}`, blob: await image(file, t, quality) };
    }
    if (k === 'audio') return { name: `${name}.wav`, blob: await audioToWav(file) };
    const text = await file.text();
    if (k === 'csv') {                                   // csv -> json (min/pretty opsional)
      const out = csvToJson(text);
      return { name: `${name}.json`, blob: new Blob([t === 'min' ? minJson(out) : out], { type: 'application/json' }) };
    }
    if (t === 'csv') return { name: `${name}.csv`, blob: new Blob([jsonToCsv(text)], { type: 'text/csv' }) };
    if (t === 'json' || t === 'min') return { name: `${name}.json`, blob: new Blob([minJson(text)], { type: 'application/json' }) };
    if (t === 'pretty') return { name: `${name}.json`, blob: new Blob([prettyJson(text)], { type: 'application/json' }) };
    if (t === 'base64') return { name: `${name}.txt`, blob: new Blob([await fileToBase64(file)], { type: 'text/plain' }) };
    return { name: `${name}.txt`, blob: file };
  }

  return { convert, image, audioToWav, wav, jsonToCsv, csvToJson, parseCsv, fileToBase64, base64ToBlob, kindOf, KINDS };
})();
