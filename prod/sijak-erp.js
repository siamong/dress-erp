/* 시작바이이명순 제안용 ERP 데모 (dress-dev.greenroot.im/sijak/admin/ 전용)
   * 서버에 연결하지 않음: 로그인 없이 가상 데이터로 바로 열림
   * 이 브라우저의 저장 칸(SJ.KEY)을 '가짜 서버'로 씀 — 홈페이지 데모(/sijak/)의 피팅 예약도 같은 칸에 저장돼서
     몇 초 안에 ERP 피팅룸 · 고객관리에 나타남(벨에포크 운영 사이트와 같은 흐름)
   * 벨에포크 서버 · 데이터와 섞이지 않음 (SJ 는 sijak-common.js) */
(function(){
  'use strict';
  var REV = 1, SEEN = '';
  function doc(){ var d = SJ.get(); if(!d){ d = SJ.demo(window.seedDB()); SJ.put(d); } else if(SJ.looks(d)) SJ.put(d); return d; }
  function json(x){ return Promise.resolve(new Response(JSON.stringify(x), {status:200, headers:{'Content-Type':'application/json'}})); }
  function body(o){ try{ return JSON.parse(o && o.body || '{}'); }catch(e){ return {}; } }
  window.D7DEMORESET = SJ.reset;
  var real = window.fetch;
  window.fetch = function(u, o){ u = String(u && u.url || u);
    if(u.indexOf('/rpc/erp_me') >= 0) return json({erp_user_id:'U1', role:'owner'});
    if(u.indexOf('/rpc/erp_load') >= 0){ var d = doc(); SEEN = d.savedAt; return json({doc:d, rev:REV}); }
    if(u.indexOf('/rpc/erp_push') >= 0){ var ops = body(o).p_ops || [], d2 = doc();
      try{ D7SYNC.apply(d2, ops); }catch(e){ return json({rev:REV, others:[]}); }
      SEEN = SJ.put(SJ.clean(d2)); REV++; return json({rev:REV, others:[]}); }
    if(u.indexOf('/rpc/erp_since') >= 0){ var d3 = SJ.get(), A = window.D7ADMIN && D7ADMIN.ST;
      if(!d3 || d3.savedAt === SEEN || !A || !A.base) return json({batches:[], rev:REV});
      SEEN = d3.savedAt; var ch = D7SYNC.diff(A.base, d3).filter(function(op){ return op.p && op.p[0] !== 'savedAt'; });
      if(!ch.length) return json({batches:[], rev:REV});
      REV++; return json({batches:[{rev:REV, ops:ch}], rev:REV}); }
    if(u.indexOf('/rpc/') >= 0) return json(null);
    if(/supabase\.co/.test(u)) return json({});
    return real.apply(this, arguments); };
  function bar(){ if(document.getElementById('sjdemo')) return; var b = document.createElement('div'); b.id = 'sjdemo';
    b.innerHTML = '<b>제안용 ERP 데모</b> · 시작바이이명순 공식 시스템이 아니에요 · 가상 데이터 · 홈페이지 데모의 피팅 예약이 여기로 들어와요 · 이 브라우저에만 저장 <a href="../#/reserve">홈페이지 피팅 예약</a><a href="../">홈페이지 데모</a><a href="../../">벨에포크 데모</a><button onclick="D7DEMORESET()">데이터 초기화</button>';
    document.body.appendChild(b);
    var st = document.createElement('style'); st.textContent = '#sjdemo{position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#7a2e2e;color:#fff;font:12px/1.5 "Noto Sans KR",system-ui,sans-serif;text-align:center;padding:6px 10px}#sjdemo b{font-weight:500}#sjdemo a,#sjdemo button{color:#fff;margin-left:10px;text-decoration:underline;background:none;border:0;font:inherit;cursor:pointer}#d7test,.lfoot6,#adbar #who{display:none!important}body{padding-bottom:30px}';
    document.head.appendChild(st); }
  /* 제조사 메뉴(#/maker/login)로 들어오면: 데이터만 불러오고 대표 대신 데모 제조사 계정으로 바로 로그인 */
  var MK0 = /^#\/maker\/login/.test(location.hash);
  /* 데모: 제조사 로그인 화면에 어떤 이메일 · 비밀번호를 넣어도 데모 제조사 계정으로 바로 들어감(실제 계정 · 서버 없음) */
  function demoMaker(){ try{ return mfDB().accts.filter(function(x){ var m = mfMaker(x.maker); return x.st === '활성' && x.pw && /\.demo$/i.test(x.email || '') && m && m.st === '활성'; })[0] || null; }catch(e){ return null; } }
  function easyLogin(){ if(typeof window.mfLogin !== 'function' || window.mfLogin.sjEasy) return; var f = window.mfLogin;
    window.mfLogin = function(email, pw){ try{ var a = mfDB().accts.filter(function(x){ return String(x.email || '').toLowerCase() === String(email || '').trim().toLowerCase(); })[0];
        if(!(a && a.pw === pw)){ var d = demoMaker(); if(d) return f.call(this, d.email, d.pw); } }catch(e){}
      return f.apply(this, arguments); };
    window.mfLogin.sjEasy = true; }
  function start(){
    easyLogin();
    /* 데모: 제조사 로그인 화면의 '직원 로그인으로' → 로그인 없이 직원 ERP(대표)로 바로 */
    document.addEventListener('click', function(e){ var a = e.target && e.target.closest && e.target.closest('.mkl-foot a'); if(!a || !/직원/.test(a.textContent)) return; e.preventDefault(); e.stopPropagation();
      try{ sessionStorage.removeItem('ad_user'); }catch(x){} location.href = location.pathname; }, true);
    if(typeof window.beSeed === 'function'){ var bs = window.beSeed; window.beSeed = function(){ return SJ.clean(bs.apply(this, arguments)); }; }
    bar(); SJ.watch('#sjdemo, #d7bar, #ippofab, .ipno'); document.title = '[제안용 데모] 시작바이이명순 ERP';
    var go = function(){ if(window.D7ADMIN && D7ADMIN.enter) D7ADMIN.enter().then(function(){ setTimeout(function(){ if(window.DB){
        Object.keys(DB).forEach(function(k){ if(DB[k] && typeof DB[k] === 'object') DB[k] = SJ.clean(DB[k]); }); SJ.fixCo(DB);
        try{ D7ADMIN.ST.base = D7SYNC.clone(DB); }catch(e){} SEEN = SJ.put(D7SYNC.clone(DB)); }
      document.title = '[제안용 데모] 시작바이이명순 ERP';
      if(MK0){ MK0 = false; S.user = null; S.ltab = 'maker'; try{ mode('erp'); }catch(e){}
        /* 데모 제조사 계정으로 바로 로그인(로그인 화면 건너뜀) · 데모 계정이 없으면 로그인 화면 */
        var ma = demoMaker();
        if(ma && mfLogin(ma.email, ma.pw)) return;
        render(); try{ history.replaceState(null, '', '#/maker/login'); }catch(e){} } }, 50); }); else setTimeout(go, 100); };
    setTimeout(go, 300);
    /* 다른 탭(홈페이지 예약)에서 바뀌면 바로 한 번 받아 옴 */
    window.addEventListener('storage', function(e){ if(e.key === SJ.KEY) document.dispatchEvent(new Event('visibilitychange')); });
  }
  window.addEventListener('load', start);
})();
