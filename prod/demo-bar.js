/* 상단 업체별 메뉴(개발 주소 전체 + 공개 홈페이지): 업체별 긴 버튼(홈페이지 · 피팅 예약 · ERP)
   * 빌드에서 dev 페이지 · 공개 홈페이지에 넣음(직원 ERP 에는 안 들어감)
   * D7BAR(지금 페이지, 사이트 맨 위까지의 상대 경로, 붙이는 방식)
     방식: 'fixed' = 벨에포크 홈페이지(화면 맨 위 고정) · 'adbar' = ERP 상단 바 첫 줄 · 'static' = 페이지 맨 위 */
window.D7BAR = function(cur, base, how, U){
  var B = base || './';
  var CO = [
    {k:'be', n:'BELLE EPOQUE', s:'벨에포크', m:[['home', '홈페이지', B], ['reserve', '피팅 예약', B + '#/reserve'], ['erp', 'ERP', B + 'admin/'], ['maker', '제조사', B + 'admin/?as=mk']]},
    {k:'sj', n:'C:ZACC', s:'시작바이이명순 · 제안용', m:[['home', '홈페이지', B + 'sijak/'], ['reserve', '피팅 예약', B + 'sijak/#/reserve'], ['erp', 'ERP', B + 'sijak/admin/'], ['maker', '제조사', B + 'sijak/admin/#/maker/login']]},
    {k:'rr', n:'ROSE ROSA', s:'로즈로사 · 제안용', m:[['home', '홈페이지', B + 'roserosa/'], ['reserve', '피팅 예약', B + 'roserosa/#/reserve'], ['erp', 'ERP', B + 'roserosa/admin/'], ['maker', '제조사', B + 'roserosa/admin/#/maker/login']]}
  ];
  /* IPPO 글로벌 사이트(세 하우스가 디자이너로 들어감). U.ippo 로 바꿀 수 있음 */
  var IP = (U && U.ippo) || (B + 'ippo/');
  /* U: 주소를 직접 줄 때(공개 홈페이지 → 다른 도메인) {be:[…], sj:[…], rr:[…]} 각각 [홈, 예약, ERP, 제조사] */
  if(U) CO.forEach(function(o){ if(U[o.k]) o.m.forEach(function(m, i){ if(U[o.k][i]) m[2] = U[o.k][i]; }); });
  var css = '.d7bar{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:8px;align-items:stretch;background:#0d0c0b;padding:6px 8px;font-family:"Noto Sans KR",system-ui,sans-serif;box-sizing:border-box;width:100%}'+
    '.d7bar *{box-sizing:border-box}.d7bar>span{display:flex;align-items:center;font-size:10px;letter-spacing:.24em;color:#8f877c;padding:0 6px}'+
    '.d7bar .co{display:flex;gap:4px;border:1px solid #2e2a25;border-radius:8px;padding:3px;min-width:0}'+
    '.d7bar .co b{display:flex;flex-direction:column;justify-content:center;padding:0 12px;font:500 12.5px/1.1 Georgia,serif;letter-spacing:.14em;color:#efe6d8;white-space:nowrap}.d7bar .co b small{font:400 10px/1.3 "Noto Sans KR",sans-serif;letter-spacing:0;color:#9a9188;margin-top:3px}'+
    '.d7bar .co a{flex:1;display:flex;align-items:center;justify-content:center;min-height:34px;padding:0 10px;border-radius:6px;background:#1d1a17;color:#d9d0c3!important;font-size:12.5px!important;font-weight:400;letter-spacing:.02em;text-decoration:none!important;white-space:nowrap;border:0!important;line-height:1!important}'+
    '.d7bar .co a:hover{background:#2c2723}.d7bar .co a.on{background:#efe6d8;color:#141210!important;font-weight:500}.d7bar .co.sj a.on{background:#c9a8a1}.d7bar .co.rr a.on{background:#e3b7b9}'+
    '.d7bar .co b{cursor:pointer;border-radius:6px}.d7bar .co b:hover{background:#1d1a17}.d7bar.one{grid-template-columns:auto 1fr}.d7bar>button{display:flex;align-items:center;gap:4px;border:1px solid #2e2a25;border-radius:8px;background:transparent;color:#d9d0c3;font:400 12px "Noto Sans KR",sans-serif;padding:0 12px;cursor:pointer;white-space:nowrap}.d7bar>button:hover{background:#1d1a17}'+
    '@media(min-width:821px) and (max-width:1280px){.d7bar{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;padding:5px 6px}.d7bar.one{grid-template-columns:auto 1fr}.d7bar>span{display:none}.d7bar .co b{padding:0 7px;font-size:11px;letter-spacing:.06em}.d7bar .co b small{display:none}.d7bar .co{gap:3px}.d7bar .co a{padding:0 4px;font-size:11.5px!important;min-height:30px}}'+
    '@media(max-width:820px){.d7bar.one{grid-template-columns:auto 1fr}.d7bar>button{padding:0 8px;font-size:11px}.d7bar{grid-template-columns:1fr;gap:5px;padding:5px}.d7bar>span{display:none}.d7bar .co b{padding:0 8px;font-size:11px;min-width:92px}.d7bar .co b small{font-size:9px}.d7bar .co a{min-height:30px;font-size:11.5px!important;padding:0 6px}}';
  function now(){ var k = cur; if(cur === 'be-home' || cur === 'sj-home'){ var h = location.hash || '';
      if(/^#\/(reserve|done|my)/.test(h)) k = cur.slice(0, 2) + '-reserve'; }
    if(/-erp$/.test(cur) && (/[?&]as=mk\b/.test(location.search) || /^#\/(maker\/login|erp\/mk)/.test(location.hash||''))) k = cur.slice(0, 2) + '-maker'; return k; }
  /* 회사 브랜드를 누르면 그 회사 메뉴만 보이고, 뒤로 가기(또는 ‹ 전체)로 다시 모두 보임. 같은 탭 안에서 페이지를 옮겨도 유지 */
  var FK = 'd7bar_co';
  function foc(){ try{ return JSON.parse(sessionStorage.getItem(FK) || 'null'); }catch(e){ return null; } }
  function setFoc(v){ try{ if(v) sessionStorage.setItem(FK, JSON.stringify(v)); else sessionStorage.removeItem(FK); }catch(e){} }
  window.D7BAR_pick = function(k){ var f = foc(); if(f && f.k === k){ D7BAR_all(); return; } setFoc({k:k, url:location.href}); try{ history.pushState({d7co:k}, '', location.href); }catch(e){} paint(); fit(); };
  window.D7BAR_all = function(){ var f = foc(); setFoc(null); paint(); fit(); if(f && history.state && history.state.d7co){ try{ history.back(); }catch(e){} } };
  window.addEventListener('popstate', function(e){ var f = foc(); if(!f) return; if(e.state && e.state.d7co) return; if(location.href === f.url){ setFoc(null); paint(); fit(); } });
  (function(){ var f = foc(); if(f && !(history.state && history.state.d7co)){ f.url = location.href; setFoc(f); try{ history.pushState({d7co:f.k}, '', location.href); }catch(e){} } })();
  /* 같은 페이지 안에서 # 만 바뀌는 메뉴(예: ERP → 제조사)는 페이지를 새로 열어 제대로 들어가게 */
  document.addEventListener('click', function(e){ var a = e.target && e.target.closest && e.target.closest('#d7bar a'); if(!a) return;
    if(a.pathname === location.pathname && a.search === location.search && a.host === location.host){ e.preventDefault(); e.stopPropagation(); if(a.href === location.href) location.reload(); else { location.href = a.href; location.reload(); } } }, true);
  function html(){ var c = now(), f = foc(), L = f ? CO.filter(function(o){ return o.k === f.k; }) : CO; if(!L.length) L = CO;
    return (f && L.length === 1 ? '<button type="button" onclick="D7BAR_all()" title="모든 회사 메뉴 보기">‹ 전체</button>' : '<span>DEMO</span>') + L.map(function(o){ return '<div class="co ' + o.k + '"><b onclick="D7BAR_pick(\'' + o.k + '\')" title="' + (f ? '모든 회사 보기' : '이 회사 메뉴만 보기') + '">' + o.n + '<small>' + o.s + '</small></b>' +
    o.m.map(function(m){ return '<a href="' + m[2] + '"' + (c === o.k + '-' + m[0] ? ' class="on"' : '') + '>' + m[1] + '</a>'; }).join('') + '</div>'; }).join(''); }
  function mk(){ var d = document.createElement('div'); d.id = 'd7bar'; d.innerHTML = html(); cls(d); return d; }
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  function cls(d){ var f = foc(); d.className = 'd7bar' + (f && CO.some(function(o){ return o.k === f.k; }) ? ' one' : ''); }
  function paint(){ var d = document.getElementById('d7bar'); if(d){ d.innerHTML = html(); cls(d); return d; }
    if(how === 'adbar'){ var a = document.getElementById('adbar'); if(!a) return null; d = mk(); d.style.flexBasis = '100%'; d.style.margin = '-7px -12px 2px'; d.style.width = 'calc(100% + 24px)'; a.insertBefore(d, a.firstChild); return d; }
    d = mk(); document.body.insertBefore(d, document.body.firstChild);
    if(how === 'fixed'){ d.style.position = 'fixed'; d.style.top = '0'; d.style.left = '0'; d.style.right = '0'; d.style.zIndex = '1001'; fit(); }
    return d; }
  /* 벨에포크 홈페이지: 화면(#site-root)을 메뉴 높이만큼 내림 */
  function fit(){ var d = document.getElementById('d7bar'); if(!d || how !== 'fixed') return; var s = document.getElementById('d7barfit'); if(!s){ s = document.createElement('style'); s.id = 'd7barfit'; document.head.appendChild(s); }
    s.textContent = 'html:root body #site-root{top:' + d.offsetHeight + 'px!important}html:root body #erp-root{top:' + d.offsetHeight + 'px!important}'; }
  /* 화면 왼쪽 아래 IPPO 글로벌 메뉴: 글로벌 사이트 · 이뽀 관리자 · 디자이너 하우스 */
  function fab(){ if(document.getElementById('ippofab')) return; var w = document.createElement('div'); w.id = 'ippofab';
    var L = [['ippo', 'IPPO 글로벌 사이트', IP], ['adm', '이뽀 관리자', IP + 'admin/']].concat(CO.map(function(o){ return ['h-' + o.k, o.n + ' 하우스', IP + '#designer=erp-' + o.k]; }));
    w.innerHTML = '<div class="m">' + L.map(function(m, i){ return (i === 2 ? '<hr>' : '') + '<a href="' + m[2] + '"' + (cur === m[0] ? ' class="on"' : '') + '>' + m[1] + '</a>'; }).join('') + '</div>' +
      '<button type="button" title="IPPO 글로벌 메뉴"><i>ippo</i>글로벌</button>';
    w.querySelector('button').onclick = function(e){ e.stopPropagation(); w.classList.toggle('open'); };
    document.addEventListener('click', function(e){ if(!w.contains(e.target)) w.classList.remove('open'); });
    document.body.appendChild(w); low(); }
  /* 데모 ERP 맨 아래 안내 띠가 있으면 그 위로 */
  function low(){ var w = document.getElementById('ippofab'); if(!w) return; var b = 14;
    ['sjdemo'].forEach(function(id){ var e = document.getElementById(id); if(e && getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().bottom >= innerHeight - 2) b += e.offsetHeight; });
    w.style.bottom = b + 'px'; }
  var fc = document.createElement('style'); fc.textContent = '#ippofab{position:fixed;left:14px;bottom:14px;z-index:2147483000;font-family:"Noto Sans KR",system-ui,sans-serif}'+
    '#ippofab>button{display:flex;align-items:center;gap:7px;height:40px;padding:0 15px 0 13px;border:1px solid #3a3530;border-radius:21px;background:#141210;color:#efe6d8;font-size:12.5px;letter-spacing:.06em;box-shadow:0 6px 18px rgba(0,0,0,.25);cursor:pointer}'+
    '#ippofab>button i{font:600 16px/1 Georgia,serif;font-style:normal;background:linear-gradient(90deg,#3D7FE0,#43C08C,#F5C63A,#F26B45);-webkit-background-clip:text;background-clip:text;color:transparent}'+
    '#ippofab .m{display:none;position:absolute;left:0;bottom:48px;min-width:200px;background:#141210;border:1px solid #3a3530;border-radius:12px;padding:6px;box-shadow:0 10px 30px rgba(0,0,0,.3)}#ippofab.open .m{display:block}'+
    '#ippofab .m a{display:block;padding:9px 12px;border-radius:8px;color:#d9d0c3!important;text-decoration:none!important;font-size:13px!important;white-space:nowrap}#ippofab .m a:hover{background:#2c2723}#ippofab .m a.on{background:#efe6d8;color:#141210!important}'+
    '#ippofab .m hr{border:0;border-top:1px solid #2e2a25;margin:5px 4px}@media print{#ippofab{display:none}}';
  document.head.appendChild(fc);
  if(document.body) fab(); else document.addEventListener('DOMContentLoaded', fab);
  setTimeout(low, 800); setTimeout(low, 2500); window.addEventListener('resize', low);
  paint(); window.addEventListener('hashchange', paint); window.addEventListener('resize', fit);
  if(how === 'adbar'){ var n = 0, t = setInterval(function(){ if(paint() || ++n > 100) clearInterval(t); }, 200); }
  if(typeof window.sRender === 'function'){ var sr = window.sRender; window.sRender = function(){ var r = sr.apply(this, arguments); try{ paint(); }catch(e){} return r; }; }
};
