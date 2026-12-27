/* Lightweight static render check; not a substitute for real browser testing. */
const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const ETF=require("../docs/engine.js");
const ETFVirtual=require("../docs/virtual.js");
const ETFBoost=require("../docs/boost-filters.js");
const ETFReal=require("../docs/real-portfolio.js");
const elements=new Map(),storage=new Map();
const el=s=>{if(!elements.has(s))elements.set(s,{innerHTML:"",textContent:"",className:"",hidden:false,classList:{toggle(){}},addEventListener(){},setAttribute(){},removeAttribute(){}});return elements.get(s)};
const ctx=vm.createContext({ETF,ETFVirtual,ETFBoost,ETFReal,Intl,Date,JSON,Number,Math,URL,setTimeout,clearTimeout,setInterval:()=>0,console,
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 document:{querySelector:el,querySelectorAll:()=>[],body:el("body"),addEventListener(){}},
 window:{addEventListener(){},scrollTo(){}},navigator:{},location:{protocol:"http:"},
 fetch:async()=>({ok:true,json:async()=>({project:"etf-scanner",schema:1,updated_at:null,benchmark:"SWDA.MI",funds:[],attempts:[]}),headers:{get:()=>null}})});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../docs/real-portfolio-ui.js"),"utf8"),ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,"../docs/app.js"),"utf8"),ctx);
test("tutte le schermate generano HTML in condizioni reali e demo",async()=>{
 await new Promise(r=>setImmediate(r));
 assert(el("#view").innerHTML.includes("Opportunità BOOST"));
 const tabs=["pac","scanner","virtual","portfolio","market","backtest","history","alerts","settings"];
 for(const tab of tabs){vm.runInContext("changeTab("+JSON.stringify(tab)+")",ctx);assert(el("#view").innerHTML.includes("<h1>"));}
 vm.runInContext("showDemo()",ctx);
 for(const tab of tabs){vm.runInContext("changeTab("+JSON.stringify(tab)+")",ctx);assert(el("#view").innerHTML.includes("<h1>"));}
 vm.runInContext("changeTab('pac')",ctx);assert(el("#view").innerHTML.includes("DEMO-WORLD"));
 assert(el("#banner").innerHTML.includes("Modalità dimostrativa"));
 vm.runInContext("showDemo()",ctx);assert(!el("#view").innerHTML.includes("DEMO-WORLD"));
});
test("escape HTML per stringhe di provenienza esterna",()=>assert.equal(vm.runInContext("esc('<img onerror=alert(1)>')",ctx),"&lt;img onerror=alert(1)&gt;"));
test("scansione del 20 dicembre: solo storico, nessuna classifica e rotazione sospesa",()=>{
 vm.runInContext(`demoMode=false; market={benchmark:"SWDA.MI",requested_symbols:{"SWDA.MI":"Azionario globale","AGGH.MI":"Obbligazionario","XEON.MI":"Monetario","VUAA.MI":"USA","XNAS.MI":"Tecnologia / Nasdaq","EIMI.MI":"Emergenti","URNU.MI":"Energia / uranio","JEDI.MI":"Spazio","XDWF.MI":"Finanziari"},attempts:[],funds:[]}; const staleFixture=ETF.demo().funds[0].bars; for(const [symbol,category] of Object.entries(market.requested_symbols)){const stored=["SWDA.MI","AGGH.MI","XEON.MI"].includes(symbol);market.attempts.push({symbol,status:stored?"stale":"error"});if(stored)market.funds.push({symbol,category,source:"Yahoo Finance",status:"stale",bars:staleFixture});} rebuild();changeTab('scanner')`,ctx);
 const html=el("#view").innerHTML;assert(html.includes("Nessuna opportunità verificata"));assert(html.includes("0/6 ETF BOOST confrontabili"));assert(!html.includes('class="fund-card boost-card"'));assert(html.includes("Solo storico"));assert(html.includes("AGGH.MI"));assert(html.includes("XEON.MI"));
 vm.runInContext("changeTab('market')",ctx);assert(el("#view").innerHTML.includes("Rotazione sospesa"));
});

test("virtuale reale in attesa, demo separata e configurabile",()=>{
 vm.runInContext("demoMode=false;vaultPassphrase='';publicMarket={private_available:false};changeTab('virtual')",ctx);
 assert(el("#view").innerHTML.includes("In attesa dell’archivio privato"));assert(!el("#view").innerHTML.includes("DEMO-"));
 vm.runInContext("showDemo();changeTab('virtual')",ctx);
 const html=el("#view").innerHTML;assert(html.includes("Storico operazioni"));assert(html.includes("virtual-demo-form"));assert(html.includes("DEMO-"));
 vm.runInContext("showDemo();changeTab('virtual')",ctx);assert(!el("#view").innerHTML.includes("DEMO-"));
});


test("raccolta sospesa: banner esplicito, archivio ancora sbloccabile, nessun fondo fresco",()=>{
 vm.runInContext(`demoMode=false;feedPolicy={state:"awaiting_authorization"};publicMarket={private_available:true};market={benchmark:"A.MI",attempts:[],funds:[{symbol:"A.MI",status:"ok",source:"Yahoo Finance",bars:ETF.demo().funds[0].bars}]};rebuild();changeTab('pac')`,ctx);
 assert(el("#banner").innerHTML.includes("Raccolta sospesa"));
 assert(el("#banner").innerHTML.includes("Sblocca archivio"));
 assert.equal(vm.runInContext("Object.values(funds).some(f=>f.fresh)",ctx),false);
});

test("nuova shortlist in demo, diagnostica e confronto storico dichiarati sintetici",()=>{
 vm.runInContext("demoMode=false;showDemo();changeTab('scanner')",ctx);
 let html=el("#view").innerHTML;
 assert(html.includes("Score opportunità"));assert(html.includes("Accelerazione relativa"));assert(html.includes("Simulazione"));
 assert.equal((html.match(/class="fund-card boost-card"/g)||[]).length,2);
 vm.runInContext("boostReplay=ETFBoost.replay(ETF,ETF.demo(),{demo:true});render()",ctx);
 html=el("#view").innerHTML;assert(html.includes("SERIE SINTETICHE"));assert(html.includes("Precedente"));assert(html.includes("Nuovo"));
 vm.runInContext("showDemo();changeTab('scanner')",ctx);
 assert(!el("#view").innerHTML.includes("SERIE SINTETICHE"));
});

test("Sparcero: progresso grezzo separato da Yahoo, nessuna promozione",()=>{
 vm.runInContext(`demoMode=false;feedPolicy={state:"awaiting_authorization"};sparceroStatus={schema:1,provider:"Sparcero",collection_mode:"raw_research_archive",state:"active",operational:false,updated_at:new Date().toISOString(),catalogue:3065,attempted_distinct:60,stored_histories:58,bars_total:19000,calendar_pass_at_collection:45,venues:{XMIL:{stored_histories:50,catalogue:50},XETR:{stored_histories:8,catalogue:3015}}};rebuild();changeTab("scanner")`,ctx);
 const html=el("#view").innerHTML;assert(html.includes("Raccolta automatica Sparcero"));assert(html.includes("Storici cifrati"));assert(html.includes("Market data by Sparcero"));
 assert(html.includes("Nessuna opportunità verificata"));assert(el("#banner").innerHTML.includes("Segnali finanziari sospesi"));
 assert.equal(vm.runInContext("Object.values(funds).some(f=>f.fresh)",ctx),false);
 vm.runInContext("sparceroStatus=null",ctx);
});

test("radar settoriale: cifrato, osservazioni e scenari non operativi",()=>{
 vm.runInContext(`demoMode=false;vaultPassphrase="";researchWatch=null;sparceroStatus={strategy:"sector_dynamic",reference_count:50,dynamic_count:98,daily_target:148,daily_attempted:60,daily_stored:59,updated_at:new Date().toISOString(),watch_available:true};changeTab("scanner")`,ctx);
 assert(el("#view").innerHTML.includes("Sblocca il radar ETF"));
 assert(el("#view").innerHTML.includes("Candidati dinamici"));
 vm.runInContext(`vaultPassphrase="test-only";researchWatch={updated_at:new Date().toISOString(),active_watch:1,funds:[{id:"research1",symbol:"TEST",name:"Test ETF",theme:"Energia",state:"Osservazione",first_observed_at:"2026-12-26T14:00:00Z",reference_close:100,chart:[{date:"2026-12-23",r:0}],metrics:{r5:5,hype:true}}],sectors:[],news:{items:[],status:{}}};changeTab("scanner")`,ctx);
 assert(el("#view").innerHTML.includes("Radar delle opportunità"));
 assert(el("#view").innerHTML.includes("TEST"));
 assert(el("#view").innerHTML.includes("Ingressi verificati"));
 assert(vm.runInContext("sectorChart(researchWatch.funds[0])",ctx).includes("un solo punto"));
 assert(vm.runInContext("sectorScenario(researchWatch.funds[0])",ctx).includes("Non validato"));
 vm.runInContext("researchWatch=null;vaultPassphrase='';sparceroStatus=null",ctx);
});

test("radar: tre sole schede nella vista principale; lista completa richiudibile",()=>{
 vm.runInContext(`demoMode=false;vaultPassphrase="synthetic";const topNow=new Date().toISOString();
 sparceroStatus={strategy:"sector_dynamic",state:"active",operational:false,watch_updated_at:topNow,updated_at:topNow,watch_available:true};
 researchWatch={source_quality:"research_only",operational:false,cutoff:"2026-12-25",updated_at:topNow,active_watch:5,sectors:[{name:"Energia",r5:6,r20:15,acc:12,count:1,hype:1,recoveries:0},{name:"Difesa",r5:1,r20:5,acc:3,count:1,hype:0,recoveries:1},{name:"Spazio",r5:3,r20:6,acc:7,count:1,hype:1,recoveries:0},{name:"Robotica",r5:-2,r20:-4,acc:2,count:1,hype:0,recoveries:0}],funds:Array.from({length:5},(_,i)=>({id:"test"+i,symbol:"FAKE"+i,isin:"fake"+i,name:"Synthetic "+i,theme:"Test",first_observed_at:topNow,latest:"2026-12-23",quality:{large_raw_moves:0},metrics:{date:"2026-12-23",r5:10-i,r20:12,acc:8,rvol:1.5,drawdown:-5,volatility:45,turnover:100000,hype:true,recovery:false,overextended:false,spike:{change:12}}}))};changeTab("scanner")`,ctx);
 const html=el("#view").innerHTML,main=html.split('<details id="sector-explore"')[0];
 assert.equal((main.match(/top3-card/g)||[]).length,3);assert(!main.includes("FAKE3"));assert(!main.includes("FAKE4"));
 assert(main.includes("Probabilità +30%"));assert(main.includes("Probabilità +50%"));assert(main.includes("N/D"));
 assert(html.includes('<details id="sector-explore" class="panel">'));assert(html.includes("FAKE4"));
 assert.equal((main.match(/theme-card/g)||[]).length,3);assert.equal((main.match(/research-gauge/g)||[]).length,6);
 assert(main.includes("Analisi e catalizzatori"));assert(main.includes("Voto tecnico"));
 const table=html.split('<details id="sector-explore"')[1].split('</table>')[0];
 assert(table.indexOf("Robotica")<table.indexOf("Difesa"));assert(table.indexOf("Difesa")<table.indexOf("Spazio"));assert(table.indexOf("Spazio")<table.indexOf("Energia"));
 assert(vm.runInContext('sectorContext("Spazio",researchWatch)',ctx).includes("ipotesi di ricerca"));
 assert(!vm.runInContext('sectorContext("Spazio",researchWatch)',ctx).includes("notizia confermata"));
 
 vm.runInContext("sparceroStatus.offline=true;render()",ctx);
 assert.equal((el("#view").innerHTML.match(/top3-card/g)||[]).length,0);
 vm.runInContext("sparceroStatus=null;researchWatch=null;vaultPassphrase=''",ctx);
});
