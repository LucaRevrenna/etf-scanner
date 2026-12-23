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
