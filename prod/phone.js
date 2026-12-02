/* 전화번호 자동 하이픈: 연락처 · 전화 · 휴대폰 · 팩스 칸에 숫자를 치면 010-2222-2222 형식으로 바로 바뀜
   * 직원 ERP · 홈페이지 공통(빌드에서 두 곳 모두에 넣음)
   * 칸 찾기: type="tel" 이거나, 라벨 · placeholder 에 연락처/전화/휴대폰/핸드폰/팩스가 있는 글자 칸
   * 검색칸(이름 · 연락처처럼 '·' 가 들어간 칸)과 글자가 섞인 값(예: "카톡 문의")은 건드리지 않음 */
(function(){
  'use strict';
  var KEY = /(연락처|전화|휴대폰|핸드폰|팩스|phone|tel\b|fax)/i, SKIP = /(·|검색|찾기|비밀번호|이메일|메일|주소|방법|시간)/;
  function fmt(d){ var n = d.length;
    if(n > 11) return d;
    if(/^02/.test(d)){ if(n <= 2) return d; if(n <= 5) return '02-' + d.slice(2); if(n <= 9) return '02-' + d.slice(2, 5) + '-' + d.slice(5); return '02-' + d.slice(2, 6) + '-' + d.slice(6); }
    if(/^1[5-9]/.test(d) && n <= 8){ return n <= 4 ? d : d.slice(0, 4) + '-' + d.slice(4); }
    if(/^0[1-9]0/.test(d)){ if(n <= 3) return d; if(n <= 7) return d.slice(0, 3) + '-' + d.slice(3); return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7); }
    if(/^0/.test(d)){ if(n <= 3) return d; if(n <= 6) return d.slice(0, 3) + '-' + d.slice(3); if(n <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6); return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7); }
    if(n <= 3) return d; if(n <= 7) return d.slice(0, 3) + '-' + d.slice(3); return d.slice(0, 4) + '-' + d.slice(4); }
  function own(el, l){ var t = ''; Array.prototype.forEach.call(l.childNodes, function(c){ if(c.nodeType === 3 || (c.nodeType === 1 && !c.contains(el) && c.tagName !== 'INPUT' && c.tagName !== 'SMALL')) t += c.textContent; }); return t; }
  function labelOf(el){
    var pl = el.closest('label'); if(pl) return own(el, pl);
    var f = el.closest('.f'), l = f && f.querySelector('label'); if(l && !l.contains(el)) return l.textContent;
    var p = el.previousElementSibling; if(p && p.tagName === 'LABEL') return p.textContent;
    return ''; }
  function isPhone(el){
    if(el.__d7ph != null) return el.__d7ph;
    var r = false, ty = (el.getAttribute('type') || 'text').toLowerCase();
    if(el.getAttribute('data-phone') === '1') r = true;
    else if(el.getAttribute('data-phone') === '0' || el.classList.contains('srch') || (ty !== 'text' && ty !== 'tel')) r = false;
    else if(ty === 'tel') r = true;
    else { var t = labelOf(el) + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '');
      r = KEY.test(t) && !SKIP.test(t) || /^0\d{1,2}-0{3,4}-0{4}$/.test(el.getAttribute('placeholder') || ''); }
    el.__d7ph = r; return r; }
  document.addEventListener('input', function(e){ var el = e.target;
    if(!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly || !isPhone(el)) return;
    var s = el.value; if(!/^[\d\s\-().+]*$/.test(s)) return;
    var d = s.replace(/\D/g, ''), out = fmt(d); if(out === s) return;
    var pos = el.selectionStart == null ? s.length : el.selectionStart, k = s.slice(0, pos).replace(/\D/g, '').length;
    el.value = out;
    var i = 0, c = 0; while(i < out.length && c < k){ if(/\d/.test(out[i])) c++; i++; }
    try{ if(document.activeElement === el) el.setSelectionRange(i, i); }catch(x){} }, true);
  window.D7PHONE = fmt;
})();
