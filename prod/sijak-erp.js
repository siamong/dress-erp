/* 시작바이이명순 제안용 ERP 데모 (dress-dev.greenroot.im/sijak/admin/ 전용)
   * 서버에 연결하지 않음: 로그인 없이 가상 데이터로 바로 열림 · 바꾼 내용은 이 브라우저(localStorage)에만 저장
   * 벨에포크 서버 · 데이터와 섞이지 않음 · 이름만 시작바이이명순(C:ZACC)으로 바꾸고 벨에포크 사진 주소는 비움 */
(function(){
  'use strict';
  var KEY = 'sijak_erp_demo_v4', REV = 1;
  var RP = [['BELLE ÉPOQUE', 'C:ZACC'], ['BELLE EPOQUE', 'C:ZACC'], ['Belle *Époque*', 'C:*ZACC*'], ['Belle Époque', 'C:ZACC'], ['Belle Epoque', 'C:ZACC'], ['belle epoque', 'c:zacc'], ['벨에포크 웨딩', '시작바이이명순'], ['벨에포크', '시작바이이명순'], ['@epoquewed.official', '@czacc_official'], ['@epoquewed_wedding', '@czacc_official'], ['epoquewed.com', 'example.com'], ['epoquewed', 'czacc'], ['[시작바이이명순] [시작바이이명순]', '[시작바이이명순]']];
  function swap(t){ for(var i = 0; i < RP.length; i++) if(t.indexOf(RP[i][0]) >= 0) t = t.split(RP[i][0]).join(RP[i][1]); return t; }
  function demoDoc(){
    var j = swap(JSON.stringify(window.seedDB()));
    j = j.replace(/"https?:\/\/[^"]*epoquewed[^"]*"/g, '""');
    var d = JSON.parse(j);
    if(d.shop){ d.shop.name = 'C:ZACC'; d.shop.ko = '시작바이이명순'; d.shop.addr = '서울 (데모 · 가상 주소)'; d.shop.tel = '02-0000-0000'; d.shop.ig = '@czacc_official'; }
    (d.users || []).forEach(function(u){ if(u.id === 'U1'){ u.name = '데모 대표'; u.title = '대표'; u.ini = '대'; } delete u.pw; });
    return d;
  }
  function fixCo(d){ if(!d || !d.company) return; var c = d.company;
    Object.assign(c, {name:'시작바이이명순 (데모)', en:'C:ZACC', bizNo:'000-00-00000', corpNo:'', ceo:'데모 대표', openDate:'', zip:'00000', addr:'서울 (데모 · 가상 주소)', addr2:'', tel:'02-0000-0000', fax:'', email:'demo@example.com', taxEmail:'demo@example.com', mailOrder:'(데모)', privacyOfficer:'데모 담당자', stampText:'시작바이이명순\n데모', note:'제안용 데모의 가상 정보예요. 실제 사업자 정보가 아니에요.'});
    if(c.bank) c.bank = {name:'(데모)', acct:'000-000-000000', holder:'시작바이이명순 (데모)'}; }
  function load(){ try{ var s = localStorage.getItem(KEY); if(s) return JSON.parse(s); }catch(e){} var d = demoDoc(); fixCo(d); return d; }
  function save(){ try{ if(window.DB){ localStorage.setItem(KEY, JSON.stringify(clean(window.DB))); } }catch(e){} }
  window.D7DEMORESET = function(){ if(!confirm('데모 데이터를 처음 상태로 되돌릴까요? 이 브라우저에서 바꾼 내용이 모두 지워져요.')) return; try{ localStorage.removeItem(KEY); }catch(e){} location.reload(); };
  function json(x){ return Promise.resolve(new Response(JSON.stringify(x), {status:200, headers:{'Content-Type':'application/json'}})); }
  var real = window.fetch;
  window.fetch = function(u){ u = String(u && u.url || u);
    if(u.indexOf('/rpc/erp_me') >= 0) return json({erp_user_id:'U1', role:'owner'});
    if(u.indexOf('/rpc/erp_load') >= 0) return json({doc:load(), rev:REV});
    if(u.indexOf('/rpc/erp_push') >= 0){ REV++; setTimeout(save, 0); return json({rev:REV, others:[]}); }
    if(u.indexOf('/rpc/erp_since') >= 0) return json({batches:[]});
    if(u.indexOf('/rpc/') >= 0) return json(null);
    if(/supabase\.co/.test(u)) return json({});
    return real.apply(this, arguments); };
  /* 화면 글자: 남은 벨에포크 이름을 시작바이이명순으로 */
  function walk(root){ if(!root) return;
    if(root.nodeType === 3){ var v = root.nodeValue, w = swap(v); if(w !== v) root.nodeValue = w; return; }
    if(root.nodeType !== 1 || root.id === 'sjdemo') return;
    if(root.closest && root.closest('#sjdemo')) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n; while((n = tw.nextNode())){ if(n.parentNode && n.parentNode.closest && n.parentNode.closest('#sjdemo')) continue; var x = n.nodeValue, y = swap(x); if(y !== x) n.nodeValue = y; } }
  function bar(){ if(document.getElementById('sjdemo')) return; var b = document.createElement('div'); b.id = 'sjdemo';
    b.innerHTML = '<b>제안용 ERP 데모</b> · 시작바이이명순 공식 시스템이 아니에요 · 모든 고객 · 예약 · 금액은 가상 데이터 · 바꾼 내용은 이 브라우저에만 저장돼요 <a href="../">홈페이지 데모</a><a href="../../">벨에포크 데모</a><button onclick="D7DEMORESET()">데이터 초기화</button>';
    document.body.appendChild(b);
    var st = document.createElement('style'); st.textContent = '#sjdemo{position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#7a2e2e;color:#fff;font:12px/1.5 "Noto Sans KR",system-ui,sans-serif;text-align:center;padding:6px 10px}#sjdemo b{font-weight:500}#sjdemo a,#sjdemo button{color:#fff;margin-left:10px;text-decoration:underline;background:none;border:0;font:inherit;cursor:pointer}#d7test{display:none!important}body{padding-bottom:30px}';
    document.head.appendChild(st); }
  function clean(o){ return JSON.parse(swap(swap(JSON.stringify(o).replace(/"https?:\/\/[^"]*epoquewed[^"]*"/g, '""')))); }
  function start(){
    if(typeof window.beSeed === 'function'){ var bs = window.beSeed; window.beSeed = function(){ return clean(bs.apply(this, arguments)); }; }
    bar(); walk(document.body); document.title = '[제안용 데모] 시작바이이명순 ERP';
    try{ new MutationObserver(function(ms){ ms.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes, walk); if(m.type === 'characterData') walk(m.target); }); }).observe(document.body, {childList:true, subtree:true}); }catch(e){}
    var go = function(){ if(window.D7ADMIN && D7ADMIN.enter) D7ADMIN.enter().then(function(){ setTimeout(function(){ if(window.DB){ Object.keys(DB).forEach(function(k){ if(DB[k] && typeof DB[k] === 'object') DB[k] = clean(DB[k]); }); fixCo(DB); try{ D7ADMIN.ST.base = JSON.parse(JSON.stringify(DB)); }catch(e){} } save(); walk(document.body); document.title = '[제안용 데모] 시작바이이명순 ERP'; }, 50); }); else setTimeout(go, 100); };
    setTimeout(go, 300);
  }
  window.addEventListener('load', start);
  window.addEventListener('beforeunload', save);
})();
