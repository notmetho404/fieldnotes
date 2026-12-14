// 핵심 로직(마크다운 읽기/쓰기, 저장, 검색, 연결, 백업/복원)을 Node에서 검사합니다. 실행: npm test
import { createRequire } from 'module';
import vm from 'vm'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ctx = { console, JSZip: require('jszip'), crypto: require('crypto').webcrypto, TextEncoder, TextDecoder, atob, btoa }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['md.js', 'storage.js', 'store.js', 'sync.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/js', f), 'utf8'), ctx, { filename: f });
const FN = ctx.FN;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);

// --- md 왕복 ---
const meta = { id: 'r-1', title: '제목: 콜론, "따옴표" #해시', tags: ['핵심설정', 'a,b', '3'], links: [], fav: true, empty: '' };
const text = FN.md.serialize(meta, '본문 1\n---\n본문 2');
const back = FN.md.parse(text);
eq(back.meta.title, meta.title, 'title roundtrip');
eq(back.meta.tags, meta.tags, 'tags roundtrip');
eq(back.meta.links, [], 'empty links');
eq(back.meta.fav, true, 'bool');
eq(back.body.trim(), '본문 1\n---\n본문 2', 'body with hr');
// 손으로 쓴 파일(윈도우 줄바꿈, 따옴표 없는 값, 목록형 태그)
const hand = FN.md.parse('---\r\nid: x1\r\ntitle: 손으로 쓴 글\r\ntags:\r\n  - 하나\r\n  - 둘\r\n---\r\n내용\r\n');
eq(hand.meta.tags, ['하나', '둘'], 'block list');
eq(hand.meta.title, '손으로 쓴 글', 'plain title');
ok(hand.body.startsWith('내용'), 'crlf body');
// 머리말 없는 파일
eq(Object.keys(FN.md.parse('그냥 글').meta).length, 0, 'no frontmatter');
ok(FN.md.renderMd('# 제목\n**굵게** *기울임*\n- a\n- b\n> 인용\n<script>x</script>').includes('&lt;script&gt;'), 'md escapes html');

// --- store ---
const mem = new Map();
const shim = { get length() { return mem.size; }, key: (i) => [...mem.keys()][i], getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const backend = FN.storage.memBackend(shim, 'p:');
const S = FN.store.create(backend);
const w1 = await S.seedSample();
await S.flush();
eq(S.worlds.length, 3, '3 worlds');
eq(S.records.length, 6, '6 records');
ok([...mem.keys()].some((k) => k.startsWith('p:worlds/국가경계현상관리원__w-')), 'world file name');
// 다시 불러오기
const S2 = FN.store.create(backend); await S2.load();
eq(S2.worlds.length, 3, 'reload worlds'); eq(S2.records.length, 6, 'reload records');
const a = S2.records.find((r) => r.title === '딥홀의 발생과 귀환');
eq(a.links.length, 3, 'links persisted'); ok(a.body.includes('47개의 딥홀'), 'body persisted');
// 검색
eq(S2.query(w1.id, { q: '귀환' }).length, 1, 'search body');
eq(S2.query(w1.id, { q: '#센티넬' }).map((r) => r.title), ['윤구월'], 'search tag');
eq(S2.query(w1.id, { filter: 'character' }).length, 1, 'filter type');
eq(S2.query(w1.id, { filter: 'fav' }).length, 1, 'fav');
eq(S2.query(w1.id, { filter: 'recent' }).length, 4, 'recent');
eq(S2.query(w1.id, { sort: 'title' }).map((r) => r.title)[0], '경계원 조직 구조', 'sort title');
eq(S2.tagsOf(w1.id).length, 5, 'tags of world');
// 제목 변경 → 파일 이름 변경, 옛 파일 삭제
const before = [...mem.keys()].filter((k) => k.includes(a.id));
a.title = '딥홀: 개정판 / 2'; await S2.saveRecord(a); await S2.flush();
const after = [...mem.keys()].filter((k) => k.includes(a.id));
eq(before.length, 1, 'one file before'); eq(after.length, 1, 'one file after (old removed)');
ok(!after[0].includes('/2') && after[0].includes('딥홀 개정판 2'), 'safe file name: ' + after[0]);
// 연결 해제 / 삭제(휴지통)
const b = S2.records.find((r) => r.title === '윤구월');
await S2.unlink(a, b); await S2.flush(); eq(a.links.length, 2, 'unlink'); eq(b.links.length, 0, 'unlink both');
const c = S2.records.find((r) => r.title === '경계원 조직 구조');
await S2.removeRecord(c); await S2.flush();
ok(![...mem.keys()].some((k) => k.startsWith('p:records/') && k.includes(c.id)), 'removed from records');
ok([...mem.keys()].some((k) => k.startsWith('p:_trash/') && k.includes(c.id)), 'moved to trash');
ok(!a.links.includes(c.id), 'removed link refs');
// 백업 → 새 저장소로 복원
const zip = await S2.exportZip();
ok(zip.length > 200, 'zip made');
const mem2 = new Map(); const shim2 = { get length() { return mem2.size; }, key: (i) => [...mem2.keys()][i], getItem: (k) => (mem2.has(k) ? mem2.get(k) : null), setItem: (k, v) => mem2.set(k, String(v)), removeItem: (k) => mem2.delete(k) };
const S3 = FN.store.create(FN.storage.memBackend(shim2, 'p:')); await S3.load();
const r1 = await S3.importZip(zip); await S3.flush();
eq(r1.added, 3 + 5, 'imported 3 worlds + 5 records'); eq(S3.records.length, 5, 'restored records');
const r2 = await S3.importZip(zip); eq(r2.added, 0, 'second import adds none'); eq(r2.skipped, 8, 'second import skips all');
// 새로 가져온 뒤 다시 읽기
const S4 = FN.store.create(FN.storage.memBackend(shim2, 'p:')); await S4.load(); eq(S4.records.length, 5, 'restored persisted');
// 세계관 삭제
await S4.removeWorld(S4.worlds[0]); await S4.flush(); eq(S4.worlds.length, 2, 'world removed');
// 텍스트 복사
ok(S2.worldAsText(S2.world(w1.id)).includes('## 캐릭터'), 'world as text');

// --- 기기 간 동기화 (가짜 GitHub로 두 기기 흉내) ---
{
  const nodeCrypto = require('crypto');
  const gitSha = (t) => { const b = Buffer.from(t, 'utf8'); return nodeCrypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex'); };
  const gh = { blobs: new Map(), trees: new Map(), commits: new Map(), head: null, commitsMade: 0 };
  const putBlob = (t) => { const sh = gitSha(t); gh.blobs.set(sh, t); return sh; };
  const putTree = (m) => { const sh = nodeCrypto.createHash('sha1').update(JSON.stringify([...m].sort())).digest('hex'); gh.trees.set(sh, m); return sh; };
  gh.commits.set('c0', { tree: putTree(new Map([['README.md', putBlob('# hi')]])), parents: [] }); gh.head = 'c0';
  const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const fakeFetch = async (url, init = {}) => {
    const u = url.replace('https://api.github.com/repos/me/notes', ''); const m = init.method || 'GET'; const body = init.body ? JSON.parse(init.body) : null;
    if (!String(init.headers && init.headers.Authorization).includes('good-token')) return res(401, {});
    let x;
    if (m === 'GET' && u === '') return res(200, { private: true, default_branch: 'main' });
    if (m === 'GET' && u === '/git/ref/heads/main') return res(200, { object: { sha: gh.head } });
    if (m === 'GET' && (x = u.match(/^\/git\/commits\/(.+)$/))) return res(200, { tree: { sha: gh.commits.get(x[1]).tree } });
    if (m === 'GET' && (x = u.match(/^\/git\/trees\/([^?]+)/))) return res(200, { truncated: false, tree: [...gh.trees.get(x[1])].map(([path, sha]) => ({ path, sha, type: 'blob' })) });
    if (m === 'GET' && (x = u.match(/^\/git\/blobs\/(.+)$/))) return res(200, { content: Buffer.from(gh.blobs.get(x[1]), 'utf8').toString('base64'), encoding: 'base64' });
    if (m === 'POST' && u === '/git/blobs') return res(201, { sha: putBlob(body.content) });
    if (m === 'POST' && u === '/git/trees') { const t = new Map(gh.trees.get(body.base_tree)); for (const e of body.tree) { if (e.sha === null) t.delete(e.path); else t.set(e.path, e.sha); } return res(201, { sha: putTree(t) }); }
    if (m === 'POST' && u === '/git/commits') { const sh = 'c' + (gh.commits.size); gh.commits.set(sh, { tree: body.tree, parents: body.parents }); return res(201, { sha: sh }); }
    if (m === 'PATCH' && u === '/git/refs/heads/main') { if (!gh.commits.get(body.sha).parents.includes(gh.head)) return res(422, {}); gh.head = body.sha; gh.commitsMade++; return res(200, {}); }
    return res(404, {});
  };
  const mk = () => { const mm = new Map(); const sh = { get length() { return mm.size; }, key: (i) => [...mm.keys()][i], getItem: (k) => (mm.has(k) ? mm.get(k) : null), setItem: (k, v) => mm.set(k, String(v)), removeItem: (k) => mm.delete(k) }; return FN.store.create(FN.storage.memBackend(sh, 'p:')); };
  const cfg = { repo: 'me/notes', token: 'good-token', branch: 'main' };
  const run = (st) => FN.sync.run(st, cfg, { fetch: fakeFetch });
  const A = mk(), B = mk();
  await A.load(); await B.load();
  await A.seedSample(); await A.flush();

  const r1 = await run(A);
  eq([r1.pushed, gh.commitsMade], [9, 1], 'A 첫 동기화: 세계관3+기록6 한 번에 올림');
  const r2 = await run(B);
  eq([r2.added, B.worlds.length, B.records.length], [9, 3, 6], 'B 처음 받기');
  const commitsBefore = gh.commitsMade;
  const r3 = await run(B); await run(A);
  eq([r3.pushed, r3.added, gh.commitsMade], [0, 0, commitsBefore], '바뀐 게 없으면 커밋하지 않음');

  const rb = B.records[0]; rb.body += '\nB에서 추가'; rb.title = '제목 바뀜'; await B.saveRecord(rb); await B.flush();
  await run(B);
  const ra0 = A.record(rb.id); eq(ra0.title === rb.title, false, 'A는 아직 옛 제목');
  const r4 = await run(A);
  eq([r4.updated, A.record(rb.id).title, A.record(rb.id).body.includes('B에서 추가')], [1, '제목 바뀜', true], 'A가 B의 수정을 받음');

  // 지우기 전파
  const del = A.records[1]; await A.removeRecord(del); await A.flush();
  await run(A);
  ok(![...gh.trees.get(gh.commits.get(gh.head).tree).keys()].includes(`records/${del.id}.md`), '원격에서도 파일 삭제됨');
  const r5 = await run(B);
  eq([r5.removedHere, B.record(del.id)], [1, null], 'B에서도 지워짐');
  ok([...mem.keys()].length >= 0, 'noop');
  const r5b = await run(B);
  eq([r5b.pushed, r5b.added], [0, 0], '지운 기록이 되살아나지 않음');

  // 양쪽에서 동시에 수정 -> 더 최근 쪽이 남음
  const idc = A.records[0].id;
  const ca = A.record(idc); ca.body = '먼저 쓴 A'; await A.saveRecord(ca); await A.flush();
  await new Promise((r) => setTimeout(r, 5));
  const cb = B.record(idc); cb.body = '나중에 쓴 B'; await B.saveRecord(cb); await B.flush();
  await run(A); await run(B); await run(A);
  eq([A.record(idc).body.trim(), B.record(idc).body.trim()], ['나중에 쓴 B', '나중에 쓴 B'], '충돌은 최근 수정이 이김');

  // 새 기록 + 세계관 삭제
  const wX = await B.addWorld({ title: '새 세계' }); const rX = await B.addRecord({ world: wX.id, type: 'idea', title: '메모' }); await B.flush();
  await run(B); await run(A);
  eq([!!A.world(wX.id), !!A.record(rX.id)], [true, true], '새 세계관과 기록이 넘어감');
  await A.removeWorld(A.world(wX.id)); await A.flush(); await run(A); await run(B);
  eq([!!B.world(wX.id), !!B.record(rX.id)], [false, false], '세계관 삭제가 기록까지 넘어감');

  // 오류 메시지
  let msg = ''; try { await FN.sync.run(A, { ...cfg, token: 'bad' }, { fetch: fakeFetch }); } catch (e) { msg = e.message; }
  ok(msg.includes('토큰'), '잘못된 토큰 안내: ' + msg);
  msg = ''; try { await FN.sync.run(A, { ...cfg, repo: 'x' }, { fetch: fakeFetch }); } catch (e) { msg = e.message; }
  ok(msg.includes('아이디/저장소'), '저장소 이름 형식 안내');
  eq((await FN.sync.check(cfg, { fetch: fakeFetch })).private, true, '연결 확인');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
