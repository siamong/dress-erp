/* ═══════════ D7 운영 — 직원 ERP 모드 ═══════════
   * 로그인: Supabase Auth(이메일 + 비밀번호) + TOTP 2단계 인증(필수)
   * 데이터: 서버에서만 받음(브라우저 저장소에 고객 정보를 남기지 않음)
   * 저장: 바뀐 부분만 ops 로 보내고, 다른 직원의 변경은 몇 초마다 받아 합침
   * 30분 동안 조작이 없으면 자동 로그아웃                                       */
(function(){
  'use strict';
  var CFG = window.D7CFG, SY = window.D7SYNC;
  var LINK = String(location.hash || '');   /* 초대 · 비밀번호 재설정 메일 링크(Supabase 가 곧 지움) */
  var sb = window.supabase.createClient(CFG.url, CFG.anon, {auth:{storage:window.sessionStorage, persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, flowType:'implicit'}});
  window.D7SB = sb;

  var ORIG = {};
  var WANT = (/[?&]as=(ag|p1|cu|cr|mk)\b/.exec(location.search) || [])[1] || '';
  if(WANT){ try{ history.replaceState(null, '', location.pathname + location.hash); }catch(e){} }
  var ST = {rev:0, base:null, me:null, queue:[], busy:false, myRevs:{}, poll:null, idle:0, ready:false, cbs:[], err:0, pending:0};
  var IDLE_MS = 30 * 60 * 1000, POLL_MS = 4000;

  /* ── 브라우저 저장소 · 탭 동기화 끄기(서버만 원본) ── */
  window.lsGet = function(){ return null; };
  window.lsSet = function(){};
  window.rawGet = function(){ return null; };
  window.rawSet = function(){};
  try{ localStorage.removeItem(window.DB_KEY || 'BELLE_EPOQUE_V1'); }catch(e){}
  Store._pull = function(){}; Store._apply = function(){}; Store.reset = function(){ toastSafe('운영 모드에서는 초기화할 수 없어요', true); };

  /* ── 화면: 로그인 · 2단계 인증 ── */
  var css = '#d7a{position:fixed;inset:0;z-index:10000;background:#f6f3ee;display:flex;align-items:center;justify-content:center;font:15px/1.6 "Noto Sans KR",system-ui,sans-serif;color:#2a2622;padding:16px}'+
    '#d7a .bx{background:#fff;border:1px solid #e4ddd2;border-radius:14px;padding:32px 28px;width:100%;max-width:380px;box-shadow:0 10px 40px rgba(0,0,0,.06)}'+
    '#d7a h1{font:500 22px/1.3 "Cormorant Garamond",serif;letter-spacing:.18em;margin:0 0 4px;text-align:center}#d7a .sub{text-align:center;color:#8c8478;font-size:13px;margin:0 0 22px}'+
    '#d7a label{display:block;font-size:12.5px;color:#6b645b;margin:12px 0 4px}#d7a input{width:100%;box-sizing:border-box;border:1px solid #d9d1c5;border-radius:8px;padding:11px 12px;font-size:15px;background:#fff;color:#2a2622}'+
    '#d7a button{width:100%;margin-top:18px;border:0;border-radius:8px;padding:12px;background:#2a2622;color:#fff;font-size:15px;cursor:pointer}#d7a button.g{background:transparent;color:#6b645b;margin-top:8px;font-size:13px}'+
    '#d7a button:disabled{opacity:.5;cursor:default}#d7a .er{color:#b3261e;font-size:13px;min-height:20px;margin-top:10px}#d7a .qr{display:flex;justify-content:center;margin:10px 0}#d7a .qr img{width:180px;height:180px}'+
    '#d7a code{display:block;word-break:break-all;background:#f6f3ee;border-radius:6px;padding:8px;font-size:12px;text-align:center}#d7a p.t{font-size:13px;color:#6b645b;margin:6px 0}'+
    '#d7acct{position:fixed;right:10px;bottom:10px;z-index:9000;display:flex;gap:6px}#d7acct button{border:1px solid #d9d1c5;background:#fff;border-radius:20px;padding:6px 12px;font-size:12px;cursor:pointer;color:#2a2622}'+
    '#d7sync{position:fixed;left:10px;bottom:10px;z-index:9000;font-size:12px;background:#fff;border:1px solid #d9d1c5;border-radius:20px;padding:5px 12px;display:none}#d7sync.on{display:block}#d7sync.bad{border-color:#b3261e;color:#b3261e}'+
    'body:not(.d7in) #adbar{display:none!important}body:not(.d7in){--adh:0px!important}body:not(.d7cr) #site-root{display:none!important}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  if(CFG.test || CFG.env === 'dev'){ document.addEventListener('DOMContentLoaded', function(){ var b = document.createElement('div'); b.setAttribute('style', 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:10001;background:#b3261e;color:#fff;font:12px system-ui,sans-serif;padding:5px 12px;border-radius:14px'); b.textContent = CFG.env === 'dev' ? 'DEV · 개발용' : '테스트 운영'; document.body.appendChild(b); }); }

  function el(html){ var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function h(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  var box = null;
  function screen(inner){ if(!box){ box = el('<div id="d7a"></div>'); document.body.appendChild(box); } box.style.display = 'flex'; box.innerHTML = '<div class="bx"><h1>BELLE EPOQUE</h1><p class="sub">'+(CFG.test ? ({ag:'파트너사 화면 로그인', p1:'플래너 화면 로그인', cu:'신부님 화면 로그인', cr:'크리에이터 화면 로그인', mk:'제조사 화면 로그인 · Manufacturer'}[WANT] || '직원 · 파트너사 · 플래너 · 신부님 · 크리에이터 로그인') : '직원 전용 ERP')+'</p>'+inner+'<div class="er" id="d7er"></div></div>'; var f = box.querySelector('input'); if(f) f.focus(); }
  function hideScreen(){ if(box) box.style.display = 'none'; }
  function err(m){ var e = document.getElementById('d7er'); if(e) e.textContent = m || ''; }
  function busy(on){ if(!box) return; Array.prototype.forEach.call(box.querySelectorAll('button'), function(b){ b.disabled = !!on; }); }
  function msgOf(e){ var m = (e && (e.message || e.msg || e.error_description)) || String(e || '');
    if(/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.';
    if(/rate|too many/i.test(m)) return '시도가 너무 많아요. 잠시 후 다시 해 주세요.';
    if(/Invalid TOTP|invalid.*code|expired/i.test(m)) return '인증 코드가 맞지 않거나 만료됐어요.';
    if(/not_staff/.test(m)) return '직원으로 등록되지 않은 계정이에요. 대표에게 문의해 주세요.';
    if(/mfa_required/.test(m)) return '2단계 인증이 필요해요.';
    if(/weak|Password should/i.test(m)) return '비밀번호가 너무 약해요. 10자 이상, 영문 대문자·소문자·숫자·기호를 모두 넣어 주세요.';
    if(/Failed to fetch|NetworkError/i.test(m)) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
    return '문제가 생겼어요: '+m; }

  function showLogin(){
    screen('<form id="d7lf"><label>이메일</label><input id="d7e" type="email" autocomplete="username" required>'+
      '<label>비밀번호</label><input id="d7p" type="password" autocomplete="current-password" required>'+
      '<button type="submit">로그인</button></form><button class="g" id="d7fg">비밀번호를 잊었어요</button>');
    document.getElementById('d7lf').onsubmit = function(ev){ ev.preventDefault(); busy(true); err('');
      sb.auth.signInWithPassword({email:document.getElementById('d7e').value.trim(), password:document.getElementById('d7p').value})
        .then(function(r){ if(r.error) throw r.error; return afterPassword(); }).catch(function(e){ busy(false); err(msgOf(e)); }); };
    document.getElementById('d7fg').onclick = function(){ var em = (document.getElementById('d7e').value || '').trim(); if(!em){ err('이메일을 먼저 입력해 주세요.'); return; } busy(true);
      sb.auth.resetPasswordForEmail(em, {redirectTo:location.origin + location.pathname}).then(function(r){ busy(false); if(r.error) throw r.error; err(''); box.querySelector('.er').textContent = '등록된 이메일이면 재설정 링크를 보냈어요. 이 브라우저에서 메일의 링크를 열어 주세요.'; box.querySelector('.er').style.color = '#2e6b3a'; }).catch(function(e){ busy(false); err(msgOf(e)); }); };
  }

  function showNewPassword(after){
    screen('<form id="d7np"><p class="t">새 비밀번호를 정해 주세요. 10자 이상, 영문 대문자·소문자·숫자·기호를 모두 넣어 주세요.</p><label>새 비밀번호</label><input id="d7n1" type="password" autocomplete="new-password" required minlength="10">'+
      '<label>새 비밀번호 확인</label><input id="d7n2" type="password" autocomplete="new-password" required minlength="10"><button type="submit">저장</button></form>');
    document.getElementById('d7np').onsubmit = function(ev){ ev.preventDefault(); var a = document.getElementById('d7n1').value, b = document.getElementById('d7n2').value;
      if(a !== b){ err('두 비밀번호가 달라요.'); return; } if(!(a.length >= 10 && /[a-z]/.test(a) && /[A-Z]/.test(a) && /\d/.test(a) && /[^A-Za-z0-9]/.test(a))){ err('10자 이상, 영문 대문자·소문자·숫자·기호를 모두 넣어 주세요.'); return; }
      busy(true); sb.auth.updateUser({password:a}).then(function(r){ if(r.error) throw r.error; (after || afterPassword)(); }).catch(function(e){ busy(false); err(msgOf(e)); }); };
  }

  function afterPassword(){
    return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function(r){ if(r.error) throw r.error;
      if(r.data.currentLevel === 'aal2') return enter();
      /* 테스트 운영: 인증 앱 없이 바로 입장(서버 app.settings.mfa_required=false 와 함께 써야 함) */
      if(CFG.test) return enter();
      return sb.auth.mfa.listFactors().then(function(f){ if(f.error) throw f.error; var t = (f.data.totp || []).filter(function(x){ return x.status === 'verified'; })[0];
        if(t) return showTotp(t.id); return enroll(); }); });
  }

  function enroll(){
    return sb.auth.mfa.listFactors().then(function(f){ var un = ((f.data && f.data.all) || []).filter(function(x){ return x.status !== 'verified'; });
      return Promise.all(un.map(function(x){ return sb.auth.mfa.unenroll({factorId:x.id}); })); })
    .then(function(){ return sb.auth.mfa.enroll({factorType:'totp', friendlyName:'BELLE EPOQUE ERP '+new Date().toISOString().slice(0,10)}); })
    .then(function(r){ if(r.error) throw r.error; var d = r.data;
      screen('<p class="t"><b>2단계 인증 등록</b> — 휴대폰의 인증 앱(Google Authenticator, Microsoft Authenticator 등)으로 아래 QR을 찍어 주세요.</p>'+
        '<div class="qr"><img alt="QR" src="'+h(d.totp.qr_code)+'"></div><p class="t">QR을 못 찍으면 이 키를 직접 입력하세요.</p><code>'+h(d.totp.secret)+'</code>'+
        '<form id="d7tf"><label>앱에 표시된 6자리 코드</label><input id="d7c" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">등록 완료</button></form>');
      bindTotp(d.id); });
  }
  function showTotp(fid){
    screen('<form id="d7tf"><p class="t">휴대폰 인증 앱의 6자리 코드를 입력해 주세요.</p><label>인증 코드</label><input id="d7c" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">확인</button></form><button class="g" id="d7out">다른 계정으로 로그인</button>');
    bindTotp(fid); document.getElementById('d7out').onclick = function(){ sb.auth.signOut().then(showLogin); };
  }
  function bindTotp(fid){
    document.getElementById('d7tf').onsubmit = function(ev){ ev.preventDefault(); busy(true); err('');
      sb.auth.mfa.challengeAndVerify({factorId:fid, code:document.getElementById('d7c').value.trim()})
        .then(function(r){ if(r.error) throw r.error; return enter(); }).catch(function(e){ busy(false); err(msgOf(e)); }); };
  }

  /* ── 서버 데이터로 ERP 시작 ── */
  function rpc(fn, args){ return sb.rpc(fn, args || {}).then(function(r){ if(r.error) throw r.error; return r.data; }); }

  function enter(){
    screen('<p class="t" style="text-align:center">데이터를 불러오는 중…</p>');
    return rpc('erp_me').then(function(me){ ST.me = me; return rpc('erp_load'); }).then(function(x){
      if(!x || !x.doc) throw new Error('서버에 ERP 데이터가 없어요. 관리자에게 문의해 주세요.');
      installDoc(x.doc, x.rev);
      var role = ST.me.role, eid = ST.me.erp_user_id, portal = PORTAL[role], u = null, cr = null;
      if(role === 'cust'){
        var cid = eid.replace(/^CU-/, ''); if(!(DB.clients || []).some(function(c){ return c.id === cid && !c.deleted; })) throw new Error('신부님 정보('+cid+')를 찾을 수 없어요. 매장에 문의해 주세요.');
        S.user = {id:eid};
      } else if(role === 'maker'){
        if(!(typeof mfAcct === 'function' && mfAcct(eid.replace(/^MK:/, '')))) throw new Error('제조사 계정('+eid+')을 찾을 수 없어요. 매장에 문의해 주세요.');
        S.user = {id:eid};
      } else if(role === 'creator'){
        cr = crOf(eid.replace(/^CR:/, '')); if(!cr) throw new Error('크리에이터 정보를 찾을 수 없어요. 매장에 문의해 주세요.');
        S.user = null;
      } else {
        u = (DB.users || []).filter(function(u){ return u.id === eid; })[0];
        if(!u) throw new Error('ERP 직원 목록에 이 계정('+eid+')이 없어요.');
        S.user = {id:u.id};
      }
      hideScreen(); account(); startPoll(); armIdle(); if(!portal) topbar(u);
      ST.ready = true; Store.ready = true;
      var cbs = ST.cbs; ST.cbs = []; cbs.forEach(function(cb){ try{ cb(); }catch(e){ console.error(e); } });
      if(!portal && ['owner', 'manager', 'office'].indexOf(role) >= 0){ try{ upgradeMigrate(); }catch(e){ console.error(e); } }
      if(role === 'creator'){ var _sr = window.sRender; window.sRender = function(){ if(!CRME){ window.logout(); return; } return _sr.apply(this, arguments); }; CRME = cr.id; CRT = cr.st === '활동' ? 'home' : 'me'; ORIG.mode('site'); ST.cr = true; document.body.classList.add('d7cr'); SITE.h = '#/creator'; sRender(false); return; }
      if(portal){ ROUTE.h = portal; try{ mode('erp'); }catch(e){} render(); return; }
      /* 테스트 운영: 홈페이지 하단 '파트너 · 플래너 · 신부님 · 크리에이터 로그인'으로 들어온 대표 · 직원은 그 화면을 바로 미리보기 */
      if(CFG.test && WANT && PV[WANT]){ var w = WANT; WANT = ''; if(!/^#\/erp\//.test(location.hash)) ROUTE.h = '#/home/dash'; try{ mode('erp'); }catch(e){} render(); preview(w); return; }
      if(!/^#\/erp\//.test(location.hash)) ROUTE.h = '#/home/dash';
      try{ mode('erp'); }catch(e){} render();
    }).catch(function(e){ var m = msgOf(e); if(/not_staff|mfa_required|not_authenticated/.test(String(e && e.message))){ sb.auth.signOut(); } screen('<p class="t">'+h(m)+'</p><button id="d7rt">다시 로그인</button>'); document.getElementById('d7rt').onclick = function(){ sb.auth.signOut().then(showLogin); }; });
  }

  function stripSecrets(doc){
    (doc.users || []).forEach(function(u){ delete u.pw; });
    Object.keys(doc.cust || {}).forEach(function(k){ if(doc.cust[k]) delete doc.cust[k].pw; });
    return doc;
  }

  function installDoc(doc, rev){
    stripSecrets(doc);
    if(DB && typeof DB === 'object'){ Object.keys(DB).forEach(function(k){ if(!(k in doc)) delete DB[k]; }); Object.keys(doc).forEach(function(k){ DB[k] = doc[k]; }); }
    else window.DB = doc;
    ST.base = SY.clone(DB); ST.rev = rev; ST.myRevs = {};
    installSeq();
  }

  /* 여러 직원이 동시에 만들어도 번호가 겹치지 않게 */
  function rnd(n){ var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function(x){ return ('0'+x.toString(16)).slice(-2); }).join('').toUpperCase(); }
  function installSeq(){
    try{ Object.defineProperty(DB, 'seq', {configurable:true, enumerable:true, get:function(){ return Number(String(Date.now()).slice(-8) + String(Math.floor(Math.random()*10))); }, set:function(){}}); }catch(e){}
  }

  /* ── 저장: ops 계산 → 서버 ── */
  var tmr = null;
  Store.save = function(reason){
    if(!ST.ready || !DB) return;
    DB.savedAt = new Date().toISOString();
    stripSecrets(DB);
    var ops = SY.diff(ST.base, DB);
    ops = ops.filter(function(o){ return o.p[0] !== 'savedAt' && o.p[0] !== 'seq'; });
    if(ops.length){ SY.apply(ST.base, ops); ST.queue.push({ops:ops, reason:String(reason || 'save').slice(0, 40)}); ST.pending++; syncBadge(); }
    clearTimeout(tmr); tmr = setTimeout(flush, 150);
    var org = Store._origin; setTimeout(function(){ Store.listeners.forEach(function(l){ if(l.tag && l.tag !== org && Store._multi){ try{ l.fn(); }catch(e){} } }); }, 0);
  };

  function flush(){
    if(ST.busy || !ST.queue.length) return;
    ST.busy = true;
    var batch = ST.queue.slice(0), ops = [], reason = batch.map(function(b){ return b.reason; }).filter(function(v, i, a){ return a.indexOf(v) === i; }).join(',').slice(0, 60);
    batch.forEach(function(b){ ops = ops.concat(b.ops); });
    rpc('erp_push', {p_since:ST.rev, p_ops:ops, p_reason:reason}).then(function(res){
      ST.queue.splice(0, batch.length); ST.pending = ST.queue.length; ST.err = 0;
      var others = (res.others || []).filter(function(b){ return !ST.myRevs[b.rev]; });
      if(others.length){
        others.forEach(function(b){ SY.apply(DB, b.ops); SY.apply(ST.base, b.ops); });
        SY.apply(DB, ops); SY.apply(ST.base, ops);   /* 내 변경이 서버에서 마지막이었으므로 다시 덮음 */
        ST.queue.forEach(function(q){ SY.apply(DB, q.ops); SY.apply(ST.base, q.ops); });
        rerender();
      }
      ST.myRevs[res.rev] = 1; ST.rev = res.rev;
      ST.busy = false; syncBadge(); if(ST.queue.length) flush();
    }).catch(function(e){
      ST.busy = false; var m = String(e && e.message || e);
      if(/forbidden|id_conflict|last_owner|bad_op|too_large/.test(m)){
        ST.queue = []; ST.pending = 0;
        toastSafe(/forbidden/.test(m) ? '이 항목을 바꿀 권한이 없어요. 원래대로 되돌렸어요.' : /id_conflict/.test(m) ? '다른 직원이 동시에 같은 번호로 등록했어요. 화면을 새로 불러왔으니 다시 등록해 주세요.' : /last_owner/.test(m) ? '활성 대표가 최소 1명 있어야 해요. 원래대로 되돌렸어요.' : '저장하지 못했어요: '+m, true);
        reloadAll(); return;
      }
      if(/JWT|not_authenticated|mfa_required|not_staff/.test(m)){ toastSafe('로그인이 만료됐어요. 다시 로그인해 주세요.', true); return relogin(); }
      ST.err++; syncBadge(); setTimeout(flush, Math.min(30000, 1000 * Math.pow(2, ST.err)));
    });
  }

  function reloadAll(){ return rpc('erp_load').then(function(x){ installDoc(x.doc, x.rev); rerender(); syncBadge(); }); }
  function rerender(){ try{ Store.listeners.forEach(function(l){ try{ l.fn(); }catch(e){} }); }catch(e){} }

  /* ── 다른 직원의 변경 받기 ── */
  function startPoll(){ clearInterval(ST.poll); ST.poll = setInterval(pollOnce, POLL_MS); }
  function pollOnce(){
    if(ST.busy || ST.queue.length || document.hidden) return;
    rpc('erp_since', {p_since:ST.rev}).then(function(res){
      if(ST.busy || ST.queue.length) return;
      if(res.reload){ return reloadAll(); }
      var bs = (res.batches || []).filter(function(b){ return b.rev > ST.rev && !ST.myRevs[b.rev]; });
      if(bs.length){ bs.forEach(function(b){ SY.apply(DB, b.ops); SY.apply(ST.base, b.ops); }); rerender(); }
      ST.rev = Math.max(ST.rev, res.rev);
    }).catch(function(e){ var m = String(e && e.message || e); if(/JWT|not_authenticated|mfa_required|not_staff/.test(m)) relogin(); });
  }
  document.addEventListener('visibilitychange', function(){ if(!document.hidden && ST.ready) pollOnce(); });

  function syncBadge(){ var b = document.getElementById('d7sync'); if(!b){ b = el('<div id="d7sync"></div>'); document.body.appendChild(b); }
    if(ST.err){ b.className = 'on bad'; b.textContent = '저장 대기 '+ST.queue.length+'건 · 다시 시도 중'; }
    else if(ST.queue.length || ST.busy){ b.className = 'on'; b.textContent = '저장 중…'; }
    else { b.className = ''; } }
  window.addEventListener('beforeunload', function(e){ if(ST.queue.length || ST.busy){ e.preventDefault(); e.returnValue = ''; } });

  /* ── 계정 버튼 · 자동 로그아웃 ── */
  function account(){ if(document.getElementById('d7acct')) return; var a = el('<div id="d7acct"><button id="d7pw">비밀번호 변경</button><button id="d7lo">로그아웃</button></div>'); document.body.appendChild(a);
    document.getElementById('d7lo').onclick = function(){ window.logout(); };
    document.getElementById('d7pw').onclick = function(){ showNewPassword(function(){ hideScreen(); toastSafe('비밀번호를 바꿨어요'); }); var c = el('<button class="g">취소</button>'); box.querySelector('.bx').appendChild(c); c.onclick = hideScreen; }; }
  function armIdle(){ var bump = function(){ ST.idle = Date.now(); }; bump(); ['pointerdown','keydown','wheel','touchstart'].forEach(function(t){ document.addEventListener(t, bump, {passive:true, capture:true}); });
    setInterval(function(){ if(ST.ready && Date.now() - ST.idle > IDLE_MS && !ST.queue.length && !ST.busy){ window.logout('idle'); } }, 30000); }
  function relogin(){ ST.ready = false; clearInterval(ST.poll); return sb.auth.signOut().then(function(){ location.reload(); }); }

  function toastSafe(m, bad){ try{ toast(m, bad); }catch(e){ alert(m); } }

  /* ── 사진: Supabase Storage(photos 버킷) ── */
  function b64ToBlob(dataUrl){ var p = dataUrl.split(','), mime = (p[0].match(/data:([^;]+)/) || [,'image/jpeg'])[1], bin = atob(p[1]), u = new Uint8Array(bin.length); for(var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], {type:mime}); }
  function pubUrl(path){ return sb.storage.from('photos').getPublicUrl(path).data.publicUrl; }
  PH.put = function(id, rec){
    if(!/^PH-[A-Za-z0-9-]{4,40}$/.test(id)) return Promise.reject(new Error('bad id'));
    var up = function(sz, dataUrl){ if(!dataUrl) return Promise.resolve(); return sb.storage.from('photos').upload(id+'/'+sz+'.jpg', b64ToBlob(dataUrl), {contentType:'image/jpeg', upsert:true, cacheControl:'31536000'}).then(function(r){ if(r.error) throw r.error; }); };
    return Promise.all([up('t', rec.t), up('f', rec.f)]).then(function(){ PH.cache[id+':t'] = pubUrl(id+'/t.jpg'); PH.cache[id+':f'] = pubUrl(id+'/f.jpg'); })
      .catch(function(e){ toastSafe('사진을 올리지 못했어요: '+msgOf(e), true); throw e; });
  };
  PH.get = function(id){ if(!/^PH-[A-Za-z0-9-]{4,40}$/.test(id)) return Promise.resolve(null); return Promise.resolve({t:pubUrl(id+'/t.jpg'), f:pubUrl(id+'/f.jpg')}); };
  PH.del = function(id){ delete PH.cache[id+':t']; delete PH.cache[id+':f']; if(!/^PH-[A-Za-z0-9-]{4,40}$/.test(id)) return Promise.resolve(); return sb.storage.from('photos').remove([id+'/t.jpg', id+'/f.jpg']).then(function(){}); };
  window.D7PHURL = function(id, sz){ return /^PH-[A-Za-z0-9-]{4,40}$/.test(id) ? pubUrl(id+'/'+(sz || 'f')+'.jpg') : ''; };


  /* ── 다른 스크립트가 모두 실행된 뒤 덮어쓰기(함수 선언이 뒤에서 다시 정의되므로) ── */
  window.D7POST = function(){
    window.newBookingId = function(){ return 'BK-'+rnd(5); };
    var _uid = window.uid; window.uid = function(p){ if(p === 'PH') return 'PH-'+rnd(12); return _uid(p); };
    window.logout = function(why){ if(ST.queue.length || ST.busy){ toastSafe('저장 중이에요. 잠시 후 다시 눌러 주세요.', true); return; }
      clearInterval(ST.poll); ST.ready = false; try{ sessionStorage.clear(); }catch(e){} sb.auth.signOut().finally(function(){ location.replace(location.pathname + (why === 'idle' ? '?idle=1' : '')); }); };
    /* 데모용 계정 전환 · 고객/파트너 로그인은 운영에서 막음 */
    window.login = function(){ return false; };
    ORIG.mode = window.mode;
    ['as', 'custAs', 'webGo', 'custLogin', 'staffLogin', 'sitePortalLogin', 'siteCustLogin', 'crViewAs'].forEach(function(n){ if(typeof window[n] === 'function') window[n] = function(){ return false; }; });
    /* 주소: ERP 화면만 */
    var _go = window.addrGo; window.addrGo = function(hh){ if(hh && hh.indexOf('#/erp/') === 0) return _go(hh); return false; };
    window.mode = (function(m0){ return function(){ if(ST.cr) return; var on = document.body.classList.contains('d7in'); var r = m0('erp'); if(on) document.body.classList.add('d7in'); return r; }; })(window.mode);
    try{ document.body.classList.remove('m-site', 'm-split'); document.body.classList.add('m-erp'); }catch(e){}
    installDup();
    hideMenus();
  };

  /* ── 고객관리 › DB 중복체크 보강 ──
     · 삭제한 카드는 검사 · 자동 연결에서 빼요
     · 남길 카드를 고르고, 확인을 받은 뒤 합쳐요
     · 예약 · 계약 · 발주 · 대여 · 수선 · 정산 · 회원 계정 등 DB 전체에서 옛 카드 번호를 새 번호로 바꿔요 */
  function installDup(){
    var MID = /^CL-[A-Za-z0-9]+$/;
    function live(){ return (DB.clients || []).filter(function(c){ return !c.deleted; }); }
    function nm(s){ return String(s || '').replace(/\s+/g, ''); }
    window.clientByPhone = function(phone){ var p = digits(phone); if(p.length < 9) return null; return live().filter(function(c){ return digits(c.phone) === p; })[0] || null; };
    function refs(id){ var n = {bk:0, ct:0, od:0};
      (DB.bookings || []).forEach(function(x){ if(x.client === id) n.bk++; });
      (DB.contracts || []).forEach(function(x){ if(x.client === id) n.ct++; });
      (DB.orders || []).forEach(function(x){ if(x.client === id) n.od++; });
      return n; }
    function score(c){ var n = refs(c.id); return n.ct * 1000 + n.od * 100 + n.bk * 10 + (custAcc(c.id) ? 5 : 0) + (c.agency ? 1 : 0); }
    function groups(){
      var g = {}; live().forEach(function(c){ var k = digits(c.phone); if(k.length >= 9) (g[k] = g[k] || []).push(c); });
      return Object.keys(g).filter(function(k){ return g[k].length > 1; }).map(function(k){
        return g[k].slice().sort(function(a, b){ return score(b) - score(a) || String(a.created || '').localeCompare(String(b.created || '')) || String(a.id).localeCompare(String(b.id)); }); });
    }
    function empty(v){ return v == null || v === '' || v === '미정' || (Array.isArray(v) && !v.length); }
    /* DB 안의 카드 번호를 모두 바꿈 (값 'CL-5', 'CU-CL-5', 'ref:CL-5' 같은 키 조각, 객체 키) */
    function remap(map){
      function fix(v){ if(typeof v !== 'string' || v.indexOf('CL-') < 0) return v; if(map[v]) return map[v];
        if(v.slice(0, 3) === 'CU-' && map[v.slice(3)]) return 'CU-' + map[v.slice(3)];
        return v.replace(/(^|:)(CL-[A-Za-z0-9]+)(?=$|:)/g, function(m, a, id){ return map[id] ? a + map[id] : m; }); }
      function walk(o, d){ if(!o || typeof o !== 'object' || d > 14) return;
        if(Array.isArray(o)){ for(var i = 0; i < o.length; i++){ if(typeof o[i] === 'string') o[i] = fix(o[i]); else walk(o[i], d + 1); } return; }
        Object.keys(o).forEach(function(k){ var v = o[k];
          if(typeof v === 'string') o[k] = fix(v); else walk(v, d + 1);
          var nk = fix(k); if(nk !== k){ if(!(nk in o)) o[nk] = o[k]; delete o[k]; } }); }
      Object.keys(DB).forEach(function(k){ if(k === 'log' || k === 'seq' || k === 'savedAt') return; walk(DB[k], 0); });
    }
    function mergeInto(keep, others){
      var map = {}; others.forEach(function(c){ map[c.id] = keep.id; });
      others.forEach(function(c){
        /* 회원 계정: 남길 카드에 없을 때만 옮김 */
        DB.cust = DB.cust || {}; if(DB.cust[c.id] && !DB.cust[keep.id]) DB.cust[keep.id] = DB.cust[c.id]; delete DB.cust[c.id];
        Object.keys(c).forEach(function(k){ var v = c[k];
          if(k === 'id' || k === 'created' || k === 'deleted' || k === 'stage') return;
          if(k === 'hist' && Array.isArray(v)){ keep.hist = (keep.hist || []).concat(v).sort(function(a, b){ return String(a.at).localeCompare(String(b.at)); }); return; }
          if(k === 'note'){ if(v && String(keep.note || '').indexOf(v) < 0) keep.note = keep.note ? keep.note + ' / ' + v : v; return; }
          if(v && typeof v === 'object' && !Array.isArray(v) && keep[k] && typeof keep[k] === 'object'){ Object.keys(v).forEach(function(s){ if(empty(keep[k][s]) && !empty(v[s])) keep[k][s] = v[s]; }); return; }
          if(empty(keep[k]) && !empty(v)) keep[k] = v; });
        if(!keep.agency && c.agency){ keep.agency = c.agency; keep.planner = c.planner; keep.src = c.src; }
        var SG = window.CSTAGE || ['투어','계약','촬영','가봉','본식','완료']; if(SG.indexOf(c.stage) > SG.indexOf(keep.stage)) keep.stage = c.stage;
      });
      DB.clients = DB.clients.filter(function(x){ return !map[x.id]; });
      remap(map);
      try{ cHist(keep.id, '병합', '중복 카드 합침 · ' + others.map(function(c){ return c.id; }).join(', ') + ' → ' + keep.id); }catch(e){}
    }
    window.mergeClients = function(ids, keepId){
      if(!canWrite('crm/dup')){ toast('합칠 권한이 없어요', true); return; }
      var a = String(ids || '').split(',').filter(function(x){ return MID.test(x); }), L = a.map(clientOf).filter(function(c){ return c && !c.deleted; });
      if(L.length < 2){ toast('합칠 카드가 없어요. 화면을 새로 열어 주세요.', true); render(); return; }
      var ph = digits(L[0].phone); if(L.some(function(c){ return digits(c.phone) !== ph; })){ toast('연락처가 달라 합칠 수 없어요', true); render(); return; }
      var keep = clientOf(keepId) || L[0]; if(L.indexOf(keep) < 0) keep = L[0];
      var others = L.filter(function(c){ return c !== keep; });
      if(!confirm(keep.bride + ' 신부님 카드 ' + L.length + '개를 ' + keep.id + ' 하나로 합칠까요? (' + others.map(function(c){ return c.id; }).join(', ') + ' 삭제) 예약 · 계약 · 발주 기록은 모두 옮겨지고, 되돌릴 수 없어요.')) return;
      mergeInto(keep, others);
      dlog(keep.bride + ' 카드 ' + L.length + '개 병합 → ' + keep.id);
      save('merge', L.length + '개 카드를 ' + keep.id + '로 합쳤어요');
    };
    window.mergeAllDups = function(){
      if(!canWrite('crm/dup')){ toast('합칠 권한이 없어요', true); return; }
      var G = groups(); if(!G.length){ toast('합칠 중복이 없어요'); return; }
      var n = G.reduce(function(s, g){ return s + g.length - 1; }, 0);
      if(!confirm('연락처 중복 ' + G.length + '건(카드 ' + n + '개)을 추천 카드로 모두 합칠까요? 되돌릴 수 없어요.')) return;
      G.forEach(function(g){ mergeInto(g[0], g.slice(1)); });
      dlog('중복 카드 일괄 병합 ' + G.length + '건 · ' + n + '개'); save('merge', G.length + '건 · 카드 ' + n + '개를 합쳤어요');
    };
    function card(c, i, gk, w){ var n = refs(c.id), a = custAcc(c.id);
      return '<label style="display:flex;gap:8px;align-items:flex-start;padding:4px 0;cursor:pointer">' + (w ? '<input type="radio" name="dk_' + gk + '" value="' + c.id + '"' + (i === 0 ? ' checked' : '') + ' style="margin-top:3px">' : '') +
        '<span><b>' + esc(c.bride || '(이름 없음)') + '</b>' + (c.groom ? ' · ' + esc(c.groom) : '') + ' <span class="mono">' + c.id + '</span> ' + (agTag(c.agency) || esc(c.src || '')) + (i === 0 ? ' <span class="b">추천</span>' : '') +
        '<br><small style="color:#8A857C">' + esc(c.stage || '') + (c.wdate ? ' · 예식 ' + esc(c.wdate) : '') + ' · 예약 ' + n.bk + ' · 계약 ' + n.ct + ' · 발주 ' + n.od + (a ? ' · 회원' : '') + (c.created ? ' · 등록 ' + esc(c.created) : '') + '</small></span></label>'; }
    window.vDup = function(){
      var G = groups(), w = canWrite('crm/dup');
      var nameDup = {}; live().forEach(function(c){ var k = nm(c.bride); if(k) (nameDup[k] = nameDup[k] || []).push(c); });
      var nd = Object.keys(nameDup).filter(function(k){ return nameDup[k].length > 1 && nameDup[k].some(function(c, i, L){ return digits(c.phone) !== digits(L[0].phone); }); });
      var bad = live().filter(function(c){ return digits(c.phone).length < 9; });
      return head('DB 중복체크', '연락처가 같은 신부 카드를 찾아 합칩니다. 남길 카드를 고르고 합치기를 누르세요. 삭제한 카드는 검사에서 빠져요.', w && G.length > 1 ? '<button class="btn" onclick="mergeAllDups()">추천대로 모두 합치기</button>' : '') +
        '<div class="box mb"><h3>연락처 중복 <small>' + G.length + '</small></h3>' + (G.length ? '<div class="bd0"><table class="t">' + G.map(function(g, gi){ var ids = g.map(function(c){ return c.id; }).join(',');
          return '<tr><td>' + g.map(function(c, i){ return card(c, i, gi, w); }).join('') + '</td><td class="mono">' + esc(g[0].phone) + '</td><td>' + (w ? '<button class="btn sm" onclick="var r=document.querySelector(\'input[name=dk_' + gi + ']:checked\');mergeClients(\'' + ids + '\', r?r.value:\'\')">합치기</button>' : '') + '</td></tr>'; }).join('') + '</table></div>' : '<div class="empty">중복된 연락처가 없어요.</div>') + '</div>' +
        '<div class="box mb"><h3>동명이인 확인 <small>' + nd.length + '</small></h3>' + (nd.length ? '<div class="bd0"><table class="t">' + nd.map(function(n){ return '<tr><td>' + esc(nameDup[n][0].bride) + '</td><td>' + nameDup[n].map(function(c){ return '<a href="javascript:void 0" onclick="openClient(\'' + c.id + '\')">' + esc(c.phone || '연락처 없음') + ' <span class="mono">' + c.id + '</span></a>'; }).join(' · ') + '</td></tr>'; }).join('') + '</table></div>' : '<div class="empty">동명이인이 없어요.</div>') + '</div>' +
        '<div class="box"><h3>연락처 확인 필요 <small>' + bad.length + '</small></h3>' + (bad.length ? '<div class="bd0"><table class="t">' + bad.map(function(c){ return '<tr><td><a href="javascript:void 0" onclick="openClient(\'' + c.id + '\')">' + esc(c.bride || '(이름 없음)') + ' <span class="mono">' + c.id + '</span></a></td><td class="mono">' + esc(c.phone || '없음') + '</td></tr>'; }).join('') + '</table></div>' : '<div class="empty">연락처가 빠진 카드가 없어요.</div>') + '</div>';
    };
    if(window.VIEWS) VIEWS['crm/dup'] = window.vDup;
    installRegGuard(live, nm);
    installBookForm();
    installUpgrade();
    installMoneyInputs();
    installPayments();
    installAudit();
    installCardStay();
  }

  /* ── 결제 수단(통장입금 · 카드 · 현금 · 간편결제) · 카드 수수료 · 월별 통합 정산 ──
     · 계약 결제 줄(계약금 · 잔금 · 업그레이드 · 거래처 청구)의 '입금 확인' → 결제 수단 · 받은 날 · 카드사 · 수수료율을 받아 기록
     · 피팅비 결제도 결제마다 수단 · 수수료를 따로 기록(f.rcpts)
     · 정산 › 월별 통합 정산: 고객 수납(통장 · 카드 · 현금) − 카드 수수료 = 실수령, + 거래처 수금 − 지급(입출금 장부) = 순현금, 월 마감 */
  var PAYM = ['통장입금', '카드', '현금', '간편결제'], CARDS = ['신한', '삼성', '현대', 'KB국민', '롯데', '하나', '우리', 'BC', 'NH농협', '기타'];
  function cardRate(){ var r = DB.shop && DB.shop.cardRate; return r == null ? 2.5 : +r; }
  /* 등록한 카드사 · 간편결제 (설정 › 카드 · 수수료). 처음엔 예시 수수료율 — 실제 가맹점 계약 수수료로 바꿔 쓰기 */
  var CARD_DEF = [['신한',2.2],['삼성',2.3],['현대',2.3],['KB국민',2.2],['롯데',2.3],['하나',2.2],['우리',2.2],['BC',2.3],['NH농협',2.2]].map(function(x, i){ return {id:'CD' + (i + 1), kind:'카드', name:x[0], rate:x[1], on:true}; })
    .concat([['카카오페이',2.5],['네이버페이',2.5],['토스페이',2.5]].map(function(x, i){ return {id:'EZ' + (i + 1), kind:'간편결제', name:x[0], rate:x[1], on:true}; }));
  function cards(kind){ var L = (DB.shop && DB.shop.cards) || CARD_DEF; return kind ? L.filter(function(c){ return c.kind === kind && c.on !== false; }) : L; }
  function cardOpts(kind, sel){ var L = cards(kind); return L.map(function(c){ return '<option value="' + esc(c.name) + '" data-r="' + c.rate + '"' + (c.name === sel ? ' selected' : '') + '>' + esc(c.name) + ' · ' + c.rate + '%</option>'; }).join('') + '<option value="기타" data-r="' + cardRate() + '">기타 · ' + cardRate() + '%</option>'; }
  function normM(m){ m = String(m || ''); if(!m || /계좌|통장|이체|무통장/.test(m)) return '통장입금'; if(/간편/.test(m)) return '간편결제'; if(/카드/.test(m)) return '카드'; if(/현금/.test(m)) return '현금'; if(/상계/.test(m)) return '상계'; return m; }
  function hasFee(m){ return m === '카드' || m === '간편결제'; }
  function installPayments(){
    var _pd = window.payDone;
    window.payDone = function(ctid, i){
      var ct = (DZ().contracts || []).filter(function(x){ return x.id === ctid; })[0], p = ct && ct.pays[i]; if(!p) return;
      if(p.done){ toast('이미 입금 확인한 결제예요', true); return; }
      var c = clientOf(ct.client), agency = p.from === 'agency', m0 = '통장입금', r0 = cardRate(); window.__pmBack = OPEN && OPEN.kind === 'c' ? ct.client : null;
      modal('입금 확인 · ' + esc(c ? c.bride : '') + ' · ' + esc(p.t || p.k),
        '<div class="frm"><div class="f w"><div class="okbox" style="margin:0">' + esc(p.k) + (p.t ? ' · ' + esc(p.t) : '') + ' · <b>' + won(p.amt) + '원</b>' + (p.due ? ' · 예정일 ' + esc(p.due) : '') + (agency ? ' · 파트너사가 보내는 돈' : ' · 신부님이 보내는 돈') + '</div></div>' +
        '<div class="f w"><label>결제 수단</label><div class="seg6" id="pm_m">' + PAYM.map(function(m){ return '<button type="button" class="' + (m === m0 ? 'on' : '') + '" data-m="' + m + '" onclick="d7PmSet(\'' + m + '\')">' + m + '</button>'; }).join('') + '</div></div>' +
        '<div class="f"><label>받은 날</label><input class="inp" type="date" id="pm_d" value="' + TODAY + '" max="' + TODAY + '"></div><div class="f"><label>받은 금액 (원)</label><input class="inp" type="number" step="1000" id="pm_a" value="' + p.amt + '" oninput="d7PmCalc()"></div>' +
        '<div class="f d7card"><label id="pm_cl">카드사</label><select class="inp" id="pm_c" onchange="var o=this.options[this.selectedIndex];document.getElementById(\'pm_r\').value=o.getAttribute(\'data-r\');d7PmCalc()"></select></div><div class="f d7card"><label>카드 수수료율 (%)</label><input class="inp" type="number" step="0.01" id="pm_r" value="' + r0 + '" oninput="d7PmCalc()"></div>' +
        '<div class="f w d7card"><div id="pm_fee" class="okbox" style="margin:0"></div></div>' +
        '<div class="f w"><label>메모</label><input class="inp" id="pm_o" placeholder="입금자명 · 승인번호 · 할부 등"></div></div>',
        '<button class="btn g" onclick="' + (OPEN && OPEN.kind === 'c' ? 'openClient(\'' + ct.client + '\')' : 'closeDw()') + '">취소</button><button class="btn" onclick="d7PmSave(\'' + ctid + '\',' + i + ')">입금 확인</button>');
      d7PmSet(m0);
    };
    window.d7PmSet = function(m){ Array.prototype.forEach.call(document.querySelectorAll('#pm_m button'), function(b){ b.classList.toggle('on', b.getAttribute('data-m') === m); });
      var sel = document.getElementById('pm_c'); if(sel && hasFee(m)){ sel.innerHTML = cardOpts(m); var o = sel.options[0]; if(o){ document.getElementById('pm_r').value = o.getAttribute('data-r'); } var cl = document.getElementById('pm_cl'); if(cl) cl.textContent = m === '카드' ? '카드사' : '간편결제'; }
      Array.prototype.forEach.call(document.querySelectorAll('.d7card'), function(e){ e.style.display = hasFee(m) ? '' : 'none'; }); d7PmCalc(); };
    window.d7PmCalc = function(){ var el = document.getElementById('pm_fee'); if(!el) return; var a = +(document.getElementById('pm_a') || {}).value || 0, r = +(document.getElementById('pm_r') || {}).value || 0, fee = Math.round(a * r / 100);
      el.innerHTML = '카드 수수료 <b>' + won(fee) + '원</b> · 실입금 <b>' + won(a - fee) + '원</b> <small>(카드사에서 보통 2~3영업일 뒤 통장으로 들어와요)</small>'; };
    window.d7PmSave = function(ctid, i){
      var ct = (DZ().contracts || []).filter(function(x){ return x.id === ctid; })[0], p = ct && ct.pays[i]; if(!p || p.done) return;
      var m = (document.querySelector('#pm_m button.on') || {}).getAttribute ? document.querySelector('#pm_m button.on').getAttribute('data-m') : '통장입금';
      var d = (document.getElementById('pm_d') || {}).value || TODAY, a = Math.max(0, +(document.getElementById('pm_a') || {}).value || 0);
      if(!a){ toast('받은 금액을 넣어 주세요', true); return; } if(d > TODAY){ toast('받은 날은 오늘 이후일 수 없어요', true); return; }
      if(a < p.amt && !confirm('예정 금액(' + won(p.amt) + '원)보다 적게 받았어요. 받은 ' + won(a) + '원만 입금 확인하고, 남은 ' + won(p.amt - a) + '원은 새 결제 줄로 남길까요?')) return;
      if(a > p.amt){ toast('예정 금액보다 많이 받을 수는 없어요 · 금액을 확인해 주세요', true); return; }
      var rate = hasFee(m) ? (+(document.getElementById('pm_r') || {}).value || 0) : 0, fee = Math.round(a * rate / 100);
      if(a < p.amt){ var rest = JSON.parse(JSON.stringify(p)); rest.amt = p.amt - a; rest.done = false; rest.at = ''; if(rest.id) rest.id = rest.id + '-R' + Date.now().toString(36).slice(-4); rest.k = p.k; ct.pays.splice(i + 1, 0, rest); p.amt = a;
        if(p.up && p.id){ /* 업그레이드 항목이 가리키는 결제 줄은 그대로 */ } }
      p.done = true; p.at = d; p.method = m; p.card = hasFee(m) ? (document.getElementById('pm_c') || {}).value : ''; p.cardRate = rate; p.cardFee = fee; p.net = a - fee; p.memo = ((document.getElementById('pm_o') || {}).value || '').trim(); p.by = (me() || {}).id || '';
      var c = clientOf(ct.client);
      try{ cHist(ct.client, '결제', p.k + ' ' + won(a) + '원 · ' + m + (fee ? ' · 수수료 ' + won(fee) + '원' : '') + (p.memo ? ' · ' + p.memo : '')); }catch(e){}
      dlog((c ? c.bride : '') + ' ' + p.k + ' 입금 확인 · ' + won(a) + '원 · ' + m + (fee ? ' (카드 수수료 ' + won(fee) + '원)' : ''));
      var back = window.__pmBack; window.__pmBack = null; closeDw(); save('cjh-pay', '입금 확인했어요 · ' + m); if(back){ try{ openClient(back); }catch(e){} }
    };
    /* 추가상품 정산의 입금 확인도 같은 창으로 */
    window.d7UpPay = function(ctid, pid){ var ct = (DB.contracts || []).filter(function(x){ return x.id === ctid; })[0], i = ct ? ct.pays.findIndex(function(p){ return p.id === pid; }) : -1; if(i >= 0) payDone(ctid, i); };
    /* 피팅비: 결제마다 수단 · 수수료 기록 */
    var _ffs = window.ffPaySave;
    if(_ffs) window.ffPaySave = function(id){
      var b = ffB(id), f = b && b.ff, p0 = f ? f.paid : 0, a = +((document.getElementById('ffa') || {}).value || 0), m = normM((document.getElementById('ffm') || {}).value);
      var r = _ffs.apply(this, arguments);
      if(f && f.paid > p0){ var amt = f.paid - p0, rate = hasFee(m) ? cardRate() : 0; f.rcpts = f.rcpts || []; f.rcpts.push({amt:amt, method:m, at:TODAY, cardRate:rate, cardFee:Math.round(amt * rate / 100)}); try{ Store.save('ff-rcpt'); }catch(e){} }
      return r; };

    /* 월별 통합 정산 */
    var MS = {y:TODAY.slice(0, 4), ym:''};
    window.d7Ms = function(k, v){ MS[k] = v; render(); };
    function receipts(){ var R = [];
      (DZ().contracts || []).forEach(function(ct){ var c = clientOf(ct.client); (ct.pays || []).forEach(function(p){ if(!p.done || !p.at) return; var m = normM(p.method), fee = p.cardFee != null ? p.cardFee : (hasFee(m) ? Math.round(p.amt * cardRate() / 100) : 0);
        R.push({date:String(p.at).slice(0, 10), kind:p.up ? '업그레이드' : p.from === 'agency' ? '파트너사 청구' : p.k, who:(c ? c.bride : ct.client) + (p.from === 'agency' && c && c.agency ? ' · ' + ((agencyOf(c.agency) || {}).name || '') : ''), cid:ct.client, method:m, amt:p.amt, fee:fee, card:p.card || '', memo:(p.t ? p.t + ' ' : '') + (p.memo || ''), src:'계약 ' + ct.id, est:p.cardFee == null && fee > 0}); }); });
      (DZ().bookings || DB.bookings || []).forEach(function(b){ var f = b.ff; if(!f || !f.paid) return;
        if(f.rcpts && f.rcpts.length){ f.rcpts.forEach(function(x){ R.push({date:x.at, kind:'피팅비', who:b.bride, cid:b.client, method:x.method, amt:x.amt, fee:x.cardFee || 0, card:'', memo:'', src:'예약 ' + b.id}); }); }
        else { var m = normM(f.method), fee = hasFee(m) ? Math.round(f.paid * cardRate() / 100) : 0; R.push({date:String(f.paidAt || b.date).slice(0, 10), kind:'피팅비', who:b.bride, cid:b.client, method:m, amt:f.paid, fee:fee, card:'', memo:f.memo || '', src:'예약 ' + b.id, est:fee > 0}); }
        if(f.refund && f.refund.amt && f.refund.done !== false) R.push({date:String(f.refund.at || f.paidAt || b.date).slice(0, 10), kind:'피팅비 환불', who:b.bride, cid:b.client, method:normM(f.method), amt:-f.refund.amt, fee:0, card:'', memo:'', src:'예약 ' + b.id}); });
      return R.sort(function(a, b){ return a.date < b.date ? 1 : -1; }); }
    function ledgerRows(){ return (DB.ledger || []).map(function(l){ var p = typeof partyOf === 'function' ? partyOf(l.party) : null; return {date:l.date, dir:l.dir, amt:l.amt, method:normM(l.method), who:p ? p.name : (l.party || ''), memo:l.memo || ''}; }); }
    function monthTotals(ym, R, Lg){ var t = {gross:0, bank:0, card:0, cash:0, easy:0, fee:0, net:0, ins:0, outs:0, n:0};
      R.forEach(function(r){ if(r.date.slice(0, 7) !== ym) return; t.n++; t.gross += r.amt; t.fee += r.fee; if(r.method === '카드') t.card += r.amt; else if(r.method === '간편결제') t.easy += r.amt; else if(r.method === '현금') t.cash += r.amt; else t.bank += r.amt; });
      Lg.forEach(function(l){ if(String(l.date).slice(0, 7) !== ym) return; if(l.dir === 'in') t.ins += l.amt; else t.outs += l.amt; });
      t.net = t.gross - t.fee; t.cashflow = t.net + t.ins - t.outs; return t; }
    window.d7MsClose = function(ym){ if(!canWrite('stl')){ toast('정산을 마감할 권한이 없어요', true); return; }
      var t = monthTotals(ym, receipts(), ledgerRows()); if(!confirm(ym + ' 정산을 마감할까요? 수납 ' + won(t.gross) + '원 · 카드 수수료 ' + won(t.fee) + '원 · 순현금 ' + won(t.cashflow) + '원으로 기록돼요.')) return;
      DB.stlMonthly = DB.stlMonthly || {}; DB.stlMonthly[ym] = {at:nowStr(), by:(me() || {}).id || '', t:t, rate:cardRate()}; dlog(ym + ' 월 정산 마감 · 순현금 ' + won(t.cashflow) + '원'); save('stl-month', ym + ' 정산을 마감했어요'); };
    window.d7MsOpen = function(ym){ if(!canWrite('stl')) return; if(!confirm(ym + ' 마감을 풀까요? 다시 마감할 때 그때 숫자로 새로 기록돼요.')) return; delete DB.stlMonthly[ym]; dlog(ym + ' 월 정산 마감 해제'); save('stl-month', '마감을 풀었어요'); };
    window.d7MsRate = function(v){ v = +v; if(!(v >= 0 && v < 20)){ toast('수수료율을 확인해 주세요 (0~20%)', true); return; } DB.shop.cardRate = v; dlog('기본 카드 수수료율 ' + v + '%'); save('card-rate', '기본 카드 수수료율을 ' + v + '%로 바꿨어요'); };
    window.d7MsCsv = function(ym){ var rows = [['일자', '구분', '고객 · 거래처', '결제 수단', '카드사', '금액', '카드 수수료', '실수령', '연결', '메모']];
      receipts().filter(function(r){ return !ym || r.date.slice(0, 7) === ym; }).forEach(function(r){ rows.push([r.date, r.kind, r.who, r.method, r.card, r.amt, r.fee, r.amt - r.fee, r.src, r.memo]); });
      ledgerRows().filter(function(l){ return !ym || String(l.date).slice(0, 7) === ym; }).forEach(function(l){ rows.push([l.date, l.dir === 'in' ? '거래처 수금' : '지급', l.who, l.method, '', l.dir === 'in' ? l.amt : -l.amt, 0, l.dir === 'in' ? l.amt : -l.amt, '입출금 장부', l.memo]); });
      csvDownload('월별정산' + (ym ? '_' + ym : ''), rows); };
    window.vMonthly = function(){
      var R = receipts(), Lg = ledgerRows(), w = canWrite('stl'), y = MS.y, CL = DB.stlMonthly || {};
      var years = {}; years[TODAY.slice(0, 4)] = 1; R.forEach(function(r){ years[r.date.slice(0, 4)] = 1; }); Lg.forEach(function(l){ years[String(l.date).slice(0, 4)] = 1; });
      var M = []; for(var i = 12; i >= 1; i--){ var ym = y + '-' + (i < 10 ? '0' : '') + i; if(ym <= TODAY.slice(0, 7)) M.push(ym); }
      var tot = {gross:0, fee:0, net:0, ins:0, outs:0, cashflow:0, bank:0, card:0, cash:0, easy:0};
      var rowsH = M.map(function(ym){ var c = CL[ym], t = c ? c.t : monthTotals(ym, R, Lg); Object.keys(tot).forEach(function(k){ tot[k] += t[k] || 0; });
        return '<tr class="ck" onclick="d7Ms(\'ym\',\'' + ym + '\')" style="' + (MS.ym === ym ? 'background:var(--mist)' : '') + '"><td class="mono">' + ym + '</td><td class="num">' + won(t.gross) + '</td><td class="num">' + won(t.bank) + '</td><td class="num">' + won(t.card + (t.easy || 0)) + '</td><td class="num">' + won(t.cash) + '</td><td class="num" style="color:#A2412B">' + (t.fee ? '−' + won(t.fee) : '-') + '</td><td class="num"><b>' + won(t.net) + '</b></td><td class="num">' + (t.ins ? won(t.ins) : '-') + '</td><td class="num">' + (t.outs ? '−' + won(t.outs) : '-') + '</td><td class="num"><b>' + won(t.cashflow) + '</b></td><td>' + (c ? '<span class="b ok">마감 ' + esc(String(c.at).slice(5, 10)) + '</span>' : (ym < TODAY.slice(0, 7) ? '<span class="b warn">미마감</span>' : '<span class="b">진행 중</span>')) + '</td></tr>'; }).join('');
      var h = head('월별 통합 정산', '신부님 결제(계약금 · 잔금 · 업그레이드 · 피팅비)와 파트너사 청구를 통장입금 · 카드 · 현금으로 나눠 모으고, 카드 수수료를 뺀 실수령에 입출금 장부(거래처 수금 · 지급)까지 합쳐 월마다 마감해요.',
        '<button class="btn g" onclick="d7MsCsv(\'' + (MS.ym || '') + '\')">엑셀(CSV)' + (MS.ym ? ' · ' + MS.ym : ' · 전체') + '</button>');
      h += '<div class="kpis" style="grid-template-columns:repeat(4,1fr)">' + [[y + '년 수납', won(tot.gross) + '원', '통장 ' + won(tot.bank) + ' · 카드 ' + won(tot.card + tot.easy) + ' · 현금 ' + won(tot.cash)], ['카드 수수료', won(tot.fee) + '원', '기본 ' + cardRate() + '%'], ['실수령', won(tot.net) + '원', '수납 − 카드 수수료'], ['순현금', won(tot.cashflow) + '원', '실수령 + 거래처 수금 − 지급']].map(function(x){ return '<div class="kpi"><label>' + x[0] + '</label><b>' + x[1] + '</b><small>' + x[2] + '</small></div>'; }).join('') + '</div>';
      h += '<div class="flt" style="display:flex;gap:8px;align-items:center;margin:12px 0"><select class="inp" onchange="d7Ms(\'y\',this.value)">' + opts(Object.keys(years).sort().reverse().map(function(x){ return [x, x + '년']; }), y) + '</select>' +
        '<button class="btn g sm" style="margin-left:auto" onclick="go(\'#/ops/cards\')">카드 · 수수료 설정</button>' + '</div>';
      h += '<div class="box bd0"><div class="tw"><table class="t"><tr><th>월</th><th class="num">수납 합계</th><th class="num">통장입금</th><th class="num">카드 · 간편</th><th class="num">현금</th><th class="num">카드 수수료</th><th class="num">실수령</th><th class="num">거래처 수금</th><th class="num">지급</th><th class="num">순현금</th><th>마감</th></tr>' + rowsH +
        '<tr style="font-weight:600;border-top:2px solid var(--ink)"><td>합계</td><td class="num">' + won(tot.gross) + '</td><td class="num">' + won(tot.bank) + '</td><td class="num">' + won(tot.card + tot.easy) + '</td><td class="num">' + won(tot.cash) + '</td><td class="num" style="color:#A2412B">−' + won(tot.fee) + '</td><td class="num">' + won(tot.net) + '</td><td class="num">' + won(tot.ins) + '</td><td class="num">−' + won(tot.outs) + '</td><td class="num">' + won(tot.cashflow) + '</td><td></td></tr></table></div></div>';
      if(MS.ym){ var ym = MS.ym, D = R.filter(function(r){ return r.date.slice(0, 7) === ym; }), DL = Lg.filter(function(l){ return String(l.date).slice(0, 7) === ym; }), t = monthTotals(ym, R, Lg), cl = CL[ym];
        var byK = {}; D.forEach(function(r){ var k = r.kind; byK[k] = byK[k] || {n:0, a:0, f:0}; byK[k].n++; byK[k].a += r.amt; byK[k].f += r.fee; });
        h += '<div style="display:flex;align-items:center;gap:8px;margin:18px 0 8px"><h3 style="margin:0;flex:1">' + ym + ' 상세 <small style="color:#8A857C">수납 ' + t.n + '건 · 실수령 ' + won(t.net) + '원 · 순현금 ' + won(t.cashflow) + '원</small></h3>' +
          (w ? (cl ? '<span class="b ok">마감 ' + esc(cl.at) + '</span><button class="btn g sm" onclick="d7MsOpen(\'' + ym + '\')">마감 풀기</button>' : '<button class="btn sm" onclick="d7MsClose(\'' + ym + '\')">' + ym + ' 정산 마감</button>') : '') + '<button class="btn g sm" onclick="d7Ms(\'ym\',\'\')">닫기</button></div>';
        if(cl && (cl.t.gross !== t.gross || cl.t.fee !== t.fee || cl.t.cashflow !== t.cashflow)) h += '<div class="warnbox">마감한 뒤 이 달 결제가 바뀌었어요 · 마감 ' + won(cl.t.cashflow) + '원 → 지금 ' + won(t.cashflow) + '원. 확인 후 마감을 풀고 다시 마감해 주세요.</div>';
        h += '<div class="grid2" style="gap:12px;align-items:start"><div class="box bd0"><div class="tw"><table class="t"><tr><th>일자</th><th>구분</th><th>고객 · 거래처</th><th>수단</th><th class="num">금액</th><th class="num">수수료</th><th class="num">실수령</th></tr>' +
          (D.length ? D.map(function(r){ return '<tr><td class="mono">' + esc(r.date) + '</td><td>' + esc(r.kind) + '</td><td>' + (r.cid ? '<a onclick="openClient(\'' + r.cid + '\')">' + esc(r.who) + '</a>' : esc(r.who)) + (r.memo ? '<div style="font-size:11.5px;color:#8A857C">' + esc(r.memo) + '</div>' : '') + '</td><td>' + esc(r.method) + (r.card ? ' · ' + esc(r.card) : '') + '</td><td class="num">' + won(r.amt) + '</td><td class="num" style="color:#A2412B">' + (r.fee ? '−' + won(r.fee) + (r.est ? ' <small title="수수료율로 계산한 값">추정</small>' : '') : '-') + '</td><td class="num">' + won(r.amt - r.fee) + '</td></tr>'; }).join('') : '<tr><td colspan="7"><div class="empty">이 달 수납이 없어요.</div></td></tr>') +
          (DL.length ? '<tr><th colspan="7" style="text-align:left">입출금 장부</th></tr>' + DL.map(function(l){ return '<tr><td class="mono">' + esc(l.date) + '</td><td>' + (l.dir === 'in' ? '거래처 수금' : '지급') + '</td><td>' + esc(l.who) + '<div style="font-size:11.5px;color:#8A857C">' + esc(l.memo) + '</div></td><td>' + esc(l.method) + '</td><td class="num">' + (l.dir === 'in' ? '' : '−') + won(l.amt) + '</td><td class="num">-</td><td class="num">' + (l.dir === 'in' ? '' : '−') + won(l.amt) + '</td></tr>'; }).join('') : '') + '</table></div></div>' +
          '<div class="box"><h3>구분별</h3><div class="bd0"><table class="t"><tr><th>구분</th><th class="num">건수</th><th class="num">금액</th><th class="num">수수료</th></tr>' + (Object.keys(byK).length ? Object.keys(byK).map(function(k){ return '<tr><td>' + esc(k) + '</td><td class="num">' + byK[k].n + '</td><td class="num">' + won(byK[k].a) + '</td><td class="num">' + (byK[k].f ? won(byK[k].f) : '-') + '</td></tr>'; }).join('') : '<tr><td colspan="4" class="empty">-</td></tr>') + '</table></div>' +
          '<h3 style="margin-top:10px">결제 수단별</h3><div class="bd0"><table class="t">' + [['통장입금', t.bank], ['카드', t.card], ['간편결제', t.easy], ['현금', t.cash]].map(function(x){ return '<tr><td>' + x[0] + '</td><td class="num">' + won(x[1]) + '</td></tr>'; }).join('') + '<tr><td>카드 수수료</td><td class="num" style="color:#A2412B">−' + won(t.fee) + '</td></tr></table></div></div></div>';
      }
      return h;
    };
    if(window.VIEWS) VIEWS['stl/monthly'] = window.vMonthly;
    if(typeof MENU !== 'undefined') MENU.forEach(function(m){ if(m.k === 'stl' && m.subs && !m.subs.some(function(s){ return s[0] === 'monthly'; })) m.subs.unshift(['monthly', '월별 통합 정산']); });

    /* 설정 › 카드 · 수수료 */
    function cardsW(){ DB.shop.cards = DB.shop.cards || JSON.parse(JSON.stringify(CARD_DEF)); return DB.shop.cards; }
    window.d7CardEdit = function(id, kind){
      if(!canWrite('ops')){ toast('설정을 바꿀 권한이 없어요', true); return; }
      var c = id ? cardsW().filter(function(x){ return x.id === id; })[0] : {kind:kind || '카드', name:'', rate:cardRate(), on:true, days:2, memo:''};
      modal(id ? '수수료 수정 · ' + esc(c.name) : (c.kind === '카드' ? '카드사 등록' : '간편결제 등록'),
        '<div class="frm"><div class="f"><label>종류</label><select class="inp" id="cd_k">' + opts(['카드', '간편결제'], c.kind) + '</select></div><div class="f"><label>이름 *</label><input class="inp" id="cd_n" value="' + esc(c.name) + '" placeholder="예: 신한카드"></div>' +
        '<div class="f"><label>수수료율 (%) *</label><input class="inp" type="number" step="0.01" id="cd_r" value="' + c.rate + '"></div><div class="f"><label>입금까지 (영업일)</label><input class="inp" type="number" id="cd_d" value="' + (c.days == null ? 2 : c.days) + '"></div>' +
        '<div class="f"><label>상태</label><select class="inp" id="cd_o">' + opts([['1', '사용'], ['0', '사용 안 함']], c.on === false ? '0' : '1') + '</select></div><div class="f w"><label>메모</label><input class="inp" id="cd_m" value="' + esc(c.memo || '') + '" placeholder="가맹점 번호 · 계약 기간 · 우대 수수료 등"></div></div>',
        '<button class="btn g" onclick="closeDw()">취소</button><button class="btn" onclick="d7CardSave(\'' + (id || '') + '\')">' + (id ? '저장' : '등록') + '</button>');
    };
    window.d7CardSave = function(id){
      var v = function(k){ var e = document.getElementById(k); return e ? e.value.trim() : ''; }, L = cardsW(), name = v('cd_n'), rate = +v('cd_r');
      if(!name){ toast('이름을 입력해 주세요', true); return; } if(!(rate >= 0 && rate < 20)){ toast('수수료율을 확인해 주세요 (0~20%)', true); return; }
      if(L.some(function(x){ return x.id !== id && x.name === name; })){ toast('같은 이름이 이미 있어요', true); return; }
      var c = id ? L.filter(function(x){ return x.id === id; })[0] : null, old = c ? c.rate : null;
      if(!c){ c = {id:uid('CD')}; L.push(c); }
      c.kind = v('cd_k'); c.name = name; c.rate = rate; c.days = Math.max(0, +v('cd_d') || 0); c.on = v('cd_o') !== '0'; c.memo = v('cd_m');
      c.hist = c.hist || []; if(old !== rate) c.hist.push({at:nowStr(), by:(me() || {}).id || '', from:old, to:rate});
      dlog((old == null ? '결제 수수료 등록 · ' : '결제 수수료 수정 · ') + name + ' ' + (old == null ? '' : old + '% → ') + rate + '%');
      closeDw(); save('cards', id ? '저장했어요' : '등록했어요');
    };
    window.d7CardDel = function(id){ if(!canWrite('ops')) return; var L = cardsW(), c = L.filter(function(x){ return x.id === id; })[0]; if(!c) return;
      if(!confirm(c.name + '을(를) 목록에서 지울까요? 이미 기록된 결제의 수수료는 그대로 남아요.')) return;
      DB.shop.cards = L.filter(function(x){ return x !== c; }); dlog('결제 수수료 삭제 · ' + c.name); save('cards', '지웠어요'); };
    window.d7CardDef = function(v){ if(!canWrite('ops')) return; window.d7MsRate(v); };
    window.vCards = function(){
      var w = canWrite('ops'), L = cards(), used = {};
      (DZ().contracts || []).forEach(function(ct){ (ct.pays || []).forEach(function(p){ if(p.done && p.card){ var u = used[p.card] = used[p.card] || {n:0, a:0, f:0}; u.n++; u.a += p.amt; u.f += p.cardFee || 0; } }); });
      var tbl = function(kind){ var A = L.filter(function(c){ return c.kind === kind; });
        return '<div class="box mb" style="margin-top:12px"><h3 style="display:flex;align-items:center">' + (kind === '카드' ? '카드사' : '간편결제') + ' <small style="margin-left:6px">' + A.length + '</small>' + (w ? '<button class="btn sm" style="margin-left:auto" onclick="d7CardEdit(\'\',\'' + kind + '\')">+ ' + (kind === '카드' ? '카드사 등록' : '간편결제 등록') + '</button>' : '') + '</h3><div class="bd0"><table class="t"><tr><th>이름</th><th class="num">수수료율</th><th class="num">입금까지</th><th class="num">결제 건수</th><th class="num">결제 금액</th><th class="num">낸 수수료</th><th>메모</th><th>상태</th><th></th></tr>' +
          (A.length ? A.map(function(c){ var u = used[c.name] || {n:0, a:0, f:0}; return '<tr><td><b>' + esc(c.name) + '</b></td><td class="num"><b>' + c.rate + '%</b></td><td class="num">D+' + (c.days == null ? 2 : c.days) + '</td><td class="num">' + (u.n || '-') + '</td><td class="num">' + (u.a ? won(u.a) : '-') + '</td><td class="num">' + (u.f ? won(u.f) : '-') + '</td><td style="font-size:12px;color:var(--g2)">' + esc(c.memo || '') + '</td><td>' + (c.on === false ? '<span class="b">사용 안 함</span>' : '<span class="b ok">사용</span>') + '</td><td style="white-space:nowrap">' + (w ? '<button class="btn g sm" onclick="d7CardEdit(\'' + c.id + '\')">수정</button> <button class="btn g sm" onclick="d7CardDel(\'' + c.id + '\')">삭제</button>' : '') + '</td></tr>'; }).join('') : '<tr><td colspan="9"><div class="empty">등록된 항목이 없어요.</div></td></tr>') + '</table></div></div>'; };
      var h = head('카드 · 수수료', '입금 확인에서 카드사 · 간편결제를 고르면 여기 수수료율이 자동으로 들어가요. 처음 값은 예시예요 — 가맹점 계약 수수료로 바꿔 주세요.');
      if(!(DB.shop && DB.shop.cards)) h += '<div class="warnbox">아직 예시 수수료율이에요. 실제 카드사 가맹점 수수료로 수정하면 저장돼요.</div>';
      h += '<div class="box" style="margin-top:12px"><div class="bd" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>기본 수수료율</b><span style="font-size:12.5px;color:var(--g2)">목록에 없는 카드(기타) · 예전 피팅비 카드 결제에 써요</span>' + (w ? '<input class="inp" type="number" step="0.01" value="' + cardRate() + '" style="width:90px;margin-left:auto" data-money="0" onchange="d7CardDef(this.value)"><span>%</span>' : '<b style="margin-left:auto">' + cardRate() + '%</b>') + '</div></div>';
      return h + tbl('카드') + tbl('간편결제');
    };

    /* 설정 › 파트너사 수수료 */
    var PF = {open:''};
    window.d7PfOpen = function(id){ PF.open = PF.open === id ? '' : id; render(); };
    window.d7PfRate = function(aid, v){ if(!canWrite('ops')) return; var a = agencyOf(aid); v = +v; if(!a || !(v >= 0 && v < 100)){ toast('수수료율을 확인해 주세요 (0~99%)', true); return; }
      var old = a.rate; a.rate = v; a.rateHist = a.rateHist || []; a.rateHist.push({at:nowStr(), by:(me() || {}).id || '', from:old, to:v}); dlog(a.name + ' 기본 수수료율 ' + old + '% → ' + v + '%'); save('agency-rate', a.name + ' 기본 수수료율을 ' + v + '%로 바꿨어요'); };
    function ptnYear(aid){ var y = TODAY.slice(0, 4), t = {sale:0, ag:0, shop:0, n:0}; (DB.orders || []).forEach(function(o){ if(o.agency !== aid || o.st !== '승인' || String((o.decided || {}).at || o.at || '').slice(0, 4) !== y) return; t.n++; (o.items || []).forEach(function(it){ var k = itemCalc(it); t.sale += k.sale; t.ag += k.agency; t.shop += k.shop; }); }); return t; }
    window.vPtnFee = function(){
      var w = canWrite('ops'), A = (DB.agencies || []).slice().sort(function(a, b){ return (a.st === '활성' ? 0 : 1) - (b.st === '활성' ? 0 : 1) || String(a.name).localeCompare(String(b.name)); });
      var all = A.map(function(a){ var O = (DB.offers || []).filter(function(o){ return o.agency === a.id; }), y = ptnYear(a.id); return {a:a, O:O, y:y, sup:O.filter(function(o){ return o.mode === 'supply'; }), com:O.filter(function(o){ return o.mode !== 'supply'; })}; });
      var tot = all.reduce(function(s, x){ s.sale += x.y.sale; s.ag += x.y.ag; s.n += x.y.n; return s; }, {sale:0, ag:0, n:0});
      var h = head('파트너사 수수료', '파트너사마다 기본 수수료율과 상품별 정산 방식(납품가 · 수수료)을 한눈에 봐요. 상품별 금액 · 요율은 상품 · 계약 › 파트너사 발송 · 단가에서 바꾸고 파트너사가 수락해야 적용돼요.', '<button class="btn g" onclick="go(\'#/est/offer\')">파트너사 발송 · 단가</button>');
      h += '<div class="kpis" style="grid-template-columns:repeat(3,1fr)">' + [['파트너사', A.length + '곳', '활성 ' + A.filter(function(a){ return a.st === '활성'; }).length], [TODAY.slice(0, 4) + '년 승인 발주', won(tot.sale) + '원', tot.n + '건'], ['파트너사 몫 (수수료 · 마진)', won(tot.ag) + '원', tot.sale ? Math.round(tot.ag / tot.sale * 1000) / 10 + '% · 업그레이드는 샵 직접 수납' : '-']].map(function(x){ return '<div class="kpi"><label>' + x[0] + '</label><b>' + x[1] + '</b><small>' + x[2] + '</small></div>'; }).join('') + '</div>';
      h += '<div class="box bd0" style="margin-top:12px"><div class="tw"><table class="t"><tr><th>파트너사</th><th>분류</th><th>상태</th><th class="num">기본 수수료율</th><th class="num">상품</th><th class="num">납품형</th><th class="num">수수료형</th><th>수수료율 범위</th><th class="num">올해 발주</th><th class="num">파트너사 몫</th><th></th></tr>' +
        (all.length ? all.map(function(x){ var a = x.a, R = x.com.map(function(o){ return +o.rate || 0; }), rg = R.length ? (Math.min.apply(null, R) === Math.max.apply(null, R) ? Math.min.apply(null, R) + '%' : Math.min.apply(null, R) + '~' + Math.max.apply(null, R) + '%') : '-', diff = x.com.filter(function(o){ return +o.rate !== +a.rate; }).length;
          var r = '<tr><td><a onclick="d7PfOpen(\'' + a.id + '\')"><b>' + esc(a.name) + '</b></a></td><td>' + esc(a.cat || a.biz || '') + '</td><td>' + (a.st === '활성' ? '<span class="b ok">활성</span>' : '<span class="b">' + esc(a.st || '-') + '</span>') + '</td><td class="num">' + (w ? '<input class="inp" type="number" step="0.5" value="' + (a.rate == null ? '' : a.rate) + '" style="width:70px;text-align:right" data-money="0" onchange="d7PfRate(\'' + a.id + '\',this.value)"> %' : (a.rate == null ? '-' : a.rate + '%')) + '</td><td class="num">' + x.O.length + '</td><td class="num">' + x.sup.length + '</td><td class="num">' + x.com.length + '</td><td>' + rg + (diff ? ' <small style="color:#A2412B">기본과 다른 ' + diff + '개</small>' : '') + '</td><td class="num">' + (x.y.n ? won(x.y.sale) + ' <small>' + x.y.n + '건</small>' : '-') + '</td><td class="num">' + (x.y.ag ? won(x.y.ag) : '-') + '</td><td><button class="btn g sm" onclick="d7PfOpen(\'' + a.id + '\')">' + (PF.open === a.id ? '접기' : '상품별') + '</button></td></tr>';
          if(PF.open === a.id) r += '<tr><td colspan="11" style="background:var(--mist);padding:10px"><table class="t" style="background:#fff"><tr><th>상품</th><th>유형</th><th>정산 방식</th><th class="num">판매가</th><th class="num">납품가</th><th class="num">수수료율</th><th class="num">파트너사 몫</th><th class="num">샵 몫</th><th>상태</th></tr>' +
            (x.O.length ? x.O.map(function(o){ var p = productOf(o.product) || {}, k = itemCalc({sale:o.sale, supply:o.supply, rate:o.rate, mode:o.mode, qty:1}); return '<tr><td>' + esc(p.name || o.product) + '</td><td>' + esc(p.type || '') + '</td><td>' + (o.mode === 'supply' ? '납품가' : '수수료') + '</td><td class="num">' + won(o.sale) + '</td><td class="num">' + (o.mode === 'supply' ? won(o.supply) : '-') + '</td><td class="num">' + (o.mode === 'supply' ? '-' : (o.rate || 0) + '%' + (+o.rate !== +a.rate ? ' <small style="color:#A2412B">기본 ' + a.rate + '%</small>' : '')) + '</td><td class="num">' + won(k.agency) + '</td><td class="num">' + won(k.shop) + '</td><td>' + esc(o.st || '') + '</td></tr>'; }).join('') : '<tr><td colspan="9"><div class="empty">보낸 상품 단가가 없어요.</div></td></tr>') + '</table></td></tr>';
          return r; }).join('') : '<tr><td colspan="11"><div class="empty">등록된 파트너사가 없어요.</div></td></tr>') + '</table></div></div>';
      h += '<p class="mut" style="font-size:12px;margin-top:8px">기본 수수료율은 새 상품을 파트너사에 보낼 때 쓰는 기준이에요. 이미 수락한 상품 단가는 바뀌지 않아요. 업그레이드(추가상품)는 벨에포크가 신부님께 직접 받으니 파트너사 몫은 발주 단가의 수수료로만 계산돼요.</p>';
      return h;
    };
    if(window.VIEWS){ VIEWS['ops/cards'] = window.vCards; VIEWS['ops/ptnfee'] = window.vPtnFee; }
    if(typeof MENU !== 'undefined') MENU.forEach(function(m){ if(m.k === 'ops' && m.subs){ [['cards', '카드 · 수수료'], ['ptnfee', '파트너사 수수료']].forEach(function(x){ if(!m.subs.some(function(s){ return s[0] === x[0]; })) m.subs.push(x); }); } });
  }

  /* ── 금액 입력칸: 천 단위 콤마 ──
     금액 칸(단위가 1,000 이상이거나 이름에 원 · 금액 · 가격 · 단가 등이 들어간 칸)을 글자 칸으로 바꿔 입력하는 동안 1,234,000 처럼 보여 주고,
     코드가 .value 로 읽을 때는 콤마 없는 숫자를 돌려줌 (기존 계산 · 저장 그대로) */
  function installMoneyInputs(){
    var NV = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    var YES = /(\(원\)|원\)|금액|가격|판매가|납품가|단가|매입가|원가|비용|요금|패키지가|고객가|지급액|보증금|위약금|피팅비|한도|포인트|결제|입금|환불|잔금|계약금|수수료(?!율| *%)|가 \*$|가$)/;
    var NO = /(%|율|%p|벌|며칠|일\)|\(일\)|일수|건\)|\(건\)|인원|횟수|사진|글자|매월|수량|시간|분\b|개수|명\b|기한|기간)/;
    function fmt(v){ v = String(v == null ? '' : v).replace(/,/g, '').trim(); if(v === '' || v === '-') return v;
      var m = /^(-?)(\d*)(\.\d*)?$/.exec(v); if(!m) return v; var i = m[2].replace(/^0+(?=\d)/, ''); return m[1] + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (m[3] || ''); }
    function labelOf(el){ var f = el.closest('.f'), l = f && f.querySelector('label'); if(l && !l.contains(el)) return l.textContent;
      var p = el.previousElementSibling; if(p && p.tagName === 'LABEL') return p.textContent;
      var td = el.closest('td'), tb = td && td.closest('table'); if(td && tb){ var row = td.parentNode, idx = Array.prototype.indexOf.call(row.children, td), hr = tb.querySelector('tr'), th = hr && hr !== row && hr.children[idx]; if(th && th.tagName === 'TH') return th.textContent; }
      return el.getAttribute('placeholder') || el.getAttribute('aria-label') || ''; }
    function isMoney(el){ if(el.__d7m != null) return el.__d7m;
      if(el.getAttribute('data-money') === '1') return true; if(el.getAttribute('data-money') === '0') return false;
      var st = parseFloat(el.getAttribute('step') || '0'), lb = labelOf(el), lbs = lb.replace(/\(원\)/g, '');
      if(/(%|율|%p)/.test(lb)) return false;
      if(st >= 1000) return true;
      if(YES.test(lb) && !NO.test(lbs)) return true;
      if(!lb.trim() && Math.abs(+NV.get.call(el) || 0) >= 10000) return true;
      return false; }
    function conv(el){ if(el.__d7m != null || el.type !== 'number') return; var m = isMoney(el); el.__d7m = m; if(!m) return;
      var raw = NV.get.call(el); el.type = 'text'; el.setAttribute('inputmode', 'decimal'); el.setAttribute('autocomplete', 'off'); el.classList.add('d7money');
      Object.defineProperty(el, 'value', {configurable:true, get:function(){ return NV.get.call(this).replace(/,/g, ''); }, set:function(v){ NV.set.call(this, fmt(v)); }});
      NV.set.call(el, fmt(raw)); }
    function scan(root){ if(!root || !root.querySelectorAll) return; if(root.tagName === 'INPUT') conv(root); Array.prototype.forEach.call(root.querySelectorAll('input[type=number]'), conv); }
    document.addEventListener('input', function(e){ var el = e.target; if(!el || !el.classList || !el.classList.contains('d7money')) return;
      var s = NV.get.call(el), pos = el.selectionStart, digitsBefore = s.slice(0, pos).replace(/[^\d.-]/g, '').length, clean = s.replace(/[^\d.-]/g, '');
      var out = fmt(clean); if(out === s) return; NV.set.call(el, out);
      var k = 0, i = 0; while(i < out.length && k < digitsBefore){ if(/[\d.-]/.test(out[i])) k++; i++; } try{ el.setSelectionRange(i, i); }catch(x){} }, true);
    var css = document.createElement('style'); css.textContent = '.d7money{text-align:right;font-variant-numeric:tabular-nums}'; document.head.appendChild(css);
    scan(document.body);
    new MutationObserver(function(ms){ ms.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes, function(n){ if(n.nodeType === 1) scan(n); }); }); }).observe(document.body, {childList:true, subtree:true});
  }

  /* ── 추가상품 = 업그레이드 상품 ──
     · 상품 종류 '옵션'은 빌드에서 '업그레이드'로 바뀜(tools/build.js). 예전 서버 데이터는 upgradeMigrate()가 한 번 바꿔 저장
     · 발주 승인 → 계약: 기본 상품(리허설 · 본식 · 패키지)은 패키지 금액, 업그레이드 상품은 계약의 업그레이드 항목으로 나눔
     · 고객카드 › 계약 · 결제: 업그레이드 추가 · 삭제, 업그레이드마다 결제 줄(입금 확인)을 따로 둠
     · 계약 · 결제 목록: 패키지 · 업그레이드 · 기타 추가 금액과 업그레이드 미수를 따로 보여 줌 */
  var UPG = '업그레이드';
  function isUpItem(it){ return !!(it && (it.up || /업그레이드/.test(String(it.t || '')))); }
  function upgradeMigrate(){
    var n = 0;
    function walk(o, d){ if(!o || typeof o !== 'object' || d > 8) return;
      if(Array.isArray(o)){ o.forEach(function(x){ walk(x, d + 1); }); return; }
      Object.keys(o).forEach(function(k){ var v = o[k];
        if(typeof v === 'string'){ if(v === '옵션' && (k === 'type' || k === 'pty')){ o[k] = UPG; n++; } else if(v.indexOf('옵션 · 소품') >= 0){ o[k] = v.split('옵션 · 소품').join('업그레이드 · 소품'); n++; } }
        else walk(v, d + 1); }); }
    ['products', 'orders', 'offers', 'contracts', 'rw', 'creators'].forEach(function(k){ if(DB[k]) walk(DB[k], 0); });
    if(n){ try{ Store.save('upgrade-type'); }catch(e){} }
    return n;
  }
  function installUpgrade(){
    /* 발주 승인 → 계약에서 업그레이드 상품을 따로 */
    var _ap = window.approveOrder;
    if(_ap) window.approveOrder = function(o){
      var c = _ap.apply(this, arguments); if(!c || !o || !o.items) return c;
      var ct = (DB.contracts || []).filter(function(x){ return x.order === o.id; })[0]; if(!ct) return c;
      var U = o.items.filter(function(it){ return it.type === UPG; }); if(!U.length) return c;
      var sum = 0; ct.items = (ct.items || []).filter(function(it){ return !it.fromOrder; });
      var cw = clientOf(ct.client), due = o.wdate ? addDays(o.wdate, -7) : addDays(TODAY, 7); if(due < TODAY) due = TODAY;
      ct.pays = (ct.pays || []).filter(function(p){ return !(p.up && p.fromOrder); });
      U.forEach(function(it){ var k = itemCalc(it), a = k.sale, nm = it.name + ((it.qty || 1) > 1 ? ' ×' + it.qty : ''), pid = uid('UP'); sum += a;
        /* 파트너사 청구 · 고객 판매가 결제에서 업그레이드 몫을 빼고, 업그레이드는 신부님이 샵에 직접 결제 */
        var src = (ct.pays || []).filter(function(p){ return !p.done && !p.up && (it.mode === 'supply' ? p.from === 'agency' : p.from === 'bride'); })[0], cut = it.mode === 'supply' ? k.supply : k.sale;
        if(src){ src.amt = Math.max(0, src.amt - cut); }
        ct.pays.push({k:'업그레이드', id:pid, up:true, fromOrder:true, from:'bride', to:'shop', amt:a, done:false, at:'', due:due, t:nm});
        ct.items.push({t:'업그레이드 · ' + nm, amt:a, up:true, prod:it.product || it.id || '', fromOrder:true, pay:pid}); });
      ct.pays = ct.pays.filter(function(p){ return p.up || p.done || p.amt > 0; });
      ct.base = (ct.base || 0) - sum;
      ct.pkg = o.items.filter(function(it){ return it.type !== UPG; }).map(function(it){ return it.name + ((it.qty || 1) > 1 ? ' ×' + it.qty : ''); }).join(' + ');
      return c;
    };
    /* 고객카드 › 계약 · 결제 */
    function upProducts(){ return (DB.products || []).filter(function(p){ return p.type === UPG && p.active !== false; }); }
    window.d7UpAdd = function(ctid){
      if(!canWrite('est')){ toast('계약을 바꿀 권한이 없어요', true); return; }
      var ct = (DB.contracts || []).filter(function(x){ return x.id === ctid; })[0]; if(!ct) return;
      var P = upProducts(); if(!P.length){ toast('등록된 업그레이드 상품이 없어요 · 계약 › 상품 등록에서 먼저 만들어 주세요', true); return; }
      var c = clientOf(ct.client), due = c && c.wdate ? addDays(c.wdate, -7) : addDays(TODAY, 7); if(due < TODAY) due = TODAY;
      modal('업그레이드 추가 · ' + esc(c ? c.bride : ''), '<div class="frm"><div class="f w"><label>업그레이드 상품</label><select class="inp" id="upp" onchange="var p=productOf(this.value);if(p)document.getElementById(\'upa\').value=p.price;">' + P.map(function(p){ return '<option value="' + p.id + '">' + esc(p.name) + ' · ' + won(p.price) + '원</option>'; }).join('') + '</select></div>' +
        '<div class="f"><label>수량</label><input class="inp" type="number" id="upq" value="1" min="1"></div><div class="f"><label>단가 (원)</label><input class="inp" type="number" id="upa" step="10000" value="' + P[0].price + '"></div>' +
        '<div class="f"><label>결제 예정일</label><input class="inp" type="date" id="upd" value="' + due + '"></div><div class="f"><label>결제</label><select class="inp" id="upst"><option value="0">결제 예정</option><option value="1">오늘 입금 확인</option></select></div>' +
        '<div class="f w"><label>메모</label><input class="inp" id="upm" placeholder="예: 투어 당일 결정"></div></div>',
        '<button class="btn g" onclick="openClient(\'' + ct.client + '\')">취소</button><button class="btn" onclick="d7UpSave(\'' + ct.id + '\')">추가</button>');
    };
    window.d7UpSave = function(ctid){
      var ct = (DB.contracts || []).filter(function(x){ return x.id === ctid; })[0], p = productOf((document.getElementById('upp') || {}).value); if(!ct || !p) return;
      var qn = Math.max(1, +(document.getElementById('upq') || {}).value || 1), unit = Math.max(0, +(document.getElementById('upa') || {}).value || 0), amt = unit * qn, done = (document.getElementById('upst') || {}).value === '1';
      if(!amt){ toast('금액을 입력해 주세요', true); return; }
      var pid = uid('UP'), memo = ((document.getElementById('upm') || {}).value || '').trim(), name = p.name + (qn > 1 ? ' ×' + qn : '');
      ct.items = ct.items || []; ct.items.push({t:'업그레이드 · ' + name, amt:amt, up:true, prod:p.id, pay:pid, at:nowStr(), memo:memo});
      ct.pays = ct.pays || []; ct.pays.push({k:'업그레이드', id:pid, up:true, from:'bride', to:'shop', amt:amt, done:done, at:done ? TODAY : '', due:(document.getElementById('upd') || {}).value || '', t:name});
      ct.total = (ct.total || 0) + amt;
      var c = clientOf(ct.client); try{ cHist(ct.client, '계약', '업그레이드 추가 · ' + name + ' · ' + won(amt) + '원' + (done ? ' · 입금 확인' : '')); }catch(e){}
      dlog((c ? c.bride : '') + ' 업그레이드 추가 · ' + name + ' ' + won(amt) + '원');
      closeDw(); save('upgrade-add', '업그레이드를 추가했어요'); openClient(ct.client);
    };
    window.d7UpDel = function(ctid, i){
      if(!canWrite('est')){ toast('계약을 바꿀 권한이 없어요', true); return; }
      var ct = (DB.contracts || []).filter(function(x){ return x.id === ctid; })[0], it = ct && ct.items[i]; if(!it || !isUpItem(it)) return;
      if(!it.pay || it.fromOrder){ toast(it.fromOrder ? '발주로 들어온 업그레이드예요 · 발주에서 바꿔 주세요' : '드레스 선택으로 정해진 업그레이드예요 · 드레스 칸에서 바꿔 주세요', true); return; }
      var pay = it.pay && (ct.pays || []).filter(function(p){ return p.id === it.pay; })[0];
      if(pay && pay.done){ toast('이미 입금된 업그레이드예요 · 환불 처리 후 지워 주세요', true); return; }
      if(!confirm(it.t + ' (' + won(it.amt) + '원)을 계약에서 뺄까요?')) return;
      ct.items.splice(i, 1); if(pay) ct.pays = ct.pays.filter(function(p){ return p !== pay; }); ct.total = (ct.total || 0) - (it.amt || 0);
      try{ cHist(ct.client, '계약', '업그레이드 삭제 · ' + it.t); }catch(e){}
      dlog('업그레이드 삭제 · ' + it.t); save('upgrade-del', '뺐어요'); openClient(ct.client);
    };
    function upBox(ct){
      var w = canWrite('est'), L = (ct.items || []).map(function(it, i){ return {it:it, i:i}; }).filter(function(x){ return isUpItem(x.it); });
      var sum = L.reduce(function(s, x){ return s + (x.it.amt || 0); }, 0), unpaid = (ct.pays || []).filter(function(p){ return p.up && !p.done; }).reduce(function(s, p){ return s + p.amt; }, 0);
      return '<div class="d7up" style="margin-top:10px;padding:10px 12px;border:1px solid var(--mist);border-radius:8px"><div style="display:flex;align-items:center;gap:8px"><b style="flex:1">업그레이드 상품 <small style="color:#8A857C">' + L.length + '건 · ' + won(sum) + '원' + (unpaid ? ' · 미수 ' + won(unpaid) + '원' : '') + '</small></b>' + (w ? '<button class="btn sm" onclick="d7UpAdd(\'' + ct.id + '\')">+ 업그레이드 추가</button>' : '') + '</div>' + '<p style="font-size:11.5px;color:#8A857C;margin:2px 0 0">추가상품(업그레이드)은 벨에포크가 신부님께 직접 받아요. 파트너사 정산과 따로 관리돼요.</p>' +
        (L.length ? L.map(function(x){ var it = x.it, pay = it.pay && (ct.pays || []).filter(function(p){ return p.id === it.pay; })[0];
          return '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--mist);font-size:13px"><span style="flex:1">' + esc(String(it.t).replace(/^업그레이드 · /, '')) + (it.memo ? ' <small style="color:#8A857C">' + esc(it.memo) + '</small>' : '') + '</span><span class="mono">' + won(it.amt) + '원</span>' +
            (pay ? (pay.done ? '<span class="b ok">입금 ' + esc(pay.at || '') + '</span>' : '<span class="b warn">예정 ' + esc(pay.due || '') + '</span>') : '<span class="b">' + (it.fromOrder ? '발주 포함' : '계약 포함') + '</span>') +
            (w && pay && !pay.done && !it.fromOrder ? '<button class="btn g sm" onclick="d7UpDel(\'' + ct.id + '\',' + x.i + ')">빼기</button>' : '') + '</div>'; }).join('') : '<p style="font-size:12.5px;color:#8A857C;margin:6px 0 0">아직 업그레이드가 없어요. 라인 업그레이드 · 2부 드레스 · 헬퍼 연장 같은 추가 상품을 여기서 넣어요.</p>') + '</div>';
    }
    var _oc = window.openClient;
    if(_oc) window.openClient = function(id){
      var r = _oc.apply(this, arguments);
      try{ var ct = contractOf(id); if(!ct || isP()) return r;
        var h = Array.prototype.slice.call(document.querySelectorAll('#modal .sec h4')).filter(function(x){ return x.textContent.indexOf('계약 ' + ct.id) === 0; })[0];
        if(h){ var sec = h.parentNode, inn = sec.querySelector('.in') || sec; if(!sec.querySelector('.d7up')){ var d = document.createElement('div'); d.innerHTML = upBox(ct); inn.appendChild(d.firstChild); }
          Array.prototype.slice.call(sec.querySelectorAll('dt')).forEach(function(dt){ var dd = dt.nextElementSibling; if(dt.textContent === '추가' && dd && /^업그레이드 · /.test(dd.textContent)){ dt.textContent = '업그레이드'; dd.textContent = dd.textContent.replace(/^업그레이드 · /, ''); } }); }
      }catch(e){ console.error(e); }
      return r;
    };
    /* 계약 · 결제 목록 */
    window.vContracts = function(){
      var z = DZ(), L = z.contracts.slice().sort(function(a, b){ return a.date < b.date ? 1 : -1; });
      var S0 = function(f){ return L.reduce(function(a, c){ return a + f(c); }, 0); };
      var upOf = function(ct){ return (ct.items || []).filter(isUpItem).reduce(function(a, b){ return a + (b.amt || 0); }, 0); };
      var etcOf = function(ct){ return (ct.items || []).filter(function(it){ return !isUpItem(it); }).reduce(function(a, b){ return a + (b.amt || 0); }, 0); };
      var upDue = function(ct){ return (ct.pays || []).filter(function(p){ return p.up && !p.done; }).reduce(function(a, p){ return a + p.amt; }, 0); };
      var tot = S0(function(c){ return c.total; }), paid = S0(paidOf), upT = S0(upOf), upU = S0(upDue);
      var h = head('계약 · 결제', L.length + '건 · 계약 ' + won(tot) + '원 · 수납 ' + won(paid) + '원 · 미수 ' + won(tot - paid) + '원 · 업그레이드 ' + won(upT) + '원' + (upU ? ' (미수 ' + won(upU) + '원)' : ''));
      return h + '<div class="box bd0"><div class="tw"><table class="t"><tr><th>계약번호</th><th>일자</th><th>고객</th><th>경로</th><th>본식</th><th class="num">패키지</th><th class="num">업그레이드</th><th class="num">기타 추가</th><th class="num">합계</th><th class="num">수납</th><th>잔금</th><th>상태</th></tr>' + L.map(function(ct){ var c = clientOf(ct.client), pd = paidOf(ct), open = (ct.pays || []).filter(function(p){ return !p.done; }), u = upOf(ct), ud = upDue(ct), od = open.reduce(function(a, p){ return a + p.amt; }, 0);
        return '<tr class="ck" onclick="openClient(\'' + ct.client + '\')"><td class="mono">' + ct.id + '</td><td class="mono">' + ct.date + '</td><td>' + (c ? esc(c.bride) + ' ' + agTag(c.agency) : '') + '</td><td>' + (c ? esc(c.src || '') : '') + '</td><td>' + (c && c.wdate ? fmtD(c.wdate) : '-') + '</td><td class="num">' + won(ct.base) + '</td><td class="num">' + (u ? won(u) + (ud ? '<br><small style="color:#A2412B">미수 ' + won(ud) + '</small>' : '') : '-') + '</td><td class="num">' + (etcOf(ct) ? won(etcOf(ct)) : '-') + '</td><td class="num"><b>' + won(ct.total) + '</b></td><td class="num">' + won(pd) + '</td><td>' + (open.length ? '<span class="b ' + (open[0].due && dday(open[0].due) < 0 ? 'bad' : 'warn') + '">' + won(od) + (open[0].due ? ' · ' + String(open[0].due).slice(5) : '') + '</span>' : '<span class="b ok">완납</span>') + '</td><td>' + stBadge(ct.st) + '</td></tr>'; }).join('') + '</table></div></div>';
    };
    if(window.VIEWS) VIEWS['est/contract'] = window.vContracts;

    /* 정산 › 추가상품 정산: 업그레이드 결제 목록 (샵 직접 수납) */
    var UPF = {ym:'', st:'', q:''};
    window.d7UpF = function(k, v){ UPF[k] = v; render(); };
    function upRows(){ var R = [];
      (DZ().contracts || []).forEach(function(ct){ var c = clientOf(ct.client);
        (ct.items || []).forEach(function(it){ if(!isUpItem(it)) return; var pay = it.pay && (ct.pays || []).filter(function(p){ return p.id === it.pay; })[0];
          var st = pay ? (pay.done ? '입금' : (pay.due && pay.due < TODAY ? '연체' : '미수')) : '계약 포함';
          R.push({ct:ct, c:c, it:it, pay:pay, st:st, name:String(it.t).replace(/^업그레이드 · /, ''), date:(pay && pay.done ? pay.at : '') || (it.at || ct.date || '').slice(0, 10), via:c && c.agency ? ((agencyOf(c.agency) || {}).name || '파트너사') : '직접'}); }); });
      return R.sort(function(a, b){ return a.date < b.date ? 1 : -1; }); }
    window.d7UpPay = function(ctid, pid){ var ct = (DB.contracts || []).filter(function(x){ return x.id === ctid; })[0], i = ct ? ct.pays.findIndex(function(p){ return p.id === pid; }) : -1; if(i < 0) return;
      if(!confirm((ct.pays[i].t || '업그레이드') + ' ' + won(ct.pays[i].amt) + '원 입금을 확인할까요?')) return; payDone(ctid, i); };
    window.vUpgrades = function(){
      var all = upRows(), L = all.filter(function(r){ if(UPF.ym && r.date.slice(0, 7) !== UPF.ym) return false; if(UPF.st && r.st !== UPF.st && !(UPF.st === '미수' && r.st === '연체')) return false; if(UPF.q && ((r.c ? r.c.bride + r.c.phone : '') + r.name).indexOf(UPF.q) < 0) return false; return true; });
      var sum = function(A, f){ return A.reduce(function(s, r){ return s + (f ? (f(r) ? r.it.amt : 0) : r.it.amt); }, 0); };
      var tot = sum(L), paid = sum(L, function(r){ return r.st === '입금'; }), due = sum(L, function(r){ return r.st === '미수' || r.st === '연체'; }), late = sum(L, function(r){ return r.st === '연체'; });
      var byP = {}; L.forEach(function(r){ var k = r.name.replace(/ ×\d+$/, ''); byP[k] = byP[k] || {n:0, a:0, p:0}; byP[k].n++; byP[k].a += r.it.amt; if(r.st === '입금') byP[k].p += r.it.amt; });
      var yms = {}; all.forEach(function(r){ if(r.date) yms[r.date.slice(0, 7)] = 1; });
      var w = canWrite('stl') || canWrite('est');
      var h = head('추가상품 정산', '업그레이드(추가상품)는 벨에포크가 신부님께 직접 받아요. 파트너사 정산과 따로 모아 보고, 입금 확인 · 미수 관리를 해요.',
        '<button class="btn g" onclick="d7UpCsv()">엑셀(CSV)</button>');
      h += '<div class="kpis" style="grid-template-columns:repeat(4,1fr)">' + [['업그레이드 매출', won(tot) + '원', L.length + '건'], ['입금 완료', won(paid) + '원', tot ? Math.round(paid / tot * 100) + '%' : '-'], ['미수', won(due) + '원', '예정 포함'], ['연체', won(late) + '원', '결제 예정일 지남']].map(function(x){ return '<div class="kpi"><label>' + x[0] + '</label><b>' + x[1] + '</b><small>' + x[2] + '</small></div>'; }).join('') + '</div>';
      h += '<div class="flt" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0"><select class="inp" onchange="d7UpF(\'ym\',this.value)">' + opts([['', '전체 기간']].concat(Object.keys(yms).sort().reverse().map(function(m){ return [m, m.replace('-', '년 ') + '월']; })), UPF.ym) + '</select>' +
        ['', '미수', '연체', '입금', '계약 포함'].map(function(s){ return '<button class="btn sm ' + (UPF.st === s ? '' : 'g') + '" onclick="d7UpF(\'st\',\'' + s + '\')">' + (s || '전체') + '</button>'; }).join('') +
        '<input class="inp" placeholder="신부 · 연락처 · 상품" value="' + esc(UPF.q) + '" onkeydown="if(event.key===\'Enter\')d7UpF(\'q\',this.value)" style="width:200px;margin-left:auto"></div>';
      h += '<div class="grid2" style="gap:12px;align-items:start"><div class="box bd0"><div class="tw"><table class="t"><tr><th>일자</th><th>고객</th><th>경로</th><th>추가상품</th><th class="num">금액</th><th>결제 예정</th><th>상태</th><th></th></tr>' +
        (L.length ? L.map(function(r){ var b = {입금:'ok', 미수:'warn', 연체:'bad'}[r.st] || '';
          return '<tr><td class="mono">' + esc(r.date) + '</td><td><a onclick="openClient(\'' + r.ct.client + '\')"><b>' + esc(r.c ? r.c.bride : r.ct.client) + '</b></a> <small class="mono">' + r.ct.id + '</small></td><td>' + esc(r.via) + '</td><td>' + esc(r.name) + (r.it.memo ? ' <small style="color:#8A857C">' + esc(r.it.memo) + '</small>' : '') + '</td><td class="num">' + won(r.it.amt) + '</td><td class="mono">' + esc(r.pay ? (r.pay.due || '') : '') + '</td><td><span class="b ' + b + '">' + r.st + (r.st === '입금' && r.pay.at ? ' ' + esc(r.pay.at) : '') + '</span></td><td>' + (w && r.pay && !r.pay.done ? '<button class="btn sm" onclick="d7UpPay(\'' + r.ct.id + '\',\'' + r.pay.id + '\')">입금 확인</button>' : '') + '</td></tr>'; }).join('') : '<tr><td colspan="8"><div class="empty">추가상품 결제가 없어요.</div></td></tr>') + '</table></div></div>' +
        '<div class="box"><h3>상품별</h3><div class="bd0"><table class="t"><tr><th>추가상품</th><th class="num">건수</th><th class="num">매출</th><th class="num">입금</th></tr>' + (Object.keys(byP).length ? Object.keys(byP).sort(function(a, b){ return byP[b].a - byP[a].a; }).map(function(k){ return '<tr><td>' + esc(k) + '</td><td class="num">' + byP[k].n + '</td><td class="num">' + won(byP[k].a) + '</td><td class="num">' + won(byP[k].p) + '</td></tr>'; }).join('') : '<tr><td colspan="4" class="empty">-</td></tr>') + '</table></div></div></div>';
      return h;
    };
    window.d7UpCsv = function(){ var rows = [['일자', '계약번호', '신부', '연락처', '경로', '추가상품', '금액', '결제 예정일', '상태', '입금일', '메모']];
      upRows().forEach(function(r){ rows.push([r.date, r.ct.id, r.c ? r.c.bride : '', r.c ? r.c.phone : '', r.via, r.name, r.it.amt, r.pay ? r.pay.due || '' : '', r.st, r.pay && r.pay.done ? r.pay.at || '' : '', r.it.memo || '']); });
      csvDownload('추가상품정산', rows); };
    if(window.VIEWS) VIEWS['stl/upgrade'] = window.vUpgrades;
    if(typeof MENU !== 'undefined') MENU.forEach(function(m){ if(m.k === 'stl' && m.subs && !m.subs.some(function(s){ return s[0] === 'upgrade'; })){ var i = m.subs.findIndex(function(s){ return s[0] === 'partner'; }); m.subs.splice(i >= 0 ? i + 1 : m.subs.length, 0, ['upgrade', '추가상품 정산']); } });

    /* 상품 · 계약 › 추가상품 등록 */
    var UPCAT = ['드레스 업그레이드', '2부 드레스', '헬퍼 · 서비스', '액세서리 · 소품', '기타'], UPUNIT = ['1회', '벌당', '시간당', '세트'], UPFOR = ['리허설', '본식', '패키지'];
    /* 예전 상품(구분 · 단위 없음): 이름으로 짐작해 채움 */
    function upGuess(p){ if(p.upCat) return false; var n = p.name || '';
      p.upCat = /2부/.test(n) ? '2부 드레스' : /헬퍼|연장|스태프/.test(n) ? '헬퍼 · 서비스' : /베일|액세서리|소품|부케|티아라|장갑/.test(n) ? '액세서리 · 소품' : /라인|업그레이드|드레스/.test(n) ? '드레스 업그레이드' : '기타';
      if(!p.unit) p.unit = /벌당/.test(n) ? '벌당' : '1회'; if(!p.upFor) p.upFor = /2부|헬퍼/.test(n) ? ['본식', '패키지'] : /리허설/.test(p.incl || '') ? ['리허설', '패키지'] : UPFOR.slice(); return true; }
    function upSales(pid){ var n = 0, a = 0; (DB.contracts || []).forEach(function(ct){ (ct.items || []).forEach(function(it){ if(it.prod === pid){ n++; a += it.amt || 0; } }); }); return {n:n, a:a}; }
    window.d7UpEdit = function(id){
      if(!canWrite('est')){ toast('상품을 등록할 권한이 없어요', true); return; }
      var p = id ? productOf(id) : {name:'', upCat:UPCAT[0], unit:'1회', upFor:UPFOR.slice(), price:0, incl:'', active:true};
      var ck = function(v){ return (p.upFor || UPFOR).indexOf(v) >= 0 ? 'checked' : ''; };
      modal(id ? '추가상품 수정 · ' + p.id : '추가상품 등록',
        '<div class="frm"><div class="f w"><label>상품명 *</label><input class="inp" id="u_n" value="' + esc(p.name) + '" placeholder="예: 프리미엄 라인 업그레이드"></div>' +
        '<div class="f"><label>구분</label><select class="inp" id="u_c">' + opts(UPCAT, p.upCat || '기타') + '</select></div><div class="f"><label>단위</label><select class="inp" id="u_u">' + opts(UPUNIT, p.unit || '1회') + '</select></div>' +
        '<div class="f"><label>판매가 (원) *</label><input class="inp" type="number" step="10000" id="u_p" value="' + (p.price || '') + '"></div><div class="f"><label>상태</label><select class="inp" id="u_a">' + opts([['1', '판매'], ['0', '중지']], p.active === false ? '0' : '1') + '</select></div>' +
        '<div class="f w"><label>붙일 수 있는 기본 상품</label><div class="acts">' + UPFOR.map(function(v){ return '<label class="chip" style="display:inline-flex;gap:5px;align-items:center"><input type="checkbox" name="u_f" value="' + v + '" ' + ck(v) + '>' + v + '</label>'; }).join('') + '</div></div>' +
        '<div class="f w"><label>구성 · 설명 (계약서 · 파트너사에 보여요)</label><textarea class="inp" id="u_i">' + esc(p.incl || '') + '</textarea></div>' +
        '<p class="mut" style="font-size:12px;margin:0">추가상품 결제는 벨에포크가 신부님께 직접 받아요. 파트너사 발주로 들어올 때 기본 수수료율은 10%예요(파트너사 발송 · 단가에서 바꿀 수 있어요).</p></div>',
        (id ? '<button class="btn g" onclick="closeDw();editProduct(\'' + id + '\')">전체 항목 수정</button>' : '') + '<button class="btn g" onclick="closeDw()">취소</button><button class="btn" onclick="d7UpEditSave(\'' + (id || '') + '\')">' + (id ? '저장' : '등록') + '</button>');
    };
    window.d7UpEditSave = function(id){
      var v = function(k){ var e = document.getElementById(k); return e ? e.value.trim() : ''; }, name = v('u_n'), price = Math.max(0, +v('u_p') || 0);
      var fo = Array.prototype.slice.call(document.querySelectorAll('input[name=u_f]:checked')).map(function(x){ return x.value; });
      if(!name){ toast('상품명을 입력해 주세요', true); return; } if(!price){ toast('판매가를 입력해 주세요', true); return; } if(!fo.length){ toast('붙일 수 있는 기본 상품을 하나 이상 골라 주세요', true); return; }
      if((DB.products || []).some(function(x){ return x.id !== id && x.type === UPG && x.name === name; })){ toast('같은 이름의 추가상품이 이미 있어요', true); return; }
      var p = id ? productOf(id) : null, isNew = !p;
      if(isNew){ var n = DB.products.filter(function(x){ return x.type === UPG; }).length + 1, nid = 'P-O' + pad(n); while(productOf(nid)){ n++; nid = 'P-O' + pad(n); }
        p = {id:nid, type:UPG, pieces:0, lines:[], defMode:'commission', defSupply:0, defRate:10, cost:0, minPrice:0, hist:[], created:nowStr(), by:(me() || {}).id || ''}; DB.products.push(p); }
      var old = isNew ? null : p.price;
      p.name = name; p.upCat = v('u_c'); p.unit = v('u_u'); p.price = price; p.active = v('u_a') !== '0'; p.upFor = fo; p.incl = v('u_i'); p.desc = p.incl; p.ff = {mode:'none'};
      if(!isNew && old !== price){ p.hist = p.hist || []; p.hist.push({at:nowStr(), by:(me() || {}).id || '', t:'판매가 ' + won(old) + ' → ' + won(price)}); }
      dlog('추가상품 ' + (isNew ? '등록' : '수정') + ' · ' + p.name + ' · ' + won(price) + '원');
      closeDw(); save('upgrade-prod', isNew ? '추가상품을 등록했어요' : '저장했어요');
    };
    window.d7UpToggle = function(id){ var p = productOf(id); if(!p || !canWrite('est')) return; p.active = p.active === false; dlog('추가상품 ' + (p.active ? '판매' : '중지') + ' · ' + p.name); save('upgrade-prod', p.active ? '판매로 바꿨어요' : '판매를 멈췄어요'); };
    window.vUpProducts = function(){
      var w = canWrite('est'), L = (DB.products || []).filter(function(p){ return p.type === UPG; });
      if(L.map(upGuess).some(Boolean) && w){ try{ Store.save('upgrade-cat'); }catch(e){} }
      var on = L.filter(function(p){ return p.active !== false; }).length, S = L.reduce(function(s, p){ var x = upSales(p.id); s.n += x.n; s.a += x.a; return s; }, {n:0, a:0});
      var h = head('추가상품 등록', '리허설 · 본식 · 패키지에 더해 파는 업그레이드 상품이에요. 여기서 등록한 상품을 고객카드 › 계약 · 결제와 파트너사 발주에서 골라요.', w ? '<button class="btn" onclick="d7UpEdit()">+ 추가상품 등록</button>' : '');
      h += '<div class="kpis" style="grid-template-columns:repeat(3,1fr)">' + [['등록 상품', L.length + '개', '판매 ' + on + ' · 중지 ' + (L.length - on)], ['계약에 들어간 건수', S.n + '건', '전체 계약 기준'], ['추가상품 매출', won(S.a) + '원', '정산 › 추가상품 정산에서 입금 관리']].map(function(x){ return '<div class="kpi"><label>' + x[0] + '</label><b>' + x[1] + '</b><small>' + x[2] + '</small></div>'; }).join('') + '</div>';
      var byC = {}; L.forEach(function(p){ var c = p.upCat || '기타'; (byC[c] = byC[c] || []).push(p); });
      var cats = UPCAT.filter(function(c){ return byC[c]; }).concat(Object.keys(byC).filter(function(c){ return UPCAT.indexOf(c) < 0; }));
      h += cats.length ? cats.map(function(c){ return '<div class="box mb" style="margin-top:12px"><h3>' + esc(c) + ' <small>' + byC[c].length + '</small></h3><div class="bd0"><table class="t"><tr><th>코드</th><th>상품명</th><th>붙일 수 있는 상품</th><th class="num">판매가</th><th>단위</th><th class="num">계약</th><th>상태</th><th></th></tr>' +
        byC[c].map(function(p){ var x = upSales(p.id);
          return '<tr><td class="mono">' + p.id + '</td><td><b>' + esc(p.name) + '</b>' + (p.incl ? '<div style="font-size:11.5px;color:var(--g2)">' + esc(p.incl) + '</div>' : '') + '</td><td>' + esc((p.upFor || UPFOR).join(' · ')) + '</td><td class="num">' + won(p.price) + '</td><td>' + esc(p.unit || '1회') + '</td><td class="num">' + (x.n ? x.n + '건 · ' + won(x.a) : '-') + '</td><td>' + (p.active === false ? '<span class="b">중지</span>' : '<span class="b ok">판매</span>') + '</td><td style="white-space:nowrap">' +
            (w ? '<button class="btn g sm" onclick="d7UpEdit(\'' + p.id + '\')">수정</button> <button class="btn g sm" onclick="d7UpToggle(\'' + p.id + '\')">' + (p.active === false ? '판매' : '중지') + '</button>' : '') + '</td></tr>'; }).join('') + '</table></div></div>'; }).join('')
        : '<div class="box" style="margin-top:12px"><div class="empty">아직 추가상품이 없어요. + 추가상품 등록을 눌러 만들어 주세요.</div></div>';
      return h;
    };
    if(window.VIEWS) VIEWS['est/upgrade'] = window.vUpProducts;
    if(typeof MENU !== 'undefined') MENU.forEach(function(m){ if(m.k === 'est' && m.subs && !m.subs.some(function(s){ return s[0] === 'upgrade'; })){ var i = m.subs.findIndex(function(s){ return s[0] === 'product'; }); m.subs.splice(i >= 0 ? i + 1 : 0, 0, ['upgrade', '추가상품 등록']); } });

    /* 고객 검색: 신규 · 상담중 · 계약 고객으로 나눠 보기 */
    window.d7Grp = function(c){ if(contractOf(c.id)) return '계약';
      var B = (DB.bookings || []).filter(function(b){ return b.client === c.id && b.st !== '취소'; });
      return B.some(function(b){ return b.visited || b.st === '완료'; }) || (c.hist || []).some(function(x){ return x.kind === '상담'; }) || B.length ? '상담' : '신규'; };
    var GRP = [['', '전체'], ['신규', '신규'], ['상담', '상담중'], ['계약', '계약 고객']];
    var _cr = window.custRows;
    if(_cr) window.custRows = function(){ var L = _cr.apply(this, arguments); return CS.grp ? L.filter(function(c){ return d7Grp(c) === CS.grp; }) : L; };
    var _vcs = window.VIEWS && VIEWS['crm/search'];
    if(_vcs){ VIEWS['crm/search'] = function(){ var r = _vcs.apply(this, arguments); if(typeof r !== 'string' || CS.tab === 'res') return r;
      var cnt = {'':0, 신규:0, 상담:0, 계약:0}; (DB.clients || []).forEach(function(c){ if(c.deleted) return; cnt['']++; cnt[d7Grp(c)]++; });
      var bar = '<div class="d7grp" style="display:flex;gap:6px;align-items:center;margin:10px 0">' + GRP.map(function(g){ var on = (CS.grp || '') === g[0]; return '<button class="btn sm ' + (on ? '' : 'g') + '" onclick="CS.grp=\'' + g[0] + '\';CS.page=1;render()">' + g[1] + ' <b>' + cnt[g[0]] + '</b></button>'; }).join('') +
        '<small style="color:#8A857C;margin-left:8px">신규 = 예약 · 상담 전 · 상담중 = 예약 · 방문했지만 계약 전 · 계약 고객 = 계약 있음 · 고객을 누르면 고객카드가 열려요</small></div>';
      var i = r.indexOf('<div class="sf6'); return i >= 0 ? r.slice(0, i) + bar + r.slice(i) : r; }; }
  }

  /* ── 예약등록 창: 예약 경로 선택 + 날짜 · 시간에 맞춘 피팅룸 빈 칸 표시 ── */
  function installBookForm(){
    var ROUTES = [['워크인', '워크인'], ['거래처', '파트너사'], ['웹사이트', '홈페이지'], ['인스타그램', '인스타그램'], ['전화', '전화'], ['소개', '지인 소개']];
    var BS = {manual:false};
    function q(s, r){ return (r || document).querySelector(s); }
    function qa(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
    function setRoute(v, manual){ qa('#fsrc button').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-v') === v); }); if(manual) BS.manual = true; }
    window.d7SetRoute = function(v){ setRoute(v, true); try{ BF.dirty = true; }catch(e){} };
    function curRoute(){ var b = q('#fsrc button.on'); return b ? b.getAttribute('data-v') : ''; }
    function dur(){ var r = qa('input[name=bdur]').filter(function(x){ return x.checked; })[0]; if(!r) return 60; return r.value === 'x' ? (+(q('#bdurx') || {}).value || 60) : +r.value; }
    function slots(){
      var d = (q('#fdate') || {}).value, t = (q('#ftime') || {}).value, ex = BF.id || null, L = qa('input[name=froom]'); if(!L.length) return;
      var free = [];
      L.forEach(function(x){ var lab = x.closest('label') || x.parentNode, tag = lab.querySelector('.d7slot');
        if(!tag){ tag = document.createElement('small'); tag.className = 'd7slot'; tag.style.cssText = 'margin-left:4px;font-size:11px;padding:1px 6px;border-radius:9px'; lab.appendChild(tag); }
        var bk = d && t ? bookingAt(d, t, x.value, ex, dur()) : null, tk = !bk && d && t && typeof taskAt === 'function' ? taskAt(d, t, x.value, dur()) : null;
        if(!d || !t){ tag.textContent = ''; x.disabled = false; return; }
        if(bk || tk){ tag.textContent = bk ? '예약 있음 · ' + (bk.bride || '') + ' ' + (bk.time || '') : '업무 · ' + (tk.title || ''); tag.style.background = '#F6E3DE'; tag.style.color = '#A2412B'; x.disabled = true; lab.style.opacity = '.55'; }
        else { var po = typeof slotOpen === 'function' ? slotOpen('pl', d, t, x.value) : true; tag.textContent = '비어 있음' + (po ? '' : ' · 플래너 미오픈'); tag.style.background = '#E4F0E6'; tag.style.color = '#2F6B3D'; x.disabled = false; lab.style.opacity = ''; free.push(x); }
      });
      var cur = L.filter(function(x){ return x.checked; })[0];
      if((!cur || cur.disabled) && free.length) free[0].checked = true;
      var note = q('#d7slotnote'); if(!note){ note = document.createElement('div'); note.id = 'd7slotnote'; note.style.cssText = 'font-size:12px;margin:4px 0 0;color:#8A857C'; var last = L[L.length - 1], row = last.closest('.r'); if(row) row.appendChild(note); }
      note.textContent = !d || !t ? '' : free.length ? (isOpenDay(d) ? '' : '휴무일이에요 · ') + fmtD(d) + ' ' + t + ' 빈 피팅룸 ' + free.length + '곳' : fmtD(d) + ' ' + t + '에는 빈 피팅룸이 없어요 · 시간을 바꿔 주세요';
      note.style.color = free.length ? '#8A857C' : '#A2412B';
    }
    var _bf = window.bookingForm;
    if(_bf) window.bookingForm = function(id, pre){
      var r = _bf.apply(this, arguments), row = q('#fprow'); if(!row || q('#fsrc')) return r;
      BS.manual = false;
      var b = id ? (DB.bookings || []).filter(function(x){ return x.id === id; })[0] : null, c = b && b.client ? clientOf(b.client) : null;
      var ct = (q('#fctype button.on') || {}).textContent || '워크인';
      var v = (b && b.src) || (c && c.src) || (ct === '플래너' ? '거래처' : '워크인'); if(v === '플래너') v = '거래처';
      if(!ROUTES.some(function(x){ return x[0] === v; })) ROUTES.push([v, v]);
      var el = document.createElement('div'); el.className = 'r'; el.id = 'fsrcrow';
      el.innerHTML = '<label>예약 경로</label><div class="seg6" id="fsrc">' + ROUTES.map(function(x){ return '<button type="button" data-v="' + esc(x[0]) + '" onclick="d7SetRoute(this.getAttribute(\'data-v\'))">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
      row.parentNode.insertBefore(el, row); setRoute(v, !!b);
      var md = q('#modal .mdl'); if(md && !md.__d7slot){ md.__d7slot = true;
        var later = function(){ setTimeout(slots, 0); };
        md.addEventListener('change', later); md.addEventListener('input', function(e){ if(e.target && /^(fdate|ftime|bdurx)$/.test(e.target.id)) later(); });
        md.addEventListener('click', function(e){ if(e.target && e.target.closest && e.target.closest('#ftype, #fst, .bdur')) later(); }); }
      slots();
      return r;
    };
    var _sc = window.setCtype;
    if(_sc) window.setCtype = function(x){ var r = _sc.apply(this, arguments); if(!BS.manual) setRoute(x === '플래너' ? '거래처' : '워크인', false); return r; };
    var _save = window.saveBF;
    if(_save) window.saveBF = function(){
      var route = curRoute(), n0 = (DB.bookings || []).length, c0 = (DB.clients || []).length, bid = BF.id;
      var r = _save.apply(this, arguments);
      if(route){
        var b = bid ? (DB.bookings || []).filter(function(x){ return x.id === bid; })[0] : (DB.bookings.length > n0 ? DB.bookings[DB.bookings.length - 1] : null);
        if(b && b.src !== route){ b.src = route; var c = clientOf(b.client); if(c && (DB.clients.length > c0 || !c.src || c.src === '플래너')) c.src = route; Store.save('bf-src'); }
      }
      return r;
    };
  }

  /* ── 고객 등록 때 중복 검증 ──
     예약 등록 · 발주 등록 · 플래너 예약 · 고객카드 연락처 수정에서, 이미 등록된 고객이면 확인을 받고 진행 */
  function installRegGuard(live, nm){
    function info(c){ return c.bride + ' (' + c.id + (c.stage ? ' · ' + c.stage : '') + (c.wdate ? ' · 예식 ' + c.wdate : '') + ' · ' + (c.phone || '연락처 없음') + ')'; }
    /* true = 그대로 진행. pickedId = 화면에서 이미 고른 기존 카드 */
    function guard(bride, phone, pickedId, staff){
      if(pickedId) return true;
      var ex = clientByPhone(phone), b = nm(bride);
      if(ex){
        if(!staff) return confirm('이미 등록된 연락처예요. 기존 신부 카드에 이어서 등록할까요?');
        return confirm('이미 등록된 고객이에요 · ' + info(ex) + '.' + (b && nm(ex.bride) !== b ? ' 입력한 이름(' + bride + ')과 등록된 이름이 달라요.' : '') + ' 새 카드를 만들지 않고 이 카드에 이어서 등록할까요?');
      }
      if(!staff || !b) return true;
      var same = live().filter(function(c){ return nm(c.bride) === b; });
      if(!same.length) return true;
      return confirm('같은 이름의 고객이 이미 있어요 · ' + same.slice(0, 3).map(info).join(', ') + (same.length > 3 ? ' 외 ' + (same.length - 3) + '명' : '') + '. 연락처가 다른 분이면 확인을 눌러 새로 등록하세요. 같은 분이면 취소하고 기존 고객을 골라 주세요.');
    }
    /* 예약 등록(+ 새 고객카드) */
    var _saveBF = window.saveBF;
    if(_saveBF) window.saveBF = function(){
      var g = function(i){ var e = document.getElementById(i); return e ? e.value.trim() : ''; }, bride = g('fbride'), phone = g('fphone');
      var b = BF.id ? (DB.bookings || []).filter(function(x){ return x.id === BF.id; })[0] : null;
      var picked = BF.cid || (b && b.client);
      if(bride && digits(phone).length >= 10 && !picked){
        if(!guard(bride, phone, '', true)) return;
        /* 기존 카드에 이어서 등록: 등록된 이름 · 카드를 그대로 씀 */
        var ex = clientByPhone(phone); if(ex){ BF.cid = ex.id; var fb = document.getElementById('fbride'); if(fb) fb.value = ex.bride; var fp = document.getElementById('fphone'); if(fp && ex.phone) fp.value = ex.phone; }
      }
      return _saveBF.apply(this, arguments);
    };
    /* 예약 등록: 연락처를 치면 바로 기존 고객을 알려 줌 */
    document.addEventListener('input', function(e){
      var t = e.target; if(!t || t.id !== 'fphone' || (typeof BF !== 'undefined' && BF.cid)) return;
      var el = document.getElementById('custres'); if(!el) return;
      var ex = digits(t.value).length >= 10 ? clientByPhone(t.value) : null;
      if(!ex){ if(el.getAttribute('data-dup')){ el.removeAttribute('data-dup'); el.classList.remove('on'); } return; }
      el.setAttribute('data-dup', '1');
      el.innerHTML = '<p style="color:#B4533C">이미 등록된 연락처예요. 눌러서 기존 고객으로 선택하세요.</p><a onclick="pickCust(\'' + ex.id + '\')"><b>' + esc(ex.bride) + '</b> ' + esc(ex.phone) + '<small>' + esc(ex.stage || '') + ' · 본식 ' + esc(ex.wdate || '미정') + '</small></a>';
      el.classList.add('on');
    });
    /* 기존고객 찾기: 하이픈 없이 친 번호도 찾기 */
    var _cl = window.custLookup;
    if(_cl) window.custLookup = function(q, force){ var d = digits(q || '');
      if(d.length >= 4 && !/[^\d\s-]/.test(q || '')){ var el = document.getElementById('custres'); if(!el) return;
        var L = live().filter(function(c){ return digits(c.phone).indexOf(d) >= 0; }).slice(0, 8);
        el.innerHTML = L.length ? L.map(function(c){ return '<a onclick="pickCust(\'' + c.id + '\')"><b>' + esc(c.bride) + '</b> ' + esc(c.phone) + '<small>본식 ' + esc(c.wdate || '미정') + '</small></a>'; }).join('') : '<p>일치하는 고객이 없어요. 새 고객으로 등록됩니다.</p>';
        el.classList.add('on'); return; }
      return _cl.apply(this, arguments); };
    /* 발주 등록 */
    var AOPICK = '';
    var _aoFill = window.aoFill; if(_aoFill) window.aoFill = function(c){ AOPICK = c && c.id || ''; return _aoFill.apply(this, arguments); };
    var _aoSave = window.aoSave;
    if(_aoSave) window.aoSave = function(){
      var v = function(i){ var e = document.getElementById(i); return e ? e.value.trim() : ''; }, bride = v('ob'), phone = v('op');
      var picked = AOPICK && clientOf(AOPICK), keep = picked && digits(picked.phone) === digits(phone) ? AOPICK : '';
      if(bride && digits(phone).length >= 10 && !guard(bride, phone, keep, true)) return;
      return _aoSave.apply(this, arguments);
    };
    /* 플래너 · 파트너사 예약(새 신부) */
    var _pBook = window.pBook;
    if(_pBook) window.pBook = function(){
      var r = _pBook.apply(this, arguments), ok = document.getElementById('pok'); if(!ok || ok.__dupg) return r;
      var f = ok.onclick; ok.__dupg = true;
      ok.onclick = function(){ var pc = document.getElementById('pc'), nb = document.getElementById('pnb'), np = document.getElementById('pnp');
        if(!(pc && pc.value) && nb && np){ var ex = clientByPhone(np.value), u = me();
          if(ex && !(ex.agency && u && ex.agency !== u.agency) && !guard(nb.value, np.value, '', !!(ex.agency && u && ex.agency === u.agency))) return; }
        return f.apply(this, arguments); };
      return r;
    };
    /* 고객카드에서 연락처를 바꿀 때 */
    var _saveClient = window.saveClient;
    if(_saveClient) window.saveClient = function(id){
      var p = document.getElementById('cp'), c = clientOf(id);
      if(p && c && digits(p.value) !== digits(c.phone) && digits(p.value).length >= 9){
        var ex = clientByPhone(p.value);
        if(ex && ex.id !== id && !confirm('이 연락처는 다른 고객 카드에 이미 있어요 · ' + info(ex) + '. 그래도 저장할까요? 같은 분이면 고객관리 › DB 중복체크에서 합칠 수 있어요.')) return;
      }
      return _saveClient.apply(this, arguments);
    };
  }

  /* ── 위쪽 바로가기 바: 로그인한 직원에게만 ──
     예약 일간 · 대표 · 고객 · 자원 = ERP 화면 이동, 홈페이지 · 웹 예약 = 공개 홈페이지 새 창
     발주 접수 · 상품 발송 = ERP 화면 이동, 데모용 계정 전환(파트너사 · 신부님 · 플래너 · 로그인 · 분할)은 버튼을 뺌 */
  var BAR = {day:'#/room/day', owner:'#/home/dash', order:'#/crm/order', cust:'#/crm/search', offer:'#/est/offer', dress:'#/dress/costume'};
  function topbar(u){
    var bar = document.getElementById('adbar'); if(!bar) return;
    var who = document.getElementById('who'); if(who) who.textContent = (u.name || u.id) + ' 님';
    Array.prototype.slice.call(bar.querySelectorAll('.seg button')).forEach(function(b){
      var k = b.getAttribute('data-m'), to = BAR[k];
      if(to){ var m = /^#\/([^/]+)\/([^/?]+)/.exec(to); if(hidden(m[1], m[2])){ b.remove(); return; }
        b.removeAttribute('onclick'); b.onclick = function(){ try{ closeDw(); }catch(e){} ROUTE.h = to; seg(k); }; return; }
      if(k === 'site' || k === 'reserve'){ b.removeAttribute('onclick'); b.onclick = function(){ window.open(CFG.sitePath + (k === 'reserve' ? '#/reserve' : '#/'), '_blank', 'noopener'); }; return; }
      if(CFG.test && PV[k]){ b.removeAttribute('onclick'); b.onclick = function(){ preview(k); }; return; }
      b.remove();
    });
    /* 테스트 운영: 크리에이터 미리보기 · 대표로 돌아가기 */
    if(CFG.test){ var sg = bar.querySelector('.seg'); if(sg){
      [['cr', '크리에이터'], ['mk', '제조사'], ['me', '대표로 돌아가기']].forEach(function(x){ var b = document.createElement('button'); b.className = 'pl'; b.setAttribute('data-m', x[0]); b.textContent = x[1]; b.onclick = function(){ x[0] === 'me' ? backToMe() : preview('cr'); }; var ref = sg.querySelector('button.web'); sg.insertBefore(b, ref || null); });
    } }
    document.body.classList.add('d7in'); try{ adbarFit(); }catch(e){}
    window.addEventListener('resize', function(){ try{ adbarFit(); }catch(e){} });
  }

  /* ── 테스트 운영: 대표가 파트너사 · 플래너 · 신부님 · 크리에이터 화면을 미리 보기 ──
     실제 그 사람으로 로그인하는 게 아니라, 대표 권한 그대로 화면만 바꿔 보여 줌 */
  /* 포털 계정(파트너사 · 플래너 · 신부님 · 크리에이터): 위쪽 바 없이 자기 화면으로 바로 */
  var PORTAL = {agency:'#/ag/dash', planner:'#/po/list', cust:'#/cu/home', creator:'#/creator', maker:'#/mk/home'};
  var PV = {ag:'agency', p1:'planner', cu:'cust', cr:'creator', mk:'maker'};
  function siteOff(){ ST.cr = false; document.body.classList.remove('d7cr'); }
  function preview(k){
    try{ closeDw(); }catch(e){} siteOff();
    var kind = PV[k];
    if(kind === 'agency' || kind === 'planner'){
      var u = (DB.users || []).filter(function(x){ if(x.role !== kind || x.off) return false; var a = agencyOf(x.agency); return a && a.st === '활성'; })[0];
      if(!u){ toast(kind === 'agency' ? '미리 볼 파트너사 계정이 없어요.' : '미리 볼 플래너 계정이 없어요.', true); return; }
      S.user = {id:u.id}; mode('erp'); ROUTE.h = kind === 'agency' ? '#/ag/dash' : '#/po/list'; render();
    } else if(kind === 'cust'){
      var c = (DB.clients || []).filter(function(x){ return !x.deleted && contractOf(x.id) && x.wdate > TODAY; })[0];
      if(!c){ toast('미리 볼 계약 신부님이 없어요.', true); return; }
      S.user = {id:'CU-' + c.id}; mode('erp'); ROUTE.h = '#/cu/home'; render();
    } else if(kind === 'maker'){
      var ma = (mfDB().accts || []).filter(function(x){ var m = mfMaker(x.maker); return x.st === '활성' && m && m.st === '활성'; })[0];
      if(!ma){ toast('미리 볼 제조사 계정이 없어요.', true); return; }
      S.user = {id:'MK:' + ma.id}; mode('erp'); ROUTE.h = '#/mk/home'; render();
    } else if(kind === 'creator'){
      var c = (crDB().list || []).filter(function(x){ return x.st === '활동'; })[0];
      if(!c){ toast('미리 볼 크리에이터가 없어요.', true); return; }
      CRME = c.id; CRT = 'home'; ORIG.mode('site'); ST.cr = true; document.body.classList.add('d7in', 'd7cr');
      try{ document.body.classList.remove('m-erp'); document.body.classList.add('m-site'); }catch(e){}
      SITE.h = '#/creator'; sRender(false);
    }
    seg(k); toast('미리보기 중이에요 · 대표로 돌아가기를 누르면 원래대로 돌아와요');
  }
  function backToMe(){
    try{ closeDw(); }catch(e){} siteOff(); CRME = null;
    S.user = {id:ST.me.erp_user_id}; mode('erp'); ROUTE.h = '#/home/dash'; render(); seg('owner');
  }

  /* ── 1차 출시에서 쓰지 않는 메뉴: 메뉴에서 빼고, 주소로도 못 들어가게 ── */
  /* 테스트 운영(CFG.test)에서는 모든 메뉴를 켬. 실제 오픈 때 test:false 로 바꾸면 아래 목록이 다시 숨겨짐 */
  var HIDE = CFG.test ? {} : {
    ptn:'*', crt:'*',
    chat:['planner','partner','cust','shared','dev'],
    room:['board'],
    crm:['reward'],
    dress:['planner'],
    est:['sdm'],
    stl:['partner','items','out','reward'],
    sta:['agency'],
    cms:['partners'],
    ops:['reward','sms','mail']
  };
  function hidden(k, sub){ var h = HIDE[k]; return h === '*' || (h && sub && h.indexOf(sub) >= 0); }
  /* ── 고객 히스토리 자동 기록 ──
     직원이 고객카드(또는 다른 화면)에서 고객 · 예약 · 계약 · 대여 · 수선 · 주문 · 스타일링을 바꾸면
     저장할 때 바뀐 내용을 비교해 고객 히스토리에 '무엇이 어떻게 · 누가' 남김.
     · 그 동작이 이미 히스토리를 남겼으면(결제 확인 · 발주 승인 등) 겹치지 않게 건너뜀
     · 화면을 열 때 자동 정리(데이터 변환)처럼 사람이 누르지 않은 저장은 남기지 않음 */
  var AU_ACT = 0, AU_SNAP = null, AU_COLS = ['clients', 'bookings', 'contracts', 'rentals', 'alters', 'oo', 'styling'];
  function installAudit(){
    /* 사람이 누르는 순간의 상태를 기준으로 잡아, 그 뒤 저장까지 바뀐 것만 그 사람 기록으로 남김 */
    ['pointerdown', 'keydown', 'change'].forEach(function(t){ document.addEventListener(t, function(){ var n = Date.now(); AU_ACT = n;
      if(DB && ST.ready && (!AU_SNAP || (t === 'pointerdown' && n - AU_SNAP.t > 30000))){ try{ AU_SNAP = {t:n, d:AU_COLS.reduce(function(o, k){ o[k] = JSON.stringify(DB[k] || []); return o; }, {})}; }catch(e){ AU_SNAP = null; } } }, true); });
    /* 히스토리에서 '누가' 옆에 직책도 보이게 (예: 정다은 · 실장) */
    var RL = {owner:'대표', manager:'실장', stylist:'스타일리스트', office:'사무', helper:'헬퍼', planner:'플래너', agency:'파트너사'};
    if(typeof window.hxEvents === 'function'){ var hx0 = window.hxEvents; window.hxEvents = function(){ var sn = window.staffName;
      window.staffName = function(id){ var n = sn(id), u = n && userOf(id); return u && RL[u.role] ? n + ' · ' + RL[u.role] : n; };
      try{ return hx0.apply(this, arguments); } finally { window.staffName = sn; } }; }
    var orig = Store.save;
    Store.save = function(reason){
      try{ if(ST.ready && DB && AU_SNAP && Date.now() - AU_ACT < 8000 && me() && !/^(reset|upgrade-type|upgrade-cat)$/.test(String(reason || ''))){ var sn = AU_SNAP; AU_SNAP = null; auRun(sn); } }catch(e){ if(window.console) console.error(e); }
      return orig.apply(this, arguments);
    };
  }
  function auById(L, id){ L = L || []; var r = null; for(var i = 0; i < L.length; i++){ if(L[i] && L[i].id === id){ if(r) return AU_DUP; r = L[i]; } } return r; }
  var AU_DUP = {};   /* 같은 번호가 두 번 있는 항목은 비교하지 않음 */
  function auDay(d){ return d ? String(d).slice(2, 10).replace(/-/g, '.') : '없음'; }
  function auNm(fn, id){ try{ var x = fn(id); return x ? (x.name || x.bride || id) : (id || '없음'); }catch(e){ return id || '없음'; } }
  function auVs(v){ if(v === undefined || v === null || v === '') return '없음'; if(v === true) return '예'; if(v === false) return '아니오'; if(Array.isArray(v)) return v.length + '개'; if(typeof v === 'object') return '변경'; v = String(v).replace(/\s+/g, ' '); return v.length > 40 ? v.slice(0, 40) + '…' : v; }
  var AU_C = {bride:['신부'], groom:['신랑'], phone:['연락처'], wdate:['본식일', auDay], wtime:['본식 시간'], venue:['예식장'], src:['유입 경로'], ctype:['고객 유형'],
    agency:['파트너사', function(v){ return auNm(agencyOf, v); }], planner:['플래너', function(v){ return v ? (staffName(v) || v) : '없음'; }], stage:['진행 단계'],
    shootDate:['촬영일', auDay], note:['메모'], email:['이메일'], mkt:['문자 수신', function(v){ return v ? '동의' : '거부'; }], lock:['계정 잠금'], order:['발주 번호'],
    size:['사이즈', function(v){ v = v || {}; var K = {h:'키', bust:'가슴', waist:'허리', hip:'엉덩이'}; return Object.keys(K).filter(function(k){ return v[k]; }).map(function(k){ return K[k] + ' ' + v[k]; }).join(' · ') || '없음'; }],
    pref:['스타일 프로필', function(v){ v = v || {}; var L = [].concat(v.sil || [], v.fab || [], v.fit ? [v.fit] : [], v.body ? [v.body] : [], v.avoid ? ['피할 것: ' + v.avoid] : []); return L.join(', ') || '없음'; }],
    styPref:['스타일 선호', function(v){ return auVs(v); }], ref:['추천인'], refHow:['추천 경로'], refBy:['추천 직원', function(v){ return staffName(v) || auVs(v); }], refAt:['추천일', auDay], pdir:['플래너 방향'],
    crPaid:['크리에이터 지급', function(v){ return v ? '지급' : '미지급'; }], crPaidAmt:['크리에이터 지급액', function(v){ return won(v) + '원'; }],
    picks:['드레스 선택', function(v){ v = v || {}; var n = (v.shoot || []).length + (v.main ? 1 : 0) + (v.second ? 1 : 0); return '드레스 ' + n + '벌 · 소품 ' + (v.acc || []).length + '개'; }]};
  var AU_B = {date:['날짜', auDay], time:['시간'], room:['피팅룸', function(v){ try{ return roomName(v); }catch(e){ return v; } }], type:['종류'], st:['상태'], stylist:['담당', function(v){ return staffName(v) || auVs(v); }],
    staff:['담당', function(v){ return staffName(v) || auVs(v); }], staff2:['보조', function(v){ return staffName(v) || auVs(v); }], memo:['메모'], dur:['시간(분)'], visited:['방문 확인'],
    wish:['희망 드레스', auVs], tried:['입어 본 드레스', auVs], hold:['홀드'], prep:['준비'], src:['예약 경로'], ctype:['고객 유형'], via:['접수'], sty:['스타일 요청'], styling:['스타일링 연결']};
  var AU_K = {pkg:['패키지'], base:['기본 금액', function(v){ return won(v) + '원'; }], total:['총액', function(v){ return won(v) + '원'; }], st:['상태'], helper:['담당', function(v){ return staffName(v) || auVs(v); }], date:['계약일', auDay], memo:['메모']};
  var AU_G = {st:['상태'], date:['날짜', auDay], due:['기한', auDay], use:['용도'], items:['내용', function(v){ return typeof v === 'string' ? v : auVs(v); }], memo:['메모'], dress:['드레스', function(v){ return auNm(dressOf, v); }]};
  function auEmpty(v){ if(v === undefined || v === null || v === '' || v === false || v === 0) return true; if(Array.isArray(v)) return v.every(auEmpty); if(typeof v === 'object') return Object.keys(v).every(function(k){ return auEmpty(v[k]); }); return false; }
  function auFields(a, b, F, skip){
    var out = [], keys = {}; Object.keys(a || {}).concat(Object.keys(b || {})).forEach(function(k){ keys[k] = 1; });
    var etc = 0;
    Object.keys(keys).forEach(function(k){
      if(skip && skip.test(k)) return;
      var x = (a || {})[k], y = (b || {})[k]; if(JSON.stringify(x) === JSON.stringify(y)) return;
      if(x === undefined && auEmpty(y)) return;   /* 화면이 빈 값으로 처음 만든 칸 */
      var f = F[k]; if(!f){ etc++; return; }
      var fm = f[1] || auVs, fx = fm(x), fy = fm(y); if(fx === fy) return; out.push(f[0] + ' ' + fx + ' → ' + fy);
    });
    if(etc) out.push(out.length ? '기타 ' + etc + '개 항목' : '기타 정보 ' + etc + '개 항목 수정');
    return out;
  }
  function auPays(a, b){
    var out = [], A = a || [], B = b || [];
    B.forEach(function(p, i){ var q = A[i];
      if(!q){ out.push('결제 항목 추가 · ' + (p.k || '') + ' ' + won(p.amt) + '원'); return; }
      if(!q.done && p.done) out.push('입금 확인 · ' + (p.k || '') + ' ' + won(p.amt) + '원' + (p.method ? ' · ' + p.method : ''));
      else if(q.done && !p.done) out.push('입금 확인 취소 · ' + (p.k || '') + ' ' + won(p.amt) + '원');
      else if(q.amt !== p.amt) out.push((p.k || '결제') + ' 금액 ' + won(q.amt) + '원 → ' + won(p.amt) + '원');
      else if(q.due !== p.due) out.push((p.k || '결제') + ' 기한 ' + auDay(q.due) + ' → ' + auDay(p.due));
    });
    if(A.length > B.length) out.push('결제 항목 ' + (A.length - B.length) + '개 삭제');
    return out;
  }
  function auItems(a, b){
    var out = [], ta = (a || []).map(function(i){ return i.t + '|' + i.amt; }), tb = (b || []).map(function(i){ return i.t + '|' + i.amt; });
    (b || []).forEach(function(i, n){ if(ta.indexOf(tb[n]) < 0) out.push('항목 추가 · ' + i.t + ' ' + won(i.amt) + '원'); });
    (a || []).forEach(function(i, n){ if(tb.indexOf(ta[n]) < 0) out.push('항목 삭제 · ' + i.t); });
    return out;
  }
  function auRun(sn){
    var base = {}, logs = {}, hist0 = {};
    AU_COLS.forEach(function(k){ var j = sn.d[k]; if(j === JSON.stringify(DB[k] || [])) base[k] = DB[k] || []; else base[k] = JSON.parse(j); });
    function add(cid, kind, txt, ref){ if(!cid || !txt) return; (logs[cid] = logs[cid] || []).push({kind:kind, txt:txt, ref:ref || null}); }
    (base.clients || []).forEach(function(c){ hist0[c.id] = (c.hist || []).length; });
    /* 고객 */
    (DB.clients || []).forEach(function(c){
      var o = auById(base.clients, c.id); if(o === AU_DUP || auById(DB.clients, c.id) === AU_DUP) return;
      if(!o){ add(c.id, '등록', '고객 등록' + (c.src ? ' · 경로 ' + c.src : '') + (c.phone ? ' · ' + c.phone : '')); return; }
      if(JSON.stringify(o) === JSON.stringify(c)) return;
      var L = auFields(o, c, AU_C, /^(hist|notes|created|savedAt|seen|at|upd|merged|deleted|deletedAt|deletedBy)$/);
      if(!o.deleted !== !c.deleted) L.unshift(c.deleted ? '고객 카드 삭제' : '고객 카드 복구');
      if(L.length) add(c.id, '수정', L.join(' · '));
    });
    /* 예약 */
    (DB.bookings || []).forEach(function(b){
      var o = auById(base.bookings, b.id); if(o === AU_DUP || auById(DB.bookings, b.id) === AU_DUP) return; if(!o || !b.client || JSON.stringify(o) === JSON.stringify(b)) return;
      var L = auFields(o, b, AU_B, /^(at|by|ref|code|bride|phone|client|agency|planner|decidedAt|decidedBy|rejectWhy|pConfirm|ff|upd)$/);
      if(o.ff && b.ff && JSON.stringify(o.ff) !== JSON.stringify(b.ff) && !(b.ff.paid > (o.ff.paid || 0))) L.push('피팅비 정보 수정');
      if(L.length) add(b.client, '예약', '예약 ' + auDay(b.date) + ' ' + (b.time || '') + ' · ' + L.join(' · '), {type:'booking', id:b.id});
    });
    (base.bookings || []).forEach(function(o){ if(o.client && !auById(DB.bookings, o.id)) add(o.client, '예약', '예약 삭제 · ' + auDay(o.date) + ' ' + (o.time || '')); });
    /* 계약 */
    (DB.contracts || []).forEach(function(k){
      var o = auById(base.contracts, k.id); if(o === AU_DUP || auById(DB.contracts, k.id) === AU_DUP) return;
      if(!o){ add(k.client, '계약', '계약 등록 · ' + (k.pkg || '') + ' · 총액 ' + won(k.total) + '원'); return; }
      if(JSON.stringify(o) === JSON.stringify(k)) return;
      var L = auFields(o, k, AU_K, /^(items|pays|client|order|id)$/).concat(auItems(o.items, k.items), auPays(o.pays, k.pays));
      if(L.length) add(k.client, '계약', L.join(' · '));
    });
    (base.contracts || []).forEach(function(o){ if(!auById(DB.contracts, o.id)) add(o.client, '계약', '계약 삭제 · ' + (o.pkg || '') + ' · ' + won(o.total) + '원'); });
    /* 대여 · 수선 · 주문(제휴 상품) · 스타일링 */
    [['rentals', '대여', function(x){ return auNm(dressOf, x.dress) + (x.use ? ' · ' + x.use : '') + (x.date ? ' · ' + auDay(x.date) : ''); }],
     ['alters', '수선', function(x){ return auNm(dressOf, x.dress) + (x.items ? ' · ' + x.items : ''); }],
     ['oo', '주문', function(x){ return (x.items || []).map(function(i){ return i.name; }).join(', '); }],
     ['styling', '스타일링', function(x){ return x.title || ''; }]].forEach(function(Q){
      var A = base[Q[0]] || [], B = DB[Q[0]] || [];
      B.forEach(function(x){ if(!x.client) return; var o = auById(A, x.id); if(o === AU_DUP || auById(B, x.id) === AU_DUP) return;
        if(!o){ add(x.client, Q[1], Q[1] + ' 등록 · ' + Q[2](x)); return; }
        if(JSON.stringify(o) === JSON.stringify(x)) return;
        var L = auFields(o, x, AU_G, /^(at|by|upd|client|bride|phone|id|okAt|doneAt|doneYm|sentAt|slots|partner|contract|wdate|venue)$/);
        if(Q[0] === 'styling' && JSON.stringify(o.slots) !== JSON.stringify(x.slots)) L.push('스타일 구성 수정');
        if(L.length) add(x.client, Q[1], Q[1] + ' · ' + Q[2](x) + ' · ' + L.join(' · '));
      });
      A.forEach(function(o){ if(o.client && !auById(B, o.id)) add(o.client, Q[1], Q[1] + ' 삭제 · ' + Q[2](o)); });
    });
    Object.keys(logs).forEach(function(cid){
      var c = clientOf(cid); if(!c) return;
      if(hist0[cid] != null && (c.hist || []).length > hist0[cid]) return;   /* 이 동작이 이미 기록을 남김 */
      logs[cid].forEach(function(l){ cHist(cid, l.kind, l.txt, l.ref, {auto:true}); });
    });
  }

  /* ── 고객카드: 작업 후 같은 탭 · 같은 위치로 돌아오기 ──
     고객카드에서 예약 · 결제 · 계약 · 수선 · 발주 보기 같은 창을 열고 저장하거나 닫으면
     카드가 닫혀 다른 화면으로 가던 것을 → 원래 고객카드의 그 탭, 그 스크롤 위치로 다시 엶.
     카드 자체를 닫으면(× · 바깥 클릭 · 채팅 열기) 돌아오지 않음 */
  function installCardStay(){
    var m = document.getElementById('modal'); if(!m || !window.MutationObserver) return;
    var RET = null, st = '';   /* st: card(카드 열림) · sub(카드에서 연 창) · '' */
    function body(){ return m.querySelector('.cc6 .ccb'); }
    document.addEventListener('scroll', function(e){ var b = body(); if(RET && st === 'card' && b && e.target === b) RET.sc = b.scrollTop; }, true);
    var cd = window.closeDw; window.closeDw = function(){ if(m.querySelector('.cc6')){ RET = null; st = ''; } return cd.apply(this, arguments); };
    function back(r){
      if(!clientOf(r.id)) return;
      CARD.id = r.id; CARD.tab = r.tab; openClient(r.id);
      var b = body(); if(b) b.scrollTop = r.sc || 0;
    }
    new MutationObserver(function(){
      var cc = m.querySelector('.cc6');
      if(cc){
        if(st === 'sub' && RET && RET.id === CARD.id && CARD.tab !== RET.tab){ try{ cardTab(RET.tab); var b = body(); if(b) b.scrollTop = RET.sc || 0; }catch(e){} }
        st = 'card'; if(CARD.id) RET = {id:CARD.id, tab:CARD.tab, sc:(RET && RET.id === CARD.id ? RET.sc : 0)};
        return;
      }
      if(m.innerHTML.trim()){ if(RET && st) st = 'sub'; return; }
      if(st === 'sub' && RET){ var r = RET; st = '';
        setTimeout(function(){ if(m.innerHTML.trim()){ if(!m.querySelector('.cc6')){ RET = r; st = 'sub'; } return; } back(r); }, 0);
      } else { RET = null; st = ''; }
    }).observe(m, {childList:true});
    if(m.querySelector('.cc6') && CARD.id){ st = 'card'; RET = {id:CARD.id, tab:CARD.tab, sc:0}; }
    /* 탭을 바꾸면 돌아올 탭도 바꿈 */
    var ct = window.cardTab; window.cardTab = function(t){ var r = ct.apply(this, arguments); if(RET && st === 'card'){ RET.tab = t; var b = body(); RET.sc = b ? b.scrollTop : 0; } return r; };
  }

  function hideMenus(){
    if(typeof MENU === 'undefined') return;
    for(var i = MENU.length - 1; i >= 0; i--){
      var m = MENU[i]; if(HIDE[m.k] === '*'){ MENU.splice(i, 1); continue; }
      if(!m.subs) continue;
      m.subs = m.subs.filter(function(s){ return !hidden(m.k, s[0]); });
      /* 구분선 정리: 앞뒤 · 연속 구분선 제거 */
      m.subs = m.subs.filter(function(s, j, a){ if(s[0] !== '-') return true; var nx = a[j + 1]; return j > 0 && nx && nx[0] !== '-'; });
      while(m.subs.length && m.subs[m.subs.length - 1][0] === '-') m.subs.pop();
      if(!m.subs.length) MENU.splice(i, 1);
    }
    var _r = window.render;
    window.render = function(){
      try{ if(S && S.user){ parse(); if(hidden(S.route, S.sub)){ ROUTE.h = '#/home/dash'; S.route = 'home'; S.sub = 'dash'; } } }catch(e){}
      return _r.apply(this, arguments);
    };
  }
  window.D7HIDDEN = hidden;

  /* ── 시작 ── */
  Store.init = function(cb){ if(ST.ready){ cb && cb(); } else if(cb) ST.cbs.push(cb); };
  window.D7ADMIN = {ST:ST, flush:flush, poll:pollOnce, topbar:topbar, enter:enter};

  var recovering = false;
  sb.auth.onAuthStateChange(function(ev){ if(ev === 'PASSWORD_RECOVERY'){ recovering = true; showNewPassword(); } });
  function boot(){
    var wasIdle = /[?&]idle=1/.test(location.search);
    if(wasIdle){ try{ history.replaceState(null, '', location.pathname); }catch(e){} }
    var fromLink = /type=(invite|recovery)/.test(LINK);
    if(fromLink){ try{ history.replaceState(null, '', location.pathname); }catch(e){} }
    sb.auth.getSession().then(function(r){ if(recovering) return; if(r.data && r.data.session && fromLink){ recovering = true; return showNewPassword(); } if(r.data && r.data.session) afterPassword().catch(function(e){ showLogin(); err(msgOf(e)); }); else { showLogin(); if(wasIdle) err('30분 동안 사용하지 않아 로그아웃했어요.'); } });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
})();
