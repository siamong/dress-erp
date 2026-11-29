// 로컬 검증: PGlite(Postgres WASM)에 마이그레이션을 올리고 서버 함수와 JS 동기화 규칙이 같은지 시험
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs'; import vm from 'vm'; import assert from 'assert';

import { fileURLToPath } from 'url'; const ROOT = fileURLToPath(new URL('..', import.meta.url));
const db = new PGlite({ extensions: { pgcrypto } });
const q = (s, p) => db.query(s, p);
let fails = 0; const ok = (c, m) => { if (c) console.log('  ✓ ' + m); else { fails++; console.log('  ✗ ' + m); } };
let ipn = 10; async function newIp(){ ipn++; await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.${ipn}"}', false)`); }
async function expectSiteErr(sql, params, re, m){ await newIp(); try { const r = (await q(sql, params)).rows[0].r; ok(r && r.error && re.test(r.error), m + ' → ' + JSON.stringify(r).slice(0, 60)); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message.slice(0, 60)); } }
async function expectErr(fn, re, m){ try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message.slice(0, 60)); } }

// ── Supabase 흉내 ──
await db.exec(`
create role anon; create role authenticated; create schema extensions; create schema auth; create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id serial, bucket_id text, name text); alter table storage.objects enable row level security;
`);
const mig = fs.readFileSync(ROOT + 'supabase/migrations/20261129000001_core.sql', 'utf8');
await db.exec(mig);
console.log('migration applied');

// ── JS 동기화 모듈 ──
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(ROOT + 'prod/sync.js', 'utf8'), ctx);
const SY = ctx.window.D7SYNC;
const sqlApply = async (doc, ops) => (await q('select app.apply_ops($1::jsonb, $2::jsonb) as d', [JSON.stringify(doc), JSON.stringify(ops)])).rows[0].d;
const canon = x => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => (o[kk] = v[kk], o), {}) : v);

// ── 1. diff → apply 일치(JS·SQL) ──
console.log('1. ops 일치');
function rnd(n){ return Math.floor(Math.random() * n); }
function mkDoc(){ return { ver: 'x', shop: { name: 'A', closed: [1], pkg: { price: 100 } }, bookings: Array.from({ length: 8 }, (_, i) => ({ id: 'BK-' + i, st: '요청', date: '2027-01-0' + (i % 9 + 1), wish: ['D1'], ff: { amt: i } })),
  site: { be: { qna: [{ id: 'Q1', t: 'a' }, { id: 'Q2', t: 'b' }], logo: '', price: { pk: [{ n: 1 }, { n: 2 }] } } }, cust: { 'CL-1': { a: 1 } }, log: [{ t: '1', txt: 'x' }], tags: ['a', 'b'] }; }
function mutate(d){
  const b = d.bookings;
  for (let k = 0; k < 6; k++) switch (rnd(10)) {
    case 0: if (b.length) b[rnd(b.length)].st = ['확정', '취소', '완료'][rnd(3)]; break;
    case 1: if (b.length) b.splice(rnd(b.length), 1); break;
    case 2: b.splice(rnd(b.length + 1), 0, { id: 'BK-N' + Math.random().toString(36).slice(2, 7), st: '요청', wish: [] }); break;
    case 3: b.reverse(); break;
    case 4: d.site.be.qna.unshift({ id: 'Q' + Math.random().toString(36).slice(2, 6), t: 'n' }); break;
    case 5: d.shop.pkg.price += 1; delete d.shop.closed; break;
    case 6: d.cust['CL-' + rnd(5)] = { pw: 'x', n: rnd(9) }; break;
    case 7: d.log.unshift({ t: String(k), txt: 'y' }); break;
    case 8: d.site.be.price.pk.push({ n: 9 }); break;
    case 9: if (b.length) { b[rnd(b.length)].ff = null; b[0] && (b[0].wish = ['D2', 'D3']); } break;
  }
}
let same = 0;
for (let t = 0; t < 200; t++) {
  const a = mkDoc(); mutate(a); const b0 = JSON.parse(JSON.stringify(a)); mutate(b0);
  const ops = SY.diff(a, b0);
  const js = SY.apply(JSON.parse(JSON.stringify(a)), ops);
  const sq = await sqlApply(a, ops);
  if (canon(js) === canon(b0) && canon(sq) === canon(b0)) same++;
  else { console.log('MISMATCH', JSON.stringify(ops).slice(0, 400)); console.log(' js ', canon(js) === canon(b0), ' sql', canon(sq) === canon(b0)); break; }
}
ok(same === 200, `무작위 200회: JS·SQL 결과가 목표 문서와 같음 (${same}/200)`);

// 동시 수정: 서로 다른 원소 수정은 둘 다 살아남음
{ const base = mkDoc(); const A = JSON.parse(JSON.stringify(base)), B = JSON.parse(JSON.stringify(base));
  A.bookings[1].st = '확정'; B.bookings[2].st = '취소'; B.bookings.push({ id: 'BK-NEW', st: '요청' });
  let s = await sqlApply(base, SY.diff(base, A)); s = await sqlApply(s, SY.diff(base, B));
  ok(s.bookings[1].st === '확정' && s.bookings[2].st === '취소' && s.bookings.some(x => x.id === 'BK-NEW'), '동시 수정: 다른 예약 변경과 추가가 모두 남음'); }

// ── 2. 직원 API · 권한 ──
console.log('2. 직원 API');
const U_OWNER = '11111111-1111-1111-1111-111111111111', U_STY = '22222222-2222-2222-2222-222222222222', U_X = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users values ('${U_OWNER}'),('${U_STY}'),('${U_X}');
insert into app.staff(user_id, erp_user_id, role) values ('${U_OWNER}','U0','owner'),('${U_STY}','U2','stylist');`);
const doc0 = { ver: 'belle-epoque-1', seq: 100, users: [{ id: 'U0', role: 'owner', name: '대표' }, { id: 'U2', role: 'stylist', name: '직원' }], acc: [], company: { name: 'X' },
  shop: { closed: [1] }, holidays: {}, workdays: {}, rooms: [{ id: 'R1', on: true, vip: false }, { id: 'R2', on: true, vip: false }, { id: 'RV', on: true, vip: true }],
  blocks: [], clients: [{ id: 'CL-1', bride: '김신부', phone: '010-1234-5678' }], bookings: [], dresses: [{ id: 'D1', name: 'A', show: true, cost: 999 }, { id: 'D2', name: 'B', show: false }],
  site: { be: { qna: [], reviews: [{ id: 'RV-1', st: '게시', t: 'ok', realName: '실명' }, { id: 'RV-2', st: '승인 대기', t: 'no' }], events: [] } },
  agencies: [{ id: 'A1', name: '메종', st: '활성', rate: 15, tel: '1' }], log: [], cust: {} };
await q('insert into app.erp_state(id, doc, rev) values (1, $1::jsonb, 0)', [JSON.stringify(doc0)]);
async function as(uid, aal, fn){ await db.exec(`select set_config('test.uid', '${uid || ''}', false), set_config('test.jwt', '${JSON.stringify({ aal })}', false)`); return fn(); }
await as('', 'aal1', () => expectErr(() => q('select public.erp_load()'), /not_authenticated/, '로그인 없으면 거부'));
await as(U_OWNER, 'aal1', () => expectErr(() => q('select public.erp_load()'), /mfa_required/, 'MFA(aal2) 없으면 거부'));
await as(U_X, 'aal2', () => expectErr(() => q('select public.erp_load()'), /not_staff/, '직원 아니면 거부'));
await as(U_STY, 'aal2', async () => {
  const r = (await q('select public.erp_load() as r')).rows[0].r; ok(r.rev === 0 && r.doc.users.length === 2, '직원은 문서를 받음');
  await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'set', p: ['users', { id: 'U2' }, 'role'], v: 'owner' }]), 't']), /forbidden:users/, '스타일리스트가 직원 권한 변경 → 거부');
  await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'set', p: ['acc'], v: [{ id: 'x' }] }]), 't']), /forbidden:acc/, '스타일리스트가 회계 변경 → 거부');
  await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'drop', p: ['x'] }]), 't']), /bad_op/, '모르는 연산 → 거부');
  const p = (await q('select public.erp_push(0, $1::jsonb, $2) as r', [JSON.stringify([{ o: 'ins', p: ['bookings'], v: { id: 'BK-S1', date: '2099-01-01', time: '11:00', room: 'R1', st: '확정' }, a: null }]), 'add'])).rows[0].r;
  ok(p.rev >= 1, '스타일리스트 예약 추가 → 저장');
  await expectErr(() => q('select public.erp_push($1, $2::jsonb, $3)', [p.rev, JSON.stringify([{ o: 'ins', p: ['bookings'], v: { id: 'BK-S1', st: '다름' }, a: null }]), 'dup']), /id_conflict/, '같은 번호 다른 내용 동시 등록 → 충돌');
});
await as(U_OWNER, 'aal2', async () => {
  const p = (await q('select public.erp_push(0, $1::jsonb, $2) as r', [JSON.stringify([{ o: 'set', p: ['shop', 'closed'], v: [1, 2] }]), 'x'])).rows[0].r;
  ok(p.others.length >= 1, '대표 저장 시 그 사이 다른 직원 변경을 함께 돌려받음');
  await expectErr(() => q('select public.erp_push($1, $2::jsonb, $3)', [p.rev, JSON.stringify([{ o: 'set', p: ['users', { id: 'U0' }, 'role'], v: 'manager' }]), 'x']), /last_owner/, '마지막 대표를 내리면 거부');
  const s = (await q('select public.erp_since(0) as r')).rows[0].r; ok(Array.isArray(s.batches) && s.batches.length >= 2, '변경 내역(erp_since) 조회');
});


// 권한표(acl) 따르기: 인사 권한 실장
{ const U_MGR = '44444444-4444-4444-4444-444444444444';
  await db.exec(`insert into auth.users values ('${U_MGR}'); insert into app.staff(user_id, erp_user_id, role) values ('${U_MGR}','U3','manager');`);
  await as(U_OWNER, 'aal2', async () => { const rv = (await q('select rev from app.erp_state')).rows[0].rev;
    await q('select public.erp_push($1, $2::jsonb, $3)', [rv, JSON.stringify([{ o: 'set', p: ['acl'], v: { ops: { manager: 'R' }, stl: { manager: 'RW' }, cms: { manager: 'RW' } } }, { o: 'set', p: ['aclx'], v: { manager: { hr: true } } },
      { o: 'ins', p: ['users'], v: { id: 'U3', role: 'manager', name: '실장' }, a: null }]), 'acl']); });
  await as(U_MGR, 'aal2', async () => { const rv = (await q('select rev from app.erp_state')).rows[0].rev;
    const r1 = (await q('select public.erp_push($1, $2::jsonb, $3) as r', [rv, JSON.stringify([{ o: 'set', p: ['users', { id: 'U2' }, 'name'], v: '새이름' }]), 'hr'])).rows[0].r; ok(r1.rev > rv, '인사 권한 실장: 직원 이름 수정 가능');
    await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'set', p: ['users', { id: 'U3' }, 'role'], v: 'owner' }]), 'x']), /forbidden:users/, '인사 권한 실장: 자기 등급을 대표로 → 거부');
    await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'ins', p: ['users'], v: { id: 'U9', role: 'owner' }, a: null }]), 'x']), /forbidden:users/, '인사 권한 실장: 대표 계정 추가 → 거부');
    await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'del', p: ['users', { id: 'U0' }] }]), 'x']), /forbidden:users/, '인사 권한 실장: 직원 삭제 → 거부');
    await expectErr(() => q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'set', p: ['acl', 'ops', 'manager'], v: 'RW' }]), 'x']), /forbidden:acl/, '실장이 권한표 변경 → 거부');
    const r2 = (await q('select public.erp_push(0, $1::jsonb, $2) as r', [JSON.stringify([{ o: 'set', p: ['acc'], v: [] }]), 'stl'])).rows[0].r; ok(r2.rev > 0, '정산 RW 실장: 회계 저장 가능');
    await q('select public.erp_push(0, $1::jsonb, $2)', [JSON.stringify([{ o: 'set', p: ['users', { id: 'U2' }, 'pw'], v: '1234' }]), 'x']);
    const d = (await q('select doc from app.erp_state')).rows[0].doc; ok(!d.users.some(u => 'pw' in u), '문서에 비밀번호(pw) 저장 안 됨');
    const st = (await q(`select role from app.staff where erp_user_id = 'U3'`)).rows[0].role; ok(st === 'manager', '서버 등급은 그대로(manager)'); });
}

// ── 3. 홈페이지 API ──
console.log('3. 홈페이지 API');
await db.exec(`select set_config('test.uid', '', false), set_config('test.jwt', '{}', false), set_config('request.headers', '{"cf-connecting-ip":"1.2.3.4"}', false)`);
const snap = (await q('select public.site_snapshot() as s')).rows[0].s;
ok(!JSON.stringify(snap).includes('실명') && !JSON.stringify(snap).includes('010-1234'), '스냅샷에 실명 · 연락처 없음');
ok(snap.site.be.reviews.length === 1 && snap.dresses.length === 1 && !('cost' in snap.dresses[0]), '스냅샷: 게시 후기만 · 숨긴 드레스 · 원가 제외');
ok(!('acc' in snap) && !('clients' in snap) && !('rate' in snap.agencies[0]), '스냅샷: 회계 · 고객 · 거래처 수수료 없음');
const day = (() => { const d = new Date(Date.now() + 9 * 3600e3 + 3 * 86400e3); while (d.getUTCDay() === 1 || d.getUTCDay() === 2) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
const bk = (await q('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '<script>x</script>박신부', phone: '010-9999-0000', date: day, time: '14:00', type: 'tour', agree: true, memo: 'hi', wish: ['D1', 'NOPE'] })])).rows[0].r;
ok(/^BK-W/.test(bk.id) && /^\d{6}$/.test(bk.code), '예약 요청 접수 · 6자리 예약 번호');
let d1 = (await q('select doc from app.erp_state')).rows[0].doc;
const nb = d1.bookings.find(b => b.id === bk.id);
ok(nb && !nb.bride.includes('<') && nb.st === '요청' && JSON.stringify(nb.wish) === '["D1"]', 'HTML 무력화 · 상태 요청 · 없는 드레스 제외');
ok(d1.clients.some(c => c.phone === '010-9999-0000'), '새 고객 생성');
await q('select public.site_book($1::jsonb)', [JSON.stringify({ bride: '이', phone: '010-8888-0000', date: day, time: '14:00', type: 'tour', agree: true })]);
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-7777-0000', date: day, time: '14:00', type: 'tour', agree: true })], /slot_full/, '같은 시간 방 2개 다 차면 마감')
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-7777-0000', date: day, time: '15:00', type: 'tour', agree: false })], /consent_required/, '동의 없으면 거부')
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-7777-0000', date: '2020-01-01', time: '15:00', type: 'tour', agree: true })], /invalid_date/, '지난 날짜 거부')
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '12345', date: day, time: '15:00', type: 'tour', agree: true })], /invalid_input/, '잘못된 전화번호 거부')
const mon = (() => { const d = new Date(Date.now() + 9 * 3600e3 + 86400e3); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-7777-0000', date: mon, time: '15:00', type: 'tour', agree: true })], /closed_day/, '휴무일(월) 거부')
await expectSiteErr('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-7777-0000', date: day, time: '16:00', type: 'tour', agree: true })], /rate_limited/, '같은 IP 6회 넘으면 제한')
await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"5.6.7.8"}', false)`);
await expectSiteErr('select public.site_my_bookings($1, $2) as r', ['010-9999-0000', '000000'], /not_found/, '틀린 예약 번호 → 조회 불가')
await newIp(); const mine = (await q('select public.site_my_bookings($1, $2) as r', ['010-9999-0000', bk.code])).rows[0].r;
ok(mine.length === 1 && mine[0].id === bk.id && !('phone' in mine[0]), '내 예약 조회(연락처 미포함)');
await newIp(); await db.exec(`delete from app.rl where k like 'cancel:%' or k like 'my:%'`); await q('select public.site_cancel($1, $2, $3)', [bk.id, '01099990000', bk.code]);
d1 = (await q('select doc from app.erp_state')).rows[0].doc; ok(d1.bookings.find(b => b.id === bk.id).st === '취소', '고객 웹 취소');
const qa = (await q('select public.site_qna_submit($1::jsonb) as r', [JSON.stringify({ cat: '피팅', name: '홍길동', phone: '010-5555-1111', pw: '1234', secret: true, t: '비밀', body: '내용', agree: true })])).rows[0].r;
d1 = (await q('select doc from app.erp_state')).rows[0].doc; const dq = d1.site.be.qna.find(x => x.id === qa.id);
ok(dq && dq.pw === '' && dq.phone === '01055551111', 'QnA: 문서에 비밀번호 없음(해시는 별도)');
const s2 = (await q('select public.site_snapshot() as s')).rows[0].s; const sq2 = s2.site.be.qna.find(x => x.id === qa.id);
ok(sq2.body === '' && sq2.t === '비밀글입니다' && sq2.phone === '' && sq2.name === '홍**', '스냅샷: 비밀글 내용 · 연락처 숨김, 이름 가림');
ok((await q('select public.site_qna_mine($1, $2) as r', ['010-5555-1111', '9999'])).rows[0].r.length === 0, 'QnA 틀린 비밀번호 → 없음');
ok((await q('select public.site_qna_mine($1, $2) as r', ['010-5555-1111', '1234'])).rows[0].r[0].body === '내용', 'QnA 맞는 비밀번호 → 열림');
await q('select public.site_review_submit($1::jsonb)', [JSON.stringify({ name: '김민지', t: '좋아요', body: '최고', rate: 9, agree: true })]);
d1 = (await q('select doc from app.erp_state')).rows[0].doc; const rv = d1.site.be.reviews[0];
ok(rv.st === '승인 대기' && rv.name === '김**' && rv.rate === 5, '후기: 승인 대기 · 이름 가림 · 별점 범위');
await expectSiteErr('select public.site_join($1::jsonb) as r', [JSON.stringify({ phone: '010-4444-2222', pw: 'short', name: '가', agT: true, agP: true })], /weak_password/, '가입: 약한 비밀번호 거부')
await q('select public.site_join($1::jsonb)', [JSON.stringify({ phone: '010-1234-5678', pw: 'abcd1234', name: '사칭', agT: true, agP: true })]);
d1 = (await q('select doc from app.erp_state')).rows[0].doc;
ok(d1.clients.find(c => c.id === 'CL-1').bride === '김신부' && d1.clients.filter(c => c.phone === '010-1234-5678').length === 2, '가입: 같은 번호 기존 고객을 덮어쓰지 않음(확인 대기 별도)');
ok(!JSON.stringify(d1).includes('abcd1234'), '가입: 비밀번호 평문 없음');
await expectSiteErr('select public.site_join($1::jsonb) as r', [JSON.stringify({ phone: '010-1234-5678', pw: 'abcd1234', name: '사칭', agT: true, agP: true })], /already_joined/, '가입: 중복 거부')

{ await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"7.7.7.7"}', false)`); let last = null;
  for (let i = 0; i < 7; i++) { try { last = (await q('select public.site_book($1::jsonb) as r', [JSON.stringify({ bride: '최', phone: '010-6666-000' + i, date: '2020-01-01', time: '16:00', type: 'tour', agree: true })])).rows[0].r; } catch (e) { last = e.message; } }
  ok(/rate_limited/.test(String(last)), '실패한 요청도 횟수에 포함 · 같은 IP 7번째 요청 제한'); }
{ let last = null;
  for (let i = 0; i < 12; i++) { await newIp(); try { last = (await q('select public.site_my_bookings($1, $2) as r', ['010-3333-0000', String(100000 + i)])).rows[0].r; } catch (e) { last = e.message; } }
  ok(/rate_limited/.test(String(last)), '예약 번호 무차별 대입: IP를 바꿔도 번호당 10회 넘으면 제한'); }

// ── 4. 권한(anon 이 직원 함수 · 내부 테이블 접근) ──
console.log('4. 실행 권한');
const g = (await q(`select has_function_privilege('anon', 'public.erp_load()', 'execute') as a, has_function_privilege('anon', 'public.site_book(jsonb)', 'execute') as b,
  has_function_privilege('anon', 'app.apply_ops(jsonb,jsonb)', 'execute') as c, has_table_privilege('anon', 'app.erp_state', 'select') as d, has_schema_privilege('anon', 'app', 'usage') as e`)).rows[0];
ok(!g.a && g.b && !g.c && !g.d && !g.e, 'anon: 직원 함수 · 내부 함수 · 테이블 접근 불가, 홈페이지 함수만 가능');

console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과');
process.exit(fails ? 1 : 0);
