/* Real-browser test using exclusively synthetic encrypted data. Run with local Chromium and Playwright. */
const {chromium}=require("playwright"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const pass="synthetic-device-test-only-0042",now=new Date().toISOString();
const snapshot={schema:1,project:"etf-scanner",kind:"booster-sector-watch",operational:false,updated_at:now,cutoff:"2026-12-25",source_quality:"research_only",funds:Array.from({length:5},(_,i)=>({id:"fake"+i,symbol:"FAKE"+i,isin:"IE00B4L5Y98"+i,mic:"XMIL",currency:"EUR",name:"Synthetic "+i,theme:"Test",latest:"2026-12-23",close:130,portfolio_closes:[{date:"2026-12-23",price:130}],first_observed_at:now,quality:{large_raw_moves:0},metrics:{date:"2026-12-23",r5:10-i,r20:12,acc:8,rvol:1.5,drawdown:-5,volatility:45,turnover:100000,hype:true,recovery:false,overextended:false,spike:{change:12}}})),attempts:[],active_watch:5,archived_count:0,sectors:[{name:"Energia",r5:6,r20:15,acc:12,count:1,hype:1,recoveries:0},{name:"Difesa",r5:1,r20:5,acc:3,count:1,hype:0,recoveries:1},{name:"Spazio",r5:3,r20:6,acc:7,count:1,hype:1,recoveries:0},{name:"Robotica",r5:-2,r20:-4,acc:2,count:1,hype:0,recoveries:0}],news:{items:[],status:{}}};
const envelope=JSON.parse(execFileSync("python",["-c","import json,sys; from data_vault import seal; print(json.dumps(seal(json.loads(sys.argv[1]),sys.argv[2])))",JSON.stringify(snapshot),pass],{encoding:"utf8"}));
const fixtures={"sparcero-status.json":{schema:1,provider:"Sparcero",collection_mode:"raw_research_archive",operational:false,state:"active",strategy:"sector_dynamic",watch_available:true,updated_at:now,watch_updated_at:now},"market.json":{schema:1,project:"etf-scanner",funds:[],attempts:[],private_available:false},"booster-watch.sealed.json":envelope};
const root=path.resolve(__dirname,"../docs"),mime={".js":"application/javascript",".json":"application/json",".html":"text/html",".css":"text/css",".png":"image/png"};
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,"http://127.0.0.1").pathname.slice(1)||"index.html";
 if(fixtures[name]){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(fixtures[name]));}
 const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader("Content-Type",mime[path.extname(name)]||"application/octet-stream");res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const url="http://127.0.0.1:"+server.address().port+"/";
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:["--no-sandbox"]});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"}),page=await context.newPage(),errors=[];
 page.on("pageerror",e=>{errors.push(e.message);console.error("Synthetic browser page error:",e.message);});
 const locked=async p=>p.getByRole("heading",{name:"Sblocca il radar ETF"}).waitFor();
 const unlocked=async p=>p.getByRole("heading",{name:"Radar delle opportunità"}).waitFor();
 const unlock=async(p,password,remember)=>{
  await p.getByRole("button",{name:"Sblocca archivio",exact:true}).first().click();
  await p.locator("#vault-pass").fill(password);
  if(remember)await p.getByRole("checkbox",{name:/Ricorda questo dispositivo/}).check();
  await p.locator("#vault-form button[type=submit]").click();
 };
 await page.goto(url);await locked(page);
 await unlock(page,"wrong-synthetic-password-0000",true);
 await page.getByText("Sblocco non riuscito:",{exact:false}).waitFor();assert.equal(await page.evaluate(()=>ETFVault.restore()),null);
 await page.getByRole("button",{name:"Chiudi",exact:true}).click();
 await unlock(page,pass,false);await unlocked(page);
 assert.equal(await page.locator(".top3-card:visible").count(),3);
 assert.equal(await page.locator(".theme-card:visible").count(),3);
 assert.equal(await page.locator(".research-gauge:visible").count(),6);
 await page.getByRole("button",{name:"Analisi e catalizzatori",exact:true}).first().click();
 await page.getByRole("heading",{name:"Catalizzatori da verificare"}).waitFor();
 assert(await page.getByText("Nessun catalizzatore fondamentale confermato.",{exact:false}).count());
 await page.getByRole("button",{name:"Chiudi",exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await page.locator(".sector-card:visible").count(),3);
 await page.locator("#sector-explore > summary").click();
 assert(await page.locator(".sector-card:visible").count()>3);
 await page.locator("#sector-explore > summary").click();
 assert.equal(await page.locator(".sector-card:visible").count(),3);
 assert.equal(await page.evaluate(()=>ETFVault.restore()),null);
 await page.reload();await locked(page);
 await unlock(page,pass,true);await unlocked(page);assert.equal(await page.getByText(/Dispositivo ricordato fino al/).count(),1);
 assert.equal(await page.evaluate(()=>Object.values(localStorage).some(x=>x.includes("synthetic-device-test-only-0042"))),false);
 await page.reload();await unlocked(page);
 // Record a real (synthetic fixture) acquisition, partial sale and fundamental review.
 await page.locator(".top3-card").first().getByRole("button",{name:"Apri scheda"}).click();
 await page.locator("#dialog").getByRole("button",{name:"Acquistato",exact:true}).click();
 await page.locator("#real-date").fill("2026-12-23");
 await page.locator("#real-price").fill("100");await page.locator("#real-qty").fill("10");await page.locator("#real-fee").fill("5");
 await page.getByRole("button",{name:"Registra acquisto"}).click({noWaitAfter:true});
 await page.getByRole("button",{name:"Venduto",exact:true}).waitFor({timeout:10000}).catch(async e=>{console.error("Synthetic buy result:",await page.evaluate(()=>({dialog:document.querySelector("#dialog").open,html:document.querySelector("#dialog-content").innerText,toast:document.querySelector("#toast").textContent,invalid:[...document.querySelectorAll("#real-buy-form :invalid")].map(x=>[x.name,x.validationMessage]),busy:realBusy,book:realBook?.lots.length})));throw e;});
 assert(await page.locator("#dialog").getByText("Strategia di uscita",{exact:true}).count());
 assert(await page.locator("#dialog").getByText(/Presa di profitto da valutare/).count());
 assert.equal(await page.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem(ETFReal.KEY))).includes("FAKE0")),false);
 await page.getByRole("button",{name:"Venduto",exact:true}).click();
 await page.locator("#real-price").fill("130");await page.locator("#real-qty").fill("4");await page.locator("#real-fee").fill("3");
 await page.getByRole("button",{name:"Registra vendita"}).click({noWaitAfter:true});
 await page.getByRole("heading",{name:"Vendite registrate"}).waitFor();
 await page.getByRole("button",{name:"Registra verifica"}).click();
 await page.locator('#real-check-form select[name="status"]').selectOption("worsened");
 await page.locator('#real-check-form input[name="source"]').fill("synthetic-source");
 await page.locator('#real-check-form textarea[name="note"]').fill("synthetic-deterioration");
 await page.locator('#real-check-form button[type=submit]').click({noWaitAfter:true});
 await page.locator("#dialog").getByText("PERICOLO · Valuta uscita",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Chiudi",exact:true}).click();
 await page.locator(".real-card").waitFor();
 assert.equal(await page.evaluate(()=>Object.values(localStorage).some(x=>x.includes("synthetic-deterioration"))),false);
 await page.reload();await unlocked(page);await page.locator(".real-card").waitFor();
 const another=await context.newPage();await another.goto(url);await unlocked(another);
 const isolated=await browser.newContext();const other=await isolated.newPage();await other.goto(url);await locked(other);await isolated.close();
 await page.getByRole("button",{name:"Blocca archivio",exact:true}).first().click();await locked(page);await locked(another);
 assert.equal(await page.locator(".real-card").count(),0);
 assert.equal(await another.locator(".real-card").count(),0);
 assert.equal(await page.evaluate(()=>realBook),null);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(ETFReal.KEY)).format), "AES-256-GCM/PBKDF2-SHA256/real-booster-v1");
 await page.reload();await locked(page);assert.equal(await page.evaluate(()=>ETFVault.restore()),null);
 await unlock(page,pass,true);await unlocked(page);
 // Expire the local record, then simulate opening again.
 await page.evaluate(async()=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open("etf-scanner-device-v1",1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});await new Promise((ok,no)=>{const tx=db.transaction("unlock","readwrite"),s=tx.objectStore("unlock"),r=s.get("current");r.onsuccess=()=>{const v=r.result;v.expires=Date.now()-1;s.put(v,"current");};tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});db.close();});
 await page.reload();await locked(page);assert.equal(await page.evaluate(()=>ETFVault.restore()),null);
 assert.deepEqual(errors,[]);await context.close();console.log("Browser mobile: password errata, opt-in, riapertura, isolamento, blocco tra schede, scadenza verificati.");
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
