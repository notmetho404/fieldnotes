/* FIELDNOTES — 데이터 관리 (세계관·기록 불러오기/저장/삭제/연결/검색/백업)
   파일 구조:
     worlds/<제목>__<id>.md     세계관
     records/<제목>__<id>.md    기록(세계 설정 / 캐릭터 / 아이디어)
     _trash/                    삭제한 파일(복구용)                                    */
(function (G) {
  const FN = (G.FN = G.FN || {});
  const { parse, serialize } = FN.md;

  const TYPES = ['world', 'character', 'idea'];
  const TYPE_LABEL = { world: 'WORLD', character: 'CHAR', idea: 'IDEA' };
  const TYPE_KO = { world: '세계 설정', character: '캐릭터', idea: '아이디어' };
  const STATUS = ['ongoing', 'draft', 'done'];
  const STATUS_KO = { ongoing: '진행중', draft: '초안', done: '완료' };
  const THEMES = ['sky', 'deep', 'space'];

  const now = () => new Date().toISOString();
  const rid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  function safeName(title) {
    let s = String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).trim();
    s = s.replace(/[. ]+$/, '');
    return s || '제목없음';
  }
  const fileOf = (dir, title, id) => `${dir}/${safeName(title)}__${id}.md`;
  const uniq = (a) => [...new Set((a || []).map((x) => String(x).trim()).filter(Boolean))];

  function create(backend) {
    const S = {
      backend,
      worlds: [],
      records: [],
      skipped: [],
      sync: { deleted: {}, last: '' },   // 동기화용: 지운 항목 표시와 마지막 동기화 시각 (_sync.json)
      _q: Promise.resolve(),
    };

    // 파일 쓰기는 한 줄로 순서대로(동시에 쓰다 꼬이는 것 방지)
    S.enqueue = (fn) => {
      const p = S._q.then(fn, fn);
      S._q = p.catch(() => {});
      return p;
    };
    S.flush = () => S._q;

    // ---------- 읽기 ----------
    function toWorld(meta, body, file) {
      return {
        id: String(meta.id), title: String(meta.title || '제목 없음'), desc: String(meta.desc || ''),
        status: STATUS.includes(meta.status) ? meta.status : 'draft',
        tags: uniq(meta.tags), theme: THEMES.includes(meta.theme) ? meta.theme : 'default',
        created: String(meta.created || now()), updated: String(meta.updated || meta.created || now()),
        body: body || '', _file: file, _extra: pickExtra(meta, ['id', 'title', 'desc', 'status', 'tags', 'theme', 'created', 'updated']),
      };
    }
    function toRecord(meta, body, file) {
      return {
        id: String(meta.id), world: String(meta.world || ''), type: TYPES.includes(meta.type) ? meta.type : 'idea',
        title: String(meta.title || '제목 없음'), tags: uniq(meta.tags), links: uniq(meta.links), fav: meta.fav === true,
        created: String(meta.created || now()), updated: String(meta.updated || meta.created || now()),
        body: body || '', _file: file, _extra: pickExtra(meta, ['id', 'world', 'type', 'title', 'tags', 'links', 'fav', 'created', 'updated']),
      };
    }
    function pickExtra(meta, known) {
      const x = {};
      for (const k of Object.keys(meta)) if (!known.includes(k)) x[k] = meta[k];
      return x;
    }

    S.load = async function () {
      S.worlds = []; S.records = []; S.skipped = [];
      const seen = new Set();
      for (const [dir, kind] of [['worlds', 'world'], ['records', 'record']]) {
        for (const name of await backend.list(dir)) {
          if (!name.toLowerCase().endsWith('.md')) continue;
          const rel = `${dir}/${name}`;
          try {
            const { meta, body } = parse(await backend.read(rel));
            if (!meta.id) { S.skipped.push(rel); continue; }
            const key = `${kind}:${meta.id}`;
            const item = kind === 'world' ? toWorld(meta, body, rel) : toRecord(meta, body, rel);
            if (seen.has(key)) {
              // 같은 id 파일이 둘이면(복사해 둔 경우) 더 최근에 수정한 쪽만 사용
              const arr = kind === 'world' ? S.worlds : S.records;
              const i = arr.findIndex((x) => x.id === item.id);
              if (item.updated > arr[i].updated) arr[i] = item;
              continue;
            }
            seen.add(key);
            (kind === 'world' ? S.worlds : S.records).push(item);
          } catch (e) { S.skipped.push(rel); }
        }
      }
      S.worlds.sort((a, b) => a.created.localeCompare(b.created));
      try {
        if (await backend.exists('_sync.json')) {
          const j = JSON.parse(await backend.read('_sync.json'));
          S.sync = { deleted: j && typeof j.deleted === 'object' && j.deleted ? j.deleted : {}, last: String((j && j.last) || '') };
        }
      } catch (e) { S.sync = { deleted: {}, last: '' }; }
      return S;
    };
    S.saveSync = () => S.enqueue(() => backend.write('_sync.json', JSON.stringify(S.sync, null, 1)));

    // ---------- 쓰기 ----------
    function worldMeta(w) {
      return Object.assign({ id: w.id, title: w.title, desc: w.desc, status: w.status, theme: w.theme, tags: w.tags, created: w.created, updated: w.updated }, w._extra || {});
    }
    function recordMeta(r) {
      return Object.assign({ id: r.id, world: r.world, type: r.type, title: r.title, tags: r.tags, links: r.links, fav: r.fav, created: r.created, updated: r.updated }, r._extra || {});
    }
    function persist(item, dir, metaFn) {
      return S.enqueue(async () => {
        const rel = fileOf(dir, item.title, item.id);
        await backend.write(rel, serialize(metaFn(item), item.body));
        if (item._file && item._file !== rel) { try { await backend.remove(item._file); } catch (e) {} }
        item._file = rel;
        if (S.onWrite) S.onWrite();
      });
    }
    function toTrash(item) {
      return S.enqueue(async () => {
        if (!item._file) return;
        try {
          const text = await backend.read(item._file);
          const base = item._file.split('/').pop();
          await backend.write(`_trash/${Date.now().toString(36)}_${base}`, text);
          await backend.remove(item._file);
        } catch (e) {}
        if (S.onWrite) S.onWrite();
      });
    }

    S.world = (id) => S.worlds.find((w) => w.id === id) || null;
    S.record = (id) => S.records.find((r) => r.id === id) || null;
    S.recordsOf = (worldId) => S.records.filter((r) => r.world === worldId);

    S.addWorld = function (o) {
      const t = now();
      const w = toWorld({ id: rid('w'), title: (o.title || '').trim() || '새 세계관', desc: o.desc || '', status: o.status || 'draft', tags: o.tags || [], theme: o.theme || 'default', created: t, updated: t }, o.body || '', '');
      S.worlds.push(w);
      return persist(w, 'worlds', worldMeta).then(() => w);
    };
    S.saveWorld = function (w) { w.updated = now(); return persist(w, 'worlds', worldMeta); };
    S.removeWorld = async function (w) {
      const rs = S.recordsOf(w.id);
      S.worlds = S.worlds.filter((x) => x.id !== w.id);
      S.records = S.records.filter((r) => r.world !== w.id);
      const t = now(); for (const r of rs) S.sync.deleted[r.id] = t; S.sync.deleted[w.id] = t;
      for (const r of rs) await toTrash(r);
      await toTrash(w);
      await S.saveSync();
    };

    S.addRecord = function (o) {
      const t = now();
      const r = toRecord({ id: rid('r'), world: o.world, type: o.type || 'idea', title: (o.title || '').trim() || '제목 없음', tags: o.tags || [], links: [], fav: false, created: t, updated: t }, o.body || '', '');
      S.records.push(r);
      return persist(r, 'records', recordMeta).then(() => r);
    };
    S.saveRecord = function (r) { r.updated = now(); return persist(r, 'records', recordMeta); };
    S.removeRecord = async function (r) {
      S.records = S.records.filter((x) => x.id !== r.id);
      S.sync.deleted[r.id] = now();
      // 다른 기록의 연결에서도 제거
      for (const o of S.records) if (o.links.includes(r.id)) { o.links = o.links.filter((i) => i !== r.id); await S.saveRecord(o); }
      await toTrash(r);
      await S.saveSync();
    };
    S.link = async function (a, b) {
      if (a.id === b.id) return;
      if (!a.links.includes(b.id)) { a.links.push(b.id); await S.saveRecord(a); }
      if (!b.links.includes(a.id)) { b.links.push(a.id); await S.saveRecord(b); }
    };
    S.unlink = async function (a, b) {
      a.links = a.links.filter((i) => i !== b.id); await S.saveRecord(a);
      b.links = b.links.filter((i) => i !== a.id); await S.saveRecord(b);
    };

    // ---------- 조회 ----------
    S.tagsOf = function (worldId) {
      const c = new Map();
      for (const r of S.recordsOf(worldId)) for (const t of r.tags) c.set(t, (c.get(t) || 0) + 1);
      return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
    };
    S.counts = function (worldId) {
      const rs = S.recordsOf(worldId);
      return { all: rs.length, world: rs.filter((r) => r.type === 'world').length, character: rs.filter((r) => r.type === 'character').length, idea: rs.filter((r) => r.type === 'idea').length, fav: rs.filter((r) => r.fav).length };
    };
    // 종류별 번호 (생성 순서 기준: WORLD / 01 …)
    S.indexOf = function (r) {
      const same = S.recordsOf(r.world).filter((x) => x.type === r.type).sort((a, b) => a.created.localeCompare(b.created));
      return same.findIndex((x) => x.id === r.id) + 1;
    };
    S.query = function (worldId, { filter = 'all', tag = '', q = '', sort = 'updated' } = {}) {
      let rs = S.recordsOf(worldId);
      if (filter === 'recent') rs = rs.slice().sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 10);
      if (TYPES.includes(filter)) rs = rs.filter((r) => r.type === filter);
      if (filter === 'fav') rs = rs.filter((r) => r.fav);
      if (tag) rs = rs.filter((r) => r.tags.includes(tag));
      const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
      if (terms.length) {
        rs = rs.filter((r) => {
          const hay = (r.title + '\n' + r.body + '\n' + r.tags.join(' ') + '\n' + TYPE_KO[r.type]).toLowerCase();
          return terms.every((t) => (t.startsWith('#') && t.length > 1 ? r.tags.some((x) => x.toLowerCase().includes(t.slice(1))) : hay.includes(t)));
        });
      }
      const cmp = {
        updated: (a, b) => b.updated.localeCompare(a.updated),
        created: (a, b) => b.created.localeCompare(a.created),
        title: (a, b) => a.title.localeCompare(b.title, 'ko'),
      }[sort] || (() => 0);
      return rs.slice().sort(cmp);
    };

    // ---------- 복사용 텍스트 ----------
    S.asText = function (r, withMeta) {
      const head = `# ${r.title}`;
      const meta = withMeta ? `\n[${TYPE_KO[r.type]}${r.tags.length ? ' · ' + r.tags.map((t) => '#' + t).join(' ') : ''}]\n` : '\n';
      return head + meta + '\n' + r.body.trim() + '\n';
    };
    S.worldAsText = function (w) {
      const rs = S.recordsOf(w.id).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.created.localeCompare(b.created));
      let out = `# ${w.title}\n${w.desc ? '\n' + w.desc + '\n' : ''}`;
      for (const t of TYPES) {
        const g = rs.filter((r) => r.type === t);
        if (!g.length) continue;
        out += `\n## ${TYPE_KO[t]}\n`;
        for (const r of g) out += `\n### ${r.title}\n${r.body.trim()}\n`;
      }
      return out;
    };

    // ---------- 기기 간 동기화용 도구 ----------
    // 동기화 저장소에서의 파일 이름은 id로 고정(제목을 바꿔도 같은 파일)
    S.syncItems = function () {
      const out = [];
      for (const w of S.worlds) out.push({ kind: 'world', id: w.id, path: `worlds/${w.id}.md`, text: serialize(worldMeta(w), w.body) });
      for (const r of S.records) out.push({ kind: 'record', id: r.id, path: `records/${r.id}.md`, text: serialize(recordMeta(r), r.body) });
      return out;
    };
    // 원격에서 받은 파일 하나를 합치기. 반환: added | updated | same | older | tombstoned | bad
    S.mergeRemote = async function (kind, text) {
      let parsed; try { parsed = parse(text); } catch (e) { return 'bad'; }
      if (!parsed.meta.id) return 'bad';
      const incoming = kind === 'world' ? toWorld(parsed.meta, parsed.body, '') : toRecord(parsed.meta, parsed.body, '');
      const tomb = S.sync.deleted[incoming.id];
      if (tomb) { if (tomb >= incoming.updated) return 'tombstoned'; delete S.sync.deleted[incoming.id]; }
      const list = kind === 'world' ? S.worlds : S.records;
      const cur = list.find((x) => x.id === incoming.id);
      const pers = () => (kind === 'world' ? persist(incoming, 'worlds', worldMeta) : persist(incoming, 'records', recordMeta));
      if (!cur) { list.push(incoming); await pers(); if (kind === 'world') S.worlds.sort((a, b) => a.created.localeCompare(b.created)); return 'added'; }
      if (incoming.updated > cur.updated) { incoming._file = cur._file; list[list.indexOf(cur)] = incoming; await pers(); return 'updated'; }
      return incoming.updated === cur.updated ? 'same' : 'older';
    };
    // 다른 기기에서 지운 항목을 이쪽에서도 지우기(이쪽에서 더 늦게 고쳤다면 남겨 둠). 지운 id 목록을 반환
    S.applyRemoteDeletions = async function (del) {
      const gone = [];
      for (const [id, at] of Object.entries(del || {})) {
        const cur = S.sync.deleted[id];
        if (!cur || cur < at) S.sync.deleted[id] = at;
        const w = S.world(id), r = S.record(id), it = w || r;
        if (!it) continue;
        if (it.updated > at) { delete S.sync.deleted[id]; continue; }
        if (w) { S.worlds = S.worlds.filter((x) => x.id !== id); } else { S.records = S.records.filter((x) => x.id !== id); }
        await toTrash(it); gone.push(id);
      }
      return gone;
    };

    // ---------- 백업(zip) ----------
    S.exportZip = async function () {
      await S.flush();
      const zip = new G.JSZip();
      for (const dir of ['worlds', 'records']) {
        for (const name of await backend.list(dir)) {
          if (name.toLowerCase().endsWith('.md')) zip.file(`${dir}/${name}`, await backend.read(`${dir}/${name}`));
        }
      }
      zip.file('README.txt', 'FIELDNOTES 백업 파일입니다. 앱의 설정 > 백업 및 불러오기에서 복원할 수 있고, 압축을 풀어 .md 파일을 직접 열어 볼 수도 있어요.\n');
      return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    };
    S.importZip = async function (data) {
      const zip = await G.JSZip.loadAsync(data);
      const res = { added: 0, updated: 0, skipped: 0, bad: 0 };
      const entries = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
      const items = [];
      for (const name of entries) {
        const m = name.match(/(?:^|\/)(worlds|records)\/([^/]+\.md)$/i);
        if (!m) continue;
        try {
          const { meta, body } = parse(await zip.files[name].async('string'));
          if (!meta.id) { res.bad++; continue; }
          items.push({ kind: m[1] === 'worlds' ? 'world' : 'record', meta, body });
        } catch (e) { res.bad++; }
      }
      // 세계관 먼저
      items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'world' ? -1 : 1));
      for (const it of items) {
        const list = it.kind === 'world' ? S.worlds : S.records;
        const cur = list.find((x) => x.id === String(it.meta.id));
        const incoming = it.kind === 'world' ? toWorld(it.meta, it.body, '') : toRecord(it.meta, it.body, '');
        if (!cur) {
          list.push(incoming);
          await (it.kind === 'world' ? persist(incoming, 'worlds', worldMeta) : persist(incoming, 'records', recordMeta));
          res.added++;
        } else if (incoming.updated > cur.updated) {
          incoming._file = cur._file;
          list[list.indexOf(cur)] = incoming;
          await (it.kind === 'world' ? persist(incoming, 'worlds', worldMeta) : persist(incoming, 'records', recordMeta));
          res.updated++;
        } else res.skipped++;
      }
      S.worlds.sort((a, b) => a.created.localeCompare(b.created));
      return res;
    };

    // ---------- 폴더 옮기기 ----------
    S.copyAllTo = async function (target) {
      let n = 0;
      for (const dir of ['worlds', 'records']) {
        await target.mkdirp(dir);
        for (const name of await backend.list(dir)) {
          if (!name.toLowerCase().endsWith('.md')) continue;
          await target.write(`${dir}/${name}`, await backend.read(`${dir}/${name}`)); n++;
        }
      }
      return n;
    };

    // ---------- 예시 데이터 ----------
    S.seedSample = async function () {
      const w1 = await S.addWorld({ title: '국가경계현상관리원', desc: '딥홀과 잔해종, 경계에 선 사람들의 이야기.', status: 'ongoing', tags: ['센티넬·가이드', '현대판타지'], theme: 'deep' });
      const w2 = await S.addWorld({ title: '광기 저택', desc: '나갈 수 없는 저택. 이성을 잃기 전에 비밀을 찾아야 한다.', status: 'draft', tags: ['미스터리', '호러'], theme: 'sky' });
      const w3 = await S.addWorld({ title: '불시착 지구인 관찰일지', desc: '낯선 행성에 떨어진 인간과 그를 관찰하는 존재들.', status: 'draft', tags: ['SF', '인외'], theme: 'space' });
      const a = await S.addRecord({ world: w1.id, type: 'world', title: '딥홀의 발생과 귀환', tags: ['핵심설정', '딥홀'], body: '## 01. 최초 발생\n2030년, 전 세계에서 47개의 딥홀이 동시에 발생했다. 외부에서 내부로 진입하는 것은 불가능했으며, 내부에서 극소수의 인원만이 귀환했다.\n\n## 02. 귀환자\n귀환자에게서 센티넬과 가이드, 코어의 존재가 확인되었다.\n\n## 03. 추가 기록\n사건의 원인과 내부 환경에 관한 자료는 별도 문서로 정리한다.\n' });
      const b = await S.addRecord({ world: w1.id, type: 'character', title: '윤구월', tags: ['센티넬'], body: '특수대응팀 소속. 프로필, 이능 및 관계 정리.\n\n- 나이:\n- 능력:\n- 관계:\n' });
      const c = await S.addRecord({ world: w1.id, type: 'world', title: '경계원 조직 구조', tags: ['기관'], body: '본원 부서, 대응 체계와 현장 관리 규정.\n' });
      const d = await S.addRecord({ world: w1.id, type: 'idea', title: '잔해종 관측 일지', tags: ['미정'], body: '관측 자료를 기반으로 새로운 사건을 구상 중.\n' });
      await S.addRecord({ world: w2.id, type: 'idea', title: '저택의 첫 번째 규칙', tags: ['미정'], body: '밤 열두 시 이후에는 거울을 보지 않는다.\n' });
      await S.addRecord({ world: w3.id, type: 'character', title: '관찰자 01', tags: ['인외'], body: '지구인을 기록하는 존재. 아직 이름이 없다.\n' });
      await S.link(a, c); await S.link(a, b); await S.link(a, d);
      b.fav = true; await S.saveRecord(b);
      return w1;
    };

    return S;
  }

  FN.store = { create, TYPES, TYPE_LABEL, TYPE_KO, STATUS, STATUS_KO, THEMES, safeName };
})(typeof window !== 'undefined' ? window : globalThis);
