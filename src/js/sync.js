/* FIELDNOTES — 기기 간 동기화 (GitHub 비공개 저장소)
   - 저장소 안에는 worlds/<id>.md, records/<id>.md, deleted.json 이 들어가요.
   - 같은 기록이 양쪽에서 달라졌으면 수정 시각이 더 최근인 쪽이 남아요.
   - 한 기기에서 지운 항목은 deleted.json에 표시되어 다른 기기에서도 _trash로 옮겨져요.
   - 파일은 한 번의 커밋으로 올려요(Git Data API). */
(function (G) {
  const FN = (G.FN = G.FN || {});

  const enc = (t) => new TextEncoder().encode(t);
  async function gitBlobSha(text) {
    const body = enc(text);
    const head = enc(`blob ${body.length}\0`);
    const all = new Uint8Array(head.length + body.length); all.set(head, 0); all.set(body, head.length);
    const h = new Uint8Array(await G.crypto.subtle.digest('SHA-1', all));
    return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const fromB64 = (b64) => { const bin = G.atob(String(b64).replace(/\s/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); };

  function friendly(e, step) {
    const st = e && e.status;
    if (st === 401) return '토큰이 맞지 않거나 만료됐어요. 새 토큰을 만들어 다시 넣어 주세요.';
    if (st === 403) return '이 토큰으로는 저장소에 접근할 수 없어요. 토큰 권한(Contents: Read and write)을 확인해 주세요.';
    if (st === 404) return step === 'ref' ? '저장소나 브랜치를 찾지 못했어요. 저장소 이름(예: 아이디/이름)과 토큰이 그 저장소를 가리키는지 확인해 주세요.' : '저장소를 찾지 못했어요. 이름과 토큰 권한을 확인해 주세요.';
    if (st === 409) return '저장소가 비어 있어요. GitHub에서 “Add a README file”을 체크해 만든 저장소를 써 주세요.';
    if (e && e.name === 'TypeError') return '인터넷에 연결되지 않았어요.';
    return (e && e.message) || String(e);
  }

  async function run(S, cfg, opt) {
    opt = opt || {};
    const f = opt.fetch || G.fetch.bind(G);
    const repo = String(cfg.repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const branch = String(cfg.branch || 'main').trim() || 'main';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('저장소 이름을 “아이디/저장소이름” 모양으로 적어 주세요.');
    if (!cfg.token) throw new Error('토큰을 넣어 주세요.');
    const base = `https://api.github.com/repos/${repo}`;
    let step = '';
    const api = async (method, p, body) => {
      const r = await f(base + p, {
        method,
        headers: Object.assign({ Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!r.ok) { const e = new Error('GitHub 응답 ' + r.status); e.status = r.status; throw e; }
      return r.status === 204 ? null : r.json();
    };
    const blobText = async (sha) => fromB64((await api('GET', `/git/blobs/${sha}`)).content);
    const pool = async (arr, n, fn) => { const q = arr.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); };

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await S.flush();
        step = 'ref';
        const ref = await api('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
        step = '';
        const headSha = ref.object.sha;
        const commit = await api('GET', `/git/commits/${headSha}`);
        const tree = await api('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
        if (tree.truncated) throw new Error('저장소의 파일이 너무 많아요.');
        const remote = new Map();
        for (const e of tree.tree) if (e.type === 'blob') remote.set(e.path, e.sha);

        const sum = { added: 0, updated: 0, removedHere: 0, pushed: 0, removedThere: 0, changed: new Set() };

        // 1) 지운 항목 표시 합치기
        let rdel = {};
        if (remote.has('deleted.json')) { try { rdel = JSON.parse(await blobText(remote.get('deleted.json'))) || {}; } catch (e) { rdel = {}; } }
        const gone = await S.applyRemoteDeletions(rdel);
        for (const id of gone) { sum.removedHere++; sum.changed.add(id); }

        // 2) 받기: 내용이 다른 원격 파일만 내려받아 합치기
        const localSha = new Map();
        for (const it of S.syncItems()) localSha.set(it.path, await gitBlobSha(it.text));
        const todo = [];
        for (const [path, sha] of remote) {
          const m = path.match(/^(worlds|records)\/[^/]+\.md$/);
          if (m && localSha.get(path) !== sha) todo.push({ path, sha, kind: m[1] === 'worlds' ? 'world' : 'record' });
        }
        todo.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'world' ? -1 : 1));
        const pulled = new Set(), tomb = new Set();
        const texts = new Map();
        await pool(todo, 6, async (t) => { texts.set(t.path, await blobText(t.sha)); });
        for (const t of todo) {
          const r = await S.mergeRemote(t.kind, texts.get(t.path));
          const id = t.path.replace(/^.*\//, '').replace(/\.md$/, '');
          if (r === 'added') { sum.added++; pulled.add(id); sum.changed.add(id); }
          else if (r === 'updated') { sum.updated++; pulled.add(id); sum.changed.add(id); }
          else if (r === 'same') pulled.add(id);
          else if (r === 'tombstoned') tomb.add(t.path);
        }

        // 3) 올리기: 이쪽이 더 최신이거나 원격에 없는 것
        const changes = [];
        for (const it of S.syncItems()) {
          if (pulled.has(it.id)) continue;
          const sha = await gitBlobSha(it.text);
          if (remote.get(it.path) !== sha) changes.push({ path: it.path, text: it.text });
        }
        sum.pushed = changes.length;
        // 지운 항목이 원격에 남아 있으면 지우기
        const delPaths = [];
        for (const path of remote.keys()) {
          const m = path.match(/^(?:worlds|records)\/([^/]+)\.md$/);
          if (m && S.sync.deleted[m[1]] && !S.world(m[1]) && !S.record(m[1])) delPaths.push(path);
        }
        for (const p of tomb) if (!delPaths.includes(p)) delPaths.push(p);
        sum.removedThere = delPaths.length;

        // deleted.json 갱신
        const merged = Object.assign({}, rdel);
        for (const [id, at] of Object.entries(S.sync.deleted)) if (!merged[id] || merged[id] < at) merged[id] = at;
        const delText = JSON.stringify(Object.fromEntries(Object.entries(merged).sort()), null, 1) + '\n';
        const delChanged = Object.keys(merged).length > 0 && (!remote.has('deleted.json') || remote.get('deleted.json') !== (await gitBlobSha(delText)));
        if (delChanged) changes.push({ path: 'deleted.json', text: delText });

        if (changes.length || delPaths.length) {
          const entries = [];
          await pool(changes, 6, async (c) => {
            const b = await api('POST', '/git/blobs', { content: c.text, encoding: 'utf-8' });
            entries.push({ path: c.path, mode: '100644', type: 'blob', sha: b.sha });
          });
          for (const p of delPaths) entries.push({ path: p, mode: '100644', type: 'blob', sha: null });
          const nt = await api('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entries });
          const msg = `FIELDNOTES sync: ${sum.pushed} 올림, ${delPaths.length} 삭제 (${new Date().toISOString()})`;
          const nc = await api('POST', '/git/commits', { message: msg, tree: nt.sha, parents: [headSha] });
          await api('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: nc.sha, force: false });
        }

        S.sync.last = new Date().toISOString();
        await S.saveSync();
        await S.flush();
        sum.changed = [...sum.changed];
        return sum;
      } catch (e) {
        // 그 사이 다른 기기가 먼저 올렸다면(422) 처음부터 한 번 더
        if (e && e.status === 422 && attempt < 2) continue;
        const err = new Error(friendly(e, step)); err.status = e && e.status; throw err;
      }
    }
  }

  // 설정 화면의 “연결 확인”: 읽기만 해서 접근 가능한지 본다
  async function check(cfg, opt) {
    const f = (opt && opt.fetch) || G.fetch.bind(G);
    const repo = String(cfg.repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('저장소 이름을 “아이디/저장소이름” 모양으로 적어 주세요.');
    const r = await f(`https://api.github.com/repos/${repo}`, { headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' } });
    if (!r.ok) { const e = new Error(); e.status = r.status; throw new Error(friendly(e, 'ref')); }
    const j = await r.json();
    return { private: !!j.private, branch: j.default_branch };
  }

  FN.sync = { run, check, gitBlobSha };
})(typeof window !== 'undefined' ? window : globalThis);
