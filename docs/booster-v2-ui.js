"use strict";
const B=BoosterV2,$=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const p=x=>Number.isFinite(x)?(x>0?"+":"")+x.toLocaleString("it-IT",{maximumFractionDigits:1,minimumFractionDigits:1})+"%":"n.d.";
const k="etf-scanner-booster-v2-weights",colors=["#245ba1","#159a79","#d68a2b","#8163b4","#ba5b70","#668599"];
let demo=false, result=B.analyze(null), rows=[],catalog=[],research=null;
try{const saved=JSON.parse(localStorage.getItem(k)||"[]");if(Array.isArray(saved))rows=saved.slice(0,100).filter(x=>x&&typeof x.symbol==="string"&&Number.isFinite(x.weight)&&x.weight>0&&x.weight<=100).map(x=>({symbol:x.symbol,weight:x.weight}));}catch{}
const panel=(t,sub,content,cls="")=>'<section class="panel '+cls+'"><div class="sectionhead"><div><h2>'+esc(t)+'</h2><p>'+esc(sub)+'</p></div></div>'+content+'</section>';
const empty=s=>'<p class="empty">'+esc(s)+'</p>';
const tag=(s,c="")=>'<span class="tag '+c+'">'+esc(s)+'</span>';
function spark(r){const a=r.spark||r.bars.slice(-25).map(x=>x[1]),lo=Math.min(...a),hi=Math.max(...a),points=a.map((v,i)=>(i/(a.length-1)*78).toFixed(2)+","+(26-(v-lo)/(hi-lo||1)*24).toFixed(2)).join(" ");return '<svg class="spark" viewBox="0 0 78 28" aria-label="Andamento di prezzo"><polyline points="'+points+'" fill="none" stroke="'+(a.at(-1)>=a[0]?"#159a79":"#b13c4b")+'" stroke-width="2"/></svg>';}
function row(r,metric,sub){return '<div class="line"><div><h3>'+esc(r.name)+'</h3><small>'+esc(sub)+'</small></div>'+spark(r)+'<strong class="'+(metric>=0?"green":"red")+'">'+p(metric)+'</strong></div>';}
const list=(a,fn,msg)=>a.length?a.map(fn).join(""):empty(msg);
function render(){
 result=demo?B.analyze(B.demo()):research?.analysis||B.analyze(null);const r=result;
 $("#status").textContent=demo?"Dati sintetici":research?"Sparcero · ricerca":"Sparcero · collaudo";$("#subtitle").textContent=demo?"Anteprima dimostrativa, non dati di mercato":research?"Seduta "+(r.date||"n.d.")+" · prezzi non rettificati · nessun segnale operativo":"Nessun segnale operativo verificato";
 $("#demo").textContent=demo?"Esci dalla demo":"Prova demo";$("#report").hidden=true;$("#copy-scanner").hidden=true;
 const phase=r.market?'<div class="market"><div><b>'+esc(r.market.phase)+'</b><p>Proxy tecnico del benchmark</p><div class="phase"><span></span><span class="on"></span><span></span><span></span></div></div><div>5 sedute <b class="green">'+p(r.market.r5)+'</b><br>20 sedute <b class="green">'+p(r.market.r20)+'</b></div></div>':empty("In attesa di dati convalidati. Il ciclo macro non è ancora integrato.");
 const macro=!demo&&research?.macro?'<p class="empty">Tasso sui depositi BCE: '+p(research.macro.rate)+' · '+esc(research.macro.date)+' · Fonte: ECB statistics. Indicatore di contesto, non ciclo globale.</p>':"";
 const choice=empty(demo?"Nessun ETF reale: la demo mostra solo condizioni tecniche simulate.":"Nessun acquisto verificato. Mancano dati rettificati e verifiche fondamentali, di liquidità e catalizzatori.");
 const candidates=r.promising.length?'<div class="cards">'+r.promising.map(x=>'<article class="candidate">'+tag(x.kind,x.recovery?"amber":"green")+'<h3>'+esc(x.name)+'</h3>'+spark(x)+'<p>5 sedute '+p(x.m.r5)+' · accelerazione '+p(x.m.acc)+'</p><details><summary>Analisi tecnica</summary><p>30 giorni '+p(x.m.r30)+' · 60 giorni '+p(x.m.r60)+' · volume relativo '+(x.m.rvol?.toFixed(2)||"n.d.")+'×. '+esc(x.quality)+'. Nessuna probabilità disponibile.</p></details></article>').join("")+'</div>':empty("Nessuna opportunità verificata.");
 $("#dashboard").innerHTML=panel("Ciclo di mercato","Regime tecnico e contesto macro",phase+macro)+panel("Quale ETF comprerei oggi?","Scelta selettiva · nessun acquisto forzato",choice,"feature")+panel("Opportunità Booster","Osservazioni tecniche da approfondire · non segnali",candidates)+"<div class=grid>"+
 panel("Settori da monitorare","Proxy ETF · non flussi di capitale",list(r.sectors,x=>'<div class="line"><div><h3>'+esc(x.name)+'</h3><small>'+x.count+' proxy · accelerazione '+p(x.acc)+'</small></div><strong class="'+(x.r5>=0?"green":"red")+'">'+p(x.r5)+'</strong></div>',"Nessuna rilevazione"))+
 panel("Possibili recuperi","Ribassi negli ultimi 30/60 giorni",list(r.recovery,x=>row(x,x.m.r60,x.recovery?"Ripresa tecnica · fondamentali n.d.":"Ribasso · attendere conferme"),"Nessun dato verificato"))+
 panel("ETF da monitorare","Non confermati",list(r.watch,x=>row(x,x.m.r5,x.quality),"Nessun dato verificato"))+
 panel("Rialzi in corso","Ultime 5 sedute · almeno +5%",list(r.weekly,x=>row(x,x.m.r5,"Probabilità ulteriore +10%: n.d."),"Nessun dato verificato"))+
 panel("Scatti recenti","Almeno +10% in massimo 5 sedute · 60 giorni",list(r.spikes,x=>'<div class="line"><div><h3>'+esc(x.name)+'</h3><small>'+esc(x.start+" → "+x.end+" · "+x.sessions+" sedute")+'</small></div><strong class="green">'+p(x.change)+'</strong></div>',"Nessun dato verificato"))+
 panel("Opportunità mancate","Valutazione dei segnali storici",empty("Registro dei segnali non ancora disponibile; nessuna ricostruzione retroattiva."))+'</div><p class="empty">Market data by Sparcero · prezzi non rettificati, nessuna raccomandazione. Nessuna password salvata da questa pagina.</p>';
}
function invalidatePortfolio(){ $("#portfolio-report").hidden=true;$("#portfolio-copy").hidden=true; }
function updateWeights(){
 const v=B.validateWeights(rows,catalog);$("#weightstatus").textContent="Totale "+v.total.toLocaleString("it-IT",{maximumFractionDigits:2})+"%"+(v.valid?" · completo":" · da completare");
 let x=0;const segments=rows.map((r,i)=>{const start=x;x+=r.weight;return '<rect x="'+Math.min(start,100)+'" y="0" width="'+Math.max(0,Math.min(r.weight,100-start))+'" height="10" fill="'+colors[i%colors.length]+'"/>';}).join("");
 $("#weightrows").innerHTML=(rows.length?'<svg class="weightschart" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="Distribuzione pesi">'+segments+'</svg>':"")+rows.map((r,i)=>'<div class="line"><div><h3>'+esc(r.symbol)+'</h3><small>'+esc(catalog.find(c=>c.isin===r.symbol||c.symbol===r.symbol||c.symbol===r.symbol+".MI")?.category||"Da classificare")+'</small></div><strong>'+p(r.weight).replace("+","")+'</strong><button data-remove="'+i+'" aria-label="Rimuovi '+esc(r.symbol)+'">×</button></div>').join("");
 $("#portfolio-analyze").disabled=!v.valid;
}
function persist(){try{localStorage.setItem(k,JSON.stringify(rows));return true;}catch{$("#weightstatus").textContent="Salvataggio locale non disponibile; dati solo in questa sessione.";return false;}}
$("#demo").addEventListener("click",()=>{demo=!demo;render();});
$("#analyze").addEventListener("click",()=>{const r=result;$("#report").innerHTML="<h2>Analisi dello scanner</h2>"+empty(r.ready?(demo?"Demo: ":"Ricerca su prezzi grezzi: ")+r.promising.length+" candidati tecnici, "+r.recovery.length+" ribassi rilevati, "+r.weekly.length+" rialzi settimanali. Nessuna probabilità convalidata.":"Feed Sparcero collaudato, ma serie rettificate e fondamentali non verificati. Non sono disponibili raccomandazioni operative. Prossimo controllo: qualità, archivio e fonti complementari.");$("#report").hidden=false;$("#copy-scanner").hidden=demo||!r.ready;});
$("#weights").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.target),symbol=String(f.get("symbol")).trim().toUpperCase(),weight=Number(f.get("weight")),next=[...rows,{symbol,weight}];const v=B.validateWeights(next,catalog);if(v.rows.length!==next.length||v.total>100.005){$("#weightstatus").textContent=v.error||"Totale superiore a 100%";return;}rows=next;invalidatePortfolio();updateWeights();persist();e.target.reset();});
$("#weightrows").addEventListener("click",e=>{const b=e.target.closest("[data-remove]");if(!b)return;rows.splice(Number(b.dataset.remove),1);invalidatePortfolio();updateWeights();persist();});
$("#portfolio-clear").addEventListener("click",()=>{if(!confirm("Eliminare i pesi locali?"))return;rows=[];invalidatePortfolio();updateWeights();persist();});
$("#portfolio-analyze").addEventListener("click",()=>{const v=B.validateWeights(rows,catalog);if(!v.valid)return;const cat={};for(const r of v.rows)cat[r.category]=(cat[r.category]||0)+r.weight;const largest=[...v.rows].sort((a,b)=>b.weight-a.weight)[0];$("#portfolio-report").innerHTML='<div class="portfolio-result"><h3>Analisi preliminare locale</h3><p>Posizione maggiore: '+esc(largest.symbol)+' · '+p(largest.weight).replace("+","")+'.</p>'+Object.entries(cat).sort((a,b)=>b[1]-a[1]).map(([c,w])=>'<p>'+esc(c)+' · '+p(w).replace("+","")+'</p>').join("")+'<p>La classificazione per ETF non misura le sovrapposizioni delle singole aziende. Per un ribilanciamento servono profilo, holdings aggiornate e obiettivi; nessuna quota suggerita automaticamente.</p></div>';$("#portfolio-report").hidden=false;$("#portfolio-copy").hidden=false;});
$("#portfolio-copy").addEventListener("click",async()=>{if(!B.validateWeights(rows,catalog).valid)return;const msg="Analizza questo portafoglio ETF usando dati attuali e fonti verificate, solo percentuali; valuta concentrazione, sovrapposizioni, rischi e scenari di ribilanciamento: "+rows.map(r=>r.symbol+" "+r.weight+"%").join("; ");try{await navigator.clipboard.writeText(msg);$("#weightstatus").textContent="Copiato. Incollalo nella chat solo se vuoi condividere i pesi.";}catch{$("#weightstatus").textContent="Copia non disponibile in questo browser."; }});
render();updateWeights();fetch("catalog.json").then(r=>r.ok?r.json():null).then(d=>{if(Array.isArray(d?.universe)){catalog=d.universe;invalidatePortfolio();updateWeights();}}).catch(()=>{});

function loadResearch(d){
 if(!d||d.schema!==1||d.kind!=="booster-research"||d.operational!==false||d.attribution!=="Market data by Sparcero"||d.analysis?.mode!=="research"||d.analysis.operational!==false)return false;
 const when=Date.parse(d.generated_at),date=Date.parse(d.analysis.date);
 if(!Number.isFinite(when)||when>Date.now()||Date.now()-when>5*864e5||!Number.isFinite(date)||date>Date.now()||Date.now()-date>7*864e5)return false;
 research=d;if(!demo)render();return true;
}
fetch("booster-research.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(loadResearch).catch(()=>{});
$("#archive-form").addEventListener("submit",async e=>{
 e.preventDefault();const password=e.target.elements.password.value;e.target.elements.password.value="";
 const dest=$("#archive-result");dest.textContent="Apertura locale…";
 try{const response=await fetch("booster-research.sealed.json",{cache:"no-store"});if(!response.ok)throw Error();const data=await ETFVault.open(await response.json(),password);if(data.kind!=="sparcero-raw-research")throw Error();
 dest.textContent="Archivio aperto localmente: "+data.funds.length+" storici, "+data.funds.reduce((n,f)=>n+f.raw_ohlcv.length,0)+" barre. Prezzi grezzi, non rettificati.";
 }catch{dest.textContent="Archivio non disponibile o password non valida.";}
});

$("#copy-scanner").addEventListener("click",async()=>{if(demo||!research?.analysis?.ready)return;const r=research.analysis;const facts={date:r.date,priceAdjustment:"non rettificati",sectors:r.sectors,observations:r.promising.map(x=>({id:x.id,name:x.name,kind:x.kind,metrics:x.m})),weekly:r.weekly.map(x=>({id:x.id,return5:x.m.r5})),macro:research.macro};try{await navigator.clipboard.writeText("Analizza ETF Scanner: verifica fonti indipendenti, catalizzatori, fondamentali, rischi, spread e KID. Nessuna probabilità inventata. Dati di ricerca Sparcero: "+JSON.stringify(facts));$("#copy-scanner").textContent="Copiato";}catch{$("#copy-scanner").textContent="Copia non disponibile";}});
