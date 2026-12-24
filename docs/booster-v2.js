/* Experimental tactical research engine. Never produces orders or calibrated probabilities. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BoosterV2=api;})(globalThis,function(){
"use strict";
const pct=(a,b)=>100*(a/b-1), mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const barsValid=b=>Array.isArray(b)&&b.length>=61&&b.every((r,i)=>Array.isArray(r)&&r.length===3&&validDate(r[0])&&(!i||r[0]>b[i-1][0])&&Number.isFinite(r[1])&&r[1]>0&&Number.isFinite(r[2])&&r[2]>=0);
const daysBefore=(d,n)=>new Date(Date.parse(d)-n*86400000).toISOString().slice(0,10);
function metrics(b){
 if(!barsValid(b))return null;
 const n=b.length-1, last=b[n], ret=k=>pct(last[1],b[n-k][1]), days=k=>{const t=daysBefore(last[0],k);return b.filter(r=>r[0]<=t).at(-1);};
 const r30=days(30),r60=days(60), vol=b.slice(-25,-5).map(r=>r[2]),recent=b.slice(-5).map(r=>r[2]);
 const med=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;};
 const rvol=med(vol)>0&&vol.every(v=>v>0)&&recent.every(v=>v>0)?mean(recent)/mean(vol):null;
 const sma20=mean(b.slice(-20).map(r=>r[1])), priorSma20=mean(b.slice(-25,-5).map(r=>r[1]));
 const r5=ret(5),r20=ret(20),r60s=ret(60),acc=r20-pct(b[n-20][1],b[n-40][1]);
 return {date:last[0],r5,r20,r60s,r30:r30?pct(last[1],r30[1]):null,r60:r60?pct(last[1],r60[1]):null,acc,rvol,
  drawdown:pct(last[1],Math.max(...b.slice(-61).map(r=>r[1]))),aboveSma20:last[1]>sma20,
  crossedSma20:b[n-5][1]<=priorSma20&&last[1]>sma20,overextended:pct(last[1],sma20)>18};
}
function spikes(b,min=10){
 if(!barsValid(b))return [];
 const cutoff=daysBefore(b.at(-1)[0],60),hits=[];
 for(let end=1;end<b.length;end++){
  if(b[end][0]<cutoff)continue;
  let best=null;for(let start=Math.max(0,end-5);start<end;start++){
   const change=pct(b[end][1],b[start][1]); if(change+1e-8>=min&&(!best||change>best.change))best={start:b[start][0],end:b[end][0],sessions:end-start,change};
  }if(best)hits.push(best);
 }
 // Merge overlapping windows, keep the strongest actual bounded window.
 const groups=[];for(const hit of hits){const g=groups.at(-1);if(g&&hit.start<=g.end){if(hit.end>g.end)g.end=hit.end;if(hit.change>g.best.change)g.best=hit;}else groups.push({end:hit.end,best:hit});}
 return groups.map(g=>g.best).sort((a,b)=>b.end.localeCompare(a.end));
}
function analyze(snapshot){
 const demo=snapshot?.mode==="demo", research=snapshot?.mode==="research"&&snapshot?.provider==="Sparcero MiFID II"&&snapshot?.priceAdjustment==="unadjusted";
 // Production intentionally disabled: no real source has passed all gates.
 const blank={mode:demo?"demo":research?"research":"unavailable",ready:false,date:null,market:null,sectors:[],watch:[],promising:[],recovery:[],weekly:[],spikes:[],missed:null,probability:null,reason:"Dati operativi non ancora convalidati"};
 if(!demo&&!research)return blank;
 const src=Array.isArray(snapshot.funds)?snapshot.funds:[],bench=src.find(f=>f.id===snapshot.benchmark);
 const usable=f=>!research||(f?.calendarPass===true&&f?.reviewFlag===false&&f?.bars?.slice(-61).every(b=>b[2]>0));
 const bm=usable(bench)?metrics(bench?.bars):null;
 if(!bm)return blank;
 const seen=new Set(),rows=[];
 for(const f of src){
  if(!usable(f)||f===bench||!f.id||seen.has(f.id)||f.eligible!==true||typeof f.sector!=="string")continue;
  const m=metrics(f.bars);if(!m||m.date!==bm.date||f.bars.slice(-61).some((r,i)=>r[0]!==bench.bars.slice(-61)[i]?.[0]))continue;
  seen.add(f.id);
  const hype=m.r5>1&&m.acc>2&&m.aboveSma20&&!m.overextended&&m.rvol!==null&&m.rvol>=1.15;
  const beaten=(m.r30!==null&&m.r30<=-12)||(m.r60!==null&&m.r60<=-18);
  // Fundamentals and catalyst require externally dated evidence; never infer from price.
  const recovery=beaten&&m.r5>0&&m.crossedSma20;
  const r={id:f.id,name:f.name,sector:f.sector,m,bars:f.bars,kind:recovery?"Recupero tecnico":hype?"Hype tecnico":"Monitoraggio",hype,recovery,beaten,quality:"Fondamentali e catalizzatori non verificati",relative5:m.r5-bm.r5};
  rows.push(r);
 }
 const groups=new Map();for(const r of rows){const a=groups.get(r.sector)||[];a.push(r);groups.set(r.sector,a);}
 const sectors=[...groups].map(([name,a])=>({name,count:a.length,r5:mean(a.map(r=>r.m.r5)),acc:mean(a.map(r=>r.m.acc)),r20:mean(a.map(r=>r.m.r20)),breadth:a.filter(r=>r.m.r5>0).length/a.length})).sort((a,b)=>b.acc-a.acc);
 const ordered=[...rows].sort((a,b)=>b.m.acc-a.m.acc);
 const promising=[];const used=new Set();for(const r of ordered.filter(r=>r.hype||r.recovery)){if(!used.has(r.sector)){promising.push(r);used.add(r.sector);}if(promising.length===3)break;}
 return {...blank,ready:true,date:bm.date,market:{phase:bm.r20>0&&bm.acc>0?"Accelerazione":bm.r20<0&&bm.r5>0?"Tentativo di recupero":bm.r20<0?"Contrazione":"Trend positivo non accelerato",r5:bm.r5,r20:bm.r20,proxy:true},sectors,
 watch:ordered.filter(r=>!promising.includes(r)).slice(0,5),promising,recovery:ordered.filter(r=>r.beaten),weekly:rows.filter(r=>r.m.r5>=5).sort((a,b)=>b.m.r5-a.m.r5),
 spikes:rows.flatMap(r=>spikes(r.bars).map(s=>({id:r.id,name:r.name,...s}))).sort((a,b)=>b.end.localeCompare(a.end)),reason:research?"Osservazioni di prezzo grezzo, non raccomandazioni":"Simulazione esclusivamente tecnica"};
}
function demo(){
 const dates=[];let d=new Date("2026-12-23T00:00:00Z");
 while(dates.length<110){if(d.getUTCDay()!==0&&d.getUTCDay()!==6)dates.unshift(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()-1);}
 function series(id,name,sector,change){let p=100;return {id,name,sector,eligible:true,bars:dates.map((d,i)=>{p*=1+change(i);return [d,p,i>=105?15000:10000];})};}
 return {mode:"demo",benchmark:"DEMO-WORLD",funds:[
 series("DEMO-WORLD","Benchmark sintetico","Globale",i=>i>=90?.0015:.0004),
 series("DEMO-A","Tema A","Tema A",i=>i>=105?.014:i>=90?.001:.0003),
 series("DEMO-B","Settore B","Settore B",i=>i>=105?.012:i>=70?-.009:.001),
 series("DEMO-C","Tema C","Tema C",i=>i===94?.115:i>=105?.012:.0003),
 series("DEMO-D","Settore D","Settore D",i=>i>=70?-.008:.0003)]};
}
function validateWeights(rows,catalog=[]){
 if(!Array.isArray(rows)||rows.length>100)return {valid:false,total:0,rows:[],error:"Lista non valida"};
 const out=[],seen=new Set();let total=0;
 for(const raw of rows){
  const symbol=String(raw?.symbol||"").trim().toUpperCase(),weight=Number(raw?.weight);
  if(!/^[A-Z0-9][A-Z0-9.=-]{0,29}$/.test(symbol)||!Number.isFinite(weight)||weight<=0||weight>100)return {valid:false,total,rows:out,error:"Ticker/ISIN o percentuale non validi"};
  const match=catalog.find(c=>c.isin===symbol||c.symbol===symbol||c.symbol===symbol+".MI");
  const key=match?.isin||match?.symbol||symbol;if(seen.has(key))return {valid:false,total,rows:out,error:"ETF duplicato"};
  seen.add(key);total+=weight;out.push({symbol,weight,category:match?.category||"Non classificato",known:!!match});
 }
 return {valid:out.length>0&&Math.abs(total-100)<.005,total,rows:out,error:Math.abs(total-100)<.005?"":"Il totale deve essere 100%"};
}
function publicResearch(snapshot){
 const r=analyze(snapshot);if(r.mode!=="research")throw Error("Research only");
 const compact=x=>{const {bars,...rest}=x;const base=bars[0][1];return {...rest,spark:bars.slice(-25).map(y=>100*y[1]/base)};};
 return {...r,operational:false,watch:r.watch.map(compact),promising:r.promising.map(compact),weekly:r.weekly.map(compact),recovery:r.recovery.map(compact)};
}
return {metrics,spikes,analyze,demo,validateWeights,publicResearch};
});
