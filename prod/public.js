/* ═══════════ D7 운영 — 홈페이지(공개) 모드 ═══════════
   * 데이터: 서버의 공개 스냅샷만 받음(고객 이름 · 연락처 · 내부 정보 없음)
   * 쓰기: 예약 · 취소 · QnA · 후기 · 회원가입은 서버 함수로만(서버에서 검증 · 횟수 제한)
   * 브라우저 저장소에 개인정보를 남기지 않음                                         */
(function(){
  'use strict';
  var CFG = window.D7CFG;
  var sb = window.supabase.createClient(CFG.url, CFG.anon, {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false}});
  window.D7SB = sb;
  var ST = {ready:false, cbs:[], at:0, loading:null};

  window.lsGet = function(){ return null; };
  window.lsSet = function(){};
  window.rawGet = function(){ return null; };
  window.rawSet = function(){};
  try{ localStorage.removeItem(window.DB_KEY || 'BELLE_EPOQUE_V1'); }catch(e){}
  Store._pull = function(){}; Store._apply = function(){}; Store.reset = function(){};
  Store.save = function(){ /* 공개 화면의 저장은 서버 함수로만 */ };

  var css = '#adbar{display:none!important}:root{--adh:0px!important}#erp-root{display:none!important}'+
    'a[href^="#/login/"],a[href^="#/creator"],a[href="#/partners"],a[href^="#/admin"],a[href^="#/staff"]{display:none!important}'+
    '.d7load{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#fbf9f6;z-index:9999;letter-spacing:.3em;color:#8C8478;font:15px "Cormorant Garamond",serif}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  if(CFG.test || CFG.env === 'dev'){ var tb = function(){ if(document.getElementById('d7test')) return; var b = document.createElement('div'); b.id = 'd7test';
      b.setAttribute('style', 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9998;background:#2a2622;color:#fff;font:12.5px/1.4 system-ui,sans-serif;padding:7px 14px;border-radius:20px;box-shadow:0 4px 14px rgba(0,0,0,.15);max-width:calc(100% - 32px);text-align:center');
      b.textContent = (CFG.env === 'dev' ? 'DEV · 개발용 화면 · ' : '') + '테스트 운영 중 · 사업자 정보는 가상이며 예약 · 문의는 실제로 처리되지 않을 수 있어요'; document.body.appendChild(b); };
    if(document.body) tb(); else document.addEventListener('DOMContentLoaded', tb); }

  function rpc(fn, args){ return sb.rpc(fn, args || {}).then(function(r){ if(r.error) throw r.error; if(r.data && !Array.isArray(r.data) && r.data.error) throw new Error(r.data.error); return r.data; }); }
  function msgOf(e){ var m = String((e && (e.message || e.msg)) || e || '');
    if(/rate_limited/.test(m)) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
    if(/slot_full/.test(m)) return '방금 마감된 시간이에요. 다른 시간을 골라 주세요.';
    if(/closed_day/.test(m)) return '휴무일이에요. 다른 날짜를 골라 주세요.';
    if(/consent_required/.test(m)) return '필수 동의 항목에 체크해 주세요.';
    if(/already_joined/.test(m)) return '이미 가입된 번호예요. 매장으로 문의해 주세요.';
    if(/weak_password/.test(m)) return '비밀번호는 영문과 숫자를 섞어 8자 이상이에요.';
    if(/not_found/.test(m)) return '연락처와 예약 번호를 확인해 주세요.';
    if(/invalid/.test(m)) return '입력한 정보를 확인해 주세요.';
    if(/Failed to fetch|NetworkError/i.test(m)) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
    return '처리하지 못했어요. 잠시 후 다시 시도해 주세요.'; }
  function say(m){ try{ sToast(m); }catch(e){ alert(m); } }

  /* ── 공개 스냅샷 → DB ── */
  var ID_MAPS = {cust:1, stl:1, memos:1, settled:1, holidays:1, workdays:1};
  function emptify(v){ if(Array.isArray(v)) return []; if(v && typeof v === 'object'){ var o = {}; Object.keys(v).forEach(function(k){ o[k] = emptify(v[k]); }); return o; } return v; }
  function skeleton(){ var s = seedDB(), o = {}; Object.keys(s).forEach(function(k){ o[k] = ID_MAPS[k] ? {} : emptify(s[k]); }); return o; }
  function install(snap){
    var base = skeleton();
    Object.keys(snap || {}).forEach(function(k){ if(snap[k] !== null && snap[k] !== undefined) base[k] = snap[k]; });
    base.ver = DBVER;
    /* 내 예약 조회 결과는 다시 받아도 유지 */
    if(window.DB && DB.bookings){ var mine = DB.bookings.filter(function(b){ return b._mine; }); mine.forEach(function(m){ var i = base.bookings.findIndex(function(b){ return b.id === m.id; }); if(i >= 0) base.bookings[i] = m; else base.bookings.push(m); }); }
    if(window.DB && DB.site && DB.site.be && DB.site.be.qna){ var myq = DB.site.be.qna.filter(function(q){ return q._mine; }); myq.forEach(function(m){ var L = base.site.be.qna, i = L.findIndex(function(q){ return q.id === m.id; }); if(i >= 0) L[i] = m; }); }
    window.DB = base;
  }
  function load(){ if(ST.loading) return ST.loading;
    ST.loading = rpc('site_snapshot').then(function(snap){ install(snap); ST.at = Date.now(); ST.loading = null; return true; })
      .catch(function(e){ ST.loading = null; throw e; });
    return ST.loading; }
  window.D7REFRESH = function(force){ if(!force && Date.now() - ST.at < 60000) return Promise.resolve(false); return load().then(function(){ try{ sRender(true); }catch(e){} return true; }).catch(function(){ return false; }); };

  Store.init = function(cb){ if(ST.ready){ cb && cb(); } else if(cb) ST.cbs.push(cb); };
  var cover = null;
  function boot(){
    cover = document.createElement('div'); cover.className = 'd7load'; cover.textContent = 'BELLE EPOQUE'; document.body.appendChild(cover);
    load().then(function(){ ST.ready = true; Store.ready = true; var c = ST.cbs; ST.cbs = []; c.forEach(function(f){ try{ f(); }catch(e){ console.error(e); } });
      try{ mode('site'); }catch(e){} try{ if(location.hash && location.hash.length > 2) addrGo(location.hash); else sRender(false); }catch(e){}
      if(cover){ cover.remove(); cover = null; } })
    .catch(function(){ if(cover) cover.innerHTML = '<div style="text-align:center;line-height:2;letter-spacing:.05em;font-family:system-ui">잠시 연결이 원활하지 않아요.<br><a href="" style="border-bottom:1px solid">다시 시도</a></div>'; });
    setInterval(function(){ if(!document.hidden) window.D7REFRESH(false); }, 120000);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);

  /* ── 다른 스크립트 실행 뒤 덮어쓰기 ── */
  var MY = {phone:'', code:''};
  window.D7POST = function(){
    window.mode = (function(m0){ return function(){ return m0('site'); }; })(window.mode);
    try{ document.body.className = 'm-site'; }catch(e){}
    var _go = window.addrGo;
    window.addrGo = function(h){ if(/^#\/(erp\/|admin\/login|staff\/login)/.test(h || '')){ location.href = CFG.adminPath; return true; } return _go(h); };

    /* 준비 중(2차) 화면: MY WEDDING · 파트너 · 크리에이터 */
    var _sRender = window.sRender;
    window.sRender = function(keep){
      var hh = (window.SITE && SITE.h) || '';
      if(/^#\/(login(\/.*)?|creators?(\/.*)?|soon\/(partner|creator)|partners|find|(partner|planner|staff|admin)\/login)$/.test(hh)){
        try{ paintNav(); }catch(e){}
        $('#smain').innerHTML = '<div class="be-page"><section class="be-sec" style="padding:18vh 20px;text-align:center"><div class="eyebrow">MY WEDDING</div><h1 class="serif" style="font-size:clamp(34px,4vw,52px);font-weight:400;margin:14px 0 18px">곧 열어요</h1><p class="story">MY WEDDING · 파트너사 · 크리에이터 로그인은 준비 중이에요.<br>예약 확인은 <a href="#/my" style="border-bottom:1px solid">내 예약 조회</a>에서, 그 밖의 문의는 매장으로 연락해 주세요.</p></section></div>'+(typeof footer === 'function' ? footer() : '');
        return;
      }
      if(/^#\/reserve/.test(hh)) window.D7REFRESH(false);
      return _sRender.apply(this, arguments);
    };
    ['siteCustLogin', 'sitePortalLogin', 'crLoginSite', 'cjSubmit', 'custAs', 'as'].forEach(function(n){ if(typeof window[n] === 'function') window[n] = function(){ sGo('#/login'); return false; }; });
    window.refCapture = function(){};
    /* 1차 출시에서 쓰지 않는 로그인 · 파트너 · 크리에이터 메뉴는 화면에서 아예 뺌 */
    window.siteUbar = function(){ return ''; };
    window.siteLoginLink = function(){ return ''; };
    var HIDE_SEL = 'a[href^="#/login"],a[href*="/login"],a[href="#/partners"],a[href^="#/creator"],a[href^="#/admin"],a[href^="#/staff"],a[href^="#/partner/"],a[href^="#/planner/"],.lgrow,.lgalt,section.be-cust,.custhome';
    /* 하단 로그인 링크: 테스트 운영에선 모두 같은 로그인 화면(관리자 주소)으로. 실제 운영에선 파트너 · 크리에이터는 준비 중 안내 */
    function footLinks(){
      var bt = document.querySelector('#site-root footer .be-ft-bt'); if(!bt || bt.querySelector('.d7lg')) return;
      var s = document.createElement('span'); s.className = 'be-ft-lg d7lg';
      (CFG.test ? [['신부님', CFG.adminPath + '?as=cu', true], ['파트너', CFG.adminPath + '?as=ag', true], ['플래너', CFG.adminPath + '?as=p1', true], ['크리에이터', CFG.adminPath + '?as=cr', true], ['관리자', CFG.adminPath, true]] : [['관리자', CFG.adminPath, true], ['파트너', '#/soon/partner'], ['크리에이터', '#/soon/creator']]).forEach(function(x){
        var a = document.createElement('a'); a.textContent = x[0] + ' 로그인'; a.href = x[1]; if(x[2]) a.rel = 'noopener'; s.appendChild(a);
      });
      bt.appendChild(s);
    }
    function strip(){ try{ Array.prototype.forEach.call(document.querySelectorAll('#site-root ' + HIDE_SEL.split(',').join(',#site-root ')), function(e){ if(!e.closest('.d7lg')) e.remove(); }); }catch(e){} footLinks(); }
    window.D7STRIP = strip;
    var _sr2 = window.sRender; window.sRender = function(){ var x = _sr2.apply(this, arguments); strip(); return x; };
    var _pn = window.paintNav; if(typeof _pn === 'function') window.paintNav = function(){ var x = _pn.apply(this, arguments); strip(); return x; };

    /* 예약 요청 */
    window.submitBooking = function(){
      var ph = digits(RS.phone);
      if(!(RS.bride.trim() && ph.length >= 10 && RS.agree)){ say('필수 정보를 확인해 주세요'); return; }
      if(!ffSiteOk()){ say('피팅비 · 취소 위약금 규정에 동의해 주세요'); return; }
      if(window.__d7busy) return; window.__d7busy = true;
      var fx = null; try{ fx = ffSiteX(); }catch(e){}
      var wish = []; try{ wish = WISH.slice(0, 6).concat(pkAll().filter(function(id){ return WISH.indexOf(id) < 0; })).slice(0, 12); }catch(e){}
      rpc('site_book', {p:{bride:RS.bride, groom:RS.groom, phone:ph, wdate:RS.wdate, venue:RS.venue, date:RS.date, time:RS.time, type:RS.type, memo:RS.memo,
        wish:wish, agree:!!RS.agree, ffAgree:(typeof ffCfg === 'function') ? {ver:ffCfg().ver, std:fx ? fx.id : 'walk'} : null}})
      .then(function(r){
        var phone = ph.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
        DB.bookings.push({id:r.id, _mine:true, date:r.date, time:r.time, room:r.room, type:RS.type, bride:RS.bride.trim(), phone:phone, st:'요청', code:r.code, wish:[], stylist:'', agency:''});
        MY = {phone:ph, code:r.code}; ME = phone; var done = r.id; rsReset(); sGo('#/done/'+done);
        setTimeout(function(){ window.D7REFRESH(true); }, 1500);
      }).catch(function(e){ var m = msgOf(e); say(m); if(/slot_full/.test(String(e && e.message))){ RS.step = 2; RS.time = ''; window.D7REFRESH(true); } })
      .finally(function(){ window.__d7busy = false; });
    };

    /* 내 예약 조회 · 취소 */
    function lookup(ph, code){ return rpc('site_my_bookings', {p_phone:ph, p_code:code}).then(function(list){
      DB.bookings = DB.bookings.filter(function(b){ return !b._mine; });
      var phone = ph.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
      (list || []).forEach(function(b){ b._mine = true; b.phone = phone; b.wish = b.wish || []; b.stylist = ''; var i = DB.bookings.findIndex(function(x){ return x.id === b.id; }); if(i >= 0) DB.bookings[i] = b; else DB.bookings.push(b); });
      MY = {phone:ph, code:code}; ME = phone; }); }
    window.myLookup = function(){ var p = digits(($('#s-lp') || {}).value), c = (($('#s-lc') || {}).value || '').trim();
      if(p.length < 10 || !/^\d{6}$/.test(c)){ say('연락처와 예약 번호 6자리를 확인해 주세요'); return; }
      lookup(p, c).then(function(){ sRender(true); }).catch(function(e){ say(msgOf(e)); }); };
    window.myCancel = function(id){ var b = DB.bookings.filter(function(x){ return x.id === id; })[0]; if(!b || !MY.code) return;
      if(!confirm(fmtD(b.date)+' '+b.time+' '+btype(b.type).t+' 예약을 취소할까요?')) return;
      rpc('site_cancel', {p_id:id, p_phone:MY.phone, p_code:MY.code}).then(function(){ return lookup(MY.phone, MY.code); })
        .then(function(){ say('예약을 취소했어요'); sRender(true); window.D7REFRESH(true); }).catch(function(e){ say(msgOf(e)); }); };
    var _pMy = window.pMy;
    window.pMy = function(){ var h = _pMy.apply(this, arguments).replace(/<p class="note">프로토타입[\s\S]*?<\/p>/, ''); return h.replace('placeholder="4자리"', 'placeholder="6자리" inputmode="numeric" maxlength="6"')
      .replace(/<div class="mywd">[\s\S]*?<\/div>(?=<\/div>$)/, '').replace(/<button class="btn sm" onclick="LGF\.phone=ME;sGo\('#\/login'\)">[^<]*<\/button>/, '')
      .replace('onclick="ME=null;sRender(true)"', 'onclick="ME=null;D7MYCLR();sRender(true)"'); };
    window.D7MYCLR = function(){ MY = {phone:'', code:''}; DB.bookings = DB.bookings.filter(function(b){ return !b._mine; }); };

    /* QnA */
    window.beQnaSubmit = function(){ var f = BQ, p = digits(f.phone);
      if(!f.name.trim() || !f.t.trim() || !f.body.trim()){ say('이름 · 제목 · 내용을 입력해 주세요'); return; }
      if(p.length < 10){ say('휴대폰 번호를 확인해 주세요'); return; } if(!/^\d{4}$/.test(f.pw)){ say('비밀번호는 숫자 4자리예요'); return; }
      if(!f.agree){ say('개인정보 수집 · 이용에 동의해 주세요'); return; }
      rpc('site_qna_submit', {p:{cat:f.cat, name:f.name, phone:p, pw:f.pw, secret:!!f.secret, t:f.t, body:f.body, agree:!!f.agree}}).then(function(r){
        var pw = f.pw; BQ = {cat:'피팅 예약', name:'', phone:'', pw:'', t:'', body:'', secret:true, agree:false, open:false};
        return load().then(function(){ return openMine(p, pw); }).then(function(){ BOPEN = r.id; say('문의를 남겼어요. 답변이 달리면 여기서 확인할 수 있어요'); sRender(true); });
      }).catch(function(e){ say(msgOf(e)); }); };
    function openMine(p, w){ return rpc('site_qna_mine', {p_phone:p, p_pw:w}).then(function(list){
      var L = (DB.site.be.qna = DB.site.be.qna || []);
      (list || []).forEach(function(q){ q._mine = true; q.phone = p; q.pw = w; var i = L.findIndex(function(x){ return x.id === q.id; }); if(i >= 0) L[i] = q; else L.unshift(q); });
      BQME = {p:p, w:w}; return (list || []).length; }); }
    window.beQnaLook = function(){ var p = digits(($('#be-qp') || {}).value), w = (($('#be-qw') || {}).value || '').trim();
      if(p.length < 10 || w.length !== 4){ say('휴대폰과 비밀번호 4자리를 입력해 주세요'); return; }
      openMine(p, w).then(function(n){ if(!n){ say('일치하는 문의가 없어요'); return; } say(n+'개의 내 문의를 열었어요'); sRender(true); }).catch(function(e){ say(msgOf(e)); }); };

    /* 후기(사진은 매장 확인 후 직원이 올림) */
    window.beRvPhoto = function(){ say('사진은 게시 확인 후 매장에서 함께 올려 드려요. 카카오톡 채널로 보내 주세요.'); };
    window.beRvSubmit = function(){ var f = BRV;
      if(!f.name.trim() || !f.t.trim() || !f.body.trim()){ say('이름 · 제목 · 내용을 입력해 주세요'); return; } if(!f.agree){ say('게시 동의에 체크해 주세요'); return; }
      rpc('site_review_submit', {p:{name:f.name, wdate:f.wdate, rate:f.rate, t:f.t, body:f.body, agree:!!f.agree}}).then(function(){
        BRV = {open:false, name:'', wdate:'', rate:5, t:'', body:'', img:'', agree:false}; say('후기를 보냈어요. 확인 후 게시돼요'); sRender(true);
      }).catch(function(e){ say(msgOf(e)); }); };

    /* 회원가입(문자 인증 없이 · 샵 확인 후 연결) */
    window.mbPhoneRow = function(f, key){ return '<label class="w">휴대폰 *<input type="tel" autocomplete="tel" value="'+esc(f.phone||'')+'" placeholder="010-0000-0000" oninput="'+key+'.phone=this.value;'+key+'.ok=true"></label><small class="be-hint w">가입 후 매장에서 본인 확인을 마치면 기존 예약 · 계약 정보와 연결돼요.</small>'; };
    var _pJoin = window.pJoin;
    window.pJoin = function(){ return _pJoin.apply(this, arguments).replace('<h3>1. 휴대폰 인증</h3>', '<h3>1. 휴대폰</h3>').replace('휴대폰 번호로 가입하면 예약 · 계약 · 일정 · 드레스 · 채팅을 MY WEDDING에서 한 번에 볼 수 있어요.', '가입하시면 매장에서 확인한 뒤 예약 · 계약 정보를 연결해 드려요.').replace(/<a class="btn ghost" href="#\/login">[^<]*<\/a>/, ''); };
    window.mbJoin = function(){ var f = MJ, ph = digits(f.phone);
      if(ph.length < 10){ say('휴대폰 번호를 확인해 주세요'); return; }
      if(!(f.pw.length >= 8 && /[A-Za-z]/.test(f.pw) && /\d/.test(f.pw))){ say('비밀번호는 영문과 숫자를 섞어 8자 이상이에요'); return; }
      if(f.pw !== f.pw2){ say('비밀번호 확인이 달라요'); return; } if(!f.name.trim()){ say('신부님 이름을 입력해 주세요'); return; }
      if(!f.agT || !f.agP){ say('필수 약관에 동의해 주세요'); return; }
      rpc('site_join', {p:{phone:ph, pw:f.pw, name:f.name, groom:f.groom, wdate:f.wdate, via:f.via === 'etc' ? '' : f.via, viaTxt:f.via === 'etc' ? f.viaTxt : '', agT:!!f.agT, agP:!!f.agP, agM:!!f.agM}})
        .then(function(){ var nm = f.name.trim(); MJ = {name:'', groom:'', phone:'', code:'', sent:'', sentAt:0, ok:false, pw:'', pw2:'', wdate:'', via:'', viaTxt:'', agT:false, agP:false, agM:false};
          say(nm+' 신부님, 가입을 환영해요. 매장에서 확인 후 연락드릴게요'); sGo('#/'); })
        .catch(function(e){ say(msgOf(e)); }); };
    window.mbFindSave = function(){ say('비밀번호 재설정은 매장으로 문의해 주세요'); };

    /* 가상 브랜드 데모: 한 주소에서 BELLE EPOQUE ↔ MAISON ÉLIA(가상 브랜드) 전환 — 문구 · 색만 바꾸고 데이터 · 예약은 같음 */
    (function(){
      var BK = 'be_brand', RP = [['BELLE ÉPOQUE', 'MAISON ÉLIA'], ['BELLE EPOQUE', 'MAISON ÉLIA'], ['Belle *Époque*', 'Maison *Élia*'], ['Belle Époque', 'Maison Élia'], ['Belle Epoque', 'Maison Elia'], ['belle epoque wedding', 'maison élia'], ['belle epoque', 'maison élia'], ['벨에포크 웨딩', '메종 엘리아'], ['벨에포크', '메종 엘리아'], ['차유리 디자이너', '엘리아 디자이너']];
      window.beBrand = function(){ try{ return localStorage.getItem(BK) === 'elia' ? 'elia' : 'be'; }catch(e){ return 'be'; } };
      function on(){ return beBrand() === 'elia'; }
      function swap(t){ for(var i = 0; i < RP.length; i++) if(t.indexOf(RP[i][0]) >= 0) t = t.split(RP[i][0]).join(RP[i][1]); return t; }
      var _BE = window.BE, cache = {src:null, out:null};
      window.BE = function(){ var b = _BE.apply(this, arguments); if(!on()) return b;
        var j = JSON.stringify(b); if(cache.src === j) return cache.out;
        var o = JSON.parse(swap(j)); if(o.popup) o.popup.on = false; cache.src = j; cache.out = o; return o; };
      function walk(root){ if(!on() || !root) return;
        if(root.nodeType === 3){ if(root.parentNode && root.parentNode.closest && root.parentNode.closest('#be-brsw')) return; var v = root.nodeValue, w = swap(v); if(w !== v) root.nodeValue = w; return; }
        if(root.nodeType !== 1) return;
        if(root.id === 'be-brsw' || (root.closest && root.closest('#be-brsw'))) return;
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n; while((n = tw.nextNode())){ if(n.parentNode && n.parentNode.closest && n.parentNode.closest('#be-brsw')) continue; var x = n.nodeValue, y = swap(x); if(y !== x) n.nodeValue = y; }
        Array.prototype.forEach.call(root.querySelectorAll ? root.querySelectorAll('[alt],[title],[aria-label],[placeholder]') : [], function(e){ ['alt', 'title', 'aria-label', 'placeholder'].forEach(function(k){ var v = e.getAttribute(k); if(v){ var w = swap(v); if(w !== v) e.setAttribute(k, w); } }); }); }
      function paint(){ var sr = document.getElementById('site-root'); if(sr) sr.classList.toggle('br-elia', on()); document.body.classList.toggle('br-elia', on());
        if(on()){ walk(document.body); var t = swap(document.title); if(t !== document.title) document.title = t; } else if(/MAISON ÉLIA|메종 엘리아/.test(document.title)) document.title = document.title.replace('MAISON ÉLIA — 메종 엘리아', 'BELLE EPOQUE — 벨에포크 웨딩');
        var bar = document.getElementById('be-brsw');
        if(!bar){ bar = document.createElement('div'); bar.id = 'be-brsw'; document.body.appendChild(bar); }
        bar.innerHTML = '<span>BRAND</span><button class="'+(on() ? '' : 'on')+'" onclick="beSetBrand(\'be\')">BELLE EPOQUE</button><button class="'+(on() ? 'on' : '')+'" onclick="beSetBrand(\'elia\')">MAISON ÉLIA<small>가상 · 데모</small></button>';
        bar.style.display = (window.MODE === 'erp') ? 'none' : ''; }
      window.beSetBrand = function(v){ try{ localStorage.setItem(BK, v); }catch(e){} if(v !== 'elia') location.reload(); else { sRender(false); paint(); } };
      var css = document.createElement('style'); css.textContent =
        '#site-root.be.br-elia{--paper:#FFFFFF;--paper2:#F6EEEB;--ink:#2A1F24;--ink2:#5A4A50;--mute:#97868C;--line:#EADDD8;--gold:#B0767E;--dark:#2A1E23}'+
        'body.br-elia #site-root .be-band,body.br-elia #site-root .be-hero{background-color:#2A1E23}body.br-elia #site-root .eyebrow{color:#B0767E}'+
        'body.br-elia .be-hl a span{background:linear-gradient(135deg,#E3B7B5,#8E5A63)}body.br-elia .be-rl-me i{background:#F3DCD8}'+
        '#be-brsw{position:fixed;left:14px;bottom:14px;z-index:90;display:flex;align-items:center;gap:2px;background:rgba(255,255,255,.94);border:1px solid #DDD5CB;border-radius:30px;padding:3px 3px 3px 12px;box-shadow:0 8px 24px rgba(0,0,0,.12);font-family:inherit}'+
        '#be-brsw span{font-size:9.5px;letter-spacing:.2em;color:#9A9188;margin-right:6px}#be-brsw button{border:0;background:transparent;color:#4B4743;font-size:10.5px;letter-spacing:.14em;padding:8px 12px;border-radius:30px;cursor:pointer;line-height:1.1;display:flex;flex-direction:column;align-items:center}'+
        '#be-brsw button small{font-size:9px;letter-spacing:.02em;opacity:.7;margin-top:2px}#be-brsw button.on{background:#161412;color:#fff}body.br-elia #be-brsw button.on{background:#2A1E23}'+
        '@media(max-width:900px){#be-brsw{bottom:auto;top:72px;left:50%;transform:translateX(-50%);padding:2px;box-shadow:0 4px 14px rgba(0,0,0,.15)}#be-brsw span,#be-brsw button small{display:none}#be-brsw button{padding:7px 11px;font-size:9.5px;white-space:nowrap}}';
      document.head.appendChild(css);
      var _sr = window.sRender; window.sRender = function(){ var r = _sr.apply(this, arguments); try{ paint(); }catch(e){} return r; };
      try{ new MutationObserver(function(ms){ if(!on()) return; ms.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes, walk); }); }).observe(document.body, {childList:true, subtree:true}); }catch(e){}
      try{ paint(); }catch(e){}
    })();

    /* 홈 메인 2가지: CLASSIC(기존) · REELS(세로 영상 · 릴스 그리드 구성) — 한 주소에서 위쪽 버튼으로 전환 */
    (function(){
      var KEY = 'be_home_style';
      function bk(){ return KEY + (window.beBrand && beBrand() === 'elia' ? '_elia' : ''); }
      function style(){ var v = null; try{ v = localStorage.getItem(bk()); }catch(e){} if(!v) v = (window.beBrand && beBrand() === 'elia') ? 'reels' : 'classic'; return v === 'reels' ? 'reels' : 'classic'; }
      window.beHomeStyle = function(v){ try{ localStorage.setItem(bk(), v); }catch(e){} sRender(true); try{ window.scrollTo(0, 0); }catch(e){} };
      var css = document.createElement('style'); css.textContent =
        '.be-sw{position:absolute;left:48px;top:104px;z-index:6;display:flex;background:rgba(20,18,16,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.28);border-radius:30px;padding:3px}'+
        '.be-sw button{border:0!important;background:transparent!important;color:rgba(255,255,255,.8)!important;-webkit-text-fill-color:currentColor;font-size:11px!important;font-weight:500;line-height:1!important;letter-spacing:.18em;padding:9px 16px!important;border-radius:30px;cursor:pointer;width:auto!important;height:auto!important}.be-sw button.on{background:#fff!important;color:#161412!important}'+
        '.be-rl{background:var(--dark,#0f0e0d);color:#f4efe7;position:relative;padding:120px 0 90px!important;overflow:hidden}'+
        '.be-rl-in{max-width:1240px;margin:0 auto;padding:0 48px!important;box-sizing:border-box;display:grid;grid-template-columns:1fr auto 1fr;gap:56px;align-items:center}'+
        '.be-rl-l .eyebrow{color:#b9ad9a}.be-rl-l h1{font-family:var(--serif,serif);font-weight:400;font-size:58px;line-height:1.02;margin:18px 0 26px}.be-rl-l p{color:#cfc6b8;font-size:14px;line-height:1.9;max-width:360px}'+
        '.be-rl-l .acts{display:flex;gap:10px;margin-top:32px;flex-wrap:wrap}.be-rl-l .btn.ln{background:transparent!important;color:#f4efe7!important;border:1px solid rgba(255,255,255,.55)!important}'+
        '.be-rl-ph{position:relative;height:min(78vh,760px);aspect-ratio:9/16;border-radius:26px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.12)}'+
        '.be-rl-ph iframe{position:absolute;top:0;left:50%;height:100%;aspect-ratio:16/9;width:auto;transform:translateX(-50%) scale(1.02);border:0;pointer-events:none}'+
        '.be-rl-ph .sh{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),transparent 22%,transparent 58%,rgba(0,0,0,.72));pointer-events:none}'+
        '.be-rl-bar{position:absolute;top:12px;left:12px;right:12px;height:2px;background:rgba(255,255,255,.3);border-radius:2px;overflow:hidden}.be-rl-bar i{display:block;height:100%;width:0;background:#fff;animation:beRlBar 12s linear infinite}@keyframes beRlBar{to{width:100%}}'+
        '.be-rl-top{position:absolute;top:26px;left:16px;right:16px;display:flex;justify-content:space-between;font-size:12px;letter-spacing:.2em;color:#fff}'+
        '.be-rl-side{position:absolute;right:12px;bottom:110px;display:flex;flex-direction:column;gap:18px;align-items:center}'+
        '.be-rl-side a,.be-rl-side button{display:flex;flex-direction:column;align-items:center;gap:5px;color:#fff;background:none;border:0;font-size:10.5px!important;font-weight:500;line-height:1!important;letter-spacing:.04em;padding:0!important;cursor:pointer;text-decoration:none}'+
        '.be-rl-side b{width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.16);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:400}'+
        '.be-rl-cap{position:absolute;left:16px;right:70px;bottom:20px;color:#fff}.be-rl-me{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:600}'+
        '.be-rl-me i{width:32px;height:32px;border-radius:50%;background:#f4efe7;color:#161412;display:flex;align-items:center;justify-content:center;font:italic 13px/1 var(--serif,serif)}'+
        '.be-rl-cap p{font-size:12.5px;line-height:1.6;margin:9px 0 7px;color:rgba(255,255,255,.9)}.be-rl-cap small{font-size:11px;opacity:.75}'+
        '.be-rl-r h4{font-size:11px;letter-spacing:.24em;color:#b9ad9a;font-weight:500;margin-bottom:16px}.be-rl-nx{display:grid;gap:12px}'+
        '.be-rl-nx a{display:grid;grid-template-columns:64px 1fr;gap:14px;align-items:center;color:#f4efe7;text-decoration:none}.be-rl-nx a span:first-child{display:block;width:64px;aspect-ratio:9/16;overflow:hidden;border-radius:8px;background:#26231f}'+
        '.be-rl-nx img{width:100%;height:100%;object-fit:cover}.be-rl-nx b{display:block;font-weight:500;font-size:14px}.be-rl-nx small{font-size:11.5px;color:#a79d8e}'+
        '.be-hl{background:var(--paper,#faf8f4);padding:56px 0 18px}.be-hl .wrap{display:flex;gap:30px;justify-content:center;flex-wrap:wrap}'+
        '.be-hl a{display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--ink,#161412);text-decoration:none;font-size:11.5px;letter-spacing:.12em}'+
        '.be-hl a span{width:86px;height:86px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#c8b48f,#7b6a52)}.be-hl a span>*{width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid var(--paper,#faf8f4);display:flex;align-items:center;justify-content:center;background:#161412;color:#f4efe7;font:italic 22px/1 var(--serif,serif)}'+
        '.be-rg{padding:40px 0 100px;background:var(--paper,#faf8f4)}.be-rg .be-hd{margin-bottom:26px}.be-rg-g{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}'+
        '.be-rg-t{position:relative;aspect-ratio:9/16;overflow:hidden;background:#ece6dc;cursor:pointer}.be-rg-t .phw,.be-rg-t>img{display:block;width:100%;height:100%}.be-rg-t svg,.be-rg-t img{width:100%;height:100%;object-fit:cover;transition:transform .6s}'+
        '.be-rg-t:hover svg,.be-rg-t:hover img{transform:scale(1.04)}.be-rg-t:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 60%,rgba(0,0,0,.55))}'+
        '.be-rg-t em{position:absolute;top:12px;right:12px;z-index:1;color:#fff;font-style:normal;font-size:15px;text-shadow:0 1px 6px rgba(0,0,0,.5)}.be-rg-t div{position:absolute;left:14px;right:14px;bottom:12px;z-index:1;color:#fff}.be-rg-t div b{display:block;font-weight:500;font-size:14px}.be-rg-t div small{font-size:11px;opacity:.8;letter-spacing:.1em}'+
        '@media(max-width:900px){.be-rl{padding:0!important}.be-rl-in{display:block;padding:0!important}.be-rl-l,.be-rl-r{display:none}.be-rl-ph{height:100svh;width:100%;aspect-ratio:auto;border-radius:0;border:0}.be-rl-top{top:200px}.be-rl-bar{top:192px}.be-sw{top:142px!important;left:50%;transform:translateX(-50%)}'+
        '.be-hl .wrap{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;padding:0 18px;gap:18px}.be-hl a span{width:68px;height:68px}.be-rg-g{gap:2px}.be-rg-t div b{font-size:12px}}';
      document.head.appendChild(css);
      function sw(cur){ return '<div class="be-sw"><button class="'+(cur === 'classic' ? 'on' : '')+'" onclick="beHomeStyle(\'classic\')">CLASSIC</button><button class="'+(cur === 'reels' ? 'on' : '')+'" onclick="beHomeStyle(\'reels\')">REELS</button></div>'; }
      function plain(t){ return String(t || '').replace(/\*/g, '').replace(/<[^>]*>/g, ''); }
      function feat(){ var D = shown(); return D.filter(function(d){ return d.feat; }).concat(D.filter(function(d){ return !d.feat; })); }
      function thumb(d, k){ return dressSVG(d, {key:d.id, sfx:k}); }
      window.beShare = function(){ var u = location.origin + location.pathname, t = 'BELLE EPOQUE';
        if(navigator.share){ navigator.share({title:t, url:u}).catch(function(){}); return; }
        try{ navigator.clipboard.writeText(u).then(function(){ say('주소를 복사했어요'); }); }catch(e){ say(u); } };
      function reels(base){
        var b = BE(), v = b.video || {}, F = feat(), i0 = base.indexOf('<section class="be-hero"'), i1 = base.indexOf('<section class="be-band"');
        var pop = i0 > 0 ? base.slice(0, i0) : '', rest = i1 >= 0 ? base.slice(i1) : '';
        var vid = v.vimeo ? '<iframe src="https://player.vimeo.com/video/'+encodeURIComponent(v.vimeo)+'?background=1&autoplay=1&loop=1&muted=1&byline=0&title=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" title="BELLE EPOQUE film" frameborder="0"></iframe>' : (v.poster ? beImg(v.poster, 'BELLE EPOQUE') : '');
        var phone = '<div class="be-rl-ph">'+vid+'<div class="sh"></div><div class="be-rl-bar"><i></i></div><div class="be-rl-top"><span>REELS</span><span>BELLE EPOQUE</span></div>'+
          '<div class="be-rl-side"><a href="#/collection"><b>♡</b>컬렉션</a><a href="#/reserve"><b>✦</b>예약</a><a href="#/notice/review"><b>❝</b>후기</a><button onclick="beShare()"><b>↗</b>공유</button></div>'+
          '<div class="be-rl-cap"><div class="be-rl-me"><i>B</i>belle epoque wedding</div><p>'+esc(plain(v.eyebrow || 'HAUTE COUTURE & CONTEMPORARY'))+' — 청담 본점 프라이빗 피팅</p><small>♪ BELLE EPOQUE film</small></div></div>';
        var next = F.slice(0, 3).map(function(d){ return '<a href="#/dress/'+d.id+'"><span>'+thumb(d, 'n')+'</span><span><b>'+esc(d.name)+'</b><small>'+esc(lineOf(d.line).en)+' · '+esc(d.sil || '')+'</small></span></a>'; }).join('');
        var hero = '<section class="be-rl">'+sw('reels')+'<div class="be-rl-in"><div class="be-rl-l"><div class="eyebrow">'+esc(v.eyebrow || '')+'</div><h1>'+rt(v.title || 'Belle Époque')+'</h1><p>'+rt(b.intro || '')+'</p>'+
          '<div class="acts"><a class="btn light" href="#/reserve">피팅 예약하기</a><a class="btn ln" href="#/collection">컬렉션 보기</a></div></div>'+phone+
          '<div class="be-rl-r"><h4>UP NEXT</h4><div class="be-rl-nx">'+next+'</div></div></div></section>';
        var hl = (b.blocks || []).map(function(x){ return '<a href="'+esc(x.link || '#/')+'"><span>'+beImg(x.img, plain(x.t))+'</span>'+esc(plain(x.t).replace(/^View the /i, '').toUpperCase())+'</a>'; }).join('') +
          '<a href="#/reserve"><span><i>R</i></span>RESERVE</a><a href="#/notice/event"><span><i>E</i></span>EVENT</a><a href="#/price"><span><i>P</i></span>PRICE</a>';
        var grid = '<section class="be-rg"><div class="wrap"><div class="be-hd"><div><div class="eyebrow">REELS</div><h2>On the <em>runway</em></h2></div><p>쇼룸에 있는 드레스를 세로 화면으로 모아 봤어요. 누르면 드레스 상세로 이동해요.</p><a class="be-more" href="#/collection">VIEW ALL</a></div>'+
          '<div class="be-rg-g">'+F.slice(0, 9).map(function(d){ return '<a class="be-rg-t" href="#/dress/'+d.id+'">'+thumb(d, 'g')+'<em>▶</em><div><b>'+esc(d.name)+'</b><small>'+esc(lineOf(d.line).en)+'</small></div></a>'; }).join('')+'</div></div></section>';
        return pop + hero + '<section class="be-hl"><div class="wrap">'+hl+'</div></section>' + grid + rest;
      }
      var _bh = window.beHome;
      window.beHome = function(){ var h = _bh.apply(this, arguments);
        if(style() === 'reels'){ try{ return reels(h); }catch(e){ console.error(e); } }
        return h.replace('<section class="be-hero">', '<section class="be-hero">' + sw('classic')); };
      window.pHome = window.beHome;
    })();
  };
})();
