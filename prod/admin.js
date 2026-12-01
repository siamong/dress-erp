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
  var WANT = (/[?&]as=(ag|p1|cu|cr)\b/.exec(location.search) || [])[1] || '';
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
  function screen(inner){ if(!box){ box = el('<div id="d7a"></div>'); document.body.appendChild(box); } box.style.display = 'flex'; box.innerHTML = '<div class="bx"><h1>BELLE EPOQUE</h1><p class="sub">'+(CFG.test ? ({ag:'파트너사 화면 로그인', p1:'플래너 화면 로그인', cu:'신부님 화면 로그인', cr:'크리에이터 화면 로그인'}[WANT] || '직원 · 파트너사 · 플래너 · 신부님 · 크리에이터 로그인') : '직원 전용 ERP')+'</p>'+inner+'<div class="er" id="d7er"></div></div>'; var f = box.querySelector('input'); if(f) f.focus(); }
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
    hideMenus();
  };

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
      [['cr', '크리에이터'], ['me', '대표로 돌아가기']].forEach(function(x){ var b = document.createElement('button'); b.className = 'pl'; b.setAttribute('data-m', x[0]); b.textContent = x[1]; b.onclick = function(){ x[0] === 'me' ? backToMe() : preview('cr'); }; var ref = sg.querySelector('button.web'); sg.insertBefore(b, ref || null); });
    } }
    document.body.classList.add('d7in'); try{ adbarFit(); }catch(e){}
    window.addEventListener('resize', function(){ try{ adbarFit(); }catch(e){} });
  }

  /* ── 테스트 운영: 대표가 파트너사 · 플래너 · 신부님 · 크리에이터 화면을 미리 보기 ──
     실제 그 사람으로 로그인하는 게 아니라, 대표 권한 그대로 화면만 바꿔 보여 줌 */
  /* 포털 계정(파트너사 · 플래너 · 신부님 · 크리에이터): 위쪽 바 없이 자기 화면으로 바로 */
  var PORTAL = {agency:'#/ag/dash', planner:'#/po/list', cust:'#/cu/home', creator:'#/creator'};
  var PV = {ag:'agency', p1:'planner', cu:'cust', cr:'creator'};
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
