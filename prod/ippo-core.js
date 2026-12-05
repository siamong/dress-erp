/* IPPO(이뽀) 공통: 글로벌 사이트 · 이뽀 관리자가 함께 씀 (빌드가 두 페이지에 넣음)
   * 저장 칸(같은 주소 dress-dev 의 이 브라우저)
       IPPO_FEED_V1   ERP → 이뽀   : 하우스별 프로필 · 올린 상품(반영 신청)
       IPPO_ADMIN_V1  이뽀 관리자  : {rate:{be:12,…} 디자이너 수수료율 %(10~15, 이뽀가 판매가의 이만큼을 디자이너에게 지급), house:{be:'active'|'hidden'}, ok:{상품ID:{v, at, snap}} 반영된 상품, rej:{상품ID:{v, why, at}} 반려}
       IPPO_INBOX_V1  글로벌 → ERP : 하우스별 주문 · 문의(판매가 · 디자이너 수수료 fee · 이뽀 몫 pay)
   * 제작과 판매는 이뽀가 하고, 디자이너는 판매가의 10~15%를 수수료로 받음
   * 글로벌 사이트에는 이뽀 관리자가 '반영'한 상품(그때 모습 그대로)만 보임. ERP에서 바꾸면 다시 '변경 검토'로 */
window.IPPOC = (function(){
  'use strict';
  var FEED = 'IPPO_FEED_V1', ADMIN = 'IPPO_ADMIN_V1', INBOX = 'IPPO_INBOX_V1', BR = ['be', 'sj', 'rr'], RATE = 12, MIN = 10, MAX = 15;
  var NAME = {be:'벨에포크', sj:'시작바이이명순', rr:'로즈로사'};
  function readJ(k){ try{ return JSON.parse(localStorage.getItem(k) || '{}') || {}; }catch(e){ return {}; } }
  function writeJ(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
  /* 상품 지문: 손님에게 보이는 내용이 바뀌었는지 (ERP 모듈에도 같은 계산이 있음) */
  function ver(p){ var im = ((p.images || [])[0] || {}).src || '', s = JSON.stringify([p.name, p.cat, p.sil, p.badge, p.krw, p.t1, p.detail, p.fabric, p.colorways, im.length, im.slice(0, 80), im.slice(-80), (p.videos || []).map(function(v){ return v.url || ''; })]);
    var h = 5381; for(var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function admin(){ var a = readJ(ADMIN), fb = window.IPPO_FALLBACK || {};
    if(!a.rate){ /* 처음: 기본 상품(제안용 데모)은 반영된 상태로 시작 */
      a = {rate:{}, house:{}, ok:{}, rej:{}, log:[]}; BR.forEach(function(b){ a.rate[b] = RATE; a.house[b] = 'active';
        ((fb[b] || {}).products || []).forEach(function(p){ a.ok[p.id] = {v:ver(p), at:'기본', snap:p}; }); });
      a.fb = fbVer(fb); writeJ(ADMIN, a); }
    a.rate = a.rate || {}; a.house = a.house || {}; a.ok = a.ok || {}; a.rej = a.rej || {}; a.log = a.log || [];
    /* 기본 상품이 바뀌면(새 컬렉션 등) 이 브라우저에도 다시 맞춤: 관리자가 직접 처리한 상품 · 반려한 상품은 그대로 */
    var fv = fbVer(fb); if(a.fb !== fv){ var keep = {};
      BR.forEach(function(b){ ((fb[b] || {}).products || []).forEach(function(p){ keep[p.id] = 1; var o = a.ok[p.id];
        if(!a.rej[p.id] && (!o || o.at === '기본')) a.ok[p.id] = {v:ver(p), at:'기본', snap:p}; }); });
      Object.keys(a.ok).forEach(function(id){ if(a.ok[id].at === '기본' && !keep[id]) delete a.ok[id]; });
      a.fb = fv; writeJ(ADMIN, a); }
    BR.forEach(function(b){ if(a.rate[b] == null || a.rate[b] < MIN || a.rate[b] > MAX) a.rate[b] = RATE; if(!a.house[b]) a.house[b] = 'active'; }); return a; }
  function fbVer(fb){ var h = 5381, x = JSON.stringify(fb || {}); for(var i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function feed(){ var f = readJ(FEED), fb = window.IPPO_FALLBACK || {}; BR.forEach(function(b){ if(!f[b] && fb[b]) f[b] = fb[b]; }); return f; }
  /* 상품 하나의 상태: ok(반영됨) · new(신규 검토) · chg(변경 검토) · rej(반려) · off(ERP에서 내림) */
  function state(a, p){ var v = ver(p), o = a.ok[p.id], r = a.rej[p.id];
    if(r && r.v === v) return 'rej'; if(o && o.v === v) return 'ok'; return o ? 'chg' : 'new'; }
  function pending(a, f){ var L = []; BR.forEach(function(b){ ((f[b] || {}).products || []).forEach(function(p){ var s = state(a, p); if(s === 'new' || s === 'chg') L.push({b:b, p:p, s:s}); }); }); return L; }
  function now(){ var d = new Date(), z = function(n){ return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  return {fbVer:fbVer, MIN:MIN, MAX:MAX, RATE:RATE, FEED:FEED, ADMIN:ADMIN, INBOX:INBOX, BR:BR, NAME:NAME, readJ:readJ, writeJ:writeJ, ver:ver, admin:admin, feed:feed, state:state, pending:pending, now:now};
})();
