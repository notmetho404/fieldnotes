/* FIELDNOTES — 저장소 백엔드
   - Tauri(윈도우/안드로이드): 폴더 안에 .md 파일로 저장
   - 브라우저(미리보기/테스트): localStorage에 같은 구조로 저장 */
(function (G) {
  const FN = (G.FN = G.FN || {});
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const env = {
    isTauri: !!(G.__TAURI__ && G.__TAURI__.fs),
    isAndroid: /Android/i.test(ua),
  };
  env.canPickFolder = env.isTauri && !env.isAndroid;

  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');

  // ---------- Tauri 파일 백엔드 ----------
  function tauriBackend(root) {
    const fs = G.__TAURI__.fs;
    root = norm(root);
    const abs = (rel) => (rel ? `${root}/${rel}` : root);
    return {
      kind: 'tauri', root,
      async mkdirp(rel) { await fs.mkdir(abs(rel), { recursive: true }); },
      async list(dir) {
        try {
          const ents = await fs.readDir(abs(dir));
          return ents.filter((e) => e.isFile !== false && !e.isDirectory).map((e) => e.name);
        } catch (e) { return []; }
      },
      async exists(rel) { try { return await fs.exists(abs(rel)); } catch (e) { return false; } },
      async read(rel) { return await fs.readTextFile(abs(rel)); },
      async write(rel, text) {
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
        if (dir && !(await this.exists(dir))) await this.mkdirp(dir);
        await fs.writeTextFile(abs(rel), text);
      },
      async remove(rel) { await fs.remove(abs(rel)); },
    };
  }

  // ---------- 브라우저(localStorage) 백엔드 ----------
  function memBackend(store, prefix) {
    store = store || G.localStorage;
    prefix = prefix || 'fn:f:';
    const keys = () => { const k = []; for (let i = 0; i < store.length; i++) { const x = store.key(i); if (x && x.startsWith(prefix)) k.push(x); } return k; };
    return {
      kind: 'browser', root: '(브라우저 저장소)',
      async mkdirp() {},
      async list(dir) {
        const p = prefix + dir + '/';
        return keys().filter((k) => k.startsWith(p) && !k.slice(p.length).includes('/')).map((k) => k.slice(p.length));
      },
      async exists(rel) { return store.getItem(prefix + rel) !== null; },
      async read(rel) { const v = store.getItem(prefix + rel); if (v === null) throw new Error('not found: ' + rel); return v; },
      async write(rel, text) { store.setItem(prefix + rel, text); },
      async remove(rel) { store.removeItem(prefix + rel); },
    };
  }

  // ---------- 설정 저장(settings.json) ----------
  async function settingsIO() {
    if (!env.isTauri) {
      return {
        async load() { try { return JSON.parse(G.localStorage.getItem('fn:settings') || '{}'); } catch (e) { return {}; } },
        async save(s) { G.localStorage.setItem('fn:settings', JSON.stringify(s)); },
      };
    }
    const T = G.__TAURI__;
    const dir = norm(await T.path.appDataDir());
    const file = dir + '/settings.json';
    return {
      async load() { try { return JSON.parse(await T.fs.readTextFile(file)); } catch (e) { return {}; } },
      async save(s) { try { await T.fs.mkdir(dir, { recursive: true }); } catch (e) {} await T.fs.writeTextFile(file, JSON.stringify(s, null, 2)); },
    };
  }

  // 기본 저장 위치: 문서 폴더\FIELDNOTES (찾을 수 없으면 앱 데이터 폴더)
  async function defaultRoot() {
    const T = G.__TAURI__;
    if (!env.isAndroid) {
      try { const d = await T.path.documentDir(); if (d) return { root: norm(d) + '/FIELDNOTES', fallback: false }; } catch (e) { /* 아래로 */ }
    }
    return { root: norm(await T.path.appDataDir()) + '/FIELDNOTES', fallback: !env.isAndroid };
  }

  // 설정에 저장된 폴더 → 안 되면 기본 폴더 → 그것도 안 되면 브라우저 저장소
  async function open(settings) {
    if (!env.isTauri) return { backend: memBackend(), note: '' };
    const tryRoot = async (r) => {
      const b = tauriBackend(r);
      await b.mkdirp('');
      await b.mkdirp('worlds'); await b.mkdirp('records');
      return b;
    };
    if (settings.dataDir) {
      try { return { backend: await tryRoot(settings.dataDir), note: '' }; }
      catch (e) { /* 지정한 폴더를 못 열면 기본 폴더로 */ }
    }
    const def = await defaultRoot();
    const b = await tryRoot(def.root);
    let note = '';
    if (settings.dataDir) note = `지정한 폴더를 열 수 없어 기본 폴더(${def.root})를 사용해요.`;
    else if (def.fallback) note = `문서 폴더를 찾지 못해 앱 데이터 폴더(${def.root})에 저장해요.`;
    return { backend: b, note };
  }

  FN.storage = { env, tauriBackend, memBackend, settingsIO, open, defaultRoot, norm };
})(typeof window !== 'undefined' ? window : globalThis);
