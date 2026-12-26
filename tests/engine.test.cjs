const test=require("node:test");
const assert=require("node:assert/strict");
const E=require("../docs/engine.js");
const d=E.demo(),b=d.funds[0].bars;
test("RSI e score finiti",()=>{const m=E.metrics(b);assert(m.rsi>=0&&m.rsi<=100);assert(m.pac>=0&&m.pac<=100);assert(m.dd<=0);});
test("nessun dato futuro nelle metriche",()=>{const i=500,m=E.metrics(b,i);const changed=b.map((r,j)=>j>i?[r[0],1000,1000,1000,10]:r);assert.deepEqual(E.metrics(changed,i),m);});
test("validazione barre e date",()=>{assert(E.validBars(b));assert(!E.validBars([b[0],b[0]]));assert(!E.validBars([["2020-01-01",0,2,2,3]]));});
test("feed assente, demo, stale non sono live",()=>{assert(!E.isRecent(d.funds[0]));assert(!E.isRecent({...d.funds[0],source:"Yahoo Finance",status:"stale"}));});
test("commissioni e quote intere",()=>{assert.equal(E.fee(100),2.95);assert.equal(E.fee(100000),19);assert.equal(E.fee(100,{rate:0}),0);assert.deepEqual(E.sharesFor(100,50,{rate:.0019,min:2.95,max:19}),{qty:1,fee:2.95,total:52.95});});
test("stima non supera budget; nessun dato non produce acquisti",()=>{const h=[{symbol:"A",qty:0,target:60},{symbol:"B",qty:0,target:40}];const m=E.metrics(b);m.pac=90;m.trendPoor=false;
 const p=E.plan(h,{A:{fresh:true,m}}, {available:1000,threshold:65,daysLeft:3,mode:"optimized",rate:.19});
 assert(p.invested<=1000&&p.remaining>=0);assert.equal(p.rows[1].amount,0);assert(Math.abs(p.invested+p.remaining-1000)<1e-7);
});
test("trend debole non propone acquisto alla scadenza",()=>{const m={...E.metrics(b),pac:45,trendPoor:true};const r=E.plan([{symbol:"A",qty:1,target:100}],{A:{fresh:true,m}},{available:1500,threshold:65,daysLeft:0});assert.equal(r.invested,0);});
test("backtest con uguali versamenti, commissioni e cash non negativo",()=>{const r=E.backtest(b,{monthly:100,years:1});assert.equal(r.length,7);assert(r.every(x=>x.paid===r[0].paid&&x.cash>=-1e-6&&x.fees>=0&&Number.isFinite(x.value)));assert(r.every(x=>x.start===r[0].start&&x.end===r[0].end));});
test("con zero commissione i costi simulati sono nulli",()=>{const r=E.backtest(b,{monthly:100,years:1,commission:{rate:0}});assert(r.every(x=>x.fees===0));});
function boostFixture(){
 const m={date:"2026-12-18",momentum:85,breakScore:85,rotation:85,relative:10,m20:4,m60:12,dist200:8,trendPoor:false,pac:99};
 const requested_symbols={WORLD:"Azionario globale",USA:"USA",GEO:"Emergenti",SECTOR:"Tematico",SPACE:"Spazio",BOND:"Obbligazionario",CASH:"Monetario",UNKNOWN:"Da classificare"};
 const bySymbol=Object.fromEntries(Object.entries(requested_symbols).map(([symbol,category])=>[symbol,{symbol,category,fresh:true,m:{...m},isin:symbol}]));
 const snapshot={benchmark:"WORLD",requested_symbols,attempts:Object.keys(requested_symbols).map(symbol=>({symbol,status:"ok"}))};
 return {bySymbol,snapshot};
}
test("BOOST esclude benchmark, monetari, obbligazionari e non classificati anche con punteggi alti",()=>{
 const {bySymbol,snapshot}=boostFixture(),r=E.boostScreen(bySymbol,snapshot);
 assert.equal(r.total,4);assert.equal(r.count,4);assert(r.ready);assert.deepEqual(r.candidates.map(f=>f.symbol).sort(),["GEO","SECTOR","SPACE","USA"]);
 assert(r.candidates.every(f=>f.boostScore===85));
 assert(!E.boostEligible("Azionario globale"));
});
test("BOOST sospeso con dati stantii, benchmark stale o copertura insufficiente",()=>{
 const {bySymbol,snapshot}=boostFixture();bySymbol.SPACE.fresh=false;
 let r=E.boostScreen(bySymbol,snapshot);assert.equal(r.count,3);assert.equal(r.coverage,.75);assert(!r.ready);assert.deepEqual(r.candidates,[]);assert.deepEqual(r.comparable,[]);
 bySymbol.SPACE.fresh=true;bySymbol.WORLD.fresh=false;r=E.boostScreen(bySymbol,snapshot);assert(!r.ready);assert.equal(r.count,0);
});
test("BOOST dopo controllo copertura consente zero candidati, non assegna punteggio PAC",()=>{
 const {bySymbol,snapshot}=boostFixture();for(const f of Object.values(bySymbol))f.m.relative=-5;
 const r=E.boostScreen(bySymbol,snapshot);assert(r.ready);assert.equal(r.candidates.length,0);assert.equal(r.comparable.length,4);
});
test("BOOST non gonfia copertura con listing duplicati e sedute non allineate",()=>{
 const {bySymbol,snapshot}=boostFixture();bySymbol.SPACE.isin=bySymbol.SECTOR.isin;bySymbol.GEO.m.date="2026-12-17";
 const r=E.boostScreen(bySymbol,snapshot);assert.equal(r.count,2);assert(!r.ready);
});
test("BOOST non ammette dati non confermati nell'ultimo tentativo o senza catalogo",()=>{
 const {bySymbol,snapshot}=boostFixture();snapshot.attempts.find(a=>a.symbol==="SPACE").status="error";
 assert(!E.boostScreen(bySymbol,snapshot).ready);delete snapshot.requested_symbols;assert(!E.boostScreen(bySymbol,snapshot).ready);
});
test('catalogo 50 ETF: 47 azionari BOOST, 3 esclusi',()=>{
 const d=require('../docs/catalog.json');assert.equal(d.universe.length,50);assert.equal(d.universe.filter(f=>f.symbol!==d.benchmark&&E.boostEligible(f.category)).length,47);
 assert(!E.boostEligible('Obbligazionario'));assert(!E.boostEligible('Da classificare'));
});

test('una serie riparata non diventa live nemmeno con stato ok errato',()=>{
 const now=new Date('2026-12-20T12:00:00Z');
 const fund={status:'ok',data_origin:'repaired',source:'Yahoo Finance',quote_type:'ETF',currency:'EUR',verified_at:'2026-12-20T11:00:00Z',bars:[['2026-12-18',1,1,1,1]]};
 assert.equal(E.isRecent(fund,now),false);
});

test("shortlist settoriale: prima categoria, massimo tre categorie e un ETF per categoria",()=>{
 const {bySymbol,snapshot}=boostFixture();
 for(const f of Object.values(bySymbol))f.m.relative20=5;
 // Strong individual performer inside a weak category must not override its group.
 bySymbol.SECTOR.m.relative20=20;
 bySymbol.SECTOR2={...bySymbol.SECTOR,symbol:"SECTOR2",isin:"SECTOR2",m:{...bySymbol.SECTOR.m,relative20:-30}};
 snapshot.requested_symbols.SECTOR2="Tematico";snapshot.attempts.push({symbol:"SECTOR2",status:"ok"});
 const b=E.boostScreen(bySymbol,snapshot),r=E.sectorShortlist(b);
 assert(b.ready);assert.equal(r.groups.length,3);assert.equal(r.candidates.length,3);
 assert(!r.groups.some(g=>g.category==="Tematico"));
 assert.equal(new Set(r.candidates.map(f=>f.category)).size,r.candidates.length);
 assert(r.candidates.every(f=>f.m.relative20>0&&f.m.relative>0));
 assert(b.candidates.some(f=>f.symbol==="SECTOR")); // established paper rule unchanged
});
test("shortlist disattivata se copertura o forza relativa allineata mancano",()=>{
 const {bySymbol,snapshot}=boostFixture();
 for(const f of Object.values(bySymbol))f.m.relative20=null;
 const b=E.boostScreen(bySymbol,snapshot);
 assert(b.ready);assert.equal(E.sectorShortlist(b).candidates.length,0);
 bySymbol.WORLD.fresh=false;
 assert.deepEqual(E.sectorShortlist(E.boostScreen(bySymbol,snapshot)),{groups:[],candidates:[]});
});
test("forza relativa 20 sedute: stesso intervallo del benchmark e nessun dato futuro",()=>{
 const bars=E.demo().funds[0].bars, bench=bars.map(x=>[...x]);
 assert.equal(E.metrics(bars,400,bench).relative20,0);
 const noStart=bench.filter(x=>x[0]!==bars[380][0]);
 assert.equal(E.metrics(bars,400,noStart).relative20,null);
});

const B=require("../docs/boost-filters.js");
function advancedFixture(){
 const d=E.demo(),bench=d.funds[0],bySymbol=Object.fromEntries(d.funds.map(f=>[f.symbol,{...f,fresh:true,m:E.metrics(f.bars,f.bars.length-1,bench.bars)}]));
 return {d,bySymbol,bench:bySymbol[d.benchmark],base:E.boostScreen(bySymbol,d,{demo:true})};
}
test("BOOST avanzato: categorie prima, candidati unici, rischio e scambi finiti",()=>{
 const {base,bench}=advancedFixture(),r=B.screen(base,bench,{demo:true});
 assert(r.ready);assert(r.candidates.length>0&&r.candidates.length<=3);
 assert.equal(new Set(r.candidates.map(x=>x.category)).size,r.candidates.length);
 for(const x of r.candidates){assert(x.t.rel20>0&&x.t.rel60>0&&x.t.informationRatio>0&&x.t.dd60>=B.RULES.minDrawdown60);assert(x.t.volumeDays>=18&&x.t.turnover>=50000);assert.equal(x.e.missing,B.evidenceFields.length);assert(Number.isFinite(x.score));}
 assert.deepEqual(B.screen({...base,ready:false},bench,{demo:true}).candidates,[]);
 assert.deepEqual(B.screen(base,bench,{demo:false}).candidates,[]); // synthetic reference not real SWDA
});
test("filtri avanzati escludono volume insufficiente, RSI eccessivo, drawdown e benchmark disallineato",()=>{
 const {base,bench}=advancedFixture(),symbol=B.screen(base,bench,{demo:true}).candidates[0].symbol;
 const original=base.comparable.find(f=>f.symbol===symbol);
 const replace=f=>({...base,comparable:base.comparable.map(x=>x.symbol===symbol?f:x)});
 let altered={...original,bars:original.bars.map(x=>[...x.slice(0,4),0])};
 let result=B.screen(replace(altered),bench,{demo:true});
 assert(!result.candidates.some(x=>x.symbol===symbol));
 assert(result.evaluations.find(x=>x.symbol===symbol).reasons.some(x=>/incomplete|scambi/.test(x)));
 altered={...original,m:{...original.m,rsi:95}};
 result=B.screen(replace(altered),bench,{demo:true});
 assert(result.evaluations.find(x=>x.symbol===symbol).reasons.includes("RSI fuori intervallo"));
 const t=B.technical(original,bench);assert(B.techReasons(original,{...t,dd60:-26}).includes("Rischio eccessivo"));
 const incomplete={...bench,bars:bench.bars.filter(x=>x[0]!==original.bars.at(-10)[0])};
 assert.equal(B.technical(original,incomplete),null);
 assert(!B.screen(base,incomplete,{demo:true}).candidates.some(x=>x.symbol===symbol));
});
test("evidenza esterna: mancante non equivale a superata; blocchi, avvisi, date e range",()=>{
 const date="2026-12-21",mk=(value,d=date)=>({value,date:d,source:"Documento emittente"});
 const source={spread:mk(.8),ter:mk(1),fineco:mk("no"),flows:mk(-3),breadth:mk(30),overlap:mk(60),catalyst:mk("negative"),kid:mk("yes","2026-10-01"),aum:mk(-3),structure:mk("yes","2026-12-22")};
 const e=B.evidenceStatus(source,date);assert(e.blocked);assert.equal(e.warnings,5);assert.equal(e.missing,3);
 assert.equal(B.evidenceStatus({spread:mk(.8,"2026-12-20")},date).blocked,false);
 assert.equal(B.evidenceStatus({spread:{value:.8,date,source:" "}},date).missing,B.evidenceFields.length);
 assert.equal(B.evidenceStatus({spread:mk(.1)},date).items[0].status,"documented");
});
test("controllo esterno dichiarato negativo esclude solo il candidato reale e non altera il BOOST precedente",()=>{
 const {base,bench}=advancedFixture(),target=B.screen(base,bench,{demo:true}).candidates[0];
 const ref={...bench,symbol:"SWDA.MI",isin:"IE00B4L5Y983"};
 const b={...base,comparable:base.comparable.map(f=>({...f,isin:f.symbol}))};
 const evidence={[target.symbol]:{fineco:{value:"no",date:base.date,source:"Fineco, verifica manuale"}}};
 const r=B.screen(b,ref,{evidence});
 assert(!r.candidates.some(x=>x.symbol===target.symbol));assert(r.evaluations.find(x=>x.symbol===target.symbol).e.blocked);
 assert(base.candidates.some(x=>x.symbol===target.symbol));
 assert(B.screen(b,ref,{demo:true,evidence}).candidates.some(x=>x.symbol===target.symbol));
});
test("ampiezza proxy: una categoria con copertura inferiore all'80% non viene selezionata",()=>{
 const {base,bench}=advancedFixture(),target=B.screen(base,bench,{demo:true}).candidates[0];
 const diagnostics=[...base.diagnostics,{category:target.category,symbol:"MISSING",eligible:true,comparable:false}];
 assert(!B.screen({...base,diagnostics},bench,{demo:true}).groups.some(x=>x.category===target.category));
});
test("portafoglio: rileva duplicati e categoria senza pretendere look-through reale",()=>{
 const f={symbol:"A",isin:"IE01",category:"X"},ctx=B.portfolioContext(f,[{symbol:"A2",qty:4},{symbol:"B",qty:2},{symbol:"N",qty:1},{symbol:"A",qty:0}],{"A2":{isin:"IE01",category:"X"},"B":{category:"X"}},[]);
 assert.deepEqual(ctx,{same:true,related:2,known:2,total:3});
});
test("replay locale separato: nessun dato sintetico in reale, finestre e costi deterministici",()=>{
 const d=E.demo(),r=B.replay(E,d,{demo:true});
 assert(r.dates>0);assert(r.rows.every(x=>x.old.count>=0&&x.new.count>=0));
 assert(r.rows.some(x=>x.new.count>0));assert.deepEqual(B.replay(E,d,{demo:true}),r);
 assert.equal(B.replay(E,d,{demo:false}).dates,0);
});

test("radar top 3: priorità tecnica deterministica, non probabilità, filtri e dedup",()=>{
 const B=require("../docs/boost-filters.js"),now=Date.parse("2026-12-26T16:00:00Z");
 const date="2026-12-23",updated_at=new Date(now).toISOString();
 const fund=(id,r5,extra={})=>({id,symbol:id,isin:"ISIN-"+id,theme:"Test",first_observed_at:updated_at,latest:date,quality:{large_raw_moves:0},metrics:{date,r5,r20:10,acc:8,rvol:1.5,drawdown:-5,volatility:45,turnover:100000,hype:true,recovery:false,spike:{change:12},overextended:false,...extra}});
 const a=fund("A",10),b=fund("B",8),c=fund("C",6),d=fund("D",4);
 const invalid=[fund("TOO-EXTENDED",20,{overextended:true}),fund("LOW-LIQUID",20,{turnover:100}),fund("LOW-AMPLITUDE",20,{volatility:12}),{...fund("ARCHIVED",20),archived:true},{...fund("STALE",20),latest:"2026-12-22"},{...fund("BAD-QUALITY",20),quality:{large_raw_moves:1}},{...fund("UNKNOWN",20),first_observed_at:null}];
 const duplicate={...fund("A-DUP",9),isin:a.isin};
 const snapshot={updated_at,cutoff:"2026-12-25",operational:false,source_quality:"research_only",funds:[d,...invalid,c,duplicate,b,a],sectors:[]};
 const status={strategy:"sector_dynamic",operational:false,state:"active",watch_updated_at:updated_at};
 const top=B.researchTop3(snapshot,status,now);
 assert.deepEqual(top.rows.map(x=>x.fund.id),["A","B","C"]);assert.equal(top.horizonSessions,40);
 assert.equal(top.probabilityValidated,false);assert(top.rows.every(x=>x.prob30===null&&x.prob50===null));
 assert.deepEqual(B.researchTop3({...snapshot,funds:[...snapshot.funds].reverse()},status,now).rows.map(x=>x.fund.id),["A","B","C"]);
 assert.equal(B.researchTop3({...snapshot,funds:[d,...invalid]},status,now).rows.length,1);
 assert.equal(B.researchTop3(snapshot,{...status,provider_guard:{resume_after:updated_at}},now).rows.length,0);
 assert.equal(B.researchTop3(snapshot,status,now+19*3600000).rows.length,0);
 assert.equal(B.researchTop3(snapshot,{...status,watch_updated_at:"different"},now).rows.length,0);
 assert.equal(B.researchTop3({...snapshot,offline:true},status,now).rows.length,0);
});

test("voti 1–10 per ETF anche fuori top 3, top settori, niente stime per dati invalidi",()=>{
 const B=require("../docs/boost-filters.js"),now=Date.parse("2026-12-26T16:00:00Z");
 const dt=new Date(now).toISOString(),date="2026-12-23";
 const sectors=[{name:"A",r5:1,r20:2,acc:3,count:2,hype:1,recoveries:0},{name:"B",r5:7,r20:19,acc:18,count:2,hype:1,recoveries:1},{name:"C",r5:4,r20:10,acc:9,count:1,hype:1,recoveries:0},{name:"D",r5:-2,r20:-10,acc:4,count:1,hype:0,recoveries:0},{name:"E",r5:2,r20:6,acc:6,count:1,hype:1,recoveries:0}];
 const fund=(id,r5,more={})=>({id,symbol:id,isin:"synthetic"+id,theme:"B",first_observed_at:dt,latest:date,quality:{large_raw_moves:0},metrics:{date,r5,r20:10,acc:8,rvol:1.5,drawdown:-5,volatility:45,turnover:100000,hype:true,recovery:false,spike:{change:12},overextended:false,...more}});
 const funds=[fund("A",10),fund("B",8),fund("C",6),fund("D",4),fund("weak",-5,{hype:false,volatility:10}),{...fund("invalid",12),quality:{large_raw_moves:2}}];
 const snapshot={updated_at:dt,cutoff:"2026-12-25",operational:false,source_quality:"research_only",funds,sectors};
 const status={strategy:"sector_dynamic",operational:false,state:"active",watch_updated_at:dt};
 const out=B.researchTop3(snapshot,status,now);
 assert.deepEqual(out.rows.map(x=>x.fund.id),["A","B","C"]);
 assert(out.ratings.has("weak"));assert(!out.ratings.get("weak").eligible);assert(!out.ratings.has("invalid"));
 for(const rating of out.ratings.values()){assert(rating.vote>=1&&rating.vote<=10);assert.equal(rating.prob30,null);assert.equal(rating.prob50,null);}
 assert.deepEqual(out.sectorRows.map(x=>x.sector.name),["B","C","E"]);
 assert.deepEqual(B.sectorSort(sectors).map(x=>x.name),["D","A","E","C","B"]);
 assert.equal(sectors[0].name,"A");
 assert.equal(out.sectorRatings.size,5);assert.equal(out.probabilityValidated,false);
 assert.equal(B.researchTop3(snapshot,{...status,offline:true},now).ratings.size,0);
 assert.equal(B.researchTop3(snapshot,{...status,offline:true},now).sectorRows.length,0);
 assert.equal(Object.values(B.RESEARCH_WEIGHTS).reduce((a,b)=>a+b),100);
 assert.equal(Object.values(B.SECTOR_WEIGHTS).reduce((a,b)=>a+b),100);
});
