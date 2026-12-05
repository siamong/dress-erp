// 운영 빌드: src 원본(D7) → docs/index.html(홈페이지) · docs/admin/index.html(직원 ERP)
// 사용: node tools/build.js
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'prod/config.json'), 'utf8'));
const SRC0 = fs.readFileSync(path.join(ROOT, 'src/D7_7.11.2_belle-epoque.html'), 'utf8');
// 추가상품 = 업그레이드: 상품 종류 '옵션'을 '업그레이드'로 (화면 글자 · 내부 값 모두). 인쇄 방향 '옵션' 안내 문구만 그대로 둠
const KEEP = '\\uC704\\uCABD \\uC635\\uC158\\uC5D0\\uC11C', KEEP_TMP = '@@D7KEEP@@';
const SRC = SRC0.split(KEEP).join(KEEP_TMP)
  .split('\\uC635\\uC158').join('\\uC5C5\\uADF8\\uB808\\uC774\\uB4DC')
  .split('\\uc635\\uc158').join('\\uC5C5\\uADF8\\uB808\\uC774\\uB4DC')
  .split('옵션').join('업그레이드')
  .split(KEEP_TMP).join(KEEP);
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SUPA = read('tools/vendor/supabase-2.118.0.umd.js');
const SYNC = read('prod/sync.js'), ADMIN = read('prod/admin.js'), PUBLIC = read('prod/public.js'), PHONE = read('prod/phone.js'), BAR = read('prod/demo-bar.js'), SJERP = read('prod/sijak-erp.js'), SJC = read('prod/sijak-common.js'), SJSITE = read('prod/sijak-site.js');

function must(cond, msg){ if(!cond) throw new Error('build: ' + msg); }
function script(js){ must(!/<\/script/i.test(js), 'inline script contains </script'); return '<script>' + js + '\n</script>'; }

function build(kind, env){
  let h = SRC;
  // 1) 상단 바로가기 바: 홈페이지에서는 통째로 제거(직원 ERP에서는 로그인 뒤에만 보임)
  const a0 = h.indexOf('<div id="adbar">'); must(a0 > 0, 'adbar not found');
  const a1 = h.indexOf('</div></div>', a0); must(a1 > a0, 'adbar end not found');
  if(kind !== 'admin') h = h.slice(0, a0) + h.slice(a1 + '</div></div>'.length);

  // 2) 저장소 정의(script #2) 바로 뒤에 운영 레이어 삽입
  const k = h.indexOf("var DB_KEY = "); must(k > 0, 'DB_KEY not found');
  const e = h.indexOf('</script>', k); must(e > k, 'script end not found');
  const conf = 'window.D7CFG=' + JSON.stringify({url: cfg.url, anon: cfg.anon, env: env, adminPath: env === 'dev' ? '/admin/' : 'https://' + cfg.sites.admin + '/', sitePath: env === 'dev' ? '/' : 'https://' + cfg.sites.public + '/', test: !!cfg.test}) + ';';
  const layer = script(conf) + script(SUPA) + (kind === 'admin' ? script(SYNC) + script(ADMIN) : script(PUBLIC)) + script(PHONE);
  h = h.slice(0, e + 9) + layer + h.slice(e + 9);

  // 3) 모든 스크립트 뒤 덮어쓰기
  const b = h.lastIndexOf('</body>'); must(b > 0, 'body end');
  h = h.slice(0, b) + script('window.D7POST && window.D7POST();') + (env === 'dev' ? script(BAR + (kind === 'public' ? "\nD7BAR('be-home', './', 'fixed');" : "\nD7BAR('be-erp', '../', 'adbar');"))
    : kind === 'public' ? script(BAR + "\nD7BAR('be-home', './', 'fixed', " + JSON.stringify({ippo:'https://' + cfg.sites.dev + '/ippo/', be:['./', './#/reserve', 'https://' + cfg.sites.admin + '/', 'https://' + cfg.sites.admin + '/?as=mk'], sj:['https://' + cfg.sites.dev + '/sijak/', 'https://' + cfg.sites.dev + '/sijak/#/reserve', 'https://' + cfg.sites.dev + '/sijak/admin/', 'https://' + cfg.sites.dev + '/sijak/admin/#/maker/login'], rr:['https://' + cfg.sites.dev + '/roserosa/', 'https://' + cfg.sites.dev + '/roserosa/#/reserve', 'https://' + cfg.sites.dev + '/roserosa/admin/', 'https://' + cfg.sites.dev + '/roserosa/admin/#/maker/login']}) + ");") : '') + h.slice(b);

  // 4) 보안 메타
  const host = new URL(cfg.url).host;
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    `connect-src 'self' https://${host} wss://${host}`,
    kind === 'admin' ? "frame-src 'none'" : "frame-src https://player.vimeo.com",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "worker-src 'none'", "manifest-src 'self'"
  ].join('; ');
  let meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n`;
  if(kind === 'admin' || env === 'dev') meta += '<meta name="robots" content="noindex,nofollow">\n';
  if(kind === 'admin'){
    // 다른 사이트 안에 넣어 클릭을 가로채는 공격 방지(헤더를 못 쓰는 GitHub Pages 대신)
    meta += '<style id="d7fb">html{display:none}</style>' + script("if(self===top){var s=document.getElementById('d7fb');s&&s.remove();}else{top.location=self.location;}");
  }
  const hd = h.indexOf('<head>'); must(hd >= 0, 'head');
  const cs = h.indexOf('>', h.indexOf('<meta charset', hd)) + 1; must(cs > hd, 'charset meta');
  h = h.slice(0, cs) + '\n' + meta + h.slice(cs);
  h = h.replace(/<title>[^<]*<\/title>/, (env === 'dev' ? '<title>[DEV] ' : '<title>') + (kind === 'admin' ? 'BELLE EPOQUE ERP</title>' : 'BELLE EPOQUE — 벨에포크 웨딩</title>'));
  return h;
}

// 배포 대상 3곳
//  docs/       → 홈페이지(dress.greenroot.im)        · siamong/dress-erp
//  dist/admin/ → 직원 ERP(dress-admin.greenroot.im)   · siamong/dress-admin
//  dist/dev/   → 개발용(dress-dev.greenroot.im, / + /admin/) · siamong/dress-dev
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
// 속도: 스크립트 안의 \uXXXX(한글 · 기호, 6바이트)를 실제 글자(2~3바이트)로 바꿔 파일 크기 · 읽기 시간을 줄임.
//  \\uXXXX(백슬래시 두 개 = 글자 그대로), 줄바꿈 문자(2028 · 2029), 서로게이트, BOM 은 건드리지 않음. 실행 결과는 같음.
function slim(h){
  return h.replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)/g, (m, a, js, z) => a + js.replace(/(?<!\\)((?:\\\\)*)\\u([0-9A-Fa-f]{4})/g, (all, bs, hx) => {
    const c = parseInt(hx, 16);
    if(c < 0xA0 || c === 0x2028 || c === 0x2029 || (c >= 0xD800 && c <= 0xDFFF) || c === 0xFEFF) return all;
    return bs + String.fromCharCode(c);
  }) + z);
}
function site(dir, domain, files, robots){
  Object.keys(files).forEach(f => { if(/\.html$/.test(f) && typeof files[f] === 'string') files[f] = slim(files[f]); });
  fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
  Object.keys(files).forEach(f => { fs.mkdirSync(path.dirname(path.join(dir, f)), {recursive: true}); fs.writeFileSync(path.join(dir, f), files[f]); console.log(path.relative(ROOT, path.join(dir, f)), files[f].length, sha(files[f])); });
  fs.writeFileSync(path.join(dir, 'CNAME'), domain + '\n');
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
  fs.writeFileSync(path.join(dir, 'robots.txt'), robots);
  fs.writeFileSync(path.join(dir, '404.html'), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/"><title>BELLE EPOQUE</title>');
}
const S = cfg.sites;
site(path.join(ROOT, 'docs'), S.public, {'index.html': build('public', 'prod')}, 'User-agent: *\nAllow: /\n');
site(path.join(ROOT, 'dist/admin'), S.admin, {'index.html': build('admin', 'prod')}, 'User-agent: *\nDisallow: /\n');
// 제안용 데모 브랜드(시작바이이명순 · 로즈로사): dev 직원 ERP 빌드 + 서버 없이 가상 데이터로 여는 스크립트(맨 앞에 삽입)
// 로즈로사는 시작바이이명순 데모 스크립트를 그대로 쓰고 이름 · 저장 칸 · 릴스만 바꿈(BRAND.rr.t)
const RR_REELS = ['Dd50E2Au9f3','Dd3brqhuOXJ','Dd3bVqWy9e3','Da4t3ZXy5fw','Da4t0khyCea','Da4txvMyyQ2','DawZn-eSr8y','DawXOxWSVtg','DawVN0GyBxz','DapGDLlyV5o','DapBvHrSwD3','DaoyJj3S2tQ'];
function rrT(s){ const R = [["'C:*ZACC*'", "'Rose *Rosa*'"], ['SIJAK_DEMO_V1', 'ROSEROSA_DEMO_V1'], ['@czacc_official', '@roserosa.wedding'], ['c:zacc', 'rose rosa'], ['C:ZACC', 'ROSE ROSA'], ["'czacc'", "'roserosa'"], ['시작바이이명순', '로즈로사'], ["id:'CZ-'", "id:'RR-'"], ["loc:'CZ-'", "loc:'RR-'"], ["x.id === 'CZ-01'", "x.id === 'RR-01'"], ['/sijak/', '/roserosa/']];
  R.forEach(r => { s = s.split(r[0]).join(r[1]); });
  s = s.replace(/var REELS = \[[^\]]*\];/, 'var REELS = ' + JSON.stringify(RR_REELS) + ';');
  must(!/ZACC|czacc|시작바이|CZ-|SIJAK/.test(s), 'rrT left: ' + (s.match(/ZACC|czacc|시작바이|CZ-|SIJAK/) || [])[0]); return s; }
const BRAND = {
  sj:{dir:'sijak', t:s => s, key:'SIJAK_DEMO_V1', bc:'sijak-demo', wish:'sijak_wish', name:'시작바이이명순', home:'prod/sijak.html', media:'prod/sijak-media'},
  rr:{dir:'roserosa', t:rrT, key:'ROSEROSA_DEMO_V1', bc:'roserosa-demo', wish:'roserosa_wish', name:'로즈로사', home:'prod/roserosa.html', media:'prod/roserosa-media'}};
function demoErp(k){ const B = BRAND[k]; let h = build('admin', 'dev'); const i = h.indexOf('<script'); must(i > 0, 'first script');
  h = h.slice(0, i) + script("window.IPPO_BRAND = '" + k + "';") + script(B.t(SJC + '\n' + SJERP)) + h.slice(i);
  must(h.split('"sitePath":"/"').length === 2, k + ' sitePath'); h = h.replace('"sitePath":"/"', '"sitePath":"../"');   // ERP 의 홈페이지 · 웹 예약 버튼 → 그 브랜드 홈페이지 데모
  must(h.split("D7BAR('be-erp', '../', 'adbar')").length === 2, k + ' bar'); h = h.replace("D7BAR('be-erp', '../', 'adbar')", "D7BAR('" + k + "-erp', '../../', 'adbar')");
  return h.replace(/<title>[^<]*<\/title>/, '<title>[제안용 데모] ' + B.name + ' ERP</title>'); }
// 홈페이지 데모의 피팅 예약: 벨에포크 원본(서버 없이 이 브라우저에 저장하는 판)을 그대로 쓰고 저장 칸만 ERP 데모와 같게
function demoSite(k){ const B = BRAND[k]; let h = SRC;
  const a0 = h.indexOf('<div id="adbar">'), a1 = h.indexOf('</div></div>', a0); must(a0 > 0 && a1 > a0, 'adbar'); h = h.slice(0, a0) + h.slice(a1 + '</div></div>'.length);
  const rep = (a, b) => { must(h.split(a).length === 2, 'demoSite: ' + a); h = h.replace(a, b); };
  rep("DB_KEY = 'BELLE_EPOQUE_V1'", "DB_KEY = '" + B.key + "'");
  rep("new BroadcastChannel('belle-epoque')", "new BroadcastChannel('" + B.bc + "')");
  must(h.split("'be_wish'").length === 3, 'be_wish'); h = h.split("'be_wish'").join("'" + B.wish + "'");   // 홈페이지 컬렉션 ♡ = 예약의 입어볼 드레스
  rep('Store.init(function(){ render();', 'window.SJWRAP && SJWRAP(); Store.init(function(){ render();');
  const i = h.indexOf('<script'); must(i > 0, 'first script'); h = h.slice(0, i) + script(B.t(SJC + '\n' + SJSITE)) + h.slice(i);
  const cs = h.indexOf('>', h.indexOf('<meta charset')) + 1; h = h.slice(0, cs) + '\n<meta name="robots" content="noindex,nofollow,noarchive">\n' + h.slice(cs);
  return h.replace(/<title>[^<]*<\/title>/, '<title>[제안용 데모] ' + B.name + ' 피팅 예약</title>'); }
function demoHome(k){ const h = read(BRAND[k].home), b = h.lastIndexOf('</body>'); must(b > 0, k + ' body'); return h.slice(0, b) + script(BAR + "\nD7BAR('" + k + "-home', '../', 'static');") + h.slice(b); }
const DEVF = {'index.html': build('public', 'dev'), 'admin/index.html': build('admin', 'dev')};
Object.keys(BRAND).forEach(k => { const B = BRAND[k];
  DEVF[B.dir + '/index.html'] = demoHome(k); DEVF[B.dir + '/admin/index.html'] = demoErp(k); DEVF[B.dir + '/reserve/index.html'] = demoSite(k);
  // 데모 영상: prod/<브랜드>-media/ 에 넣은 파일(예: hero.mp4)을 <브랜드>/media/ 로 복사
  const M = path.join(ROOT, B.media);
  if(fs.existsSync(M)) fs.readdirSync(M).filter(f => /\.(mp4|webm|jpg|png)$/i.test(f)).forEach(f => { DEVF[B.dir + '/media/' + f] = fs.readFileSync(path.join(M, f)); }); });
/* IPPO 글로벌 사이트(K-DESIGNHUB): ERP 세 곳이 디자이너 하우스로 들어감(같은 주소 저장 칸 IPPO_FEED_V1 · IPPO_INBOX_V1)
   * 아직 연동 안 된 브랜드는 prod/ippo-fallback.json 기본값으로 */
(function(){ let h = read('prod/ippo.html'); const fb = fs.existsSync(path.join(ROOT, 'prod/ippo-fallback.json')) ? read('prod/ippo-fallback.json') : '{}';
  const cs = h.indexOf('>', h.indexOf('<meta charset')) + 1; must(cs > 0, 'ippo charset'); h = h.slice(0, cs) + '\n<meta name="robots" content="noindex,nofollow,noarchive">\n' + h.slice(cs);
  const b = h.lastIndexOf('</body>'); must(b > 0, 'ippo body');
  h = h.slice(0, b) + script('window.IPPO_FALLBACK = ' + fb.trim() + ';\n' + read('prod/ippo-core.js') + '\n' + read('prod/ippo-bridge.js') + '\nwindow.IPPO_I18N = ' + JSON.stringify(read('prod/ippo-i18n.txt')) + ';\n' + read('prod/ippo-i18n.js')) + h.slice(b);
  h = h.slice(0, h.lastIndexOf('</body>')) + script(BAR + "\nD7BAR('ippo', '../', 'static');") + h.slice(h.lastIndexOf('</body>'));
  must(!/ARIRANG|아리랑/i.test(h), 'ippo arirang'); DEVF['ippo/index.html'] = h;
  /* 이뽀 관리자: 하우스 상품 반영 · 수수료율 · 주문 정산 */
  let A = read('prod/ippo-admin.html'); const ah = A.indexOf('</head>'); must(ah > 0, 'ippo admin head');
  A = A.slice(0, ah) + '<meta name="robots" content="noindex,nofollow,noarchive">\n' + script('window.IPPO_FALLBACK = ' + fb.trim() + ';\n' + read('prod/ippo-core.js')) + '\n' + A.slice(ah);
  DEVF['ippo/admin/index.html'] = A; })();
site(path.join(ROOT, 'dist/dev'), S.dev, DEVF, 'User-agent: *\nDisallow: /\n');
