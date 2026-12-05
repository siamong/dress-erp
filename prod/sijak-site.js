/* 시작바이이명순 홈페이지 데모의 피팅 예약 (dress-dev.greenroot.im/sijak/reserve/ · 홈페이지 #/reserve 안에 들어감)
   * 벨에포크 피팅 예약과 똑같은 화면 · 규칙(예약 종류 · 피팅룸 빈 시간 · 확정 코드 · 내 예약 조회 · 취소)
   * 저장은 이 브라우저의 SJ.KEY 한 곳 → ERP 데모(/sijak/admin/) 피팅룸 · 고객관리에 바로 보임
   * 서버 · 외부 전송 없음 */
(function(){
  'use strict';
  window.__SINGLE = true;
  var OK = /^#\/(reserve|done|my|visit)(\/|$)/;
  /* Store.init 바로 앞에서 부름(빌드가 넣음): 처음 데이터 = ERP 데모와 같은 가상 데이터 */
  window.SJWRAP = function(){
    var cur = SJ.get(); if(cur && SJ.looks(cur)) SJ.put(cur);   /* 예전에 만든 데모 데이터에도 룩 추가 */
    var sd = window.seedDB; window.seedDB = function(){ return SJ.demo(sd.apply(this, arguments)); };
    if(typeof window.beSeed === 'function'){ var bs = window.beSeed; window.beSeed = function(){ return SJ.clean(bs.apply(this, arguments)); }; }
  };
  var css = '#adbar,#s-nav,#site-root footer,.be-ft,#erp-root,#d7test,#aiw{display:none!important}'+
    'html,body{height:auto!important;overflow:visible!important;background:#fbf9f6!important}#site-root{position:static!important;display:block!important;transform:none!important;left:0!important}#site-scroll{position:static!important;overflow:visible!important}';
  function up(){ try{ parent.postMessage({sj:'h', h:document.documentElement.scrollHeight}, location.origin); }catch(e){} }
  function hash(){ return (window.SITE && SITE.h) || location.hash || '#/reserve'; }
  function guard(){ var h = hash(); if(!OK.test(h)){ try{ parent.postMessage({sj:'go', h:h}, location.origin); }catch(e){} if(window.SITE){ SITE.h = '#/reserve'; try{ sRender(false); }catch(e){} } } }
  document.addEventListener('DOMContentLoaded', function(){ var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  window.addEventListener('load', function(){
    try{ mode('site'); }catch(e){}
    if(window.SITE && !OK.test(SITE.h || '')){ SITE.h = OK.test(location.hash) ? location.hash : '#/reserve'; try{ sRender(false); }catch(e){} }
    SJ.watch('#d7bar, #ippofab'); document.title = '[제안용 데모] 시작바이이명순 피팅 예약';
    try{ new MutationObserver(function(){ up(); guard(); }).observe(document.body, {childList:true, subtree:true}); }catch(e){}
    window.addEventListener('resize', up); setInterval(up, 800); up();
  });
})();
