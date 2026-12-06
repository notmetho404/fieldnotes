/* FIELDNOTES — 화면 / 동작 */
(function () {
  const FN = window.FN;
  const { esc, renderMd, plainSnippet } = FN.md;
  const { TYPES, TYPE_LABEL, TYPE_KO, STATUS_KO } = FN.store;
  const env = FN.storage.env;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const shell = $('#shell');

  const THEME_KO = { sky: '하늘', deep: '심해', space: '우주' };
  const THEME_DESC = { sky: '밝고 여백 있는 기록', deep: '고요하고 깊은 기록', space: '정밀한 관측 기록' };
  const FILTER_LABEL = { all: '전체 기록', world: '세계 설정', character: '캐릭터', idea: '아이디어', fav: '즐겨찾기', recent: '최근 기록' };
  const SORT_LABEL = { updated: '최근 수정순', created: '최신 생성순', title: '제목순' };
  const SORTS = ['updated', 'created', 'title'];
  const FMT = [['H1', 'h1', '제목'], ['<b>B</b>', 'bold', '굵게 (Ctrl+B)'], ['<i>I</i>', 'italic', '기울임 (Ctrl+I)'], ['<s>S</s>', 'strike', '취소선'], null, ['☷', 'ul', '목록'], ['❝', 'quote', '인용'], ['↗', 'link', '링크'], ['―', 'hr', '구분선']];

  const state = {
    view: 'home', worldId: null, filter: 'all', tag: '', q: '', sort: 'updated', recordId: null, preview: false,
    settings: { theme: 'deep', perWorld: true, dataDir: '', lastBackup: '' }, note: '',
  };
  let S = null, settingsIO = null, saveTimer = null, dirty = false, restoring = false;

  // ---------- 작은 도구 ----------
  const p2 = (n) => String(n).padStart(2, '0');
  const fmtMD = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${p2(d.getMonth() + 1)}.${p2(d.getDate())}`; };
  const fmtYMD = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`; };
  const fmtHM = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const stamp = () => { const d = new Date(); return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`; };
  const world = () => (S && state.worldId ? S.world(state.worldId) : null);
  const rec = () => (S && state.recordId ? S.record(state.recordId) : null);

  let toastTimer = null;
  function toast(msg) {
    $$('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    shell.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 2600);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-999px;top:0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) {}
      ta.remove(); if (!ok) throw new Error('복사 권한이 없어요');
    }
  }

  // ---------- 설정 ----------
  async function saveSettings() { try { await settingsIO.save(state.settings); } catch (e) { toast('설정을 저장하지 못했어요'); } }
  function effectiveTheme() {
    const w = world();
    if ((state.view === 'list' || state.view === 'edit') && state.settings.perWorld !== false && w && w.theme !== 'default') return w.theme;
    return state.settings.theme || 'deep';
  }

  // ---------- 팝업 ----------
  function modal({ eyebrow, title, lead, html, actions = [], onMount }) {
    const root = $('#modal-root');
    root.innerHTML = '';
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      ${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ''}<h2>${esc(title)}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}
      <div class="modal-body">${html || ''}</div>
      <div class="modal-actions">${actions.map((a, i) => `<button type="button" class="button${a.primary ? ' primary' : ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
    root.appendChild(back);
    const box = back.firstElementChild;
    const api = { el: box, close() { back.remove(); document.removeEventListener('keydown', onKey, true); } };
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); const c = actions.find((a) => a.cancel); api.close(); if (c && c.fn) c.fn(box); }
    }
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) { const c = actions.find((a) => a.cancel); api.close(); if (c && c.fn) c.fn(box); } });
    box.addEventListener('click', (e) => {
      const seg = e.target.closest('.seg button');
      if (seg) { $$('button', seg.parentElement).forEach((b) => b.classList.toggle('on', b === seg)); return; }
      const btn = e.target.closest('.modal-actions .button');
      if (!btn) return;
      const a = actions[+btn.dataset.i];
      if (a.fn) { const r = a.fn(box, api); if (r === false) return; }
      if (!a.keep) api.close();
    });
    const prim = actions.findIndex((a) => a.primary);
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input') && prim >= 0 && !e.isComposing) { e.preventDefault(); $(`.modal-actions .button[data-i="${prim}"]`, box).click(); }
    });
    if (onMount) onMount(box, api);
    const f = $('input,textarea,select', box) || $('.modal-actions .button.primary', box);
    if (f) setTimeout(() => f.focus(), 30);
    return api;
  }
  const segVal = (box, name) => { const b = $(`.seg[data-name="${name}"] button.on`, box); return b ? b.dataset.val : ''; };
  function confirmBox(title, lead, okLabel = '확인', danger = false) {
    return new Promise((res) => modal({ title, lead, actions: [{ label: '취소', cancel: true, fn: () => res(false) }, { label: okLabel, primary: true, fn: () => { res(true); } }] }));
  }
  function promptBox({ title, lead, label, value = '', placeholder = '' }) {
    return new Promise((res) => modal({
      title, lead, html: `<label class="field"><span>${esc(label)}</span><input class="input" id="pb-input" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></label>`,
      actions: [{ label: '취소', cancel: true, fn: () => res(null) }, { label: '확인', primary: true, fn: (box) => res($('#pb-input', box).value) }],
    }));
  }
  const segHtml = (name, items, cur) => `<div class="seg" data-name="${name}" role="radiogroup">${items.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" data-val="${esc(v)}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const themeItems = [['default', '기본'], ['sky', '하늘'], ['deep', '심해'], ['space', '우주']];
  const chip = (t) => (t && t !== 'default' ? `<span class="tag theme-chip t-${t}">${t.toUpperCase()}</span>` : '');
  const parseTags = (s) => [...new Set(String(s).split(/[,\n#]+|\s{2,}/).map((x) => x.trim()).filter(Boolean))];

  function worldForm(w) {
    return new Promise((res) => modal({
      eyebrow: w ? 'EDIT WORLD' : 'NEW WORLD', title: w ? '세계관 정보 수정' : '새 세계관 만들기',
      html: `<label class="field"><span>제목</span><input class="input" id="wf-title" value="${esc(w ? w.title : '')}" placeholder="예) 국가경계현상관리원" autocomplete="off"></label>
        <label class="field"><span>한 줄 소개</span><input class="input" id="wf-desc" value="${esc(w ? w.desc : '')}" placeholder="이 세계를 한 문장으로" autocomplete="off"></label>
        <div class="field"><span>상태</span>${segHtml('status', [['ongoing', '진행중'], ['draft', '초안'], ['done', '완료']], w ? w.status : 'draft')}</div>
        <div class="field"><span>테마 (이 세계관을 열 때 적용)</span>${segHtml('theme', themeItems, w ? w.theme : 'default')}</div>
        <label class="field"><span>태그 (쉼표로 구분)</span><input class="input" id="wf-tags" value="${esc(w ? w.tags.join(', ') : '')}" placeholder="현대판타지, 센티넬" autocomplete="off"></label>`,
      actions: [{ label: '취소', cancel: true, fn: () => res(null) }, { label: w ? '저장' : '만들기', primary: true, fn: (box) => res({ title: $('#wf-title', box).value, desc: $('#wf-desc', box).value, status: segVal(box, 'status'), theme: segVal(box, 'theme'), tags: parseTags($('#wf-tags', box).value) }) }],
    }));
  }
  function recordForm() {
    const dt = TYPES.includes(state.filter) ? state.filter : 'idea';
    return new Promise((res) => modal({
      eyebrow: 'NEW RECORD', title: '새 기록',
      html: `<div class="field"><span>종류</span>${segHtml('type', TYPES.map((t) => [t, TYPE_KO[t]]), dt)}</div>
        <label class="field"><span>제목 (나중에 바꿀 수 있어요)</span><input class="input" id="rf-title" placeholder="예) 윤구월" autocomplete="off"></label>`,
      actions: [{ label: '취소', cancel: true, fn: () => res(null) }, { label: '만들기', primary: true, fn: (box) => res({ type: segVal(box, 'type'), title: $('#rf-title', box).value }) }],
    }));
  }
  function menuSheet(title, items) {
    return new Promise((res) => modal({
      title, html: `<div class="menu-list">${items.map(([k, l, d], i) => `<button type="button" class="button${d ? ' danger' : ''}" data-menu="${k}">${esc(l)}</button>`).join('')}</div>`,
      actions: [{ label: '닫기', cancel: true, fn: () => res(null) }],
      onMount: (box, api) => box.addEventListener('click', (e) => { const b = e.target.closest('[data-menu]'); if (b) { api.close(); res(b.dataset.menu); } }),
    }));
  }

  // ---------- 이동 / 화면 ----------
  function flushSave() { return dirty ? saveNow() : S ? S.flush() : Promise.resolve(); }
  async function go(view, o = {}) {
    if (state.view === 'edit' && view !== 'edit') await flushSave();
    if (o.worldId !== undefined) state.worldId = o.worldId;
    if (view === 'list' && !world()) state.worldId = state.settings.lastWorld && S.world(state.settings.lastWorld) ? state.settings.lastWorld : S.worlds[0] ? S.worlds[0].id : null;
    if (view === 'list' && !world()) { toast('먼저 세계관을 만들어 주세요'); view = 'home'; }
    if (o.filter !== undefined) { state.filter = o.filter; state.tag = ''; state.q = ''; }
    if (o.recordId !== undefined) state.recordId = o.recordId;
    if (view === 'edit' && !rec()) view = 'list';
    if (o.worldId !== undefined && o.filter === undefined && o.worldId !== state.settings.lastWorld) { state.filter = 'all'; state.tag = ''; state.q = ''; }
    const changed = view !== state.view || o.worldId !== undefined || o.recordId !== undefined;
    state.view = view;
    if (world() && state.settings.lastWorld !== state.worldId) { state.settings.lastWorld = state.worldId; saveSettings(); }
    if (changed && !restoring) history.pushState({ v: view, w: state.worldId, r: state.recordId }, '');
    render();
    $('#screens').scrollTop = 0;
  }
  window.addEventListener('popstate', async (e) => {
    const s = e.state; if (!s || !S) return;
    restoring = true;
    try { await go(s.v, { worldId: s.w, recordId: s.r }); } finally { restoring = false; }
  });

  function render() {
    shell.dataset.view = state.view;
    shell.dataset.theme = effectiveTheme();
    const nav = [['home', '01', '홈'], ['list', '02', '기록 보관소']];
    if (state.view === 'edit' && rec()) nav.push(['edit', '03', '편집']);
    nav.push(['settings', '04', '설정']);
    $('#app-nav').innerHTML = nav.map(([k, n, l]) => `<button type="button" class="nav-item${k === state.view ? ' is-active' : ''}" data-nav="${k}"><span>${n}</span> ${l}</button>`).join('');
    const mob = [['home', '⌂', '홈'], ['list', '▤', '보관소'], ['new', '＋', '새 기록'], ['settings', '⚙', '설정']];
    $('#mobile-nav').innerHTML = mob.map(([k, i, l]) => `<button type="button" class="nav-item${k === state.view || (k === 'list' && state.view === 'edit') ? ' is-active' : ''}" ${k === 'new' ? 'data-action="new-record"' : `data-nav="${k}"`}><b>${i}</b>${l}</button>`).join('');
    $('#footer-store').textContent = S && S.backend.kind === 'tauri' ? 'LOCAL FILES' : 'BROWSER PREVIEW';
    ({ home: renderHome, list: renderList, edit: renderEdit, settings: renderSettings })[state.view]();
  }

  // ---------- 홈 ----------
  const BUBBLES = '<i style="--s:31px;--x:15%;--y:66%"></i><i style="--s:12px;--x:29%;--y:51%"></i><i style="--s:53px;--x:69%;--y:40%"></i><i style="--s:17px;--x:77%;--y:18%"></i><i style="--s:7px;--x:61%;--y:25%"></i><i style="--s:24px;--x:48%;--y:79%"></i><i style="--s:9px;--x:87%;--y:71%"></i>';
  const ORBITAL = '<svg viewBox="0 0 340 240" fill="none" stroke="currentColor" stroke-width=".7"><circle cx="182" cy="112" r="82" stroke-dasharray="3 6"/><circle cx="182" cy="112" r="62"/><ellipse cx="182" cy="112" rx="130" ry="37" transform="rotate(-27 182 112)"/><path d="M182 12v28m0 144v28M82 112h28m144 0h28M176 112h12m-6-6v12M23 40h67l37 38M245 167l45 38h33"/><circle cx="127" cy="78" r="3" fill="currentColor"/><circle cx="245" cy="167" r="3" fill="currentColor"/><text x="22" y="33" font-size="9" fill="currentColor" stroke="none" font-family="monospace">REF / 024</text><text x="259" y="218" font-size="9" fill="currentColor" stroke="none" font-family="monospace">SECTOR 09</text></svg>';
  function renderHome() {
    const ws = S.worlds;
    const cards = ws.map((w, i) => {
      const c = S.counts(w.id);
      return `<div class="card world-card" role="button" tabindex="0" data-action="open-world" data-id="${esc(w.id)}">
        <div class="card-top"><span>W.${String(i + 1).padStart(3, '0')} / ${w.status.toUpperCase()}</span><span class="corner-arrow">↗</span></div>
        <h3>${esc(w.title)}</h3><p>${esc(w.desc || '아직 소개가 없어요')}</p>
        <div class="tag-row">${w.tags.slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}${chip(w.theme)}</div>
        <div class="card-footer"><span>기록 ${p2(c.all)} · 인물 ${p2(c.character)}</span><span>${fmtMD(w.updated)}</span></div></div>`;
    }).join('');
    const empty = `<div class="empty"><strong>아직 세계관이 없어요</strong>첫 세계관을 만들면 그 안에 설정, 캐릭터, 아이디어를 차곡차곡 쌓을 수 있어요.<div class="row"><button type="button" class="button primary" data-action="new-world"><span class="plus">+</span> 새 세계관 만들기</button><button type="button" class="button" data-action="seed">예시 세계관 넣어 보기</button></div></div>`;
    $('#screen-home').innerHTML = `<div class="hero"><div class="hero-meta"><span>FIELD RECORD / VOL. 01</span><span class="hero-sub"></span></div><div class="hero-word" aria-hidden="true"></div><div class="cloud-ruler" aria-hidden="true"></div><div class="bubbles" aria-hidden="true">${BUBBLES}</div><div class="orbital" aria-hidden="true">${ORBITAL}</div>
      <div class="hero-content"><span class="eyebrow">[ THE WORLDS WE KEEP ]</span><h1>아직 쓰이지 않은<em>세계의 기록.</em></h1><p>흩어지는 상상을 붙잡아 두는 곳.<br>세계관, 인물, 그리고 모든 이야기의 시작을 기록하세요.</p><button type="button" class="button primary" data-action="new-world"><span class="plus">+</span> 새 세계관 만들기</button></div>
      <div class="hero-index"><span class="theme-code"></span> &nbsp; ENVIRONMENT</div></div>
      <div class="home-content"><div class="section-heading"><div><span class="eyebrow">01 / WORLD COLLECTION</span><h2>나의 세계관 <span class="mono">(${p2(ws.length)})</span></h2></div>${ws.length ? '<button type="button" class="text-link" data-nav="list">전체 기록 보기 ↗</button>' : ''}</div><div class="world-grid">${ws.length ? cards : empty}</div></div>`;
  }

  // ---------- 목록 ----------
  function sideItems(c) {
    const it = (k, icon, label, n) => `<button type="button" class="${state.filter === k ? 'selected' : ''}" data-action="filter" data-f="${k}"><span><i class="nav-icon">${icon}</i>${label}</span><span>${p2(n)}</span></button>`;
    return { index: it('all', '▤', '전체 기록', c.all) + it('world', '▧', '세계 설정', c.world) + it('character', '○', '캐릭터', c.character) + it('idea', '◇', '아이디어', c.idea), coll: it('fav', '☆', '즐겨찾기', c.fav) + it('recent', '◷', '최근 기록', Math.min(10, c.all)) };
  }
  function cardsHtml(w) {
    const rs = S.query(w.id, { filter: state.filter, tag: state.tag, q: state.q, sort: state.sort });
    const cards = rs.map((r) => {
      const mark = r.type === 'character' ? ' character' : r.type === 'idea' ? ' idea' : '';
      return `<div class="card note-card" role="button" tabindex="0" data-action="open-record" data-id="${esc(r.id)}">
        <div class="card-top"><span><i class="type-mark${mark}"></i>${TYPE_LABEL[r.type]} / ${p2(S.indexOf(r))}</span><button type="button" class="star${r.fav ? ' on' : ''}" data-action="toggle-fav" data-id="${esc(r.id)}" aria-label="즐겨찾기" aria-pressed="${r.fav}">${r.fav ? '★' : '☆'}</button></div>
        <h3>${esc(r.title)}</h3><p>${esc(plainSnippet(r.body, 70)) || '<span style="opacity:.6">내용 없음</span>'}</p>
        <div class="tag-row">${r.tags.slice(0, 3).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>
        <div class="card-footer"><span>${fmtMD(r.updated)} 수정</span><span>↗ ${p2(r.links.length)}</span></div></div>`;
    }).join('');
    const none = !rs.length ? `<div class="empty"><strong>${state.q || state.tag ? '찾는 기록이 없어요' : '아직 기록이 없어요'}</strong>${state.q || state.tag ? '검색어나 태그를 바꿔 보세요.' : '새 기록을 만들어 이 세계관을 채워 보세요.'}</div>` : '';
    return { html: cards + none + `<button type="button" class="new-card" data-action="new-record"><span><b>+</b>새 기록 만들기</span></button>`, n: rs.length };
  }
  function renderList() {
    const w = world(); if (!w) return;
    const c = S.counts(w.id), si = sideItems(c), tags = S.tagsOf(w.id).slice(0, 12);
    const { html, n } = cardsHtml(w);
    $('#screen-list').innerHTML = `<div class="workspace"><aside class="sidebar">
      <div><div class="eyebrow">WORKSPACE / ${p2(S.worlds.indexOf(w) + 1)}</div><button type="button" class="workspace-name" data-action="pick-world"><span>${esc(w.title)}</span><span>⌄</span></button></div>
      <div><div class="eyebrow">INDEX</div><nav class="side-nav">${si.index}</nav></div>
      <div><div class="eyebrow">COLLECTION</div><nav class="side-nav">${si.coll}</nav></div>
      <div class="sidebar-bottom">[ STORAGE / LOCAL ]<br>FIELD INDEX — ${String(S.worlds.indexOf(w) + 1).padStart(3, '0')}</div></aside>
      <div class="workspace-main"><div class="breadcrumb"><button type="button" data-nav="home">HOME</button><span>/</span><button type="button" data-action="pick-world">${esc(w.title)} ⌄</button><span>/</span><span>INDEX</span></div>
      <div class="page-heading"><div><span class="eyebrow">02 / RECORD INDEX</span><h1>${FILTER_LABEL[state.filter]}</h1><p>${esc(w.desc || '세계관에 속한 모든 설정과 인물, 아이디어.')}</p></div><div class="editor-actions"><button type="button" class="button" data-action="world-menu" aria-label="세계관 메뉴">···</button><button type="button" class="button primary" data-action="new-record"><span class="plus">+</span> 새 기록</button></div></div>
      <div class="search-bar"><label class="search-input"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input id="q" type="search" aria-label="기록 검색" placeholder="제목, 본문, 태그 검색  (#태그)" value="${esc(state.q)}" autocomplete="off"><span class="search-key">/</span></label><button type="button" class="button" data-action="sort">${SORT_LABEL[state.sort]} ⌄</button></div>
      <div class="filter-bar"><span class="eyebrow">TAGS /</span><button type="button" class="tag${state.tag ? '' : ' active'}" data-action="tag" data-t="">전체</button>${tags.map((t) => `<button type="button" class="tag${state.tag === t ? ' active' : ''}" data-action="tag" data-t="${esc(t)}">#${esc(t)}</button>`).join('')}</div>
      <div class="result-heading"><span id="result-count">${n}개의 기록</span><span class="mono"></span></div>
      <div class="card-grid" id="cards">${html}</div></div></div>`;
  }
  function refreshCards() {
    const w = world(); if (!w) return;
    const { html, n } = cardsHtml(w);
    $('#cards').innerHTML = html; $('#result-count').textContent = `${n}개의 기록`;
  }

  // ---------- 편집 ----------
  function renderEdit() {
    const r = rec(), w = world(); if (!r || !w) return;
    const c = S.counts(w.id), si = sideItems(c);
    const recent = S.query(w.id, { filter: 'recent' }).slice(0, 4);
    if (!recent.some((x) => x.id === r.id)) recent.unshift(r);
    const links = r.links.map((id) => S.record(id)).filter(Boolean);
    const idx = p2(S.indexOf(r));
    $('#screen-edit').innerHTML = `<div class="workspace"><aside class="sidebar">
      <div><div class="eyebrow">WORKSPACE / ${p2(S.worlds.indexOf(w) + 1)}</div><button type="button" class="workspace-name" data-action="pick-world"><span>${esc(w.title)}</span><span>⌄</span></button></div>
      <div><div class="eyebrow">INDEX</div><nav class="side-nav">${si.index}</nav></div>
      <div><div class="eyebrow">RECENT RECORDS</div><nav class="side-nav">${recent.map((x) => `<button type="button" class="${x.id === r.id ? 'selected' : ''}" data-action="open-record" data-id="${esc(x.id)}"><span>${esc(x.title)}</span></button>`).join('')}</nav></div>
      <div class="sidebar-bottom">[ EDITOR / LOCAL ]<br>RECORD — ${TYPE_LABEL[r.type][0]}.${idx}</div></aside>
      <div class="workspace-main"><div class="breadcrumb"><button type="button" data-action="back-list">← ${FILTER_LABEL[state.filter]}</button><span>/</span><span>${TYPE_LABEL[r.type]} / ${TYPE_LABEL[r.type][0]}.${idx}</span></div>
      <div class="page-heading"><div><span class="eyebrow">03 / RECORD EDITOR</span><h1>기록 편집</h1><div class="edit-status"><i class="status-dot"></i><span id="ed-status">${dirty ? '입력 중…' : '저장됨 ' + fmtHM(new Date(r.updated))}</span></div></div>
        <div class="editor-actions"><button type="button" class="button" data-action="record-menu" aria-label="기록 메뉴">···</button><button type="button" class="button primary" data-action="save-now">저장</button></div></div>
      <div class="editor-layout"><article class="editor-paper"><div class="editor-meta"><span class="eyebrow">[ ${TYPE_LABEL[r.type]} / ${TYPE_LABEL[r.type][0]}.${idx} ]</span>
        <input class="editor-title" id="ed-title" aria-label="기록 제목" value="${esc(r.title)}" autocomplete="off" spellcheck="false">
        <div class="tag-row">${r.tags.map((t) => `<button type="button" class="tag" data-action="rm-tag" data-t="${esc(t)}" aria-label="태그 ${esc(t)} 삭제">#${esc(t)} ×</button>`).join('')}<button type="button" class="tag" data-action="add-tag">+ 태그</button></div>
        <div class="editor-submeta"><div class="type-seg" role="radiogroup" aria-label="기록 종류">${TYPES.map((t) => `<button type="button" role="radio" aria-checked="${t === r.type}" class="${t === r.type ? 'on' : ''}" data-action="set-type" data-t="${t}">${TYPE_KO[t]}</button>`).join('')}</div>
          <button type="button" class="tag theme-chip t-${w.theme === 'default' ? state.settings.theme : w.theme}" data-action="pick-theme" title="이 세계관의 테마">THEME · ${(w.theme === 'default' ? state.settings.theme : w.theme).toUpperCase()}${w.theme === 'default' ? ' (기본)' : ''} ⌄</button>
          <button type="button" class="star${r.fav ? ' on' : ''}" data-action="toggle-fav" data-id="${esc(r.id)}" aria-label="즐겨찾기" aria-pressed="${r.fav}">${r.fav ? '★' : '☆'}</button>
          <span>생성 ${fmtYMD(r.created)}</span><span>최종 수정 ${fmtYMD(r.updated)}</span></div></div>
        <div class="editor-toolbar" role="toolbar" aria-label="편집 도구">${FMT.map((f) => (f ? `<button type="button" data-action="fmt" data-k="${f[1]}" title="${f[2]}" aria-label="${f[2]}"${state.preview ? ' disabled' : ''}>${f[0]}</button>` : '<i class="toolbar-sep"></i>')).join('')}<span class="toolbar-gap"></span><button type="button" class="${state.preview ? 'on' : ''}" data-action="toggle-preview" style="padding:0 10px">${state.preview ? '✎ 편집' : '◐ 미리보기'}</button></div>
        <div class="editor-body">${state.preview ? `<div class="md-preview">${renderMd(r.body) || '<p style="color:var(--muted)">내용이 없어요.</p>'}</div>` : `<textarea id="ed-body" aria-label="기록 본문" spellcheck="false" placeholder="여기에 자유롭게 적어 보세요. (마크다운 사용 가능)">${esc(r.body)}</textarea>`}</div>
        <div class="editor-bottom"><span>MARKDOWN / UTF-8 · <span id="ed-count">${r.body.length.toLocaleString()}</span>자</span><span>${esc((r._file || '').split('/').pop() ? '저장 위치: records/' : '')}</span></div></article>
        <aside class="linked-panel"><span class="eyebrow">RELATIONS / ${p2(links.length)}</span><h2>연결된 기록</h2>
          ${links.map((l) => `<div class="linked-wrap"><button type="button" class="linked-card" data-action="open-record" data-id="${esc(l.id)}"><span class="eyebrow">${TYPE_LABEL[l.type]} ↗</span><b>${esc(l.title)}</b><small>${esc(plainSnippet(l.body, 28)) || TYPE_KO[l.type]}</small></button><button type="button" class="unlink" data-action="unlink" data-id="${esc(l.id)}" aria-label="${esc(l.title)} 연결 해제" title="연결 해제">×</button></div>`).join('') || '<p style="color:var(--muted);font-size:12px;line-height:1.7;margin:0 0 6px">아직 연결된 기록이 없어요. 관련 있는 설정이나 인물을 이어 두면 나중에 찾기 쉬워요.</p>'}
          <button type="button" class="button" data-action="link">+ 기록 연결</button></aside></div></div></div>`;
  }
  function setStatus(t) { const e = $('#ed-status'); if (e) e.textContent = t; }
  function markDirty() { dirty = true; setStatus('입력 중…'); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
  async function saveNow() {
    clearTimeout(saveTimer);
    const r = rec();
    if (!dirty || !r) { dirty = false; return; }
    dirty = false; setStatus('저장 중…');
    try { await S.saveRecord(r); await S.flush(); setStatus('저장됨 ' + fmtHM(new Date())); }
    catch (e) { dirty = true; setStatus('저장 실패'); toast('저장하지 못했어요: ' + (e.message || e)); }
  }
  function applyFmt(kind) {
    const ta = $('#ed-body'); if (!ta) return;
    const v = ta.value; let s = ta.selectionStart, e = ta.selectionEnd; const sel = v.slice(s, e);
    const wrap = (m, ph) => { const t = sel || ph; ta.value = v.slice(0, s) + m + t + m + v.slice(e); ta.setSelectionRange(s + m.length, s + m.length + t.length); };
    const prefix = (pre) => {
      const ls = v.lastIndexOf('\n', s - 1) + 1; let le = v.indexOf('\n', e); if (le === -1) le = v.length;
      const lines = v.slice(ls, le).split('\n'); const all = lines.every((l) => l.startsWith(pre));
      const out = lines.map((l) => (all ? l.slice(pre.length) : pre + l)).join('\n');
      ta.value = v.slice(0, ls) + out + v.slice(le); ta.setSelectionRange(ls, ls + out.length);
    };
    if (kind === 'bold') wrap('**', '굵게'); else if (kind === 'italic') wrap('*', '기울임'); else if (kind === 'strike') wrap('~~', '취소선');
    else if (kind === 'h1') prefix('# '); else if (kind === 'ul') prefix('- '); else if (kind === 'quote') prefix('> ');
    else if (kind === 'link') { const t = sel || '링크 글자'; ta.value = v.slice(0, s) + `[${t}](https://)` + v.slice(e); ta.setSelectionRange(s + t.length + 3, s + t.length + 11); }
    else if (kind === 'hr') { ta.value = v.slice(0, s) + '\n\n---\n\n' + v.slice(e); ta.setSelectionRange(s + 7, s + 7); }
    ta.focus(); ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------- 설정 ----------
  function renderSettings() {
    const cur = state.settings.theme, per = state.settings.perWorld !== false;
    const opt = (t) => `<button type="button" class="theme-option${cur === t ? ' is-selected' : ''}" role="radio" aria-checked="${cur === t}" data-action="set-theme" data-t="${t}"><div class="theme-swatch swatch-${t}">${t.toUpperCase()} / 0${['sky', 'deep', 'space'].indexOf(t) + 1}</div><div class="option-title">${THEME_KO[t]} <i class="option-check"></i></div><div class="option-desc">${THEME_DESC[t]}</div></button>`;
    const kind = S.backend.kind;
    const lb = state.settings.lastBackup ? `${fmtYMD(state.settings.lastBackup)} ${fmtHM(new Date(state.settings.lastBackup))}` : '아직 없음';
    $('#screen-settings').innerHTML = `<div class="workspace"><aside class="sidebar"><div><div class="eyebrow">PREFERENCES</div><div class="workspace-name"><span>개인 작업 공간</span></div></div><div><div class="eyebrow">SETTINGS</div><nav class="side-nav"><button type="button" class="selected" data-action="goto-sec" data-sec="sec-appearance"><span>◐ &nbsp; 화면 및 테마</span></button><button type="button" data-action="goto-sec" data-sec="sec-data"><span>▤ &nbsp; 데이터 관리</span></button><button type="button" data-action="goto-sec" data-sec="sec-about"><span>ⓘ &nbsp; 앱 정보</span></button></nav></div><div></div><div class="sidebar-bottom">FIELDNOTES<br>VERSION 0.1.0</div></aside>
      <div class="workspace-main"><div class="breadcrumb"><button type="button" data-nav="home">HOME</button><span>/</span><span>SETTINGS</span></div><div class="page-heading"><div><span class="eyebrow">04 / PREFERENCES</span><h1>설정</h1><p>나만의 기록 환경을 관리합니다.</p></div><span class="mono">[ LOCAL ]</span></div>
      <section class="settings-panel" id="sec-appearance"><span class="eyebrow">01 / APPEARANCE</span><h2>기본 테마</h2><p>홈 화면과 테마를 지정하지 않은 세계관에 쓰이는 분위기예요. 기록의 구조는 그대로 유지됩니다.</p><div class="theme-grid" role="radiogroup" aria-label="기본 테마">${['sky', 'deep', 'space'].map(opt).join('')}</div></section>
      <section class="settings-panel"><span class="eyebrow">01-B / PER-WORLD THEME</span><h2>세계관별 테마</h2><p>세계관마다 다른 분위기를 지정할 수 있어요. 세계관을 열면 지정한 테마로 바뀌고, 지정하지 않은 세계관은 기본 테마를 써요.</p>
        <div class="setting-row"><div><strong>세계관별 테마 사용</strong><p>끄면 모든 세계관에 기본 테마를 써요</p></div><button type="button" class="button" role="switch" aria-checked="${per}" data-action="toggle-perworld">${per ? '켜짐' : '꺼짐'}</button></div>
        ${S.worlds.map((w) => `<div class="setting-row"><div><strong>${esc(w.title)}</strong><p>현재 지정: ${w.theme === 'default' ? '기본 테마 사용' : THEME_KO[w.theme]}</p></div><select class="select" data-world="${esc(w.id)}" aria-label="${esc(w.title)} 테마">${themeItems.map(([v, l]) => `<option value="${v}"${w.theme === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`).join('') || '<div class="setting-row"><p>아직 세계관이 없어요.</p></div>'}</section>
      <section class="settings-panel" id="sec-data"><span class="eyebrow">02 / DATA MANAGEMENT</span><h2>저장 위치와 백업</h2><p>기록은 세계관마다, 기록마다 .md 파일로 저장돼요. 메모장으로도 열어 볼 수 있어요.</p>
        <div class="path-box">${kind === 'tauri' ? esc(S.backend.root) : '브라우저 저장소 (앱으로 설치하면 파일로 저장돼요)'}</div>
        ${state.note ? `<div class="warn-box">${esc(state.note)}</div>` : ''}
        ${env.isAndroid ? '<div class="warn-box">안드로이드에서는 앱 전용 저장 공간에 저장돼요. <b>앱을 삭제하면 기록도 함께 지워지니</b> 정기적으로 백업해 두세요.</div>' : ''}
        ${env.canPickFolder ? `<div class="setting-row"><div><strong>저장 폴더 바꾸기</strong><p>다른 폴더(예: 클라우드 동기화 폴더)에 저장하고 싶을 때</p></div><button type="button" class="button" data-action="pick-folder">폴더 선택</button></div>` : ''}
        <div class="setting-row"><div><strong>전체 데이터 백업</strong><p>모든 기록을 zip 파일 하나로 내보내기</p></div><button type="button" class="button" data-action="export">↓ 백업하기</button></div>
        <div class="setting-row"><div><strong>백업 파일 불러오기</strong><p>같은 기록은 더 최근에 수정한 쪽이 남아요. 지워지는 기록은 없어요.</p></div><button type="button" class="button" data-action="import">↑ 불러오기</button><input type="file" id="import-file" accept=".zip,application/zip" class="sr-only" tabindex="-1"></div>
        <div class="backup-info">LAST BACKUP / ${esc(lb)} · 삭제한 기록은 _trash 폴더에 남아 있어요${S.skipped.length ? ` · 읽지 못한 파일 ${S.skipped.length}개` : ''}</div></section>
      <section class="settings-panel" id="sec-about"><span class="eyebrow">03 / ABOUT</span><h2>앱 정보</h2><p>세계관, 캐릭터, 아이디어를 .md 파일로 보관하는 개인용 노트예요.</p><div class="setting-row"><div><strong>FIELDNOTES <span id="app-ver">${APP_VERSION}</span></strong><p>${env.isTauri && !env.isAndroid ? '새 버전이 있으면 앱 안에서 바로 설치하고 다시 시작해요' : env.isAndroid ? '새 버전이 있으면 다운로드 페이지를 열어요. 받은 파일을 눌러 설치하면 기록은 그대로 남아요' : '앱으로 설치하면 업데이트를 확인할 수 있어요'}</p></div>${env.isTauri ? '<button type="button" class="button" data-action="check-update">↻ 업데이트 확인</button>' : ''}</div><p>홈 배경 사진: Daniel Ramirez(하늘), Ivan Bandura(심해), Farzad Mohsenvand(우주) / Unsplash</p></section></div></div>`;
  }

  // ---------- 동작 ----------
  async function pickWorld() {
    return new Promise((res) => modal({
      eyebrow: 'WORKSPACE', title: '세계관 선택',
      html: `<div class="pick-list">${S.worlds.map((w) => `<button type="button" data-pick="${esc(w.id)}" class="${w.id === state.worldId ? 'on' : ''}"><span>${esc(w.title)}</span><small>${S.counts(w.id).all}개</small></button>`).join('')}</div>`,
      actions: [{ label: '+ 새 세계관', fn: () => res('__new') }, { label: '닫기', cancel: true, fn: () => res(null) }],
      onMount: (box, api) => box.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { api.close(); res(b.dataset.pick); } }),
    }));
  }
  async function createWorld() {
    const f = await worldForm(null); if (!f) return null;
    const w = await S.addWorld(f); toast('세계관을 만들었어요'); return w;
  }
  async function createRecord() {
    if (!S.worlds.length) { const w = await createWorld(); if (!w) return; await go('list', { worldId: w.id }); }
    if (!world()) { state.worldId = S.worlds[0].id; }
    const f = await recordForm(); if (!f) return;
    const r = await S.addRecord({ world: state.worldId, type: f.type, title: f.title });
    state.preview = false;
    await go('edit', { worldId: state.worldId, recordId: r.id });
    setTimeout(() => { const t = $('#ed-title'); if (t && !f.title.trim()) { t.focus(); t.select(); } else { const b = $('#ed-body'); if (b) b.focus(); } }, 40);
  }
  async function addTags() {
    const r = rec(); if (!r) return;
    const v = await promptBox({ title: '태그 추가', lead: '쉼표로 여러 개를 한 번에 넣을 수 있어요.', label: '태그', placeholder: '핵심설정, 딥홀' });
    if (v === null) return;
    const add = parseTags(v).map((t) => t.replace(/\s+/g, '_')); if (!add.length) return;
    r.tags = [...new Set([...r.tags, ...add])]; markDirty(); await saveNow(); render();
  }
  async function linkRecord() {
    const r = rec(), w = world(); if (!r) return;
    const cand = S.recordsOf(w.id).filter((x) => x.id !== r.id && !r.links.includes(x.id)).sort((a, b) => b.updated.localeCompare(a.updated));
    if (!cand.length) { toast('연결할 수 있는 다른 기록이 없어요'); return; }
    const list = (q) => cand.filter((x) => !q || (x.title + ' ' + x.tags.join(' ')).toLowerCase().includes(q.toLowerCase())).map((x) => `<button type="button" data-pick="${esc(x.id)}"><span>${esc(x.title)}</span><small>${TYPE_LABEL[x.type]}</small></button>`).join('') || '<div style="padding:14px;color:var(--muted)">검색 결과가 없어요</div>';
    modal({
      eyebrow: 'RELATIONS', title: '기록 연결', lead: '연결하면 양쪽 기록에 서로 표시돼요.',
      html: `<label class="field"><input class="input" id="lk-q" placeholder="제목이나 태그로 찾기" autocomplete="off"></label><div class="pick-list" id="lk-list">${list('')}</div>`,
      actions: [{ label: '닫기', cancel: true }],
      onMount: (box, api) => {
        $('#lk-q', box).addEventListener('input', (e) => { $('#lk-list', box).innerHTML = list(e.target.value); });
        box.addEventListener('click', async (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; api.close(); const o = S.record(b.dataset.pick); await S.link(r, o); toast('연결했어요'); render(); });
      },
    });
  }
  async function exportBackup() {
    try {
      const data = await S.exportZip(); const name = `FIELDNOTES-backup-${stamp()}.zip`;
      if (env.isTauri) {
        const T = window.__TAURI__;
        const path = await T.dialog.save({ defaultPath: name, filters: [{ name: 'ZIP', extensions: ['zip'] }] });
        if (!path) return;
        await T.fs.writeFile(path, data);
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/zip' })); a.download = name;
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      }
      state.settings.lastBackup = new Date().toISOString(); await saveSettings(); toast('백업 파일을 만들었어요'); if (state.view === 'settings') renderSettings();
    } catch (e) {
      modal({ title: '백업을 저장하지 못했어요', lead: `${esc(e && e.message ? e.message : String(e))}<br><br>${env.isAndroid ? '이 기기에서는 파일 저장 창을 열 수 없을 수 있어요. 대신 세계관 메뉴(···)의 <b>세계관 전체 복사</b>로 내용을 복사해 다른 곳에 붙여 넣을 수 있어요.' : '저장 위치를 바꿔서 다시 시도해 보세요.'}`, actions: [{ label: '확인', primary: true }] });
    }
  }
  async function importBackup(file) {
    try {
      const buf = await file.arrayBuffer();
      const res = await S.importZip(new Uint8Array(buf)); await S.flush();
      toast(`가져왔어요: 새 기록 ${res.added}개, 갱신 ${res.updated}개, 건너뜀 ${res.skipped}개${res.bad ? `, 읽지 못함 ${res.bad}개` : ''}`);
      render();
    } catch (e) { modal({ title: '불러오지 못했어요', lead: `백업 zip 파일이 맞는지 확인해 주세요.<br>${esc(e && e.message ? e.message : String(e))}`, actions: [{ label: '확인', primary: true }] }); }
  }
  async function pickFolder() {
    try {
      const T = window.__TAURI__;
      const dir = await T.dialog.open({ directory: true, recursive: true, title: 'FIELDNOTES 저장 폴더 선택' });
      if (!dir) return;
      const target = FN.storage.tauriBackend(dir);
      await target.mkdirp('worlds'); await target.mkdirp('records');
      const choice = await new Promise((res) => modal({
        title: '저장 폴더를 바꿀까요?', lead: `<span class="path-box" style="display:block;margin:0 0 10px">${esc(FN.storage.norm(dir))}</span>지금 있는 기록(${S.records.length + S.worlds.length}개)을 새 폴더로 복사할까요? 원래 폴더의 파일은 그대로 남아요.`,
        actions: [{ label: '취소', cancel: true, fn: () => res('cancel') }, { label: '복사 없이 바꾸기', fn: () => res('switch') }, { label: '복사하고 바꾸기', primary: true, fn: () => res('copy') }],
      }));
      if (choice === 'cancel') return;
      await S.flush();
      if (choice === 'copy') await S.copyAllTo(target);
      state.settings.dataDir = FN.storage.norm(dir); state.note = ''; await saveSettings();
      S = FN.store.create(target); await S.load();
      toast('저장 폴더를 바꿨어요'); render();
    } catch (e) { toast('폴더를 바꾸지 못했어요: ' + (e.message || e)); }
  }

  // ---------- 클릭 처리 ----------
  document.addEventListener('click', async (e) => {
    const nav = e.target.closest('[data-nav]');
    const act = e.target.closest('[data-action]');
    try {
      if (act && (!nav || act.contains(nav) || !nav.contains(act))) { await onAction(act, e); return; }
      if (nav) { const k = nav.dataset.nav; await go(k === 'new' ? 'list' : k, k === 'list' ? {} : {}); }
    } catch (err) { console.error(err); toast('문제가 생겼어요: ' + (err.message || err)); }
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('[role=button]') && !t.matches('button')) { e.preventDefault(); t.click(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.view === 'edit') { e.preventDefault(); saveNow(); return; }
    if ((e.ctrlKey || e.metaKey) && state.view === 'edit' && t.id === 'ed-body') {
      if (e.key.toLowerCase() === 'b') { e.preventDefault(); applyFmt('bold'); } else if (e.key.toLowerCase() === 'i') { e.preventDefault(); applyFmt('italic'); }
    }
    if (e.key === '/' && state.view === 'list' && !t.matches('input,textarea,select') && !$('.modal')) { e.preventDefault(); const q = $('#q'); if (q) q.focus(); }
  });
  document.addEventListener('input', (e) => {
    const t = e.target, r = rec();
    if (t.id === 'ed-title' && r) { r.title = t.value || '제목 없음'; markDirty(); }
    else if (t.id === 'ed-body' && r) { r.body = t.value; $('#ed-count').textContent = r.body.length.toLocaleString(); markDirty(); }
    else if (t.id === 'q') { state.q = t.value; refreshCards(); }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('select[data-world]')) { const w = S.world(t.dataset.world); w.theme = t.value; await S.saveWorld(w); toast('테마를 지정했어요'); renderSettings(); }
    else if (t.id === 'import-file' && t.files[0]) { const f = t.files[0]; t.value = ''; await importBackup(f); }
  });
  window.addEventListener('beforeunload', () => { if (dirty) saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) saveNow(); });

  const REPO = 'notmetho404/fieldnotes';
  let APP_VERSION = '0.1.1';
  const newer = (a, b) => { const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  async function checkUpdate() {
    const T = window.__TAURI__;
    try {
      toast('업데이트를 확인하는 중…');
      if (!env.isAndroid && T && T.updater) {
        const u = await T.updater.check();
        if (!u) { toast('이미 최신 버전이에요'); return; }
        if (!(await confirmBox('새 버전이 있어요', `${u.version} 버전을 설치할까요? 기록은 그대로 남고, 설치가 끝나면 앱이 다시 시작돼요.`, '업데이트'))) return;
        toast('내려받는 중이에요…');
        await u.downloadAndInstall();
        toast('설치했어요. 다시 시작할게요');
        await T.process.relaunch();
        return;
      }
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error('업데이트 정보를 가져오지 못했어요 (' + r.status + ')');
      const rel = await r.json();
      if (!newer(rel.tag_name, APP_VERSION)) { toast('이미 최신 버전이에요'); return; }
      const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
      if (!(await confirmBox('새 버전이 있어요', `${rel.tag_name} 버전의 설치 파일을 내려받을까요? 받은 파일을 눌러 설치하면 기록은 그대로 남아요.`, '받으러 가기'))) return;
      const url = apk ? apk.browser_download_url : rel.html_url;
      if (T && T.opener) await T.opener.openUrl(url); else window.open(url, '_blank');
    } catch (e) { toast('업데이트 확인에 실패했어요: ' + (e && e.message ? e.message : e)); }
  }
  async function onAction(el, ev) {
    const d = el.dataset, a = d.action;
    switch (a) {
      case 'new-world': { const w = await createWorld(); if (w) render(); break; }
      case 'seed': { const w = await S.seedSample(); toast('예시 세계관을 넣었어요. 마음껏 지우거나 고쳐도 돼요'); render(); break; }
      case 'open-world': await go('list', { worldId: d.id, filter: 'all' }); break;
      case 'pick-world': { const r = await pickWorld(); if (r === '__new') { const w = await createWorld(); if (w) await go('list', { worldId: w.id, filter: 'all' }); } else if (r) await go('list', { worldId: r, filter: 'all' }); break; }
      case 'filter': state.filter = d.f; state.tag = ''; state.q = ''; if (state.view === 'edit') await go('list'); else render(); break;
      case 'tag': state.tag = d.t === state.tag ? '' : d.t; renderList(); break;
      case 'sort': state.sort = SORTS[(SORTS.indexOf(state.sort) + 1) % SORTS.length]; renderList(); break;
      case 'new-record': await createRecord(); break;
      case 'open-record': { const r = S.record(d.id); if (r) { state.preview = false; await go('edit', { worldId: r.world, recordId: r.id }); } break; }
      case 'back-list': await go('list'); break;
      case 'toggle-fav': { const r = S.record(d.id); if (!r) break; r.fav = !r.fav; await S.saveRecord(r); if (state.view === 'edit') renderEdit(); else renderList(); break; }
      case 'save-now': dirty = true; await saveNow(); toast('저장했어요'); break;
      case 'rm-tag': { const r = rec(); r.tags = r.tags.filter((x) => x !== d.t); markDirty(); await saveNow(); renderEdit(); break; }
      case 'add-tag': await addTags(); break;
      case 'set-type': { const r = rec(); if (r.type !== d.t) { r.type = d.t; markDirty(); await saveNow(); renderEdit(); } break; }
      case 'fmt': applyFmt(d.k); break;
      case 'toggle-preview': state.preview = !state.preview; renderEdit(); break;
      case 'link': await linkRecord(); break;
      case 'unlink': { const r = rec(), o = S.record(d.id); if (o) { await S.unlink(r, o); renderEdit(); } break; }
      case 'pick-theme': {
        const w = world(); const items = themeItems.map(([v, l]) => [v, l]);
        modal({ eyebrow: 'WORLD THEME', title: '이 세계관의 테마', lead: `‘${esc(w.title)}’을 열 때 적용돼요. ‘기본’은 설정의 기본 테마를 따라요.`, html: segHtml('theme', items, w.theme), actions: [{ label: '취소', cancel: true }, { label: '적용', primary: true, fn: async (box) => { w.theme = segVal(box, 'theme'); await S.saveWorld(w); render(); } }] });
        break;
      }
      case 'world-menu': {
        const w = world(); const k = await menuSheet(w.title, [['edit', '세계관 정보 수정'], ['theme', '이 세계관 테마 바꾸기'], ['copy', '세계관 전체를 텍스트로 복사'], ['del', '세계관 삭제 (휴지통으로)', true]]);
        if (k === 'edit') { const f = await worldForm(w); if (f) { Object.assign(w, { title: f.title.trim() || w.title, desc: f.desc, status: f.status, theme: f.theme, tags: f.tags }); await S.saveWorld(w); render(); toast('저장했어요'); } }
        else if (k === 'theme') await onAction({ dataset: { action: 'pick-theme' } });
        else if (k === 'copy') { try { await copyText(S.worldAsText(w)); toast('세계관 전체를 복사했어요'); } catch (err) { toast(err.message); } }
        else if (k === 'del') {
          const n = S.recordsOf(w.id).length;
          if (await confirmBox('세계관을 삭제할까요?', `‘${esc(w.title)}’과 안에 있는 기록 ${n}개가 _trash 폴더로 옮겨져요. 파일은 남아 있어서 필요하면 직접 되돌릴 수 있어요.`, '삭제', true)) { await S.removeWorld(w); state.worldId = null; toast('휴지통으로 옮겼어요'); await go('home'); }
        }
        break;
      }
      case 'record-menu': {
        const r = rec(); const k = await menuSheet(r.title, [['copy', '마크다운으로 복사 (제목+태그+본문)'], ['body', '본문만 복사'], ['del', '이 기록 삭제 (휴지통으로)', true]]);
        if (k === 'copy' || k === 'body') { try { await copyText(k === 'copy' ? S.asText(r, true) : r.body); toast('복사했어요'); } catch (err) { toast(err.message); } }
        else if (k === 'del' && (await confirmBox('기록을 삭제할까요?', `‘${esc(r.title)}’이 _trash 폴더로 옮겨져요.`, '삭제', true))) { dirty = false; await S.removeRecord(r); state.recordId = null; toast('휴지통으로 옮겼어요'); await go('list'); }
        break;
      }
      case 'goto-sec': { const el = document.getElementById(d.sec); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); document.querySelectorAll('#screen-settings .side-nav button').forEach((b) => b.classList.toggle('selected', b.dataset.sec === d.sec)); break; }
      case 'check-update': await checkUpdate(); break;
      case 'set-theme': state.settings.theme = d.t; await saveSettings(); render(); break;
      case 'toggle-perworld': state.settings.perWorld = state.settings.perWorld === false; await saveSettings(); render(); break;
      case 'export': await exportBackup(); break;
      case 'import': $('#import-file').click(); break;
      case 'pick-folder': await pickFolder(); break;
    }
  }

  // ---------- 시작 ----------
  async function boot() {
    try {
      try { if (window.__TAURI__ && window.__TAURI__.app) APP_VERSION = await window.__TAURI__.app.getVersion(); } catch (e) {}
      settingsIO = await FN.storage.settingsIO();
      Object.assign(state.settings, await settingsIO.load());
      let opened;
      try { opened = await FN.storage.open(state.settings); }
      catch (e) { opened = { backend: FN.storage.memBackend(), note: `파일 저장소를 열지 못해 임시 저장소를 쓰고 있어요(${e.message || e}). 이 상태로는 기록이 유지되지 않을 수 있어요.` }; }
      state.note = opened.note;
      S = FN.store.create(opened.backend); await S.load();
      history.replaceState({ v: 'home', w: null, r: null }, '');
      render();
      if (state.note) toast('저장 폴더 문제가 있어요. 설정에서 확인해 주세요');
    } catch (e) {
      $('#screen-home').innerHTML = `<div class="home-content"><div class="empty"><strong>앱을 시작하지 못했어요</strong>${esc(e.message || String(e))}</div></div>`;
      console.error(e);
    }
  }
  window.__FN__ = { state, get store() { return S; }, go, render };
  boot();
})();
