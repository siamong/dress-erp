/* 상단 업체별 메뉴(개발 주소 전체 + 공개 홈페이지): 업체별 긴 버튼(홈페이지 · 피팅 예약 · ERP)
   * 빌드에서 dev 페이지 · 공개 홈페이지에 넣음(직원 ERP 에는 안 들어감)
   * D7BAR(지금 페이지, 사이트 맨 위까지의 상대 경로, 붙이는 방식)
     방식: 'fixed' = 벨에포크 홈페이지(화면 맨 위 고정) · 'adbar' = ERP 상단 바 첫 줄 · 'static' = 페이지 맨 위 */
window.D7BAR = function(cur, base, how, U){
  var B = base || './';
  var CO = [
    {k:'be', n:'BELLE EPOQUE', s:'벨에포크', m:[['home', '홈페이지', B], ['reserve', '피팅 예약', B + '#/reserve'], ['erp', 'ERP', B + 'admin/'], ['maker', '제조사', B + 'admin/?as=mk']]},
    {k:'sj', n:'C:ZACC', s:'시작바이이명순 · 제안용', m:[['home', '홈페이지', B + 'sijak/'], ['reserve', '피팅 예약', B + 'sijak/#/reserve'], ['erp', 'ERP', B + 'sijak/admin/'], ['maker', '제조사', B + 'sijak/admin/#/maker/login']]}
  ];
  /* U: 주소를 직접 줄 때(공개 홈페이지 → 다른 도메인) {be:[홈, 예약, ERP, 제조사], sj:[홈, 예약, ERP, 제조사]} */
  if(U) CO.forEach(function(o){ if(U[o.k]) o.m.forEach(function(m, i){ if(U[o.k][i]) m[2] = U[o.k][i]; }); });
  var css = '.d7bar{display:grid;grid-template-columns:auto 1fr 1fr;gap:8px;align-items:stretch;background:#0d0c0b;padding:6px 8px;font-family:"Noto Sans KR",system-ui,sans-serif;box-sizing:border-box;width:100%}'+
    '.d7bar *{box-sizing:border-box}.d7bar>span{display:flex;align-items:center;font-size:10px;letter-spacing:.24em;color:#8f877c;padding:0 6px}'+
    '.d7bar .co{display:flex;gap:4px;border:1px solid #2e2a25;border-radius:8px;padding:3px;min-width:0}'+
    '.d7bar .co b{display:flex;flex-direction:column;justify-content:center;padding:0 12px;font:500 12.5px/1.1 Georgia,serif;letter-spacing:.14em;color:#efe6d8;white-space:nowrap}.d7bar .co b small{font:400 10px/1.3 "Noto Sans KR",sans-serif;letter-spacing:0;color:#9a9188;margin-top:3px}'+
    '.d7bar .co a{flex:1;display:flex;align-items:center;justify-content:center;min-height:34px;padding:0 10px;border-radius:6px;background:#1d1a17;color:#d9d0c3!important;font-size:12.5px!important;font-weight:400;letter-spacing:.02em;text-decoration:none!important;white-space:nowrap;border:0!important;line-height:1!important}'+
    '.d7bar .co a:hover{background:#2c2723}.d7bar .co a.on{background:#efe6d8;color:#141210!important;font-weight:500}.d7bar .co.sj a.on{background:#c9a8a1}'+
    '@media(max-width:820px){.d7bar{grid-template-columns:1fr;gap:5px;padding:5px}.d7bar>span{display:none}.d7bar .co b{padding:0 8px;font-size:11px;min-width:92px}.d7bar .co b small{font-size:9px}.d7bar .co a{min-height:30px;font-size:11.5px!important;padding:0 6px}}';
  function now(){ var k = cur; if(cur === 'be-home' || cur === 'sj-home'){ var h = location.hash || '';
      if(/^#\/(reserve|done|my)/.test(h)) k = cur.slice(0, 2) + '-reserve'; }
    if(/-erp$/.test(cur) && (/[?&]as=mk\b/.test(location.search) || /^#\/(maker\/login|erp\/mk)/.test(location.hash||''))) k = cur.slice(0, 2) + '-maker'; return k; }
  function html(){ var c = now(); return '<span>DEMO</span>' + CO.map(function(o){ return '<div class="co ' + o.k + '"><b>' + o.n + '<small>' + o.s + '</small></b>' +
    o.m.map(function(m){ return '<a href="' + m[2] + '"' + (c === o.k + '-' + m[0] ? ' class="on"' : '') + '>' + m[1] + '</a>'; }).join('') + '</div>'; }).join(''); }
  function mk(){ var d = document.createElement('div'); d.className = 'd7bar'; d.id = 'd7bar'; d.innerHTML = html(); return d; }
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  function paint(){ var d = document.getElementById('d7bar'); if(d){ d.innerHTML = html(); return d; }
    if(how === 'adbar'){ var a = document.getElementById('adbar'); if(!a) return null; d = mk(); d.style.flexBasis = '100%'; d.style.margin = '-7px -12px 2px'; d.style.width = 'calc(100% + 24px)'; a.insertBefore(d, a.firstChild); return d; }
    d = mk(); document.body.insertBefore(d, document.body.firstChild);
    if(how === 'fixed'){ d.style.position = 'fixed'; d.style.top = '0'; d.style.left = '0'; d.style.right = '0'; d.style.zIndex = '1001'; fit(); }
    return d; }
  /* 벨에포크 홈페이지: 화면(#site-root)을 메뉴 높이만큼 내림 */
  function fit(){ var d = document.getElementById('d7bar'); if(!d || how !== 'fixed') return; var s = document.getElementById('d7barfit'); if(!s){ s = document.createElement('style'); s.id = 'd7barfit'; document.head.appendChild(s); }
    s.textContent = 'html:root body #site-root{top:' + d.offsetHeight + 'px!important}html:root body #erp-root{top:' + d.offsetHeight + 'px!important}'; }
  paint(); window.addEventListener('hashchange', paint); window.addEventListener('resize', fit);
  if(how === 'adbar'){ var n = 0, t = setInterval(function(){ if(paint() || ++n > 100) clearInterval(t); }, 200); }
  if(typeof window.sRender === 'function'){ var sr = window.sRender; window.sRender = function(){ var r = sr.apply(this, arguments); try{ paint(); }catch(e){} return r; }; }
};
