/* IPPO 글로벌 사이트(K-DESIGNHUB) ↔ 드레스샵 ERP 연동 (dress-dev.greenroot.im/ippo/ 전용, 빌드가 ippo-core.js 다음에 넣음)
   * ERP(벨에포크 · 시작바이이명순 · 로즈로사) = 디자이너 하우스 (id: erp-be · erp-sj · erp-rr)
   * 하우스 프로필은 ERP 것을 그대로, 상품은 이뽀 관리자가 '반영'한 것만(반영할 때 모습 그대로) 보여 줌
   * 이뽀 관리자가 하우스를 숨기거나, ERP에서 비공개로 바꾼 상품은 글로벌에서 숨김
   * 그 하우스 상품으로 들어온 주문 · 문의는 판매가 · 디자이너 수수료 · 이뽀 몫과 함께 IPPO_INBOX_V1 로 → ERP · 이뽀 관리자
   * 서버 · 외부 전송 없음 */
(function(){
  'use strict';
  var C = window.IPPOC; if(!C) return;
  function dDef(x){ /* 글로벌 사이트 normalize() 와 같은 기본값 */
    var D = {images:[], cats:['bridal'], tags:[], sub1:'#DFA02C', sub2:'#F1E8D0', city:'Seoul', mgr:'', tel:'', email:'', biz:'', addr:'', site:'', insta:'', tagline:'',
      capacity:30, pattern:'자체 운영', custom:'', grading:'44 – 77', fabricSrc:'', factories:[], rate:20, exclusive:'협의 가능', samplePolicy:'스타일당 1pc 별도가',
      contractFrom:'2026-01-01', contractTo:'2027-12-31', pw:'designer2026', order:10, badge:'', concept:'', philosophy:'', history:[], lookbook:[], videos:[], celebs:[], awards:[]};
    for(var k in D) if(x[k] === undefined || x[k] === null) x[k] = D[k];
    if(!x.login) x.login = 'atelier.' + String(x.code || 'xx').toLowerCase(); return x; }
  function pDef(p){ p.images = p.images || []; p.videos = p.videos || []; p.spec = p.spec || []; p.sub = p.sub || ''; p.colorways = p.colorways || ['Ivory']; return p; }
  function cp(x){ return JSON.parse(JSON.stringify(x)); }
  var SIG = '';
  function merge(){ if(typeof DB === 'undefined' || !DB || !Array.isArray(DB.designers) || !Array.isArray(DB.products)) return false;
    var f = C.feed(), a = C.admin();
    var sig = JSON.stringify([C.BR.map(function(b){ return (f[b] || {}).at; }), a.rate, a.house, Object.keys(a.ok).map(function(k){ return k + a.ok[k].v; })]);
    var had = DB.designers.some(function(d){ return /^erp-/.test(d.id) && d._m === SIG; }), add = [];
    C.BR.forEach(function(b){ var x = f[b]; if(!x || !x.designer) return; var did = 'erp-' + b, live = {}, keep = {};
      /* ERP가 올린 상품 + 기본(하우스 공개 컬렉션) 상품 */
      (x.products || []).concat(((window.IPPO_FALLBACK || {})[b] || {}).products || []).forEach(function(p){ live[p.id] = 1; });
      DB.designers = DB.designers.filter(function(d){ return d.id !== did; });
      var dd = dDef(cp(x.designer)); dd._m = sig; dd.rate = a.rate[b]; if(a.house[b] === 'hidden') dd.status = 'hidden'; add.push(dd);
      Object.keys(a.ok).forEach(function(id){ var o = a.ok[id]; if(!o.snap || o.snap.did !== did) return; keep[id] = 1;
        var p = pDef(cp(o.snap)); p.status = live[id] && a.house[b] !== 'hidden' ? 'active' : 'hidden';
        var i = DB.products.map(function(q){ return q.id; }).indexOf(id); if(i >= 0) DB.products[i] = Object.assign(DB.products[i], p); else DB.products.push(p); });
      /* 이뽀 관리자가 내린 상품: 지우지 않고 숨김(이미 들어온 주문이 상품을 찾을 수 있게) */
      DB.products.forEach(function(p){ if(p.did === did && !keep[p.id]) p.status = 'hidden'; }); });
    add.sort(function(x, y){ return (x.order || 10) - (y.order || 10); });
    DB.designers = add.concat(DB.designers);
    var changed = sig !== SIG || !had; SIG = sig; return changed; }
  function outbox(){ if(typeof DB === 'undefined' || !DB || !Array.isArray(DB.orders)) return;
    var P = {}, out = {}, a = C.admin(), fx = (DB.settings && DB.settings.fx) || 1380; DB.products.forEach(function(p){ P[p.id] = p; });
    C.BR.forEach(function(b){ out[b] = []; });
    DB.orders.forEach(function(o){ var p = P[o.pid]; if(!p || !/^erp-/.test(p.did || '')) return; var b = p.did.slice(4); if(!out[b]) return;
      var usd = 0; try{ usd = typeof amt === 'function' ? amt(o) : 0; }catch(e){}
      var krw = o.kind === 'b2c' ? (p.krw || 0) * (o.qty || 0) : Math.round(usd * fx), rate = a.rate[b], fee = Math.round(krw * rate / 100);
      var st = ''; try{ st = typeof ORDER_ST !== 'undefined' && ORDER_ST[o.status] ? ORDER_ST[o.status][0] : ''; }catch(e){}
      /* 개인(B2C) 주문은 한 번에 결제: 선금 단계 대신 결제 상태로 */
      var ps = (o.payment || {}).status; if(o.kind === 'b2c' && o.status === 'deposit' && ps === 'paid') st = '결제 완료 · 제작 대기'; else if(o.kind === 'b2c' && o.status === 'inquiry' && ps === 'pending') st = '입금 대기';
      out[b].push({no:o.no || o.id, kind:o.kind || 'b2b', pid:o.pid, pname:p.name + ' (' + p.code + ')', erpId:p.erpId || '', shop:o.shop || '', country:o.country || '', qty:o.qty || 0,
        status:o.status || '', stLabel:st, date:o.date || '', note:o.note || '', usd:usd, krw:krw, rate:rate, fee:fee, pay:krw - fee}); });
    C.BR.forEach(function(b){ out[b].sort(function(x, y){ return String(y.date).localeCompare(String(x.date)); }); });
    try{ var s = JSON.stringify(out); if(localStorage.getItem(C.INBOX) !== s) localStorage.setItem(C.INBOX, s); }catch(e){} }
  /* 주소 #designer=erp-be → 그 하우스 페이지 */
  function deep(){ var m = /designer=([\w-]+)/.exec(location.hash || ''); if(m && typeof go === 'function'){ try{ go('designer', {did:m[1]}); }catch(e){} } }
  function run(first){ var ch = merge(); outbox(); if((ch || first) && typeof render === 'function'){ try{ render(); }catch(e){} } if(first) deep(); }
  /* 저장할 때마다 주문 · 문의를 ERP로 */
  if(typeof save === 'function'){ var _sv = save; save = async function(){ var r = await _sv.apply(this, arguments); outbox(); return r; }; }
  window.addEventListener('storage', function(e){ if(e.key === C.FEED || e.key === C.ADMIN) run(false); });
  window.addEventListener('hashchange', deep);
  /* 글로벌 사이트가 저장된 데이터를 다 불러온 뒤(load) 처음 한 번 */
  window.addEventListener('load', function(){ setTimeout(function(){ run(true); }, 120); });
  setInterval(function(){ run(false); }, 4000);
})();
