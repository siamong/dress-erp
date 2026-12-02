/* 개발 주소(dress-dev) 전용: 벨에포크 데모 ↔ 시작바이이명순 제안용 데모 오가기 — 빌드에서 dev 홈페이지에만 넣음 */
window.D7DEMO = function(){
    /* 데모 모음(개발 주소에서만): 벨에포크 데모 ↔ 시작바이이명순 제안용 데모(/sijak/) 오가기 — 공개 홈페이지에는 안 나옴 */
(function(){
      var css = document.createElement('style'); css.textContent =
        '#d7demo{position:fixed;left:14px;bottom:14px;z-index:90;display:flex;align-items:center;gap:2px;background:rgba(255,255,255,.95);border:1px solid #DDD5CB;border-radius:30px;padding:3px 3px 3px 12px;box-shadow:0 8px 24px rgba(0,0,0,.14);font-family:"Noto Sans KR",system-ui,sans-serif}'+
        '#d7demo span{font-size:9.5px;letter-spacing:.2em;color:#9A9188;margin-right:6px}#d7demo a,#d7demo b{font-size:10.5px;letter-spacing:.14em;padding:8px 13px;border-radius:30px;line-height:1;font-weight:500;color:#4B4743;text-decoration:none}#d7demo b{background:#161412;color:#fff}'+
        '@media(max-width:900px){#d7demo{left:8px;bottom:120px;padding-left:4px}#d7demo span{display:none}#d7demo a,#d7demo b{padding:7px 10px;font-size:9.5px}}';
      document.head.appendChild(css);
      function paint(){ if(document.getElementById('d7demo')) return; var d = document.createElement('div'); d.id = 'd7demo';
        d.innerHTML = '<span>DEMO</span><b>BELLE EPOQUE</b><a href="sijak/">C:ZACC 시작바이이명순</a>'; document.body.appendChild(d); }
      var _sr = window.sRender; window.sRender = function(){ var r = _sr.apply(this, arguments); try{ paint(); var d = document.getElementById('d7demo'); if(d) d.style.display = window.MODE === 'erp' ? 'none' : ''; }catch(e){} return r; };
      try{ paint(); }catch(e){}
})();

};
