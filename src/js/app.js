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
    settings: { theme: 'deep', perWorld: true, dataDir: '', lastBackup: '', panel: 'glass', wallpaper: '', sync: { repo: '', token: '', branch: 'main', auto: true } }, note: '',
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

  // ---------- 아이콘 ----------
  const IC = {
    home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    edit: '<path d="m13 5 6 6M4 20l5-1L21 7l-5-5L4 14z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="m10 2-1 3-3 1-3-1-2 4 3 2v3l-2 2 2 4 3-1 3 1 1 2h4l1-3 3-1 2 1 2-4-3-2v-3l2-2-2-4-3 1-3-1-1-2z" transform="translate(1 1) scale(.92)"/>',
    book: '<path d="M12 5v15M3 4h4a5 5 0 0 1 5 2 5 5 0 0 1 5-2h4v15h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    spark: '<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10C8 11 11 8 12 2z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    ur: '<path d="M6 18 18 6M7 6h11v11"/>',
    right: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    link: '<path d="m10 14 4-4m-7 7-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m4 0 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0" transform="translate(2 0) scale(.85)"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
    down: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    up: '<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  };
  const ic = (n) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
  const COLORS = ['mint', 'violet', 'blue', 'amber'];
  const TYPE_ICON = { world: 'book', character: 'user', idea: 'spark' };
  const TYPE_COLOR = { world: 'mint', character: 'violet', idea: 'amber' };
  const WEEKDAY = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function applyAppearance() {
    shell.dataset.panel = state.settings.panel === 'solid' ? 'solid' : 'glass';
    if (state.settings.wallpaper) shell.style.setProperty('--photo', `url("${state.settings.wallpaper}")`);
    else shell.style.removeProperty('--photo');
  }
  function render() {
    shell.dataset.view = state.view;
    shell.dataset.theme = effectiveTheme();
    applyAppearance();
    const nav = [['home', 'home', '홈'], ['list', 'grid', '기록']];
    if (state.view === 'edit' && rec()) nav.push(['edit', 'edit', '편집']);
    nav.push(['settings', 'gear', '설정']);
    $('#app-nav').innerHTML = nav.map(([k, i, l]) => `<button type="button" class="nav-item${k === state.view ? ' is-active' : ''}" data-nav="${k}" aria-label="${l}">${ic(i)}<span>${l}</span></button>`).join('');
    const mob = [['home', 'home', '홈'], ['list', 'grid', '기록'], ['new', 'plus', '새 기록'], ['settings', 'gear', '설정']];
    $('#mobile-nav').innerHTML = mob.map(([k, i, l]) => `<button type="button" class="nav-item${k === state.view || (k === 'list' && state.view === 'edit') ? ' is-active' : ''}" ${k === 'new' ? 'data-action="new-record"' : `data-nav="${k}"`}>${ic(i)}<span>${l}</span></button>`).join('');
    ({ home: renderHome, list: renderList, edit: renderEdit, settings: renderSettings })[state.view]();
  }

  // ---------- 홈 ----------
  function renderHome() {
    const ws = S.worlds, all = S.records;
    const nChar = all.filter((r) => r.type === 'character').length;
    const linked = all.filter((r) => r.links && r.links.length).length;
    const pct = all.length ? Math.round((linked / all.length) * 100) : 0;
    const latest = [...all].sort((a, b) => b.updated.localeCompare(a.updated))[0];
    const lastW = (state.settings.lastWorld && S.world(state.settings.lastWorld)) || ws[0];
    const now = new Date();
    const when = (iso) => { const d = new Date(iso); const same = d.toDateString() === now.toDateString(); return `${same ? '오늘' : fmtMD(iso)} ${fmtHM(d)}`; };
    const focusAttr = latest ? `data-action="open-record" data-id="${esc(latest.id)}"` : 'data-action="new-record"';
    const focus = `<button type="button" class="panel widget focus-widget" ${focusAttr}><div class="widget-head"><span class="eyebrow">CONTINUE WRITING</span>${ic('ur')}</div>
      <div class="focus-title"><span class="tag">${latest ? '최근 작업' : '시작하기'}</span><h2>${latest ? esc(latest.title) : '첫 기록을<br>써 볼까요?'}</h2><p>${latest ? '마지막 수정 · ' + when(latest.updated) : '아직 이야기가 비어 있어요'}</p></div>
      <div class="focus-bottom"><span class="small">${latest ? '이어서 작성하기' : '새 기록 만들기'}</span>${ic('right')}</div></button>`;
    const quick = `<div class="quick-widget"><span class="eyebrow">QUICK ACCESS</span>
      <button type="button" class="panel quick-action" data-action="open-filter" data-f="all">${ic('book')}<span>세계관</span></button>
      <button type="button" class="panel quick-action" data-action="open-filter" data-f="character">${ic('user')}<span>캐릭터</span></button>
      <button type="button" class="panel quick-action" data-action="open-filter" data-f="idea">${ic('spark')}<span>아이디어</span></button>
      <button type="button" class="panel quick-action" data-action="new-record">${ic('plus')}<span>빠른 메모</span></button>
      <button type="button" class="panel quick-action" data-nav="settings">${ic('gear')}<span>환경 설정</span>${ic('right')}</button></div>`;
    const recent = lastW ? `<div class="panel recent-widget" role="button" tabindex="0" data-action="open-world" data-id="${esc(lastW.id)}">${ic('clock')}<div><small>RECENTLY OPENED</small><h3>${esc(lastW.title)} · 세계관</h3></div><span class="go">${ic('right')}</span></div>` : '';
    const cards = ws.map((w, i) => {
      const c = S.counts(w.id);
      return `<div class="card world-card" role="button" tabindex="0" data-action="open-world" data-id="${esc(w.id)}">
        <div class="world-symbol ${COLORS[i % 4]}"><span>${esc([...(w.title.trim() || '?')][0])}</span><small>${p2(i + 1)}</small></div>
        <div class="world-info"><h3>${esc(w.title)}</h3><p>${esc(w.desc || '아직 소개가 없어요')}</p><div class="world-count"><span>인물 ${p2(c.character)}</span><span>기록 ${p2(c.all)}</span>${chip(w.theme) ? `<span>${esc(THEME_KO[w.theme])}</span>` : ''}</div></div><span class="go">${ic('ur')}</span></div>`;
    }).join('');
    const empty = `<div class="empty"><strong>아직 기록이 없어요</strong>세계관 없이 바로 메모부터 써도 돼요. 기록이 늘면 세계관으로 묶을 수 있어요.<div class="row"><button type="button" class="button primary" data-action="new-record">${ic('plus')} 첫 메모 쓰기</button><button type="button" class="button" data-action="new-world">새 세계관</button><button type="button" class="button" data-action="seed">예시 세계관 넣어 보기</button></div></div>`;
    $('#screen-home').innerHTML = `<div class="home-heading"><div><span class="eyebrow">PERSONAL CREATIVE DESK / 01</span><h1>My worlds.</h1><p>생각이 머무는 곳, 나만의 창작 데스크.</p></div><div class="home-date"><small>${WEEKDAY[now.getDay()]} / ${MONTH[now.getMonth()]}</small><b>${p2(now.getDate())}.${p2(now.getMonth() + 1)}</b><small>${now.getFullYear()}</small></div></div>
      <div class="home-grid"><div class="widget-grid">
        <div class="panel widget profile-widget"><div class="profile-line"><div class="profile-mark">F.</div><div><h3>나의 작업실</h3><p>Private archive</p></div></div><div class="stat-row"><div><b>${p2(ws.length)}</b><small>세계관</small></div><div><b>${p2(nChar)}</b><small>캐릭터</small></div><div><b>${p2(all.length)}</b><small>기록</small></div></div></div>
        <div class="panel ring-widget"><span class="eyebrow">LINKED / 01</span><div class="ring" style="--p:${pct}"><div class="ring-inner"><b>${pct}%</b><small>연결 정리</small></div></div><small>${all.length ? `기록 ${linked}/${all.length}개 연결됨` : '기록이 쌓이면 보여요'}</small></div>
        ${focus}${quick}${recent}</div>
      <section class="world-section"><div class="section-heading"><div><small>YOUR COLLECTION / ${p2(ws.length)}</small><h2>나의 세계관</h2></div><button type="button" class="primary" data-action="new-world">${ic('plus')}새 세계관</button></div>
        <div class="world-grid">${ws.length ? cards + `<button type="button" class="new-world" data-action="new-world">${ic('plus')}새로운 세계를 기록하기</button>` : empty}</div></section></div>
      <div class="home-foot"><span>FIELDNOTES / PRIVATE ARCHIVE</span><span>${S.backend.kind === 'tauri' ? 'LOCAL FILES' : 'BROWSER PREVIEW'} · ${effectiveTheme().toUpperCase()}</span></div>`;
  }

  // ---------- 목록 ----------
  function sideItems(c) {
    const it = (k, icon, label, n) => `<button type="button" class="side-item${state.filter === k ? ' selected' : ''}" data-action="filter" data-f="${k}">${icon}<span class="label">${label}</span><b>${p2(n)}</b></button>`;
    return {
      lib: it('all', ic('grid'), '전체 기록', c.all) + it('world', ic('book'), '세계 설정', c.world) + it('character', ic('user'), '캐릭터', c.character) + it('idea', ic('spark'), '아이디어', c.idea),
      coll: it('fav', ic('star'), '즐겨찾기', c.fav) + it('recent', ic('clock'), '최근 기록', Math.min(10, c.all)),
    };
  }
  const sideWorlds = () => `<div class="side-group side-worlds"><small>WORLDS</small>${S.worlds.map((w, i) => `<button type="button" class="side-item${w.id === state.worldId ? ' selected' : ''}" data-action="open-world" data-id="${esc(w.id)}"><i class="dot ${COLORS[i % 4]}"></i><span class="label">${esc(w.title)}</span></button>`).join('')}</div>`;
  function cardsHtml(w) {
    const rs = S.query(w.id, { filter: state.filter, tag: state.tag, q: state.q, sort: state.sort });
    const cards = rs.map((r) => `<div class="card record-card" role="button" tabindex="0" data-action="open-record" data-id="${esc(r.id)}">
        <div class="record-top"><span class="record-icon ${TYPE_COLOR[r.type]}">${ic(TYPE_ICON[r.type])}</span><small>${TYPE_KO[r.type]}</small><span class="spacer"></span><button type="button" class="star${r.fav ? ' on' : ''}" data-action="toggle-fav" data-id="${esc(r.id)}" aria-label="즐겨찾기" aria-pressed="${r.fav}">${r.fav ? '★' : '☆'}</button></div>
        <h3>${esc(r.title)}</h3><p>${esc(plainSnippet(r.body, 70)) || '<span style="opacity:.6">내용 없음</span>'}</p>
        <div class="record-bottom"><div class="tag-row">${r.tags.slice(0, 2).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div><small>${fmtMD(r.updated)}</small></div></div>`).join('');
    const none = !rs.length ? `<div class="empty" style="grid-column:1/-1"><strong>${state.q || state.tag ? '찾는 기록이 없어요' : '아직 기록이 없어요'}</strong>${state.q || state.tag ? '검색어나 태그를 바꿔 보세요.' : '새 기록을 만들어 이 세계관을 채워 보세요.'}</div>` : '';
    return { html: cards + none + `<button type="button" class="new-card" data-action="new-record"><span><b>+</b>새 기록 만들기</span></button>`, n: rs.length };
  }
  function renderList() {
    const w = world(); if (!w) return;
    const c = S.counts(w.id), si = sideItems(c), tags = S.tagsOf(w.id).slice(0, 12);
    const { html, n } = cardsHtml(w);
    const tot = Math.max(1, c.all);
    $('#screen-list').innerHTML = `<div class="page-heading desktop-heading"><div><span class="eyebrow">LIBRARY / ${state.filter.toUpperCase()}</span><h1>${FILTER_LABEL[state.filter]}</h1><span class="heading-index">/ 02</span><p>${esc(w.title)} · 기록 ${c.all}개${w.desc ? ' · ' + esc(w.desc) : ''}</p></div><div class="heading-actions"><button type="button" class="button" data-action="world-menu" aria-label="세계관 메뉴">${ic('dots')}</button><button type="button" class="primary" data-action="new-record">${ic('plus')}새 기록</button></div></div>
      <div class="workspace"><aside class="panel sidebar">
        <div class="side-title"><small>WORKSPACE / ${p2(S.worlds.indexOf(w) + 1)}</small><button type="button" data-action="pick-world"><h3>${esc(w.title)}</h3><span>⌄</span></button></div>
        <div class="side-group"><small>LIBRARY</small>${si.lib}</div>
        <div class="side-group"><small>COLLECTION</small>${si.coll}</div>
        ${sideWorlds()}
        <div class="sidebar-summary"><span class="eyebrow">THIS WORLD</span><b>${c.all}<span> RECORDS</span></b><div class="mini-progress"><i style="flex:${c.world || 0}"></i><i style="flex:${c.character || 0}"></i><i style="flex:${c.idea || 0}"></i></div><small>기록이 모여 하나의 세계가 됩니다.</small></div>
        <button type="button" class="primary side-new" data-action="new-record">${ic('plus')} 새 기록</button></aside>
      <section class="workspace-main"><div class="panel library-controls"><div class="control-heading"><span class="eyebrow">FIND YOUR NOTES</span><small>${c.all} RECORDS</small></div>
        <label class="search-row">${ic('search')}<input id="q" type="search" aria-label="기록 검색" placeholder="제목, 본문, 태그 검색  (#태그)" value="${esc(state.q)}" autocomplete="off"><small>/</small></label>
        <div class="filter-bar"><button type="button" class="tag${state.tag ? '' : ' active'}" data-action="tag" data-t="">전체</button>${tags.map((t) => `<button type="button" class="tag${state.tag === t ? ' active' : ''}" data-action="tag" data-t="${esc(t)}">#${esc(t)}</button>`).join('')}</div></div>
        <div class="widget-section-heading"><div><h2>나의 기록</h2><small id="result-count">${n}개의 기록</small></div><button type="button" class="panel sort-chip" data-action="sort">${SORT_LABEL[state.sort]} ▾</button></div>
        <div class="card-grid" id="cards">${html}</div></section></div>`;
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
    const links = r.links.map((id) => S.record(id)).filter(Boolean);
    const idx = p2(S.indexOf(r));
    const wt = w.theme === 'default' ? state.settings.theme : w.theme;
    $('#screen-edit').innerHTML = `<div class="page-heading desktop-heading"><div><span class="eyebrow">EDITOR / ${TYPE_LABEL[r.type]} NOTE</span><h1>기록 편집</h1><span class="heading-index">/ 03</span><p>${esc(w.title)} / ${TYPE_KO[r.type]} / ${esc(r.title)}</p></div><div class="heading-actions"><button type="button" class="button" data-action="record-menu" aria-label="기록 메뉴">${ic('dots')}</button><button type="button" class="primary" data-action="save-now">저장하기</button></div></div>
      <div class="workspace"><aside class="panel sidebar">
        <div class="side-title"><small>WORKSPACE</small><button type="button" data-action="pick-world"><h3>${esc(w.title)}</h3><span>⌄</span></button></div>
        <div class="side-group"><small>LIBRARY</small>${si.lib}</div>
        ${sideWorlds()}
        <button type="button" class="back-link" data-action="back-list">← ${FILTER_LABEL[state.filter]}로</button>
        <button type="button" class="primary side-new" data-action="new-record">${ic('plus')} 새 기록</button></aside>
      <section class="workspace-main"><div class="editor-layout"><article class="editor-paper"><div class="editor-meta"><small>${TYPE_LABEL[r.type]} · ${fmtYMD(r.created)}</small>
        <input class="editor-title" id="ed-title" aria-label="기록 제목" value="${esc(r.title)}" autocomplete="off" spellcheck="false">
        <div class="tag-row">${r.tags.map((t) => `<button type="button" class="tag" data-action="rm-tag" data-t="${esc(t)}" aria-label="태그 ${esc(t)} 삭제">#${esc(t)} ×</button>`).join('')}<button type="button" class="tag" data-action="add-tag">+ 태그</button></div>
        <div class="editor-submeta"><div class="type-seg" role="radiogroup" aria-label="기록 종류">${TYPES.map((t) => `<button type="button" role="radio" aria-checked="${t === r.type}" class="${t === r.type ? 'on' : ''}" data-action="set-type" data-t="${t}">${TYPE_KO[t]}</button>`).join('')}</div>
          <button type="button" class="tag theme-chip" data-action="pick-theme" title="이 세계관의 테마">THEME · ${wt.toUpperCase()}${w.theme === 'default' ? ' (기본)' : ''} ⌄</button>
          <button type="button" class="star${r.fav ? ' on' : ''}" data-action="toggle-fav" data-id="${esc(r.id)}" aria-label="즐겨찾기" aria-pressed="${r.fav}">${r.fav ? '★' : '☆'}</button></div></div>
        <div class="editor-toolbar" role="toolbar" aria-label="편집 도구">${FMT.map((f) => (f ? `<button type="button" data-action="fmt" data-k="${f[1]}" title="${f[2]}" aria-label="${f[2]}"${state.preview ? ' disabled' : ''}>${f[0]}</button>` : '<i class="toolbar-sep"></i>')).join('')}<span class="toolbar-gap"></span><button type="button" class="${state.preview ? 'on' : ''}" data-action="toggle-preview" style="padding:0 10px">${state.preview ? '✎ 편집' : '◐ 미리보기'}</button></div>
        <div class="editor-body">${state.preview ? `<div class="md-preview">${renderMd(r.body) || '<p style="color:var(--muted)">내용이 없어요.</p>'}</div>` : `<textarea id="ed-body" aria-label="기록 본문" spellcheck="false" placeholder="여기에 자유롭게 적어 보세요. (마크다운 사용 가능)">${esc(r.body)}</textarea>`}</div>
        <div class="editor-bottom"><span><i class="status-dot"></i><span id="ed-status">${dirty ? '입력 중…' : '저장됨 ' + fmtHM(new Date(r.updated))}</span></span><span>MARKDOWN · <span id="ed-count">${r.body.length.toLocaleString()}</span>자</span></div></article>
        <div class="editor-widgets"><aside class="panel linked-panel"><div class="linked-heading"><b>연결된 기록</b>${ic('link')}</div>
          ${links.map((l) => `<div class="linked-wrap"><button type="button" class="linked-card" data-action="open-record" data-id="${esc(l.id)}"><small>${TYPE_KO[l.type]} ↗</small><b>${esc(l.title)}</b></button><button type="button" class="unlink" data-action="unlink" data-id="${esc(l.id)}" aria-label="${esc(l.title)} 연결 해제" title="연결 해제">×</button></div>`).join('') || '<p>아직 연결된 기록이 없어요. 관련 있는 설정이나 인물을 이어 두면 나중에 찾기 쉬워요.</p>'}
          <button type="button" class="button" data-action="link">+ 기록 연결</button></aside>
        <aside class="panel note-info"><span class="eyebrow">NOTE DETAILS / ${idx}</span><h3>기록 정보</h3><div><small>소속 세계관</small><b>${esc(w.title)}</b></div><div><small>분류</small><b>${TYPE_KO[r.type]}</b></div><div><small>수정일</small><b>${fmtYMD(r.updated)}</b></div><div class="note-state"><i class="status-dot"></i> ${STATUS_KO[w.status] || '작성 중'}</div></aside></div></div></section></div>`;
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
    const sy = syncCfgRaw(), connected = !!(sy.repo && sy.token), syncErr = !!syncState.err;
    const syncMsg = syncState.busy ? '동기화 중…' : syncState.err ? syncState.err : connected ? (S.sync.last ? `LAST SYNC / ${fmtYMD(S.sync.last)} ${fmtHM(new Date(S.sync.last))}${syncState.note ? ' · ' + syncState.note : ''}` : '아직 동기화한 적이 없어요') : '아직 연결되지 않았어요';
    const cur = state.settings.theme, per = state.settings.perWorld !== false, solid = state.settings.panel === 'solid', custom = !!state.settings.wallpaper;
    const opt = (t) => `<button type="button" class="theme-option${cur === t ? ' is-selected' : ''}" role="radio" aria-checked="${cur === t}" data-action="set-theme" data-t="${t}"><div class="theme-swatch swatch-${t}">${t.toUpperCase()}.</div><div class="option-title">${THEME_KO[t]} <i class="option-check"></i></div><div class="option-desc">${THEME_DESC[t]}</div></button>`;
    const kind = S.backend.kind;
    const lb = state.settings.lastBackup ? `${fmtYMD(state.settings.lastBackup)} ${fmtHM(new Date(state.settings.lastBackup))}` : '아직 없음';
    $('#screen-settings').innerHTML = `<div class="page-heading desktop-heading"><div><span class="eyebrow">PREFERENCES / PERSONALIZE</span><h1>환경 설정</h1><span class="heading-index">/ 04</span><p>나만의 작업 공간을 꾸며보세요.</p></div></div>
      <div class="settings-wrap">
      <section class="panel settings-panel settings-theme"><h2>기본 테마</h2><p>같은 작업 공간, 다른 분위기. 세계관마다 따로 정하지 않았다면 이 테마를 써요.</p><div class="theme-grid" role="radiogroup" aria-label="기본 테마">${['sky', 'deep', 'space'].map(opt).join('')}</div></section>
      <section class="panel settings-panel settings-display"><h2>작업 화면</h2><p>모든 화면의 배경과 위젯 스타일을 설정합니다.</p>
        <div class="setting-row"><div><strong>패널 스타일</strong><p>위젯을 배경이 비치는 유리처럼(반투명) 또는 꽉 찬 색(불투명)으로 보여요. 팝업과 글쓰기 창은 항상 불투명해요.</p></div><div class="btn-group"><button type="button" class="button${solid ? ' is-on' : ''}" data-action="set-panel" data-p="solid" aria-pressed="${solid}">불투명</button><button type="button" class="button${solid ? '' : ' is-on'}" data-action="set-panel" data-p="glass" aria-pressed="${!solid}">반투명</button></div></div>
        <div class="setting-row"><div><strong>배경 이미지</strong><p>${custom ? '내가 고른 이미지를 모든 테마에 써요.' : '테마별 기본 배경을 써요.'}</p></div><div class="btn-group"><button type="button" class="button" data-action="change-wall">이미지 변경</button>${custom ? '<button type="button" class="button" data-action="reset-wall">기본으로</button>' : ''}</div></div></section>
      <section class="panel settings-panel settings-data"><h2>저장 위치와 백업</h2><p>기록은 세계관마다, 기록마다 .md 파일로 저장돼요. 메모장으로도 열어 볼 수 있어요.</p>
        <div class="path-box">${kind === 'tauri' ? esc(S.backend.root) : '브라우저 저장소 (앱으로 설치하면 파일로 저장돼요)'}</div>
        ${state.note ? `<div class="warn-box">${esc(state.note)}</div>` : ''}
        ${env.isAndroid ? '<div class="warn-box">안드로이드에서는 앱 전용 저장 공간에 저장돼요. <b>앱을 삭제하면 기록도 함께 지워지니</b> 정기적으로 백업해 두세요.</div>' : ''}
        ${env.canPickFolder ? `<div class="setting-row"><div><strong>저장 폴더 바꾸기</strong><p>다른 폴더(예: 클라우드 동기화 폴더)에 저장하고 싶을 때</p></div><button type="button" class="button" data-action="pick-folder">폴더 선택</button></div>` : ''}
        <div class="setting-row"><div><strong>전체 데이터 백업</strong><p>모든 기록을 zip 파일 하나로 내보내기</p></div><button type="button" class="button" data-action="export">${ic('down')}백업</button></div>
        <div class="setting-row"><div><strong>백업 파일 불러오기</strong><p>같은 기록은 더 최근에 수정한 쪽이 남아요. 지워지는 기록은 없어요.</p></div><button type="button" class="button" data-action="import">${ic('up')}불러오기</button><input type="file" id="import-file" accept=".zip,application/zip" class="sr-only" tabindex="-1"></div>
        <div class="backup-info">LAST BACKUP / ${esc(lb)} · 삭제한 기록은 _trash 폴더에 남아 있어요${S.skipped.length ? ` · 읽지 못한 파일 ${S.skipped.length}개` : ''}</div></section>
      <section class="panel settings-panel settings-about" id="sec-about"><span class="eyebrow">YOUR CREATIVE DESK</span><div class="about-mark">F.</div><h2>FIELDNOTES <span id="app-ver" class="mono">${APP_VERSION}</span></h2><p>세계관, 캐릭터, 그리고 아직 쓰지 않은 이야기. .md 파일로 보관하는 개인용 노트예요.</p>
        <div class="setting-row"><div><strong>업데이트</strong><p>${env.isTauri && !env.isAndroid ? '새 버전이 있으면 앱 안에서 바로 설치하고 다시 시작해요' : env.isAndroid ? '새 버전이 있으면 다운로드 페이지를 열어요. 받은 파일을 눌러 설치하면 기록은 그대로 남아요' : '앱으로 설치하면 업데이트를 확인할 수 있어요'}</p></div>${env.isTauri ? '<button type="button" class="button" data-action="check-update">↻ 업데이트 확인</button>' : ''}</div>
        <p class="credit">배경 사진: Daniel Ramirez(하늘), Ivan Bandura(심해), Farzad Mohsenvand(우주) / Unsplash</p>
        <div class="about-footer"><span>FIELDNOTES / PRIVATE ARCHIVE</span><span>${APP_VERSION}</span></div></section>
      <section class="panel settings-panel settings-sync" id="sec-sync"><h2>기기 간 동기화</h2><p>PC와 폰의 기록을 GitHub 비공개 저장소로 맞춰요. 같은 기록이 양쪽에서 달라졌으면 더 최근에 고친 쪽이 남고, 한쪽에서 지운 기록은 다른 쪽에서도 휴지통으로 가요.</p>
        <div class="sync-grid">
          <label class="field"><span>저장소 (아이디/저장소이름)</span><input class="input" id="sync-repo" value="${esc(sy.repo || '')}" placeholder="notmetho404/fieldnotes-data" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
          <label class="field"><span>토큰</span><input class="input" id="sync-token" type="password" value="" placeholder="${sy.token ? '저장돼 있어요 (바꾸려면 새로 입력)' : 'github_pat_…'}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        </div>
        <div class="sync-row"><button type="button" class="button primary" data-action="sync-save">${sy.token ? '저장하고 동기화' : '연결하고 동기화'}</button>${connected ? '<button type="button" class="button" data-action="sync-now">↻ 지금 동기화</button><button type="button" class="button danger" data-action="sync-off">연결 해제</button>' : ''}</div>
        <div class="sync-status${syncErr ? ' err' : ''}" id="sync-status">${esc(syncMsg)}</div>
        ${connected ? `<div class="setting-row"><div><strong>자동 동기화</strong><p>앱을 열 때, 다시 돌아올 때, 글을 저장한 뒤에 알아서 맞춰요</p></div><button type="button" class="button${sy.auto !== false ? ' is-on' : ''}" role="switch" aria-checked="${sy.auto !== false}" data-action="toggle-sync-auto">${sy.auto !== false ? '켜짐' : '꺼짐'}</button></div>` : ''}
        <div class="warn-box">토큰은 이 기기 안(앱 설정 파일)에만 저장돼요. 기록 파일은 GitHub의 <b>비공개</b> 저장소에 .md로 올라가니, 저장소를 공개로 바꾸지 마세요.</div>
        <details class="sync-help"><summary>처음 연결하는 방법</summary><ol>
          <li>GitHub에서 새 저장소를 만들어요. 이름은 자유(예: <b>fieldnotes-data</b>), 공개 범위는 <b>Private</b>, <b>Add a README file</b>은 꼭 체크해요.</li>
          <li>GitHub 오른쪽 위 프로필 → <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>
          <li><b>Repository access</b>는 <b>Only select repositories</b>로 방금 만든 저장소만 고르고, <b>Permissions → Repository permissions → Contents</b>를 <b>Read and write</b>로 해요.</li>
          <li>만든 토큰(github_pat_로 시작)을 복사해 위 칸에 붙여 넣고 저장소 이름과 함께 <b>연결하고 동기화</b>를 눌러요.</li>
          <li>다른 기기에서도 같은 저장소 이름과 토큰을 넣으면 기록이 내려와요. 토큰은 기기마다 같은 걸 써도 돼요.</li>
        </ol></details></section>
      <section class="panel settings-panel settings-worlds"><h2>세계관별 테마</h2><p>세계관마다 다른 분위기를 지정할 수 있어요. 세계관을 열면 지정한 테마로 바뀌고, 지정하지 않은 세계관은 기본 테마를 써요.</p>
        <div class="setting-row"><div><strong>세계관별 테마 사용</strong><p>끄면 모든 세계관에 기본 테마를 써요</p></div><button type="button" class="button${per ? ' is-on' : ''}" role="switch" aria-checked="${per}" data-action="toggle-perworld">${per ? '켜짐' : '꺼짐'}</button></div>
        ${S.worlds.map((w) => `<div class="setting-row"><div><strong>${esc(w.title)}</strong><p>현재 지정: ${w.theme === 'default' ? '기본 테마 사용' : THEME_KO[w.theme]}</p></div><select class="select" data-world="${esc(w.id)}" aria-label="${esc(w.title)} 테마">${themeItems.map(([v, l]) => `<option value="${v}"${w.theme === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`).join('') || '<div class="setting-row"><p>아직 세계관이 없어요.</p></div>'}</section></div>`;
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
    const f = await recordForm(); if (!f) return;
    if (!S.worlds.length) { const w0 = await S.addWorld({ title: '내 메모', desc: '세계관을 따로 만들지 않고 쓴 기록이 모이는 곳' }); state.worldId = w0.id; }
    if (!world()) { state.worldId = (state.settings.lastWorld && S.world(state.settings.lastWorld) ? state.settings.lastWorld : S.worlds[0].id); }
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
  async function setWallpaper(file) {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('이미지를 읽지 못했어요')); img.src = url; });
    const sc = Math.min(1, 1800 / img.width), c = document.createElement('canvas');
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    state.settings.wallpaper = c.toDataURL('image/jpeg', 0.82); await saveSettings(); render(); toast('배경 이미지를 바꿨어요');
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
    else if (t.id === 'wall-file' && t.files[0]) { const f = t.files[0]; t.value = ''; try { await setWallpaper(f); } catch (err) { toast(err.message || '이미지를 바꾸지 못했어요'); } }
  });
  window.addEventListener('beforeunload', () => { if (dirty) saveNow(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { if (dirty) await saveNow(); const c = syncCfg(); if (c && c.auto !== false) runSync(false); }
    else { const c = syncCfg(); if (c && c.auto !== false && Date.now() - lastAutoSync > 45000) runSync(false); }
  });


  // ---------- 기기 간 동기화 ----------
  const syncState = { busy: false, err: '', note: '' };
  let syncTimer = null, lastAutoSync = 0, errToasted = false;
  const syncCfgRaw = () => Object.assign({ repo: '', token: '', branch: 'main', auto: true }, state.settings.sync || {});
  const syncCfg = () => { const c = syncCfgRaw(); return c.repo && c.token ? c : null; };
  function scheduleSync() {
    const c = syncCfg(); if (!c || c.auto === false || syncState.busy) return;
    clearTimeout(syncTimer); syncTimer = setTimeout(() => runSync(false), 20000);
  }
  const refreshSettingsIfIdle = () => { const a = document.activeElement; if (state.view === 'settings' && !(a && a.matches && a.matches('#sync-repo,#sync-token'))) renderSettings(); };
  async function runSync(manual) {
    const c = syncCfg();
    if (!c || !S) { if (manual) toast('먼저 동기화를 연결해 주세요'); return false; }
    if (syncState.busy) return false;
    clearTimeout(syncTimer);
    syncState.busy = true; syncState.err = ''; lastAutoSync = Date.now();
    refreshSettingsIfIdle();
    try {
      if (dirty) await saveNow();
      const r = await FN.sync.run(S, c);
      syncState.note = r.added + r.updated + r.removedHere + r.pushed + r.removedThere ? `받음 ${r.added + r.updated}·올림 ${r.pushed}` : '';
      errToasted = false;
      if (r.changed.length) {
        if (state.view === 'edit') {
          if (!S.record(state.recordId)) { toast('다른 기기에서 지운 기록이에요'); await go('home'); }
          else if (r.changed.includes(state.recordId) && !dirty) render();
        } else if (state.view === 'list' && state.worldId && !S.world(state.worldId)) { await go('home'); }
        else render();
      }
      if (manual) toast(r.added + r.updated + r.removedHere + r.pushed + r.removedThere ? `동기화했어요 · 받음 ${r.added + r.updated + r.removedHere} · 올림 ${r.pushed + r.removedThere}` : '이미 모두 같아요');
      else if (r.changed.length) toast(`다른 기기의 변경 ${r.changed.length}개를 받았어요`);
      return true;
    } catch (e) {
      syncState.err = '동기화하지 못했어요: ' + (e.message || e);
      if (manual || (!errToasted && !/인터넷/.test(e.message || ''))) { errToasted = true; toast(syncState.err); }
      return false;
    } finally {
      syncState.busy = false;
      refreshSettingsIfIdle();
    }
  }
  async function saveSyncSettings() {
    const repo = ($('#sync-repo') || {}).value || '', tokenIn = (($('#sync-token') || {}).value || '').trim();
    const cur = syncCfgRaw();
    const next = { repo: repo.trim(), token: tokenIn || cur.token, branch: cur.branch || 'main', auto: cur.auto !== false };
    if (!next.token) { toast('토큰을 넣어 주세요'); return false; }
    try {
      toast('연결을 확인하는 중…');
      const info = await FN.sync.check(next);
      if (!info.private && !(await confirmBox('이 저장소는 공개예요', '공개 저장소에 올리면 누구나 내 기록을 볼 수 있어요. 비공개로 바꾼 뒤에 연결하는 걸 추천해요. 그래도 계속할까요?', '그래도 연결', true))) return false;
      next.branch = info.branch || 'main';
    } catch (e) { toast(e.message || '연결하지 못했어요'); return false; }
    next.repo = next.repo.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    state.settings.sync = next; await saveSettings();
    return true;
  }

  const REPO = 'notmetho404/fieldnotes';
  let APP_VERSION = '0.1.4';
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
      case 'open-filter': await go('list', { filter: d.f }); break;
      case 'set-panel': state.settings.panel = d.p; await saveSettings(); render(); break;
      case 'change-wall': $('#wall-file').click(); break;
      case 'reset-wall': state.settings.wallpaper = ''; await saveSettings(); render(); toast('기본 배경으로 되돌렸어요'); break;
      case 'sync-save': if (await saveSyncSettings()) await runSync(true); break;
      case 'sync-now': await runSync(true); break;
      case 'sync-off': if (await confirmBox('연결을 해제할까요?', '이 기기에 저장된 토큰이 지워져요. 기록은 이 기기와 GitHub에 그대로 남아요.', '연결 해제')) { state.settings.sync = { repo: '', token: '', branch: 'main', auto: true }; syncState.err = ''; await saveSettings(); renderSettings(); toast('연결을 해제했어요'); } break;
      case 'toggle-sync-auto': { const c = syncCfgRaw(); state.settings.sync = Object.assign(c, { auto: c.auto === false }); await saveSettings(); renderSettings(); break; }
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
      if (env.isAndroid) document.documentElement.classList.add('android');
      try { if (window.__TAURI__ && window.__TAURI__.app) APP_VERSION = await window.__TAURI__.app.getVersion(); } catch (e) {}
      settingsIO = await FN.storage.settingsIO();
      Object.assign(state.settings, await settingsIO.load());
      let opened;
      try { opened = await FN.storage.open(state.settings); }
      catch (e) { opened = { backend: FN.storage.memBackend(), note: `파일 저장소를 열지 못해 임시 저장소를 쓰고 있어요(${e.message || e}). 이 상태로는 기록이 유지되지 않을 수 있어요.` }; }
      state.note = opened.note;
      state.settings.sync = syncCfgRaw();
      S = FN.store.create(opened.backend); await S.load();
      S.onWrite = scheduleSync;
      history.replaceState({ v: 'home', w: null, r: null }, '');
      render();
      { const c = syncCfg(); if (c && c.auto !== false) runSync(false); }
      if (state.note) toast('저장 폴더 문제가 있어요. 설정에서 확인해 주세요');
    } catch (e) {
      $('#screen-home').innerHTML = `<div class="home-grid"><div class="empty"><strong>앱을 시작하지 못했어요</strong>${esc(e.message || String(e))}</div></div>`;
      console.error(e);
    }
  }
  window.__FN__ = { state, get store() { return S; }, go, render };
  boot();
})();
