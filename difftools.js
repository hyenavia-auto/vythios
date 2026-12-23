/* Vythios diff core: line diff (Myers), word-level inline diff, side-by-side rows, unified patch.
   Line endings normalised to LF and one trailing newline ignored. No DOM, no dependencies. */
const DiffTools = (() => {
  const splitLines = text => {
    const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (!s) return [];
    const a = s.split('\n');
    if (a.length && a[a.length - 1] === '') a.pop();
    return a;
  };

  // Myers O(ND). Returns forward ops [{t:'eq'|'del'|'ins', text}].
  function myers(a, b) {
    const n = a.length, m = b.length;
    if (!n && !m) return [];
    if (!n) return b.map(text => ({ t: 'ins', text }));
    if (!m) return a.map(text => ({ t: 'del', text }));
    const max = n + m, off = max, v = new Array(2 * max + 1).fill(0), trace = [];
    let found = 0;
    outer: for (let d = 0; d <= max; d++) {
      if (d > 3000) throw new Error('texts differ too much to diff at once — compare smaller sections');
      trace.push(v.slice(off - d, off + d + 1));
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        v[off + k] = x;
        if (x >= n && y >= m) { found = d; break outer; }
      }
    }
    const ops = [];
    let x = n, y = m;
    for (let d = found; d > 0; d--) {
      const pv = trace[d], get = kk => pv[kk + d];
      const k = x - y;
      const pk = (k === -d || (k !== d && get(k - 1) < get(k + 1))) ? k + 1 : k - 1;
      const px = get(pk), py = px - pk;
      while (x > px && y > py) { x--; y--; ops.push({ t: 'eq', text: a[x] }); }
      if (x === px) { y--; ops.push({ t: 'ins', text: b[y] }); }
      else { x--; ops.push({ t: 'del', text: a[x] }); }
    }
    while (x > 0 && y > 0) { x--; y--; ops.push({ t: 'eq', text: a[x] }); }
    return ops.reverse();
  }

  // Within each change block put deletions before insertions (standard unified order).
  function normalize(ops) {
    const out = [];
    for (let i = 0; i < ops.length;) {
      if (ops[i].t === 'eq') { out.push(ops[i++]); continue; }
      const dels = [], inss = [];
      while (i < ops.length && ops[i].t !== 'eq') (ops[i].t === 'del' ? dels : inss).push(ops[i++]);
      out.push(...dels, ...inss);
    }
    return out;
  }

  function diffLines(aText, bText) {
    return normalize(myers(splitLines(aText), splitLines(bText)));
  }

  function stats(ops) {
    let added = 0, removed = 0, unchanged = 0;
    for (const o of ops) o.t === 'ins' ? added++ : o.t === 'del' ? removed++ : unchanged++;
    return { added, removed, unchanged };
  }

  const splitWords = line => String(line).match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) || [];

  // Word/token diff for one changed line pair; null when the pair is too long for inline work.
  function inline(a, b) {
    if (a === b) return [{ t: 'eq', text: a }];
    if (a.length + b.length > 600) return null;
    return normalize(myers(splitWords(a), splitWords(b)));
  }

  // Rows aligned for side-by-side display, with 1-based line numbers per side.
  function sideRows(ops) {
    const rows = [];
    let i = 0, oldNo = 0, newNo = 0;
    while (i < ops.length) {
      if (ops[i].t === 'eq') {
        oldNo++; newNo++;
        rows.push({ oldNo, newNo, left: { text: ops[i].text, type: 'eq' }, right: { text: ops[i].text, type: 'eq' } });
        i++;
        continue;
      }
      const dels = [], inss = [];
      while (i < ops.length && ops[i].t !== 'eq') {
        (ops[i].t === 'del' ? dels : inss).push(ops[i].text);
        i++;
      }
      for (let k = 0; k < Math.max(dels.length, inss.length); k++) {
        const row = { oldNo: null, newNo: null, left: null, right: null };
        if (k < dels.length) { oldNo++; row.oldNo = oldNo; row.left = { text: dels[k], type: 'del' }; }
        if (k < inss.length) { newNo++; row.newNo = newNo; row.right = { text: inss[k], type: 'ins' }; }
        rows.push(row);
      }
    }
    return rows;
  }

  // Unified patch text with N context lines per hunk.
  function unified(ops, opts = {}) {
    const ctx = opts.context == null ? 3 : Math.max(0, opts.context | 0);
    const aName = opts.aName || 'original', bName = opts.bName || 'changed';
    const changes = [];
    ops.forEach((o, i) => { if (o.t !== 'eq') changes.push(i); });
    if (!changes.length) return '';
    const ranges = [];
    for (const idx of changes) {
      const s = Math.max(0, idx - ctx), e = Math.min(ops.length, idx + ctx + 1);
      const last = ranges[ranges.length - 1];
      if (last && s <= last[1]) last[1] = Math.max(last[1], e);
      else ranges.push([s, e]);
    }
    const out = [`--- ${aName}`, `+++ ${bName}`];
    let p = 0, oldBefore = 0, newBefore = 0;
    for (const [s, e] of ranges) {
      while (p < s) {
        const o = ops[p++];
        if (o.t !== 'ins') oldBefore++;
        if (o.t !== 'del') newBefore++;
      }
      const lines = [];
      let oldCount = 0, newCount = 0;
      while (p < e) {
        const o = ops[p++];
        if (o.t === 'eq') { lines.push(' ' + o.text); oldCount++; newCount++; }
        else if (o.t === 'del') { lines.push('-' + o.text); oldCount++; }
        else { lines.push('+' + o.text); newCount++; }
      }
      const oldStart = oldCount ? oldBefore + 1 : oldBefore;
      const newStart = newCount ? newBefore + 1 : newBefore;
      out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`, ...lines);
      oldBefore += oldCount; newBefore += newCount;
    }
    return out.join('\n') + '\n';
  }

  return { splitLines, diffLines, stats, splitWords, inline, sideRows, unified };
})();
