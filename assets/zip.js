/* ZIP "store" (tanpa kompresi): cukup untuk membungkus beberapa hasil jadi satu unduhan.
   Dipakai konversi.js (docx/xlsx) dan editor.js (split multi-range). */
window.zipStore = (() => {
  const enc = new TextEncoder();
  const u16 = v => [v & 255, (v >> 8) & 255];
  const u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  const crc = bytes => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };

  const concat = parts => {
    const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };

  return function zipStore(entries) {
    const locals = [], central = [];
    let off = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), data = e.data, sum = crc(data);
      const lh = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(sum), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
      locals.push(lh, name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(sum), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0),
        ...u16(0), ...u32(0), ...u32(off)]), name);
      off += lh.length + name.length + data.length;
    }
    const cd = concat(central);
    return concat([...locals, cd, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0),
      ...u16(entries.length), ...u16(entries.length), ...u32(cd.length), ...u32(off), ...u16(0)])]);
  };
})();
