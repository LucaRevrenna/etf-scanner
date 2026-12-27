/* Private, manual ETF booster ledger. No broker connection, no trade execution. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.ETFReal=api;})(globalThis,function(){
"use strict";
const KEY="etf-scanner-real-booster-v1",ROUNDS=600000,MAX_LOTS=150,EPS=1e-8,MAX_POINTS=600;
const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const str=(v,max)=>typeof v==="string"&&v.length>0&&v.length<=max;
const price=v=>finite(v,.000001,1e7),qty=v=>finite(v,.000001,1e9),fee=v=>finite(v,0,1e7);
const listing=r=>r&&str(r.id,100)&&/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(r.isin||"")&&["XMIL","XETR"].includes(r.mic)&&str(r.symbol,40)&&str(r.name,300)&&(r.currency===undefined||r.currency==="EUR");
const empty=()=>({schema:1,project:"etf-scanner",kind:"real-booster",lots:[]});
function trailDefault(vol){return finite(vol,0,400)?Math.max(8,Math.min(18,Math.round(3*vol/Math.sqrt(252)))):10;}
function add(book,r,x){
 if(!listing(r)||!day(x.date)||x.date>today()||!price(x.price)||!qty(x.qty)||!fee(x.fee)||!finite(x.trail,1,50)||book.lots.length>=MAX_LOTS)throw Error("Dati di acquisto non validi");
 const id=crypto.randomUUID();
 book.lots.push({id,listingId:r.id,isin:r.isin,mic:r.mic,symbol:r.symbol,name:r.name,theme:String(r.theme||"").slice(0,100),date:x.date,price:x.price,qty:x.qty,fee:x.fee,trail:x.trail,sales:[],points:[],benchmark:[],checks:[]});
 return id;
}
function sale(l,x){
 const b=balance(l);
 if(!day(x.date)||x.date<l.date||x.date>today()||!price(x.price)||!qty(x.qty)||x.qty-b.remaining>EPS||!fee(x.fee)||x.fee>x.qty*x.price||x.date<(l.sales.at(-1)?.date||l.date)||l.sales.length>=150)throw Error("Vendita non valida o quote insufficienti");
 l.sales.push({date:x.date,price:x.price,qty:Math.min(b.remaining,x.qty),fee:x.fee});
}
function balance(l){
 const cost=l.qty*l.price+l.fee,unit=cost/l.qty;
 const sold=l.sales.reduce((s,x)=>s+x.qty,0),remaining=Math.max(0,l.qty-sold);
 const proceeds=l.sales.reduce((s,x)=>s+x.price*x.qty-x.fee,0);
 return {cost,unit,sold,remaining:remaining<EPS?0:remaining,remainingCost:remaining*unit,proceeds,realized:proceeds-sold*unit};
}
function pointMap(points){return new Map(points.map(p=>[p.date,p]));}
function cleanPoints(rows){return (Array.isArray(rows)?rows:[]).filter(p=>p&&day(p.date)&&price(p.price)).map(p=>({date:p.date,price:p.price,source:p.source==="manual"?"manual":"raw"}));}
function mergePoints(old,incoming,date){
 const m=pointMap(old);for(const p of cleanPoints(incoming))if(p.date>=date&&p.date<=today()&&(!m.has(p.date)||m.get(p.date).source!=="manual"))m.set(p.date,p);
 return [...m.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-MAX_POINTS);
}
function rowFor(l,snapshot){return snapshot?.funds?.find(r=>r.id===l.listingId&&r.isin===l.isin&&r.mic===l.mic&&r.symbol===l.symbol&&(r.currency===undefined||r.currency==="EUR"));}
function validQuote(r,snapshot){
 return !!(r&&price(r.close)&&day(r.latest)&&r.latest<=today()&&r.latest<=snapshot.cutoff&&r.metrics?.date===r.latest&&r.quality?.large_raw_moves===0);
}
function sync(book,snapshot,blocked){
 if(blocked||!snapshot)return false;
 let changed=false;
 for(const l of book.lots){
  if(!balance(l).remaining)continue;
  const r=rowFor(l,snapshot);
  if(!validQuote(r,snapshot)||r.latest<l.date)continue;
  const before=JSON.stringify([l.points,l.benchmark]);
  const raw=(r.portfolio_closes||[]).filter(p=>p.date<=r.latest).map(p=>({...p,source:"raw"}));
  l.points=mergePoints(l.points,[...raw,{date:r.latest,price:r.close,source:"raw"}],l.date);
  const bm=(snapshot.portfolio_benchmark?.closes||[]).filter(p=>p.date<=r.latest).map(p=>({...p,source:"raw"}));
  l.benchmark=mergePoints(l.benchmark,bm,l.date);
  changed ||= before!==JSON.stringify([l.points,l.benchmark]);
 }
 return changed;
}
function manualPoint(l,x){
 if(!day(x.date)||x.date<l.date||x.date>today()||!price(x.price)||!balance(l).remaining)throw Error("Quotazione manuale non valida");
 l.points=mergePoints(l.points.filter(p=>p.date!==x.date),[{...x,source:"manual"}],l.date);
}
function fundamental(l,x){
 if(!day(x.date)||x.date<l.date||x.date>today()||!["unchanged","worsened","uncertain"].includes(x.status)||!str(x.source,300)||!str(x.note,1500)||l.checks.length>=150)throw Error("Verifica incompleta: data, fonte e motivazione sono obbligatorie");
 l.checks.push({date:x.date,status:x.status,source:x.source,note:x.note});l.checks.sort((a,b)=>a.date.localeCompare(b.date));
}
function valuation(l,snapshot,blocked,now=Date.now()){
 const b=balance(l),r=rowFor(l,snapshot),latest=l.points.at(-1);
 const current=!!(!blocked&&validQuote(r,snapshot)&&r.latest>=l.date&&latest?.date===r.latest&&latest.source==="raw");
 const manual=latest?.source==="manual",quote=b.remaining&&latest?latest.price:null;
 const value=b.remaining===0?0:quote===null?null:quote*b.remaining;
 const pnl=value===null?null:b.proceeds+value-b.cost, ret=pnl===null?null:100*pnl/b.cost;
 const peak=Math.max(l.price,...l.points.map(p=>p.price)),stop=peak*(1-l.trail/100);
 const check=l.checks.at(-1),checkFresh=!!(check&&now-Date.parse(check.date)<=14*86400000&&check.date<=today());
 const facts=checkFresh?(check.status==="worsened"?"Deterioramento segnalato":check.status==="unchanged"?"Tesi confermata manualmente":"Verifica incerta"):"Fondamentali non verificati";
 let alert={key:"watch",label:"Dati da verificare",reason:"Nessun segnale attuale senza quotazione coerente e fondamentali documentati."};
 if(!b.remaining)alert={key:"watch",label:"Chiusa",reason:"Operazione registrata, nessun monitoraggio di uscita."};
 else if(checkFresh&&check.status==="worsened")alert={key:"risk",label:"PERICOLO · Valuta uscita",reason:"Deterioramento dichiarato nella verifica manuale: "+check.note};
 else if(current&&quote<=stop)alert={key:"risk",label:"ATTENZIONE · Soglia stop",reason:"Chiusura grezza sotto il livello di trailing. Verificare quotazione, rettifiche e tesi prima di decidere."};
 else if(current&&quote>=l.price*1.3)alert={key:"buy",label:"Presa di profitto da valutare",reason:"Prezzo grezzo al target "+(quote>=l.price*1.5?"+50%":"+30%")+". Valutare vendita parziale o protezione del profitto."};
 else if(current&&r.metrics.r5<0&&r.metrics.acc<0)alert={key:"risk",label:"ATTENZIONE · Momentum",reason:"Rendimento 5 sedute e accelerazione negativi. Non è un cambiamento fondamentale dimostrato."};
 else if(current)alert={key:"watch",label:"Monitoraggio",reason:"Nessuna soglia tecnica configurata superata; non è una conferma dei fondamentali."};
 const aligned=l.points.filter(p=>p.source==="raw"&&l.benchmark.some(q=>q.date===p.date));
 const bmStart=l.benchmark.find(p=>p.date===l.date),bmEnd=bmStart&&aligned.length?l.benchmark.find(p=>p.date===aligned.at(-1).date):null;
 const benchmark=bmEnd?100*(bmEnd.price/bmStart.price-1):null;
 const relative=benchmark!==null&&b.sold===0?100*(aligned.at(-1).price/l.price-1)-benchmark:null;
 return {...b,quote,value,pnl,ret,peak,stop,latest,current,manual,alert,facts,check,checkFresh,benchmark,relative};
}
function chart(l){
 const b=balance(l),dates=new Set([l.date,...l.points.map(p=>p.date),...l.sales.map(s=>s.date)]);
 const bm0=l.benchmark.find(p=>p.date===l.date),bm=pointMap(l.benchmark),marks=pointMap(l.points),out=[];
 for(const date of [...dates].sort()){
  const sales=l.sales.filter(s=>s.date<=date),sold=sales.reduce((s,x)=>s+x.qty,0),cash=sales.reduce((s,x)=>s+x.price*x.qty-x.fee,0),remaining=Math.max(0,l.qty-sold);
  const mark=marks.get(date);
  // Never carry an old close forward to invent a mark; draw sale-only dates only when fully sold.
  if(date!==l.date&&!mark&&remaining>EPS)continue;
  const p=mark?.price??(date===l.date?l.price:null);
  const v=remaining<=EPS?cash:cash+remaining*p;
  out.push({date,r:100*(v-b.cost)/b.cost,swda:bm0&&bm.has(date)?100*(bm.get(date).price/bm0.price-1):null});
  if(remaining<=EPS)break;
 }
 return out;
}
function totals(book,snapshot,blocked){
 const rows=book.lots.map(l=>valuation(l,snapshot,blocked));
 const sum=k=>rows.reduce((s,x)=>s+x[k],0),open=rows.filter(x=>x.remaining>0),complete=rows.every(x=>x.value!==null);
 const cost=sum("cost"),remainingCost=sum("remainingCost"),realized=sum("realized"),value=complete?sum("value"):null,pnl=complete?sum("pnl"):null;
 return {cost,remainingCost,realized,value,pnl,ret:pnl!==null&&cost?100*pnl/cost:null,open:open.length,closed:rows.length-open.length,valued:open.filter(x=>x.value!==null).length,notCurrent:open.filter(x=>!x.current).length};
}
function validate(book){
 if(!book||book.schema!==1||book.project!=="etf-scanner"||book.kind!=="real-booster"||!Array.isArray(book.lots)||book.lots.length>MAX_LOTS)throw Error("Archivio portafoglio non compatibile");
 const seen=new Set();
 for(const l of book.lots){
  if(!l||!str(l.id,100)||seen.has(l.id)||!listing({...l,id:l.listingId})||!day(l.date)||l.date>today()||!price(l.price)||!qty(l.qty)||!fee(l.fee)||!finite(l.trail,1,50)||!str(l.theme||"-",100)||!Array.isArray(l.sales)||l.sales.length>150||!Array.isArray(l.checks)||l.checks.length>150)throw Error("Posizione non valida");
  seen.add(l.id);
  const tmp={...l,sales:[],checks:[]};
  for(const s of l.sales)sale(tmp,s);
  for(const c of l.checks)fundamental(tmp,c);
  for(const k of ["points","benchmark"]){
   if(!Array.isArray(l[k])||l[k].length>MAX_POINTS||l[k].some((p,i)=>!p||!day(p.date)||p.date<l.date||p.date>today()||!price(p.price)||!["raw","manual"].includes(p.source)||(i&&p.date<=l[k][i-1].date)))throw Error("Storico non valido");
  }
 }
 return book;
}
const FORMAT="AES-256-GCM/PBKDF2-SHA256/real-booster-v1";
const encode=v=>{let s="";for(let i=0;i<v.length;i+=8192)s+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(s);};
const decode=s=>{if(typeof s!=="string"||s.length>15000000)throw Error("Archivio troppo grande");return Uint8Array.from(atob(s),x=>x.charCodeAt(0));};
async function key(pass,salt,usage){
 if(typeof pass!=="string"||[...pass].length<20||[...pass].length>256)throw Error("Password non valida");
 const mat=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:ROUNDS,hash:"SHA-256"},mat,{name:"AES-GCM",length:256},false,[usage]);
}
const aad=new TextEncoder().encode(KEY);
async function seal(book,pass){
 validate(book);
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},await key(pass,salt,"encrypt"),new TextEncoder().encode(JSON.stringify(book)));
 return {schema:1,format:FORMAT,rounds:ROUNDS,salt:encode(salt),iv:encode(iv),ciphertext:encode(new Uint8Array(cipher))};
}
async function open(env,pass){
 if(!env||env.schema!==1||env.format!==FORMAT||env.rounds!==ROUNDS)throw Error("Formato del backup non valido");
 const salt=decode(env.salt),iv=decode(env.iv),cipher=decode(env.ciphertext);
 if(salt.length!==16||iv.length!==12||cipher.length<16)throw Error("Archivio non valido");
 const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad},await key(pass,salt,"decrypt"),cipher);
 return validate(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));
}
return {KEY,empty,today,listing,trailDefault,add,sale,balance,valuation,chart,totals,sync,manualPoint,fundamental,validate,seal,open};
});
