/* IPPO 글로벌 사이트 언어판(KR · EN · 日本語 · 中文)
   * 화면 위쪽 언어 버튼(DB.settings.lang)에 맞춰 손님이 보는 공개 페이지의 한국어 글자를 바꿔 보여 줌
   * 사전: window.IPPO_I18N = 'ko|en|ja|zh' 줄 모음 (빌드가 prod/ippo-i18n.txt 를 넣음). 숫자는 {n} 으로 맞춤
   * 사전에 통째로 없으면 문장 · 구분점(·, /, —) 단위로 나눠 찾고, 그래도 없는 조각은 한국어 그대로 둠
   * 관리자 · 제조사 · 디자이너 · 파트너 포털과 상단 데모 메뉴는 바꾸지 않음 */
(function(){
  'use strict';
  var COL = {EN:1, '日本語':2, '中文':3}, HTML = {KR:'ko', EN:'en', '日本語':'ja', '中文':'zh'};
  var D = {}, H = /[가-힣]/, SKIP = '#d7bar,#ippofab,script,style,textarea,[contenteditable],.no-i18n';
  var PORTAL = {admin:1, factory:1, atelier:1, wportal:1, maint:1};
  /* {s} 가 든 줄은 틀: {s} 자리에 이름 · 주문번호 등 아무 글이나 (번역하지 않고 그대로 옮김) */
  var PAT = [];
  String(window.IPPO_I18N || '').split('\n').forEach(function(l){ var c = l.split('|'); if(!(c.length >= 4 && c[0].trim())) return; var k = c[0].trim(); D[k] = c;
    if(k.indexOf('{s}') >= 0) PAT.push({re:new RegExp('^' + k.split('{s}').map(function(x){ return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{n\\\}/g, '\\{n\\}'); }).join('(.+?)') + '$'), c:c}); });
  function pat(k, c){ for(var i = 0; i < PAT.length; i++){ var m = PAT[i].re.exec(k); if(m && PAT[i].c[c]){ var j = 1; return PAT[i].c[c].replace(/\{s\}/g, function(){ return m[j++] || ''; }); } } return null; }
  function lang(){ try{ return (DB && DB.settings && DB.settings.lang) || 'KR'; }catch(e){ return 'KR'; } }
  function on(){ var l = lang(); if(!COL[l]) return 0; try{ if(PORTAL[S.route]) return 0; }catch(e){} return COL[l]; }
  /* 사전 찾기: k 는 숫자를 {n} 으로 바꾼 글. 못 찾으면 null */
  function tr(k, c, deep){ if(!H.test(k)) return k; var r = D[k]; if(r && r[c]) return r[c]; var pt = pat(k, c); if(pt != null) return pt;
    var m;
    if((m = /^([◆▶·•\s]+)(.+)$/.exec(k))){ var a = tr(m[2], c, deep); return a == null ? null : m[1] + a; }
    if((m = /^(.+?)(\s*[→›]|\s+SILHOUETTE)$/.exec(k))){ var b = tr(m[1], c, deep); return b == null ? null : b + m[2]; }
    if((m = /^([“"「(])(.+)([”"」)])$/.exec(k))){ var q = tr(m[2], c, deep); return q == null ? null : m[1] + q + m[3]; }
    if((m = /^(\{n\}) (.+)$/.exec(k))){ var u = tr(m[2], c, deep); if(u != null) return m[1] + ' ' + u; }
    if((m = /^품번 (\S+) · (.+)$/.exec(k))){ var g = tr(m[2], c, deep); return (D['품번'][c]) + ' ' + m[1] + ' · ' + (g == null ? m[2] : g); }
    if(deep > 3) return null;
    /* 문장 단위 */
    var sn = k.split(/(?<=[.!?。])\s+(?=\S)/); if(sn.length > 1) return join(sn, c >= 2 ? '' : ' ', c, deep);
    /* 구분점 단위 */
    var sp = k.split(/(\s[·\/—–]\s|\s\+\s)/); if(sp.length > 1){ var ok = 0, out = sp.map(function(x, i){ if(i % 2) return x; var t = tr(x, c, deep + 1); if(t != null) ok++; return t == null ? x : t; }); return ok ? out.join('') : null; }
    return null; }
  function join(L, sep, c, deep){ var ok = 0, out = L.map(function(x){ var t = tr(x, c, deep + 1); if(t != null) ok++; return t == null ? x : t; }); return ok ? out.join(sep) : null; }
  function conv(s, c){ var nums = [], lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0];
    var k = s.replace(/\s+/g, ' ').trim().replace(/\d[\d,.]*/g, function(x){ nums.push(x); return '{n}'; });
    var t = tr(k, c, 0); if(t == null) return null; var i = 0; t = t.replace(/\{n\}/g, function(){ return nums[i++] || ''; }); return lead + t + tail; }
  var busy = false;
  var T0 = '';
  function apply(root){ var c = on(); document.documentElement.lang = HTML[lang()] || 'ko';
    if(H.test(document.title)) T0 = document.title; if(!c){ if(T0 && document.title !== T0) document.title = T0; return; } busy = true;
    try{ var w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {acceptNode:function(x){ return x.nodeType === 1 && x.matches && x.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }}), n;
      while((n = w.nextNode())){
        if(n.nodeType === 1){ ['placeholder', 'title', 'aria-label', 'alt'].forEach(function(a){ var v = n.getAttribute && n.getAttribute(a); if(v && H.test(v)){ var t = conv(v, c); if(t != null && t !== v) n.setAttribute(a, t); } }); continue; }
        var v = n.nodeValue; if(!v || !H.test(v)) continue; if(n.parentElement && n.parentElement.closest(SKIP)) continue;
        var t = conv(v, c); if(t != null && t !== v) n.nodeValue = t; }
      if(T0){ var x = conv(T0, c); if(x && document.title !== x) document.title = x; }
    }catch(e){} busy = false; }
  var pend = false;
  function later(){ if(pend) return; pend = true; var f = function(){ if(!pend) return; pend = false; apply(document.body); };
    /* 화면 그릴 때 바로, 백그라운드 탭처럼 그리기가 멈춘 경우에도 타이머로 */
    if(window.requestAnimationFrame) requestAnimationFrame(f); setTimeout(f, 80); }
  try{ new MutationObserver(function(){ if(!busy) later(); }).observe(document.body, {childList:true, subtree:true, characterData:true}); }catch(e){}
  window.addEventListener('load', function(){ later(); });
  window.IPPO_APPLY = function(){ apply(document.body); };
  /* 확인 · 알림 창 글도 고른 언어로 */
  ['alert', 'confirm', 'prompt'].forEach(function(f){ var o = window[f]; if(typeof o !== 'function') return; window[f] = function(m){ var a = [].slice.call(arguments); if(typeof m === 'string' && on()) a[0] = conv(m, on()) || m; return o.apply(window, a); }; });
  window.IPPO_TR = function(s){ var c = on(); return c ? (conv(s, c) || s) : s; };
  later();
})();
