// 운영 빌드: src 원본(D7) → docs/index.html(홈페이지) · docs/admin/index.html(직원 ERP)
// 사용: node tools/build.js
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'prod/config.json'), 'utf8'));
const SRC = fs.readFileSync(path.join(ROOT, 'src/D7_7.11.2_belle-epoque.html'), 'utf8');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SUPA = read('tools/vendor/supabase-2.118.0.umd.js');
const SYNC = read('prod/sync.js'), ADMIN = read('prod/admin.js'), PUBLIC = read('prod/public.js');

function must(cond, msg){ if(!cond) throw new Error('build: ' + msg); }
function script(js){ must(!/<\/script/i.test(js), 'inline script contains </script'); return '<script>' + js + '\n</script>'; }

function build(kind){
  let h = SRC;
  // 1) 데모 상단바 제거
  const a0 = h.indexOf('<div id="adbar">'); must(a0 > 0, 'adbar not found');
  const a1 = h.indexOf('</div></div>', a0); must(a1 > a0, 'adbar end not found');
  h = h.slice(0, a0) + h.slice(a1 + '</div></div>'.length);

  // 2) 저장소 정의(script #2) 바로 뒤에 운영 레이어 삽입
  const k = h.indexOf("var DB_KEY = "); must(k > 0, 'DB_KEY not found');
  const e = h.indexOf('</script>', k); must(e > k, 'script end not found');
  const conf = 'window.D7CFG=' + JSON.stringify({url: cfg.url, anon: cfg.anon, adminPath: '/admin/', sitePath: '/', test: !!cfg.test}) + ';';
  const layer = script(conf) + script(SUPA) + (kind === 'admin' ? script(SYNC) + script(ADMIN) : script(PUBLIC));
  h = h.slice(0, e + 9) + layer + h.slice(e + 9);

  // 3) 모든 스크립트 뒤 덮어쓰기
  const b = h.lastIndexOf('</body>'); must(b > 0, 'body end');
  h = h.slice(0, b) + script('window.D7POST && window.D7POST();') + h.slice(b);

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
  if(kind === 'admin'){
    meta += '<meta name="robots" content="noindex,nofollow">\n';
    // 다른 사이트 안에 넣어 클릭을 가로채는 공격 방지(헤더를 못 쓰는 GitHub Pages 대신)
    meta += '<style id="d7fb">html{display:none}</style>' + script("if(self===top){var s=document.getElementById('d7fb');s&&s.remove();}else{top.location=self.location;}");
  }
  const hd = h.indexOf('<head>'); must(hd >= 0, 'head');
  const cs = h.indexOf('>', h.indexOf('<meta charset', hd)) + 1; must(cs > hd, 'charset meta');
  h = h.slice(0, cs) + '\n' + meta + h.slice(cs);
  h = h.replace(/<title>[^<]*<\/title>/, kind === 'admin' ? '<title>BELLE EPOQUE ERP</title>' : '<title>BELLE EPOQUE — 벨에포크 웨딩</title>');
  return h;
}

const out = path.join(ROOT, 'docs');
fs.mkdirSync(path.join(out, 'admin'), {recursive: true});
const pub = build('public'), adm = build('admin');
fs.writeFileSync(path.join(out, 'index.html'), pub);
fs.writeFileSync(path.join(out, 'admin/index.html'), adm);
fs.writeFileSync(path.join(out, 'CNAME'), cfg.domain + '\n');
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /admin/\n');
fs.writeFileSync(path.join(out, '404.html'), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/"><title>BELLE EPOQUE</title>');
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
console.log('docs/index.html', pub.length, sha(pub));
console.log('docs/admin/index.html', adm.length, sha(adm));
