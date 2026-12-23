/* Text toolkit core: murni string -> string (plus generate uuid/password).
   Tanpa dependency. Dipakai texttools.html dan toolstest.html. */
window.TextTools = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();

  const prettyJson = (t, indent = 2) => JSON.stringify(JSON.parse(t), null, indent);
  const minifyJson = t => JSON.stringify(JSON.parse(t));

  function parseCsv(text) {
    const rows = []; let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function csvToJson(text) {
    const rows = parseCsv(text.replace(/^\uFEFF/, ''));
    if (!rows.length) throw new Error('empty CSV');
    const [head, ...rest] = rows;
    const out = rest.filter(r => r.some(v => v !== ''))
      .map(r => Object.fromEntries(head.map((h, i) => [h || `col${i + 1}`, r[i] ?? ''])));
    return JSON.stringify(out, null, 2);
  }

  function jsonToCsv(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data) || !data.length || typeof data[0] !== 'object' || data[0] === null)
      throw new Error('JSON must be a non-empty array of objects');
    const head = [...new Set(data.flatMap(o => Object.keys(o || {})))];
    const esc = v => {
      const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [head.map(esc).join(','), ...data.map(o => head.map(h => esc(o && o[h])).join(','))].join('\n');
  }

  const b64enc = text => {
    const b = enc.encode(text); let bin = '';
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const b64dec = text => {
    let bin;
    try { bin = atob(text.replace(/\s+/g, '')); } catch { throw new Error('invalid base64'); }
    return dec.decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  };

  async function sha256(text) {
    if (!(window.crypto && crypto.subtle)) throw new Error('SHA-256 needs a secure context (https or localhost)');
    const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
    return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0'));
    return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
  }

  function password(len = 20, opts = {}) {
    const sets = [];
    if (opts.lower !== false) sets.push('abcdefghijklmnopqrstuvwxyz');
    if (opts.upper !== false) sets.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    if (opts.digits !== false) sets.push('0123456789');
    if (opts.symbols) sets.push('!@#$%^&*()-_=+[]{};:,.?');
    if (!sets.length) throw new Error('select at least one character set');
    len = Math.max(4, Math.min(256, Math.floor(len) || 20));
    const all = sets.join('');
    const pick = s => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
    const out = sets.map(pick);                 // minimal satu dari tiap set aktif
    while (out.length < len) out.push(pick(all));
    for (let i = out.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out.slice(0, len).join('');
  }

  const words = t => t.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

  function convertCase(text, mode) {
    switch (mode) {
      case 'upper': return text.toUpperCase();
      case 'lower': return text.toLowerCase();
      case 'title': return text.replace(/\b\p{L}/gu, c => c.toUpperCase());
      case 'sentence': return text.toLowerCase().replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, c => c.toUpperCase());
      case 'camel': {
        const w = words(text).map(s => s.toLowerCase());
        return w.map((s, i) => i ? cap(s) : s).join('');
      }
      case 'pascal': return words(text).map(s => cap(s.toLowerCase())).join('');
      case 'snake': return words(text).map(s => s.toLowerCase()).join('_');
      case 'kebab': return words(text).map(s => s.toLowerCase()).join('-');
      default: throw new Error('unknown case mode');
    }
  }

  function count(text) {
    const b = enc.encode(text).length;
    return {
      chars: [...text].length,
      words: words(text).length,
      lines: text === '' ? 0 : text.split(/\r\n|\r|\n/).length,
      bytes: b,
    };
  }

  async function run(op, text) {
    try {
      switch (op) {
        case 'json-pretty': return prettyJson(text);
        case 'json-min': return minifyJson(text);
        case 'json-validate': { try { JSON.parse(text); return 'Valid JSON'; } catch (e) { throw new Error('Invalid JSON: ' + e.message); } }
        case 'json-to-csv': return jsonToCsv(text);
        case 'csv-to-json': return csvToJson(text);
        case 'base64-encode': return b64enc(text);
        case 'base64-decode': return b64dec(text);
        case 'url-encode': return encodeURIComponent(text);
        case 'url-decode': try { return decodeURIComponent(text); } catch { throw new Error('invalid percent-encoding'); }
        case 'sha256': return await sha256(text);
        case 'base64url-encode': return b64enc(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        default:
          if (op.startsWith('case-')) return convertCase(text, op.slice(5));
          throw new Error('unknown operation: ' + op);
      }
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  }

  return { run, count, uuid, password, csvToJson, jsonToCsv, parseCsv, convertCase, sha256, b64enc, b64dec };
})();
