/* Experimental, presentation/research only. Does not change the paper-trading engine. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.ETFBoost=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const finite=Number.isFinite, mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
const median=a=>{const s=[...a].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;};
const ret=(a,b)=>100*(a/b-1),clamp=x=>Math.max(0,Math.min(100,x));
const RULES=Object.freeze({minTurnover:50000,minVolumeDays:18,minRsi:40,maxRsi:78,minDist50:-2,maxDist50:18,maxVol60:55,minDrawdown60:-25,minCategoryCoverage:.8,minBreadth:.6,maxSpread:.6,maxTer:.8,minAum:50,minFlow:-2,minUnderlyingBreadth:50,maxOverlap:50});
const evidenceFields=[
 {key:"spread",label:"Spread bid/ask (%)",max:100,days:0},
 {key:"ter",label:"TER annuo (%)",max:20,days:30},
 {key:"aum",label:"Patrimonio del fondo (milioni €)",max:1e8,days:30},
 {key:"flows",label:"Flussi netti 20 sedute (% patrimonio iniziale)",min:-100,max:10000,days:7},
 {key:"breadth",label:"Componenti dell’indice in rialzo a 20 sedute (%)",max:100,days:7},
 {key:"overlap",label:"Sovrapposizione ponderata con portafoglio (%)",max:100,days:30},
 {key:"fineco",label:"Acquistabile su Fineco",options:["yes","no"],days:7},
 {key:"kid",label:"KID valido per investitore italiano",options:["yes","no"],days:30},
 {key:"structure",label:"ETF UCITS azionario non a leva/inverso",options:["yes","no"],days:30},
 {key:"catalyst",label:"Catalizzatori documentati",options:["positive","neutral","negative"],days:14}
];
const iso=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function safeEvidence(raw){
 const out=Object.create(null);if(!raw||typeof raw!=="object"||Array.isArray(raw))return out;
 for(const [id,value] of Object.entries(raw).slice(0,250)){
  if(!/^[A-Z0-9][A-Z0-9.=-]{0,29}$/.test(id)||!value||typeof value!=="object")continue;
  const item=Object.create(null);
  for(const field of evidenceFields){
   const rec=value[field.key];if(!rec||!iso(rec.date)||typeof rec.source!=="string"||!rec.source.trim())continue;
   const val=rec.value;
   if(field.options?!field.options.includes(val):(!finite(val)||val<(field.min??0)||val>field.max))continue;
   item[field.key]={value:val,date:rec.date,source:rec.source.trim().slice(0,500)};
  }
  if(Object.keys(item).length)out[id]=item;
 }
 return out;
}
function evidenceStatus(raw,session){
 const source=safeEvidence({ETF:raw}).ETF||{},items=[];
 for(const field of evidenceFields){
  const rec=source[field.key];const age=rec&&iso(session)?(Date.parse(session)-Date.parse(rec.date))/864e5:NaN;
  if(!rec||!finite(age)||age<0||age>field.days){items.push({...field,status:"missing",rec:rec||null});continue;}
  let status="documented";const v=rec.value;
  if((field.key==="spread"&&v>RULES.maxSpread)||(["fineco","kid","structure"].includes(field.key)&&v==="no"))status="block";
  if((field.key==="ter"&&v>RULES.maxTer)||(field.key==="aum"&&v<RULES.minAum)||(field.key==="flows"&&v<RULES.minFlow)||(field.key==="breadth"&&v<RULES.minUnderlyingBreadth)||(field.key==="overlap"&&v>RULES.maxOverlap)||(field.key==="catalyst"&&v==="negative"))status="warning";
  items.push({...field,rec,status});
 }
 return {items,blocked:items.some(x=>x.status==="block"),missing:items.filter(x=>x.status==="missing").length,warnings:items.filter(x=>x.status==="warning").length};
}
function maxDD(prices){let peak=prices[0],dd=0;for(const p of prices){peak=Math.max(peak,p);dd=Math.min(dd,ret(p,peak));}return dd;}
function technical(f,bench){
 const b=f?.bars,r=bench?.bars,m=f?.m;if(!m||!Array.isArray(b)||b.length<220||!Array.isArray(r)||!r.length)return null;
 const h=b.slice(-121),last=h.at(-1),prices=h.map(x=>x[3]),bm=new Map(r.filter(x=>x[0]<=last[0]).map(x=>[x[0],x[3]]));
 // Use exact observation dates, no filling missing dates and no future prices.
 const end=h.length-1,window=h.slice(-61);
 if(!window.every(x=>finite(bm.get(x[0]))&&bm.get(x[0])>0)||r.at(-1)[0]!==last[0])return null;
 const excess=(a,z)=>ret(h[z][3],h[a][3])-ret(bm.get(h[z][0]),bm.get(h[a][0]));
 const rel5=excess(end-5,end),rel20=excess(end-20,end),rel60=excess(end-60,end),prior20=excess(end-40,end-20),acceleration=rel20-prior20;
 const rel120=finite(bm.get(h[0][0]))&&bm.get(h[0][0])>0?excess(0,end):null;
 const rp=window.map(x=>x[3]),bp=window.map(x=>bm.get(x[0]));
 const daily=rp.slice(1).map((x,i)=>x/rp[i]-1),active=daily.map((x,i)=>x-(bp[i+1]/bp[i]-1)),tracking=sd(active);
 const informationRatio=tracking>1e-8?mean(active)/tracking*Math.sqrt(252):null;
 const volumeRows=b.slice(-20),volumeDays=volumeRows.filter(x=>x[4]>0).length;
 const turnover=median(volumeRows.map(x=>x[2]*x[4]));
 const priorVolume=mean(b.slice(-25,-5).map(x=>x[4])),rvol5=priorVolume>0?mean(b.slice(-5).map(x=>x[4]))/priorVolume:null;
 const vol60=sd(daily)*Math.sqrt(252)*100,dd60=maxDD(rp),dist50=ret(last[3],mean(prices.slice(-50)));
 const priorPullback=maxDD(prices.slice(-60,-1)),nowAbove20=last[3]>mean(prices.slice(-20)),wasBelow20=prices[end-5]<=mean(prices.slice(end-24,end-4));
 const recovery=priorPullback<=-3&&nowAbove20&&wasBelow20&&rel5>0;
 const kind=recovery?"Ripartenza":acceleration>0&&rel5>0&&prior20<=0?"Momentum emergente":"Momentum confermato";
 return {rel5,rel20,rel60,rel120,prior20,acceleration,informationRatio,turnover,volumeDays,rvol5,vol60,dd60,dist50,kind,positiveDays:100*active.filter(x=>x>0).length/active.length};
}
function techReasons(f,t){
 const reasons=[];
 if(!f.qualifies)reasons.push("Criteri BOOST di base");
 if(!t||![t.rel20,t.rel60,t.rel5,t.acceleration,t.informationRatio,t.turnover,t.rvol5,t.vol60,t.dd60,t.dist50,f.m?.rsi].every(finite))return [...reasons,"Serie o metriche incomplete"];
 if(t.rel20<=0||t.rel60<=0)reasons.push("Forza relativa insufficiente");
 if(f.m.rsi<RULES.minRsi||f.m.rsi>RULES.maxRsi)reasons.push("RSI fuori intervallo");
 if(t.dist50<RULES.minDist50||t.dist50>RULES.maxDist50)reasons.push("Distanza SMA50");
 if(t.vol60>RULES.maxVol60||t.dd60<RULES.minDrawdown60)reasons.push("Rischio eccessivo");
 if(t.informationRatio<=0)reasons.push("Rendimento relativo corretto per rischio");
 if(t.volumeDays<RULES.minVolumeDays||t.turnover<RULES.minTurnover)reasons.push("Controvalore/continuità scambi insufficienti");
 return reasons;
}
function opportunityScore(f,t){
 return Math.round(.5*f.boostScore+.2*clamp(50+15*t.informationRatio)+.15*clamp(50+5*t.acceleration)+.15*clamp(50+35*(t.rvol5-1)));
}
function screen(base,bench,{demo=false,evidence={}}={}){
 const empty={groups:[],candidates:[],evaluations:[],ready:false,marketRegime:null};
 if(!base?.ready||!bench?.fresh||!bench.m||(!demo&&(bench.symbol!=="SWDA.MI"||bench.isin!=="IE00B4L5Y983")))return empty;
 const buckets=new Map(),evals=[],expected=new Map();
 for(const x of base.diagnostics||[])if(x.eligible)expected.set(x.category,(expected.get(x.category)||0)+1);
 for(const f of base.comparable){
  const t=technical(f,bench),e=evidenceStatus(demo?null:evidence[f.isin||f.symbol],base.date);
  const reasons=techReasons(f,t);if(e.blocked)reasons.push("Controllo esterno dichiarato negativo");
  const x={...f,t,e,reasons,score:reasons.length?null:opportunityScore(f,t)};
  evals.push(x);if(!buckets.has(f.category))buckets.set(f.category,[]);buckets.get(f.category).push(x);
 }
 const groups=[];
 for(const [category,items] of buckets){
  if(items.length/(expected.get(category)||items.length)<RULES.minCategoryCoverage||items.some(x=>!x.t))continue;
  const relative20=mean(items.map(x=>x.t.rel20)),relative60=mean(items.map(x=>x.t.rel60)),acceleration=mean(items.map(x=>x.t.acceleration));
  const breadth=items.filter(x=>x.t.rel20>0&&x.t.rel60>0).length/items.length;
  if(relative20<=0||relative60<=0||mean(items.map(x=>x.m.m20))<=0||mean(items.map(x=>x.m.m60))<=0||breadth<RULES.minBreadth)continue;
  groups.push({category,count:items.length,relative20,relative60,acceleration,breadth,priority:.6*relative20+.4*relative60/3+.15*acceleration});
 }
 groups.sort((a,b)=>b.priority-a.priority||a.category.localeCompare(b.category));
 const top=groups.slice(0,3),candidates=[];
 for(const group of top){const best=evals.filter(x=>x.category===group.category&&!x.reasons.length).sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol))[0];if(best)candidates.push({...best,group});}
 return {groups:top,candidates,evaluations:evals,ready:true,marketRegime:bench.m.dist200>0?"Sopra SMA200":"Sotto SMA200"};
}
function portfolioContext(f,holdings,bySymbol,catalog){
 const lookup=s=>bySymbol[s]||catalog.find(x=>x.symbol===s||x.isin===s);
 let same=false,related=0,known=0,total=0;
 for(const h of holdings||[]){if(!(h.qty>0))continue;total++;const g=lookup(h.symbol);if(g){known++;if(g.category===f.category)related++;}if(h.symbol===f.symbol||(f.isin&&(h.symbol===f.isin||g?.isin===f.isin)))same=true;}
 return {same,related,known,total};
}
// Diagnostic historical comparison on the current catalog. Not an out-of-sample proof:
// today's surviving instruments and adjusted series can introduce survivorship/revision bias.
// No reconstructed data, historical external declarations or current portfolio data.
function replay(E,snapshot,{demo=false,commission={rate:.0019,min:2.95,max:19}}={}){
 const safe=(snapshot?.funds||[]).filter(f=>E.validBars(f.bars)&&f.bars.length>=220&&(demo?f.source==="DEMO":f.data_origin==="original"&&f.research_only!==true&&["ok","stale"].includes(f.status)&&f.source==="Yahoo Finance"&&f.quote_type==="ETF"&&f.currency==="EUR"&&typeof f.isin==="string"&&f.isin.length===12));
 const bench=safe.find(f=>f.symbol===snapshot.benchmark);
 const horizons=[63,126,252],rows=horizons.map(n=>({horizon:n,old:{count:0,sum:0,wins:0,missing:0},new:{count:0,sum:0,wins:0,missing:0}}));
 if(!bench||(!demo&&(bench.symbol!=="SWDA.MI"||bench.isin!=="IE00B4L5Y983")))return {dates:0,rows,start:null,end:null};
 const catalog=demo?Object.fromEntries(snapshot.funds.map(f=>[f.symbol,f.category])):snapshot.requested_symbols||{};
 const maps=new Map(safe.map(f=>[f.symbol,new Map(f.bars.map(x=>[x[0],x]))]));
 const budget=1000;
 let lo=0,hi=budget;for(let i=0;i<32;i++){const m=(lo+hi)/2;if(m+E.fee(m,commission)<=budget)lo=m;else hi=m;}
 const invested=lo,entryFee=E.fee(invested,commission);
 const result=(symbol,entryDate,exitDate)=>{
  const map=maps.get(symbol),entry=map?.get(entryDate),exit=map?.get(exitDate);
  if(!entry||!exit)return null;
  const adjustedOpen=entry[1]*entry[3]/entry[2];
  const gross=invested*exit[3]/adjustedOpen;
  return (gross-E.fee(gross,commission)-invested-entryFee)/budget*100;
 };
 let dates=0,start=null,end=null;
 // Monthly-spaced observation points over at most the last three years; overlapping outcomes.
 for(let i=Math.max(219,bench.bars.length-756);i+63<bench.bars.length;i+=21){
  const date=bench.bars[i][0],entry=bench.bars[i+1][0],sliced=safe.map(f=>({...f,bars:f.bars.filter(x=>x[0]<=date)})).filter(f=>f.bars.length>=220&&f.bars.at(-1)[0]===date);
  const ref=sliced.find(f=>f.symbol===bench.symbol);if(!ref)continue;
  const bySymbol=Object.fromEntries(sliced.map(f=>[f.symbol,{...f,fresh:true,m:E.metrics(f.bars,f.bars.length-1,ref.bars)}]));
  const base=E.boostScreen(bySymbol,{benchmark:bench.symbol,requested_symbols:catalog,funds:sliced,attempts:sliced.map(f=>({symbol:f.symbol,status:"ok"}))});
  const old=E.sectorShortlist(base),next=screen(base,bySymbol[bench.symbol],{demo});
  if(!base.ready)continue;dates++;start=start||date;end=date;
  for(const row of rows){if(i+row.horizon>=bench.bars.length)continue;const exit=bench.bars[i+row.horizon][0],baseRet=result(bench.symbol,entry,exit);
   for(const [key,list] of [["old",old.candidates],["new",next.candidates]]){
    const dst=row[key];
    for(const f of list){const r=result(f.symbol,entry,exit);if(r===null||baseRet===null){dst.missing++;continue;}const excess=r-baseRet;dst.count++;dst.sum+=excess;if(excess>0)dst.wins++;}
   }
  }
 }
 return {dates,start,end,rows:rows.map(row=>({...row,old:{...row.old,mean:row.old.count?row.old.sum/row.old.count:null,winRate:row.old.count?100*row.old.wins/row.old.count:null},new:{...row.new,mean:row.new.count?row.new.sum/row.new.count:null,winRate:row.new.count?100*row.new.wins/row.new.count:null}}))};
}
// Sector radar: bounded technical prioritization, not a financial model or probability.
const RESEARCH_WEIGHTS=Object.freeze({momentum:25,acceleration:20,volumes:15,amplitude:15,sector:10,pattern:10,liquidity:5});
const SECTOR_WEIGHTS=Object.freeze({momentum:35,trend:25,acceleration:30,patterns:10});
const cap=(v,l,h)=>Math.max(l,Math.min(h,v));
const unit=(v,max)=>cap(v/max,0,1);
const toVote=points=>Math.round((1+9*cap(points,0,100)/100)*10)/10;
const sectorSort=rows=>[...(rows||[])].sort((a,b)=>(Number.isFinite(a.r5)?a.r5:Infinity)-(Number.isFinite(b.r5)?b.r5:Infinity)||String(a.name).localeCompare(String(b.name),"it"));
function sectorRating(r){
 if(!r||![r.r5,r.r20,r.acc,r.count,r.hype,r.recoveries].every(Number.isFinite)||r.count<1)return null;
 const components={momentum:35*unit(r.r5,8),trend:25*unit(r.r20,20),acceleration:30*unit(r.acc,20),patterns:10*unit((r.hype+r.recoveries)/r.count,1)};
 const points=Object.values(components).reduce((a,b)=>a+b,0);
 return {points,vote:toVote(points),components,eligible:r.r5>0&&(r.acc>0||r.hype>0||r.recoveries>0)};
}
function etfResearchRating(r,sectors){
 const m=r.metrics,quality=r.quality;
 if(r.archived||!m||!quality||quality.large_raw_moves!==0||r.latest!==m.date||!r.latest||
  ![m.r5,m.r20,m.acc,m.rvol,m.volatility,m.turnover,m.drawdown].every(Number.isFinite)||
  m.rvol<=0||typeof m.overextended!=="boolean")return null;
 const spike=Number.isFinite(m.spike?.change)&&m.spike.change>=10?m.spike.change:0;
 const theme=sectors.get(r.theme);
 const thematic=sectorRating(theme);
 const components={
  momentum:15*unit(m.r5,10)+10*unit(m.r20,20),
  acceleration:20*unit(m.acc,20),
  volumes:15*unit(m.rvol-1,1),
  amplitude:10*unit(spike,20)+5*unit(m.volatility-25,25),
  sector:thematic?10*unit(thematic.points,100):0,
  pattern:m.hype===true||m.recovery===true?10:m.r5>=5?5:0,
  liquidity:5*unit(Math.log10(Math.max(1,m.turnover)/50000),1)
 };
 const risk=6*unit(m.volatility-65,60)+5*unit(-m.drawdown-25,50)+(m.overextended?4:0);
 const points=cap(Object.values(components).reduce((a,b)=>a+b,0)-risk,0,100);
 const eligible=Boolean(r.first_observed_at&&r.isin&&m.turnover>=50000&&m.r5>0&&!m.overextended&&
  (m.hype===true||m.recovery===true||m.r5>=5)&&m.volatility>=25&&(spike||m.volatility>=35));
 return {fund:r,score:points,vote:toVote(points),components,risk,eligible,prob30:null,prob50:null,sectorEvidence:!!thematic};
}
function researchTop3(snapshot,status,now=Date.now()){
 const blocked=!snapshot||snapshot.operational!==false||snapshot.source_quality!=="research_only"||
  !status||status.strategy!=="sector_dynamic"||status.state!=="active"||
  status.operational!==false||status.offline||snapshot.offline||
  snapshot.updated_at!==status.watch_updated_at||
  !Number.isFinite(Date.parse(snapshot.updated_at))||
  Date.parse(snapshot.updated_at)>now+60000||
  now-Date.parse(snapshot.updated_at)>18*3600000||
  Boolean(status.provider_guard);
 const result={horizonSessions:40,targets:[30,50],probabilityValidated:false,blocked:!!blocked,rows:[],ratings:new Map(),sectorRatings:new Map(),sectorRows:[]};
 if(blocked)return result;
 const sectors=new Map((snapshot.sectors||[]).map(x=>[x.name,x]));
 for(const r of sectors.values()){
  const rating=sectorRating(r);if(rating)result.sectorRatings.set(r.name,rating);
 }
 result.sectorRows=[...sectors.values()].map(sector=>({sector,rating:result.sectorRatings.get(sector.name)})).filter(x=>x.rating?.eligible)
  .sort((a,b)=>b.rating.points-a.rating.points||a.sector.name.localeCompare(b.sector.name,"it")).slice(0,3);
 const rows=[];
 for(const r of snapshot.funds||[]){
  if(!r.latest||r.latest>snapshot.cutoff)continue;
  const rating=etfResearchRating(r,sectors);
  if(!rating)continue;
  result.ratings.set(r.id,rating);
  if(rating.eligible)rows.push(rating);
 }
 rows.sort((a,b)=>b.score-a.score||String(a.fund.id).localeCompare(String(b.fund.id)));
 const seen=new Set();
 for(const x of rows){if(seen.has(x.fund.isin))continue;seen.add(x.fund.isin);result.rows.push(x);if(result.rows.length===3)break;}
 return result;
}
return {RULES,evidenceFields,safeEvidence,evidenceStatus,technical,techReasons,screen,portfolioContext,replay,researchTop3,sectorSort,RESEARCH_WEIGHTS,SECTOR_WEIGHTS};
});
