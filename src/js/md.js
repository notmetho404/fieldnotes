/* FIELDNOTES — 마크다운 파일(YAML 머리말 + 본문) 읽기/쓰기, 간단 미리보기 렌더러 */
(function (G) {
  const FN = (G.FN = G.FN || {});

  // ---------- 머리말(frontmatter) ----------
  const NEEDS_QUOTE = /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#,]|\s$|^(true|false|null|~)$|^-?\d+(\.\d+)?$|[\n\r"\\]/i;
  function q(s) {
    s = String(s);
    return s === '' || NEEDS_QUOTE.test(s) ? JSON.stringify(s) : s;
  }
  function unq(v) {
    v = v.trim();
    if (v.startsWith('"')) { try { return JSON.parse(v); } catch (e) { return v.replace(/^"|"$/g, ''); } }
    if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
    return v;
  }
  function splitFlow(inner) {
    const out = []; let cur = '', inQ = null;
    for (let i = 0; i < inner.length; i++) {
      const c = inner[i];
      if (inQ) {
        cur += c;
        if (c === '\\' && inQ === '"') { cur += inner[++i] || ''; }
        else if (c === inQ) inQ = null;
      } else if (c === '"' || c === "'") { inQ = c; cur += c; }
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
    if (cur.trim() !== '') out.push(cur);
    return out.map((x) => unq(x)).filter((x) => x !== '');
  }
  function parseValue(raw) {
    const v = raw.trim();
    if (v === '') return '';
    if (v.startsWith('[') && v.endsWith(']')) return splitFlow(v.slice(1, -1));
    if (v === 'true') return true;
    if (v === 'false') return false;
    return unq(v);
  }

  function parse(text) {
    text = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const meta = {};
    let body = text;
    if (text.startsWith('---\n')) {
      const end = text.indexOf('\n---', 3);
      if (end !== -1) {
        const head = text.slice(4, end);
        body = text.slice(end + 4).replace(/^[ \t]*\n/, '');
        let lastKey = null;
        for (const line of head.split('\n')) {
          if (/^\s*#/.test(line) || line.trim() === '') continue;
          const li = line.match(/^\s+-\s+(.*)$/);
          if (li && lastKey && Array.isArray(meta[lastKey])) { meta[lastKey].push(unq(li[1])); continue; }
          const m = line.match(/^([^:\s][^:]*?):(?:\s+(.*))?$/);
          if (!m) continue;
          lastKey = m[1].trim();
          const rawVal = m[2] === undefined ? '' : m[2];
          meta[lastKey] = rawVal === '' ? [] : parseValue(rawVal);
          if (rawVal === '') meta[lastKey] = []; // 다음 줄이 '- 항목'이면 배열, 아니면 빈 값으로 정리
        }
        for (const k of Object.keys(meta)) if (Array.isArray(meta[k]) && meta[k].length === 0 && !/^(tags|links)$/.test(k)) meta[k] = '';
      }
    }
    return { meta, body };
  }

  function serialize(meta, body) {
    const lines = ['---'];
    for (const [k, v] of Object.entries(meta)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) lines.push(`${k}: [${v.map(q).join(', ')}]`);
      else if (typeof v === 'boolean') lines.push(`${k}: ${v}`);
      else lines.push(`${k}: ${q(v)}`);
    }
    lines.push('---', '');
    return lines.join('\n') + (body || '') + ((body || '').endsWith('\n') ? '' : '\n');
  }

  // ---------- 미리보기용 간단 마크다운 ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function inline(s) {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<s>$1</s>');
    s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<span class="md-link" title="$2">$1</span>');
    return s;
  }
  function renderMd(src) {
    const out = []; let list = null, para = [];
    const flushP = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
    const flushL = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const line of String(src).replace(/\r\n?/g, '\n').split('\n')) {
      let m;
      if (/^\s*$/.test(line)) { flushP(); flushL(); continue; }
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flushP(); flushL(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { flushP(); flushL(); out.push('<hr>'); continue; }
      if ((m = line.match(/^>\s?(.*)$/))) { flushP(); flushL(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
      if ((m = line.match(/^\s*[-*]\s+(.*)$/))) { flushP(); if (list !== 'ul') { flushL(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (list !== 'ol') { flushL(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
      flushL(); para.push(line);
    }
    flushP(); flushL();
    return out.join('\n');
  }
  function plainSnippet(body, n) {
    return String(body || '').replace(/^---\s*$/gm, ' ').replace(/[#>*_`~]+/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, n || 80);
  }

  FN.md = { parse, serialize, renderMd, plainSnippet, esc };
})(typeof window !== 'undefined' ? window : globalThis);
