/* 시작바이이명순 제안용 데모 공통 (홈페이지 피팅 예약 · ERP 데모가 같이 씀)
   * 두 화면이 이 브라우저의 같은 저장 칸(SIJAK_DEMO_V1)을 함께 씀 → 홈페이지 예약이 ERP 피팅룸에 바로 보임
   * 서버 · 외부 전송 없음 · 벨에포크 이름 · 사진 주소 · 회사 정보는 시작바이이명순(가상 정보)으로 바꿈 */
(function(){
  'use strict';
  var RP = [['BELLE ÉPOQUE', 'C:ZACC'], ['BELLE EPOQUE', 'C:ZACC'], ['Belle *Époque*', 'C:*ZACC*'], ['Belle Époque', 'C:ZACC'], ['Belle Epoque', 'C:ZACC'], ['belle epoque', 'c:zacc'], ['벨에포크 웨딩', '시작바이이명순'], ['벨에포크', '시작바이이명순'], ['@epoquewed.official', '@czacc_official'], ['@epoquewed_wedding', '@czacc_official'], ['epoquewed.com', 'example.com'], ['epoquewed', 'czacc'], ['[시작바이이명순] [시작바이이명순]', '[시작바이이명순]']];
  function swap(t){ for(var i = 0; i < RP.length; i++) if(t.indexOf(RP[i][0]) >= 0) t = t.split(RP[i][0]).join(RP[i][1]); return t; }
  function clean(o){ return JSON.parse(swap(swap(JSON.stringify(o).replace(/"https?:\/\/[^"]*epoquewed[^"]*"/g, '""')))); }
  function fixCo(d){ if(!d) return d;
    if(d.shop){ d.shop.name = 'C:ZACC'; d.shop.ko = '시작바이이명순'; d.shop.addr = '서울 (데모 · 가상 주소)'; d.shop.tel = '02-0000-0000'; d.shop.ig = '@czacc_official'; }
    (d.users || []).forEach(function(u){ if(u.id === 'U1'){ u.name = '데모 대표'; u.title = '대표'; u.ini = '대'; } });
    if(d.company){ Object.assign(d.company, {name:'시작바이이명순 (데모)', en:'C:ZACC', bizNo:'000-00-00000', corpNo:'', ceo:'데모 대표', openDate:'', zip:'00000', addr:'서울 (데모 · 가상 주소)', addr2:'', tel:'02-0000-0000', fax:'', email:'demo@example.com', taxEmail:'demo@example.com', mailOrder:'(데모)', privacyOfficer:'데모 담당자', stampText:'시작바이이명순\n데모', note:'제안용 데모의 가상 정보예요. 실제 사업자 정보가 아니에요.'});
      if(d.company.bank) d.company.bank = {name:'(데모)', acct:'000-000-000000', holder:'시작바이이명순 (데모)'}; }
    return d; }
  /* 화면 글자: 남은 벨에포크 이름을 바꿈(skip 안의 글자는 그대로) */
  function walk(root, skip){ if(!root) return;
    if(root.nodeType === 3){ var v = root.nodeValue, w = swap(v); if(w !== v) root.nodeValue = w; return; }
    if(root.nodeType !== 1 || (skip && root.closest && root.closest(skip))) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n; while((n = tw.nextNode())){ if(skip && n.parentNode && n.parentNode.closest && n.parentNode.closest(skip)) continue; var x = n.nodeValue, y = swap(x); if(y !== x) n.nodeValue = y; } }
  function watch(skip){ walk(document.body, skip); try{ new MutationObserver(function(ms){ ms.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes, function(n){ walk(n, skip); }); if(m.type === 'characterData') walk(m.target, skip); }); }).observe(document.body, {childList:true, subtree:true, characterData:true}); }catch(e){} }
  /* 홈페이지 컬렉션의 룩(Look 01~12 = 인스타그램 릴스)을 데모 드레스로 등록 → 위시가 예약의 '입어볼 드레스' · ERP 드레스에 그대로 보임 */
  var REELS = ['DdeJMNMyezR','DdeIoTDSlJ3','DXN2R_2kns5','DXMViEMEhxg','DXMVTMHkrKa','DTb5TDJEmAw','DTb5I9LEqLE','DTb4-SDEvDn','DSTseyeEu7j','DSJmpjWkkFl','DQ_J9RKkkXB','DQ_JQbYEsIc'];
  function looks(d){ if(!d || !Array.isArray(d.dresses) || d.dresses.some(function(x){ return x.id === 'CZ-01'; })) return false;
    var T = d.dresses.filter(function(x){ return x.line === 'signature'; })[0] || d.dresses[0]; if(!T) return false;
    var L = REELS.map(function(c, i){ var n = (i < 9 ? '0' : '') + (i + 1), x = JSON.parse(JSON.stringify(T));
      Object.assign(x, {id:'CZ-' + n, name:'Look ' + n, brand:'C:ZACC', season:'', memo:'인스타그램 릴스 https://www.instagram.com/reel/' + c + '/', reel:c,
        story:'C:ZACC Look ' + n + ' — 인스타그램 @czacc_official 릴스로 보는 룩이에요. 소재 · 실루엣 · 사이즈는 피팅 상담에서 안내해 드려요. (제안용 데모)',
        photos:[], img:'', show:true, feat:i < 3, webPick:true, retired:false, ord:i + 1, loc:'CZ-' + n, wears:0, cond:'A', inDate:'2026-11-01'});
      if(x.sty) x.sty.comment = ''; return x; });
    d.dresses = L.concat(d.dresses); return true; }
  window.SJ = {KEY:'SIJAK_DEMO_V1', looks:looks, swap:swap, clean:clean, fixCo:fixCo, walk:walk, watch:watch,
    /* seedDB 결과 → 데모 문서(비밀번호 없앰) */
    demo:function(seed){ var d = fixCo(clean(seed)); looks(d); (d.users || []).forEach(function(u){ delete u.pw; }); return d; },
    get:function(){ try{ var s = localStorage.getItem(SJ.KEY); return s ? JSON.parse(s) : null; }catch(e){ return null; } },
    put:function(d){ d.savedAt = new Date().toISOString(); try{ localStorage.setItem(SJ.KEY, JSON.stringify(d)); }catch(e){} return d.savedAt; },
    reset:function(){ if(!confirm('데모 데이터를 처음 상태로 되돌릴까요? 이 브라우저에서 바꾼 내용(홈페이지 예약 포함)이 모두 지워져요.')) return; try{ localStorage.removeItem(SJ.KEY); }catch(e){} location.reload(); }};
})();
