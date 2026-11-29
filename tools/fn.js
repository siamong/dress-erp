// usage: node tools/fn.js <html> name1 name2 ...  -> prints function source (unicode-decoded)
const fs=require('fs'); const [,,file,...names]=process.argv; const s=fs.readFileSync(file,'utf8');
const dec=x=>x.replace(/\\u([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)));
for(const n of names){ const re=new RegExp('function '+n.replace(/[$]/g,'\\$')+'\\s*\\(','g'); let m; let found=0;
  while((m=re.exec(s))){ found++; let i=s.indexOf('{',m.index), d=0, j=i, q=null, esc=false;
    for(;j<s.length;j++){ const c=s[j]; if(q){ if(esc){esc=false;continue;} if(c==='\\'){esc=true;continue;} if(c===q) q=null; continue;} if(c==='"'||c==="'"||c==='`'){q=c;continue;} if(c==='/'&&s[j+1]==='/'){ j=s.indexOf('\n',j); continue;} if(c==='/'&&s[j+1]==='*'){ j=s.indexOf('*/',j)+1; continue;} if(c==='{')d++; else if(c==='}'){d--; if(d===0)break;} }
    console.log('/* @'+m.index+' */ '+dec(s.slice(m.index,j+1))+'\n'); }
  if(!found) console.log('/* '+n+' NOT FOUND */'); }
