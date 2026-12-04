/* ═══════════ D7 운영 — 문서 변경(ops) 계산 · 적용 ═══════════
   서버 app.apply_ops 와 같은 규칙:
   경로 조각: 문자열 = 객체 키, {id:'…'} = id 를 가진 배열의 원소
   o: set(값 바꾸기) · del(지우기) · ins(id 배열에 넣기, a = 앞 원소 id) · ord(id 배열 순서)       */
(function(G){
  'use strict';
  function isObj(x){ return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isIdArr(a){ if(!Array.isArray(a)) return false; for(var i = 0; i < a.length; i++){ var e = a[i]; if(!isObj(e) || typeof e.id !== 'string' || !e.id) return false; } return true; }
  function uniqIds(a){ var s = {}; for(var i = 0; i < a.length; i++){ if(s[a[i].id]) return false; s[a[i].id] = 1; } return true; }
  function clone(x){ return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  /* 같은지 비교: JSON.stringify 결과가 같은지와 같은 뜻(키 순서는 무시). 문서 전체를 매번 문자열로 만들지 않아 저장이 빨라짐 */
  function skip(v){ return v === undefined || typeof v === 'function' || typeof v === 'symbol'; }
  function same(a, b){
    if(a === b) return true;
    if(a === null || b === null || typeof a !== 'object' || typeof b !== 'object'){
      if(typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
      return JSON.stringify(a) === JSON.stringify(b);
    }
    if(typeof a.toJSON === 'function' || typeof b.toJSON === 'function') return JSON.stringify(a) === JSON.stringify(b);
    var aa = Array.isArray(a), ba = Array.isArray(b); if(aa !== ba) return false;
    if(aa){ if(a.length !== b.length) return false; for(var i = 0; i < a.length; i++){ var x = skip(a[i]) ? null : a[i], y = skip(b[i]) ? null : b[i]; if(!same(x, y)) return false; } return true; }
    var n = 0, k;
    for(k in a){ if(!Object.prototype.hasOwnProperty.call(a, k) || skip(a[k])) continue; n++; if(!Object.prototype.hasOwnProperty.call(b, k) || skip(b[k]) || !same(a[k], b[k])) return false; }
    for(k in b){ if(Object.prototype.hasOwnProperty.call(b, k) && !skip(b[k])) n--; }
    return n === 0;
  }

  function diff(a, b, path, out){
    if(same(a, b)) return out;
    if(isObj(a) && isObj(b)){
      Object.keys(b).forEach(function(k){ if(b[k] === undefined) return; if(!(k in a) || a[k] === undefined) out.push({o:'set', p:path.concat([k]), v:clone(b[k])}); else diff(a[k], b[k], path.concat([k]), out); });
      Object.keys(a).forEach(function(k){ if(a[k] !== undefined && (!(k in b) || b[k] === undefined)) out.push({o:'del', p:path.concat([k])}); });
      return out;
    }
    /* id 배열: 원소 단위로 (빈 배열끼리는 위에서 같다고 처리) */
    if(isIdArr(a) && isIdArr(b) && uniqIds(a) && uniqIds(b) && (a.length || b.length) && path.length){
      var A = {}, B = {}; a.forEach(function(e){ A[e.id] = e; }); b.forEach(function(e){ B[e.id] = e; });
      a.forEach(function(e){ if(!B[e.id]) out.push({o:'del', p:path.concat([{id:e.id}])}); });
      var prev = null;
      b.forEach(function(e){ if(!A[e.id]) out.push({o:'ins', p:path, v:clone(e), a:prev}); else diff(A[e.id], e, path.concat([{id:e.id}]), out); prev = e.id; });
      var ka = a.filter(function(e){ return B[e.id]; }).map(function(e){ return e.id; });
      var kb = b.filter(function(e){ return A[e.id]; }).map(function(e){ return e.id; });
      if(ka.join('\u0001') !== kb.join('\u0001')) out.push({o:'ord', p:path, ids:b.map(function(e){ return e.id; })});
      return out;
    }
    out.push({o:'set', p:path, v:clone(b)});
    return out;
  }

  /* 경로 따라가기: 부모와 마지막 키(또는 인덱스) */
  function locate(doc, p){
    var cur = doc;
    for(var i = 0; i < p.length - 1; i++){ cur = step(cur, p[i]); if(cur === undefined || cur === null || typeof cur !== 'object') return null; }
    var last = p[p.length - 1];
    if(isObj(last)){ if(!Array.isArray(cur)) return null; var ix = idx(cur, last.id); if(ix < 0) return null; return {parent:cur, key:ix}; }
    if(!isObj(cur)) return null;
    return {parent:cur, key:last};
  }
  function step(cur, seg){ if(isObj(seg)){ if(!Array.isArray(cur)) return undefined; var i = idx(cur, seg.id); return i < 0 ? undefined : cur[i]; } return isObj(cur) ? cur[seg] : undefined; }
  function idx(arr, id){ for(var i = 0; i < arr.length; i++){ if(arr[i] && arr[i].id === id) return i; } return -1; }
  function getAt(doc, p){ var cur = doc; for(var i = 0; i < p.length; i++){ cur = step(cur, p[i]); if(cur === undefined) return undefined; } return cur; }

  /* 같은 객체를 유지하면서 내용만 바꾸기(화면이 잡고 있는 참조가 끊기지 않게) */
  function assignInPlace(target, val){
    if(isObj(target) && isObj(val)){ Object.keys(target).forEach(function(k){ if(!(k in val)) delete target[k]; }); Object.keys(val).forEach(function(k){ target[k] = val[k]; }); return true; }
    if(Array.isArray(target) && Array.isArray(val)){ target.length = 0; Array.prototype.push.apply(target, val); return true; }
    return false;
  }

  function apply(doc, ops){
    for(var n = 0; n < ops.length; n++){
      var op = ops[n]; if(!op || !Array.isArray(op.p) || !op.p.length) continue;
      if(op.o === 'set'){
        var L = locate(doc, op.p); if(!L) continue; var v = clone(op.v), cur = L.parent[L.key];
        if(!assignInPlace(cur, v)) L.parent[L.key] = v;
      } else if(op.o === 'del'){
        var D = locate(doc, op.p); if(!D) continue;
        if(Array.isArray(D.parent)) D.parent.splice(D.key, 1); else delete D.parent[D.key];
      } else if(op.o === 'ins'){
        var arr = getAt(doc, op.p); if(!Array.isArray(arr) || !isObj(op.v) || !op.v.id) continue;
        var ex = idx(arr, op.v.id); if(ex >= 0){ if(!assignInPlace(arr[ex], clone(op.v))) arr[ex] = clone(op.v); continue; }
        var at = 0; if(op.a != null){ var ai = idx(arr, op.a); at = ai < 0 ? arr.length : ai + 1; }
        arr.splice(at, 0, clone(op.v));
      } else if(op.o === 'ord'){
        var ar = getAt(doc, op.p); if(!Array.isArray(ar) || !Array.isArray(op.ids)) continue;
        var pos = {}; op.ids.forEach(function(id, i){ pos[id] = i + 1; });
        var keep = ar.map(function(e, i){ return {e:e, g:pos[e && e.id] ? 1 : 0, k:pos[e && e.id] || i}; });
        keep.sort(function(x, y){ return x.g - y.g || x.k - y.k; });
        for(var j = 0; j < keep.length; j++) ar[j] = keep[j].e;
      }
    }
    return doc;
  }

  G.D7SYNC = {diff:function(a, b){ return diff(a, b, [], []); }, apply:apply, clone:clone, same:same};
})(window);
