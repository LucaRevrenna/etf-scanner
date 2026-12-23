/* ETF Scanner 0.1.0 — pure deterministic analysis and replay.
   RSI/RVOL adapted from PRE-PUMP SCANNER engine.py, source tree 6b6358d. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.ETF=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const clamp=(x,a=0,b=100)=>Math.min(b,Math.max(a,x));
const average=a=>a.reduce((s,x)=>s+x,0)/a.length;
const pct=(a,b)=>100*(a/b-1);
const valid=(x)=>typeof x==="number"&&Number.isFinite(x);
const iso=/^\d{4}-\d{2}-\d{2}$/;
function validBars(b){return Array.isArray(b)&&b.length>0&&b.every((r,i)=>Array.isArray(r)&&r.length===5&&iso.test(r[0])&&(!i||r[0]>b[i-1][0])&&r.slice(1).every(valid)&&Math.min(r[1],r[2],r[3])>0&&r[4]>=0);}
function isRecent(fund,now=new Date()){
  if(fund.research_only===true||fund.data_origin==="repaired"||fund.status!=="ok"||fund.source!=="Yahoo Finance"||fund.quote_type!=="ETF"||fund.currency!=="EUR"||!validBars(fund.bars))return false;
  const verified=Date.parse(fund.verified_at), last=Date.parse(fund.bars.at(-1)[0]+"T00:00:00Z");
  return Number.isFinite(verified)&&verified<=+now&&+now-verified<=4*864e5&&last<=+now&&+now-last<=5*864e5;
}
function metrics(b,i=b.length-1,benchmark=[]){
  if(i<219||i>=b.length)return null;
  const history=b.slice(0,i+1), last=history.at(-1), c=history.map(r=>r[3]), price=c.at(-1);
  const win=n=>c.slice(-n), ma=n=>average(win(n));
  const ret=n=>pct(price,c[c.length-1-n]);
  const changes=c.slice(-15).slice(1).map((v,j)=>v-c[c.length-15+j]);
  const up=average(changes.map(x=>Math.max(0,x))),dn=average(changes.map(x=>Math.max(0,-x)));
  const rsi=dn===0?(up===0?50:100):100-100/(1+up/dn);
  const vol=average(history.slice(-21,-1).map(r=>r[4]));
  const daily=win(21).slice(1).map((x,j)=>x/win(21)[j]-1), avg=average(daily);
  const volatility=Math.sqrt(average(daily.map(x=>(x-avg)**2)))*Math.sqrt(252)*100;
  const dd=pct(price,Math.max(...win(252))),sma20=ma(20),sma50=ma(50),sma200=ma(200);
  const m20=ret(20),m60=ret(60),m120=ret(120),week=ret(5),dist200=pct(price,sma200);
  const breakout=pct(price,Math.max(...c.slice(-21,-1)));
  const relativeMap=new Map(benchmark.filter(r=>r[0]<=last[0]).map(r=>[r[0],r[3]]));
  const relativeFor=(n,r)=>{const prevDate=history[history.length-1-n][0];return relativeMap.has(last[0])&&relativeMap.has(prevDate)?r-pct(relativeMap.get(last[0]),relativeMap.get(prevDate)):null;};
  const rel=relativeFor(60,m60),relative20=relativeFor(20,m20);
  const trendPoor=dist200< -12&&m60< -12;
  const correction=clamp(-dd*4),rsiValue=clamp((65-rsi)*2.1),trend=clamp(50+dist200*4),recovery=clamp(50+week*12);
  const weights=[{label:"Correzione",weight:30,value:correction},{label:"RSI",weight:25,value:rsiValue},{label:"Trend",weight:20,value:trend},{label:"Recupero recente",weight:15,value:recovery},{label:"Volatilità",weight:10,value:clamp(100-volatility*2)}];
  const raw=weights.reduce((sum,x)=>sum+x.weight*x.value/100,0);
  const pac=Math.round(Math.min(trendPoor?49:100,raw));
  const momentum=Math.round(clamp(50+m20*1.6+m60*0.9+dist200*0.65));
  const reversal=Math.round(clamp(35-dd*1.5+week*5+(rsi<40?15:0)-(trendPoor?20:0)));
  const breakScore=Math.round(clamp(75+breakout*5+m20*0.7));
  const rotation=rel===null?null:Math.round(clamp(50+rel*3));
  const exit=Math.round(clamp(35-dist200*2-m60*1.5-week*3));
  return {date:last[0],price:last[2],adj:price,rsi,dd,week,m20,m60,m120,volatility,rvol:vol>0?last[4]/vol:null,sma20,sma50,sma200,dist200,relative:rel,relative20,breakout,pac,momentum,reversal,breakScore,rotation,exit,trendPoor,weights,count:history.length};
}
// Only explicitly classified equity exposures qualify. Global core is benchmark/PAC;
// unclassified imported or additional instruments are not automatically promoted.
const BOOST_MIN_COUNT=3, BOOST_MIN_COVERAGE=.8, BOOST_THRESHOLD=65;
const BOOST_CATEGORIES=new Set(["USA","Emergenti","Tecnologia / Nasdaq","Energia / uranio","Spazio","Finanziari","Tematico","Azionario regionale","Azionario settoriale","Azionario tematico"]);
function boostEligible(category){return BOOST_CATEGORIES.has(category)||(typeof category==="string"&&/^Azionario (?:tematico|settoriale|regionale): [^:]+$/.test(category));}
function boostScreen(bySymbol,snapshot,{demo=false}={}){
  const benchmark=snapshot.benchmark, bench=bySymbol[benchmark];
  const catalog=demo?Object.fromEntries(snapshot.funds.map(f=>[f.symbol,f.category])):snapshot.requested_symbols;
  const entries=catalog&&typeof catalog==="object"&&!Array.isArray(catalog)?Object.entries(catalog):[];
  const eligible=entries.filter(([symbol,category])=>symbol!==benchmark&&boostEligible(category));
  const attemptMap=new Map((snapshot.attempts||[]).map(a=>[a.symbol,a]));
  const validBenchmark=!!(bench?.fresh&&bench.m&&Number.isFinite(bench.m.m60)&&(demo||attemptMap.get(benchmark)?.status==="ok"));
  const date=validBenchmark?bench.m.date:null;
  const seen=new Set(), comparable=[];
  // Duplicate listings cannot inflate the number of comparable instruments.
  for(const [symbol,category] of eligible){
    const f=bySymbol[symbol],m=f?.m;
    if(!date||!f?.fresh||!m||m.date!==date||f.category!==category||(!demo&&attemptMap.get(symbol)?.status!=="ok"))continue;
    if(![m.momentum,m.breakScore,m.rotation,m.relative,m.m20,m.m60,m.dist200].every(Number.isFinite))continue;
    const identity=f.isin||symbol;if(seen.has(identity))continue;seen.add(identity);
    const score=Math.round(.4*m.momentum+.3*m.breakScore+.3*m.rotation);
    const qualifies=score>=BOOST_THRESHOLD&&m.m20>0&&m.m60>0&&m.dist200>0&&m.relative>0&&!m.trendPoor;
    comparable.push({...f,boostScore:score,qualifies});
  }
  const total=eligible.length,coverage=total?comparable.length/total:0;
  const ready=validBenchmark&&comparable.length>=BOOST_MIN_COUNT&&coverage>=BOOST_MIN_COVERAGE;
  const candidates=ready?comparable.filter(f=>f.qualifies).sort((a,b)=>b.boostScore-a.boostScore||a.symbol.localeCompare(b.symbol)):[];
  const diagnostics=entries.map(([symbol,category])=>({symbol,category,eligible:symbol!==benchmark&&boostEligible(category),status:attemptMap.get(symbol)?.status||"non verificato",reason:attemptMap.get(symbol)?.reason||"",comparable:comparable.some(f=>f.symbol===symbol)})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
  return {total,count:comparable.length,coverage,ready,date,validBenchmark,candidates,comparable:ready?comparable:[],diagnostics};
}
// Experimental presentation-only shortlist. Preserve established BOOST/paper rules.
// Rank classified exposures first using matched-date EUR adjusted returns.
// An exposure with incomplete relative data is not ranked on a biased subset.
function sectorShortlist(screen){
  if(!screen.ready)return {groups:[],candidates:[]};
  const buckets=new Map();
  for(const f of screen.comparable){if(!buckets.has(f.category))buckets.set(f.category,[]);buckets.get(f.category).push(f);}
  const groups=[];
  for(const [category,items] of buckets){
    if(!items.every(f=>[f.m.relative20,f.m.relative,f.m.m20,f.m.m60].every(Number.isFinite)))continue;
    const relative20=average(items.map(f=>f.m.relative20)),relative60=average(items.map(f=>f.m.relative));
    const m20=average(items.map(f=>f.m.m20)),m60=average(items.map(f=>f.m.m60));
    // 60-session excess divided by 3 for comparable 20-session units.
    if(relative20<=0||relative60<=0||m20<=0||m60<=0)continue;
    groups.push({category,count:items.length,relative20,relative60,priority:.6*relative20+.4*relative60/3});
  }
  groups.sort((a,b)=>b.priority-a.priority||a.category.localeCompare(b.category));
  const top=groups.slice(0,3),candidates=[];
  for(const group of top){
    const best=screen.candidates.filter(f=>f.category===group.category&&f.m.relative20>0)
      .sort((a,b)=>b.boostScore-a.boostScore||b.m.relative20-a.m.relative20||a.symbol.localeCompare(b.symbol))[0];
    if(best)candidates.push({...best,group});
  }
  return {groups:top,candidates};
}
function signal(m,threshold=65){
  if(!m)return {key:"missing",label:"Dati insufficienti"};
  if(m.trendPoor)return {key:"risk",label:"Trend debole"};
  if(m.pac>=threshold)return {key:"buy",label:"Finestra candidata"};
  if(m.pac>=Math.max(0,threshold-15))return {key:"watch",label:"In osservazione"};
  return {key:"wait",label:"Attendere"};
}
function fee(notional,commission={}){
  if(notional<=0)return 0;
  if(commission.rate===0)return 0;
  return Math.min(commission.max??19,Math.max(commission.min??2.95,notional*(commission.rate??.0019)));
}
function sharesFor(cash,price,commission){
  if(!valid(cash)||!valid(price)||price<=0||cash<=0)return {qty:0,fee:0,total:0};
  let lo=0,hi=Math.floor(cash/price);
  while(lo<hi){const mid=Math.ceil((lo+hi)/2),amount=mid*price;if(amount+fee(amount,commission)<=cash+1e-8)lo=mid;else hi=mid-1;}
  const f=fee(lo*price,commission);return {qty:lo,fee:f,total:lo*price+f};
}
function plan(holdings,bySymbol,settings,now=new Date()){
  const budget=Math.max(0,Number(settings.available)||0);let remaining=budget;
  const threshold=clamp(Number(settings.threshold)||65,45,95), due=Number(settings.daysLeft)<=0;
  const resolved=holdings.map(h=>({...h,fund:bySymbol[h.symbol],m:bySymbol[h.symbol]?.m||null}));
  const known=resolved.filter(h=>h.m&&h.fund.fresh);
  const totalKnown=known.reduce((s,h)=>s+Math.max(0,h.qty)*h.m.price,0);
  const complete=known.length===resolved.length&&resolved.length>0;
  const sumWeights=resolved.reduce((s,h)=>s+Math.max(0,h.target),0);
  const rows=resolved.map(h=>{
    const goal=sumWeights>0?Math.max(0,h.target)/sumWeights:(resolved.length?1/resolved.length:0);
    const val=h.m?Math.max(0,h.qty)*h.m.price:null;
    const deficit=complete?Math.max(0,goal*(totalKnown+budget)-val):budget*goal;
    const sig=h.fund?.fresh?signal(h.m,threshold):{key:"missing",label:"Dati non aggiornati o assenti"};
    const mode=settings.mode||"optimized";
    const eligible=h.fund?.fresh&&h.m&&!h.m.trendPoor&&(mode==="traditional"||sig.key==="buy"||due);
    const priority=deficit*(mode==="dynamic"?(1+Math.max(0,h.m?.pac-threshold||0)/100):1);
    return {...h,goal,val,deficit,sig,eligible,priority,qtySuggested:0,amount:0,fee:0};
  });
  const sumDeficit=rows.reduce((s,h)=>s+h.deficit,0);
  const allocationTotal=Math.max(budget,sumDeficit);
  const candidates=rows.filter(h=>h.eligible&&h.deficit>0).sort((a,b)=>b.priority-a.priority);
  const priorityTotal=candidates.reduce((s,h)=>s+h.priority,0);
  const eligibleBudget=Math.min(budget, budget*candidates.reduce((s,h)=>s+h.deficit,0)/(allocationTotal||1));
  for(const h of candidates){
    const alloc=Math.min(remaining,eligibleBudget*(h.priority/(priorityTotal||1)));
    const commission=h.commissionFree?{rate:0}:{rate:(settings.rate??.19)/100,min:settings.minFee??2.95,max:settings.maxFee??19};
    const q=sharesFor(alloc,h.m.price,commission);
    h.qtySuggested=q.qty;h.amount=q.total;h.fee=q.fee;remaining-=q.total;
    if(due&&h.sig.key!=="buy"&&q.qty>0)h.sig={key:"watch",label:"Scadenza PAC · riesaminare"};
  }
  return {budget,remaining:Math.max(0,remaining),invested:budget-remaining,totalKnown,complete,rows,estimatedFees:rows.reduce((s,h)=>s+h.fee,0)};
}
const STRATEGIES=[
  ["monthly","PAC primo giorno"],["mid","PAC metà mese"],["optimized","PAC ottimizzato"],["dynamic","PAC dinamico"],["rsi","PAC RSI"],["drawdown","PAC correzioni"],["ma","PAC medie mobili"]
];
function backtest(b,{monthly=500,years=3,threshold=65,commission={rate:.0019,min:2.95,max:19}}={}){
  if(!validBars(b)||b.length<250||!(monthly>0))return [];
  const end=b.at(-1)[0],cut=new Date(end+"T00:00:00Z");cut.setUTCFullYear(cut.getUTCFullYear()-years);
  const start=Math.max(220,b.findIndex(x=>x[0]>=cut.toISOString().slice(0,10)));
  // Begin on the first trading day of a complete month (unless history starts exactly on day one).
  let si=start;while(si<b.length&&si>0&&b[si-1][0].slice(0,7)===b[si][0].slice(0,7))si++;
  if(si>=b.length)return [];
  return STRATEGIES.map(([key,label])=>{
    let cash=0,units=0,paid=0,fees=0,trades=0,month="",age=0,lastValue=0,twr=1,peak=1,maxDD=0,invested=0;
    const equity=[];
    for(let i=si;i<b.length;i++){
      const row=b[i],mo=row[0].slice(0,7),day=+row[0].slice(-2),adjustedOpen=row[1]*row[3]/row[2];let deposit=0;
      if(mo!==month){month=mo;age=0;cash+=monthly;paid+=monthly;deposit=monthly;}else age++;
      // Signal calculated exclusively through the preceding completed session.
      const m=metrics(b,i-1);const fallback=age>=17;
      let buy=false,mult=1;
      if(key==="monthly")buy=age===0;
      if(key==="mid")buy=day>=15;
      if(key==="optimized")buy=!!m&&((m.pac>=threshold&&!m.trendPoor)||fallback);
      if(key==="dynamic"){buy=!!m&&((m.pac>=threshold&&!m.trendPoor)||fallback);mult=(m?.pac>=80||fallback)?1:0.65;}
      if(key==="rsi")buy=!!m&&(m.rsi<40||fallback);
      if(key==="drawdown")buy=!!m&&(m.dd<-8||fallback);
      if(key==="ma")buy=!!m&&(m.adj>m.sma200&&m.adj<m.sma50||fallback);
      if(buy&&cash>10){
        const avail=cash*mult;
        // Correctly use the commission on the actual notional, with fractional adjusted units.
        let lo=0,hi=avail;
        for(let j=0;j<40;j++){const v=(lo+hi)/2;if(v+fee(v,commission)<=avail)lo=v;else hi=v;}
        if(lo>0.01){const f=fee(lo,commission);cash-=lo+f;units+=lo/adjustedOpen;fees+=f;invested+=lo;trades++;}
      }
      const value=cash+units*row[3];
      if(lastValue+deposit>0)twr*=value/(lastValue+deposit);
      lastValue=value;peak=Math.max(peak,twr);maxDD=Math.min(maxDD,twr/peak-1);
      equity.push({date:row[0],value,paid});
    }
    return {key,label,start:b[si][0],end,paid,value:lastValue,returnPct:100*(lastValue/paid-1),twrPct:100*(twr-1),maxDD:maxDD*100,cash,fees,trades,invested,avgAdjustedCost:units?invested/units:null,equity};
  });
}
function demo(){
 const funds=[["DEMO-WORLD","Globale","Azionario globale",0.0004,1],["DEMO-SECTOR","Settoriale","Tematico",0.0005,2],["DEMO-BOND","Obbligazionario","Obbligazionario",0.0001,3],["DEMO-GEO","Geografico","Azionario regionale",0.0003,4],["DEMO-THEME","Tema sintetico","Azionario tematico",0.0007,5]];
 return {schema:1,project:"etf-scanner",updated_at:null,benchmark:"DEMO-WORLD",attempts:[],funds:funds.map(([symbol,name,category,drift,seed])=>{
  let p=75+seed*12,days=[],d=new Date("2017-01-02T00:00:00Z"),x=seed;
  for(let i=0;i<2400;i++){
   while([0,6].includes(d.getUTCDay()))d.setUTCDate(d.getUTCDate()+1);
   x=(1664525*x+1013904223)>>>0;const r=x/4294967296-.5;
   const o=p;p*=Math.exp(drift+Math.sin(i/50+seed)*.002+r*.018);
   days.push([d.toISOString().slice(0,10),o,p,p,Math.round(100000+Math.abs(r)*90000)]);
   d.setUTCDate(d.getUTCDate()+1);
  }
  return {symbol,name,category,currency:"EUR",source:"DEMO",status:"demo",bars:days,isin:null};
 })};
}
return {validBars,isRecent,metrics,boostScreen,sectorShortlist,boostEligible,BOOST_MIN_COUNT,BOOST_MIN_COVERAGE,BOOST_THRESHOLD,signal,fee,sharesFor,plan,backtest,STRATEGIES,demo,clamp};
});
