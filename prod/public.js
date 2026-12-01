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
  };
})();
