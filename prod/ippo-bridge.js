/* IPPO 글로벌 사이트(K-DESIGNHUB) ↔ 드레스샵 ERP 연동 (dress-dev.greenroot.im/ippo/ 전용, 빌드가 맨 뒤에 넣음)
   * ERP(벨에포크 · 시작바이이명순 · 로즈로사)가 이 브라우저 저장 칸 IPPO_FEED_V1 에 올린 디자이너 · 상품을
     글로벌 사이트의 디자이너 하우스 · 상품으로 넣음 (id: erp-be · erp-sj · erp-rr / erp-<브랜드>-<드레스ID>)
   * 아직 한 번도 연동 안 된 브랜드는 빌드가 넣은 기본값(IPPO_FALLBACK)으로 보여 줌
   * 그 하우스 상품으로 들어온 주문 · 문의는 IPPO_INBOX_V1 로 돌려줌 → ERP 'IPPO 글로벌 › 글로벌 주문 · 문의'
   * 서버 · 외부 전송 없음 */
(function(){
  'use strict';
  var FEED = 'IPPO_FEED_V1', INBOX = 'IPPO_INBOX_V1', BR = ['be', 'sj', 'rr'];
  var FB = window.IPPO_FALLBACK || {};
  function readJ(k){ try{ return JSON.parse(localStorage.getItem(k) || '{}') || {}; }catch(e){ return {}; } }
  function dDef(x){ /* 글로벌 사이트 normalize() 와 같은 기본값 */
    var D = {images:[], cats:['bridal'], tags:[], sub1:'#DFA02C', sub2:'#F1E8D0', city:'Seoul', mgr:'', tel:'', email:'', biz:'', addr:'', site:'', insta:'', tagline:'',
      capacity:30, pattern:'자체 운영', custom:'', grading:'44 – 77', fabricSrc:'', factories:[], rate:18, exclusive:'협의 가능', samplePolicy:'스타일당 1pc 별도가',
      contractFrom:'2026-01-01', contractTo:'2027-12-31', pw:'designer2026', order:10, badge:'', concept:'', philosophy:'', history:[], lookbook:[], videos:[], celebs:[], awards:[]};
    for(var k in D) if(x[k] === undefined || x[k] === null) x[k] = D[k];
    if(!x.login) x.login = 'atelier.' + String(x.code || 'xx').toLowerCase(); return x; }
  function pDef(p){ p.images = p.images || []; p.videos = p.videos || []; p.spec = p.spec || []; p.sub = p.sub || ''; p.colorways = p.colorways || ['Ivory']; return p; }
  var SIG = '';
  function merge(){ if(typeof DB === 'undefined' || !DB || !Array.isArray(DB.designers) || !Array.isArray(DB.products)) return false;
    var f = readJ(FEED), sig = JSON.stringify(f).length + ':' + Object.keys(f).map(function(k){ return k + (f[k] && f[k].at); }).join(',');
    var add = [], had = DB.designers.some(function(d){ return /^erp-/.test(d.id) && d._m === SIG; });
    BR.forEach(function(b){ var x = f[b] || FB[b]; if(!x || !x.designer) return; var did = 'erp-' + b, keep = {};
      DB.designers = DB.designers.filter(function(d){ return d.id !== did; });
      var dd = dDef(JSON.parse(JSON.stringify(x.designer))); dd._m = sig; add.push(dd);
      (x.products || []).forEach(function(p0){ var p = pDef(JSON.parse(JSON.stringify(p0))); keep[p.id] = 1;
        var i = DB.products.map(function(q){ return q.id; }).indexOf(p.id); if(i >= 0) DB.products[i] = Object.assign(DB.products[i], p); else DB.products.push(p); });
      /* ERP에서 내린 상품: 지우지 않고 숨김(이미 들어온 주문이 상품을 찾을 수 있게) */
      DB.products.forEach(function(p){ if(p.did === did && !keep[p.id]) p.status = 'hidden'; }); });
    add.sort(function(a, b){ return (a.order || 10) - (b.order || 10); });
    DB.designers = add.concat(DB.designers);
    var changed = sig !== SIG || !had; SIG = sig; return changed; }
  function outbox(){ if(typeof DB === 'undefined' || !DB || !Array.isArray(DB.orders)) return;
    var P = {}, out = {}; DB.products.forEach(function(p){ P[p.id] = p; });
    BR.forEach(function(b){ out[b] = []; });
    DB.orders.forEach(function(o){ var p = P[o.pid]; if(!p || !/^erp-/.test(p.did || '')) return; var b = p.did.slice(4); if(!out[b]) return;
      out[b].push({no:o.no || o.id, kind:o.kind || 'b2b', pid:o.pid, pname:p.name + ' (' + p.code + ')', erpId:p.erpId || '', shop:o.shop || '', country:o.country || '', qty:o.qty || 0, status:o.status || '', date:o.date || '', note:o.note || ''}); });
    BR.forEach(function(b){ out[b].sort(function(x, y){ return String(y.date).localeCompare(String(x.date)); }); });
    try{ var s = JSON.stringify(out); if(localStorage.getItem(INBOX) !== s) localStorage.setItem(INBOX, s); }catch(e){} }
  /* 주소 #designer=erp-be → 그 하우스 페이지 */
  function deep(){ var m = /designer=([\w-]+)/.exec(location.hash || ''); if(m && typeof go === 'function'){ try{ go('designer', {did:m[1]}); }catch(e){} } }
  function run(first){ var ch = merge(); outbox(); if((ch || first) && typeof render === 'function'){ try{ render(); }catch(e){} } if(first) deep(); }
  /* 저장할 때마다 주문 · 문의를 ERP로 */
  if(typeof save === 'function'){ var _sv = save; save = async function(){ var r = await _sv.apply(this, arguments); outbox(); return r; }; }
  window.addEventListener('storage', function(e){ if(e.key === FEED) run(false); });
  window.addEventListener('hashchange', deep);
  /* 글로벌 사이트가 저장된 데이터를 다 불러온 뒤(load) 처음 한 번 */
  window.addEventListener('load', function(){ setTimeout(function(){ run(true); }, 120); });
  setInterval(function(){ run(false); }, 4000);
})();
