"use strict";
const $=s=>document.querySelector(s), view=$("#view");
const E=ETF, B=ETFBoost, V=ETFVirtual, KEY="etf-scanner-v010", DEMOKEY=KEY+"-demo";
const esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const number=(x,d=1)=>Number.isFinite(x)?x.toLocaleString("it-IT",{minimumFractionDigits:d,maximumFractionDigits:d}):"—";
const money=x=>Number.isFinite(x)?x.toLocaleString("it-IT",{style:"currency",currency:"EUR"}):"—";
const percent=x=>Number.isFinite(x)?(x>0?"+":"")+number(x)+"%":"—";
const color=x=>Number.isFinite(x)?(x>=0?"positive":"negative"):"";
const defaults=()=>({holdings:[],settings:{monthly:500,available:500,daysLeft:15,threshold:65,mode:"optimized",rate:.19,minFee:2.95,maxFee:19,theme:"light"},history:[],imports:[],notes:"",evidence:{},virtualDemo:V.settings()});
const jsonSafe=(x)=>JSON.stringify(x,null,2);
function safeState(x){
 const d=defaults();if(!x||typeof x!=="object")return d;
 const set=x.settings||{};
 const bounded=(v,f,a,b)=>typeof v==="number"&&Number.isFinite(v)?Math.max(a,Math.min(b,v)):f;
 const s=d.settings;
 for(const [k,a,b] of [["monthly",0,1e8],["available",0,1e8],["daysLeft",0,60],["threshold",45,95],["rate",0,10],["minFee",0,100],["maxFee",0,1000]])s[k]=bounded(set[k],s[k],a,b);
 s.maxFee=Math.max(s.maxFee,s.minFee);s.mode=["optimized","dynamic","traditional"].includes(set.mode)?set.mode:s.mode;s.theme=set.theme==="dark"?"dark":"light";
 const seen=new Set();
 if(Array.isArray(x.holdings))for(const h of x.holdings.slice(0,200)){
  const symbol=String(h.symbol||"").toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9.=-]{0,29}$/.test(symbol)||seen.has(symbol))continue;
  seen.add(symbol);d.holdings.push({symbol,qty:bounded(h.qty,0,0,1e9),cost:bounded(h.cost,0,0,1e9),target:bounded(h.target,0,0,100),commissionFree:h.commissionFree===true});
 }
 if(Array.isArray(x.history))d.history=x.history.slice(-300).filter(h=>h&&typeof h.at==="string"&&Array.isArray(h.rows));
 if(Array.isArray(x.imports))d.imports=x.imports.slice(0,20).filter(f=>f&&typeof f.symbol==="string"&&E.validBars(f.bars)).map(f=>({...f,source:"CSV importato",status:"import",verified_at:null}));
 d.virtualDemo=V.settings(x.virtualDemo||{});
 d.evidence=B.safeEvidence(x.evidence);
 d.notes=typeof x.notes==="string"?x.notes.slice(0,10000):"";
 return d;
}
function readLocal(k){try{return safeState(JSON.parse(localStorage.getItem(k)||"null"));}catch{return defaults();}}
let demoMode=false, state=readLocal(KEY), market={funds:[],attempts:[],benchmark:"SWDA.MI",updated_at:null}, funds={}, tab="scanner", backSymbol="", backYears=3, backResult=[], backBenchmark="", pickerMode="", installEvent=null;
let virtualDemoCache=null,boostReplay=null;
let feedPolicy={state:"awaiting_authorization"},sparceroStatus=null,researchWatch=null,sectorQuery="",sectorShown=12;
const sparceroStarted=()=>sparceroStatus?.collection_mode==="raw_research_archive"&&sparceroStatus?.state!=="waiting_first_run";
const collectionPaused=()=>feedPolicy.state!=="authorized"||publicMarket.provider_guard?.resume_after&&Date.parse(publicMarket.provider_guard.resume_after)>Date.now();
let publicMarket=market,catalog=[],baseCatalog=[],catalogStatus=null,repairValidation=null,universeQuery="",universePage=0,vaultPassphrase="",vaultGeneration=0,rememberUntil=0,rememberTimer=null;
const DEVICE_LOCK_KEY=KEY+"-device-lock";
const archiveAvailable=()=>Boolean(publicMarket.private_available||sparceroStatus?.watch_available);
const catalogSymbol=raw=>catalog.find(f=>f.isin===raw||f.symbol===raw||f.symbol===raw+".MI")?.symbol||raw;
function persist(){try{localStorage.setItem(demoMode?DEMOKEY:KEY,jsonSafe(state));}catch{toast("Memoria locale piena o non disponibile. Esporta il backup.");}}
function toast(message){const t=$("#toast");t.textContent=message;t.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{t.hidden=true;},3500);}
function stat(label,value,sub="",cls=""){return '<div class="stat"><span class="stat-label">'+esc(label)+'</span><span class="value '+cls+'">'+esc(value)+'</span><small>'+esc(sub)+'</small></div>';}
const head=(title,desc,buttons="")=>'<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><div class="actions">'+buttons+'</div></div>';
const btn=(action,label,cls="outline",value="")=>'<button type="button" class="'+cls+'" data-action="'+action+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
const tag=(s)=>'<span class="tag '+esc(s.key)+'">'+esc(s.label)+'</span>';
const meter=(v,cls="")=>'<progress class="meter '+cls+'" max="100" value="'+(Number.isFinite(v)?E.clamp(v):0)+'" aria-label="Score"></progress>';
const trendClass=m=>m?.trendPoor?"risk":m?.pac>=state.settings.threshold?"buy":"wait";
function empty(title,msg,buttons=""){return '<div class="empty"><div class="empty-icon">↗</div><h3>'+esc(title)+'</h3><p>'+esc(msg)+'</p><div class="actions">'+buttons+'</div></div>';}
function rebuild(){
 boostReplay=null;
 const current=demoMode?E.demo():market;
 const items=[...current.funds,...state.imports.filter(x=>!current.funds.some(y=>y.symbol===x.symbol))].filter(x=>x&&typeof x.symbol==="string"&&E.validBars(x.bars));
 const benchmark=items.find(f=>f.symbol===current.benchmark)?.bars||[];
 funds=Object.fromEntries(items.map(f=>{
  const m=E.metrics(f.bars,f.bars.length-1,benchmark);
  return [f.symbol,{...f,m,fresh:demoMode?true:!collectionPaused()&&E.isRecent(f)}];
 }));
 let changed=false;
 for(const h of state.holdings){
  if(funds[h.symbol])continue;
  const mapped=catalogSymbol(h.symbol);if(mapped!==h.symbol&&!state.holdings.some(o=>o!==h&&o.symbol===mapped)){h.symbol=mapped;changed=true;continue;}
  const matches=[...new Map([...catalog,...Object.values(funds)].filter(f=>f.isin===h.symbol).map(f=>[f.symbol,f])).values()];
  if(matches.length===1&&!state.holdings.some(o=>o!==h&&o.symbol===matches[0].symbol)){
    h.symbol=matches[0].symbol;changed=true;
  }
 }
 if(changed)persist();
}
function resolveSymbol(raw){
 const s=raw.trim().toUpperCase();const found=Object.values(funds).find(f=>f.isin===s);
 return found?.symbol||catalogSymbol(s);
}
function changeTab(next){if(!["pac","scanner","virtual","portfolio","market","backtest","history","alerts","settings"].includes(next))return;tab=next;render();if(next==="scanner")$("#tools-menu").open=false;window.scrollTo(0,0);}
function render(){
 document.body.classList.toggle("dark",state.settings.theme==="dark");
 document.querySelectorAll("[data-view]").forEach(b=>{b.classList.toggle("active",b.dataset.view===tab);if(b.dataset.view===tab)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
 const titles={pac:"PAC Optimizer",scanner:"BOOST Scanner",virtual:"Portafoglio virtuale BOOST",portfolio:"Il mio portafoglio",market:"Market Intelligence",backtest:"Backtest e strategie",history:"Storico",alerts:"Avvisi",settings:"Impostazioni"};
 $("#crumb").textContent="Investimenti / "+titles[tab];
 const st=$("#data-status");st.className="status"+(demoMode?" demo":Object.values(funds).some(f=>f.fresh)?" live":"");st.textContent=demoMode?"Dati simulati":Object.values(funds).some(f=>f.fresh)?"Ultima seduta verificata":(publicMarket.collection_totals?.repaired??0)>0?"Prezzi recuperati · in verifica":"Dati da collegare";
 const hasFresh=Object.values(funds).some(f=>f.fresh);
 $("#banner").innerHTML=demoMode?'<div class="notice amber"><div><strong>Modalità dimostrativa</strong>Simulazioni con serie sintetiche, nessun prezzo o segnale reale. Il portafoglio demo è separato.</div>'+btn("demo","Torna ai dati reali","outline small")+'</div>':(!vaultPassphrase&&archiveAvailable()?'<div class="notice"><div><strong>Archivio prezzi cifrato</strong>Decifra i dati su questo dispositivo. Puoi scegliere di ricordare lo sblocco.</div>'+btn("unlock","Sblocca archivio","primary small")+'</div>':!hasFresh?'<div class="notice"><div><strong>Nessuna quotazione verificata disponibile</strong>'+esc(publicMarket.private_available?"Archivio consultabile, ma nessun dato aggiornato valido.":"Raccolta in collaudo: sono pubblicati soltanto catalogo e diagnostica. Attiva l’archivio privato per la raccolta completa.")+'</div><div class="actions">'+(vaultPassphrase?btn("lock","Blocca archivio","outline small"):btn("vaultHelp","Attiva archivio","outline small"))+btn("demo","Prova la demo","secondary small")+'</div></div>':vaultPassphrase?'<div class="notice"><div><strong>Archivio personale sbloccato</strong>I dati sono decifrati localmente.</div>'+btn("lock","Blocca archivio","outline small")+'</div>':"");
 if(!demoMode&&collectionPaused()){
  st.textContent=sparceroStarted()?"Sparcero · solo ricerca":"Raccolta sospesa";
  st.className="status";
  $("#banner").innerHTML='<div class="notice amber"><div><strong>'+(sparceroStarted()?"Segnali finanziari sospesi":"Raccolta sospesa")+'</strong>'+esc(sparceroStarted()?"Gli storici Sparcero alimentano soltanto il radar di ricerca: nessun ingresso, uscita, PAC o simulazione operativa con prezzi non rettificati. Yahoo rimane sospeso.":feedPolicy.state!=="authorized"?"In attesa di autorizzazione del fornitore per la raccolta e conservazione automatica dei prezzi.":"Limite del provider: nuove richieste rinviate.")+' Gli storici già cifrati restano disponibili per consultazione, nessun nuovo segnale.</div><div class="actions">'+(archiveAvailable()?(vaultPassphrase?btn("lock","Blocca archivio","outline small"):btn("unlock","Sblocca archivio","primary small")):"")+btn("demo","Prova la demo","secondary small")+'</div></div>';
 }
 const renderer={pac,scanner,virtual:virtualPortfolio,portfolio,marketPage,market:marketPage,backtest:backtestPage,history:historyPage,alerts,settings:settingsPage}[tab];
 view.innerHTML=renderer();if(tab==="backtest"&&backResult.length)drawChart();
}
function pac(){
 const h=state.holdings, s=state.settings,p=E.plan(h,funds,s);
 const shown=demoMode?"Esempio simulato":"Stima a prezzi di chiusura";
 const rows=p.rows.map(r=>'<tr><td><b>'+esc(r.symbol)+'</b><span class="cell-name">'+esc(r.fund?.name||"In attesa di identificazione")+'</span></td><td><div class="meter-label"><span>'+esc(r.fund?.fresh&&r.m?number(r.m.pac,0)+"/100":"—")+'</span></div>'+meter(r.fund?.fresh?r.m?.pac:null,trendClass(r.m))+'</td><td>'+tag(r.sig)+'</td><td>'+number(r.goal*100,1)+'%</td><td><b>'+money(r.amount)+'</b><span class="cell-name">'+number(r.qtySuggested,0)+' quote</span></td><td>'+btn("details","Analisi","outline small",r.symbol)+'</td></tr>').join("");
 const allocation=p.rows.filter(r=>r.amount>0);
 const config='<form id="pac-form" class="form-grid"><div class="field"><label for="monthly">Budget mensile (€)</label><input id="monthly" name="monthly" type="number" min="0" max="100000000" step="1" value="'+s.monthly+'" required></div><div class="field"><label for="available">Disponibile ora (€)</label><input id="available" name="available" type="number" min="0" max="100000000" step="0.01" value="'+s.available+'" required></div><div class="field"><label for="daysLeft">Giorni alla scadenza</label><input id="daysLeft" name="daysLeft" type="number" min="0" max="60" step="1" value="'+s.daysLeft+'" required></div><div class="field"><label for="threshold">Soglia PAC Score</label><input id="threshold" name="threshold" type="number" min="45" max="95" step="1" value="'+s.threshold+'" required></div><div class="field span2"><label for="mode">Strategia</label><select name="mode" id="mode">'+[["optimized","PAC ottimizzato"],["traditional","PAC tradizionale"],["dynamic","PAC dinamico"]].map(([k,l])=>'<option value="'+k+'" '+(s.mode===k?"selected":"")+'>'+l+'</option>').join("")+'</select></div><button class="primary span2" type="submit">Ricalcola piano</button></form>';
 return head("PAC Optimizer","Valuta il momento di acquisto degli ETF che hai scelto.",btn("add","＋ Aggiungi ETF","primary")+btn("copy","Copia analisi"))+
 '<div class="stats">'+stat("Budget disponibile",money(p.budget),"Liquidità impostata")+stat("Acquisti stimati",money(p.invested),shown,p.invested?"positive":"")+stat("Da conservare",money(p.remaining),"Non investita nel piano")+stat("ETF monitorati",h.length, p.rows.filter(r=>r.fund?.fresh).length+" con dati aggiornati")+'</div>'+
 '<div class="main-grid"><div><div class="panel"><div class="panel-head"><div><h2>Finestra di acquisto</h2><p>Score, stato, peso obiettivo e stima di acquisto</p></div>'+btn("record","Salva fotografia","outline small")+'</div>'+
 (h.length?'<div class="table-wrap"><table><thead><tr><th>ETF</th><th>PAC Score</th><th>Stato</th><th>Target</th><th>Importo</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="message">Il piano alloca solo la quota di budget destinata agli ETF idonei. '+(p.complete?"Tiene conto anche delle posizioni.":"Valori incompleti: pesi applicati al budget, non ribilanciamento completo.")+' Identità UCITS e disponibilità Fineco vanno confermate.</div>':empty("Aggiungi i tuoi ETF","Inserisci ticker (es. SWDA.MI) o ISIN per monitorare il portafoglio. I dati personali restano nel browser.",btn("add","Aggiungi il primo ETF","primary")))+'</div>'+
 '<div class="panel"><div class="panel-head"><div><h2>Ripartizione del budget</h2><p>Importi comprensivi di commissione stimata</p></div><b>'+money(p.estimatedFees)+' costi</b></div>'+
 (allocation.length?allocation.map(r=>'<div class="row split"><b>'+esc(r.symbol)+'</b><b>'+money(r.amount)+'</b></div>'+meter(p.budget?r.amount/p.budget*100:0)).join(""):"<p class='muted'>Nessun acquisto stimato.</p>")+'<div class="row split"><span>Liquidità residua</span><b>'+money(p.remaining)+'</b></div>'+meter(p.budget?p.remaining/p.budget*100:0,"wait")+'</div></div><div><div class="panel"><div class="panel-head"><div><h2>Configura il PAC</h2><p>Modifica i parametri, poi ricalcola</p></div></div>'+config+'<div class="gap"></div><p class="tiny">Giorni alla scadenza: parametro manuale per questa versione. Il sistema non trasferisce denaro, non esegue ordini e non scala automaticamente il budget.</p></div><div class="panel"><h2>Come leggere il punteggio</h2><p class="tiny">Il PAC Score combina condizioni tecniche, non stima la probabilità di guadagno.</p><div class="row split">'+tag({key:"buy",label:"Finestra candidata"})+'<b>≥ '+s.threshold+'</b></div><div class="gap"></div><div class="row split">'+tag({key:"watch",label:"In osservazione"})+'<b>'+Math.max(0,s.threshold-15)+'–'+(s.threshold-1)+'</b></div><div class="gap"></div><div class="row split">'+tag({key:"risk",label:"Trend debole"})+'<span class="tiny">Sospeso</span></div><details><summary>Componenti del PAC Score</summary>'+["Correzione dai massimi · 30%","RSI · 25%","Trend a 200 sedute · 20%","Recupero recente · 15%","Volatilità · 10%"].map(x=>'<p class="tiny">'+x+'</p>').join("")+'</details></div></div></div>';
}
function virtualBook(){
 if(demoMode){
  const cfg=V.settings(state.virtualDemo);const key=JSON.stringify(cfg);
  if(!virtualDemoCache||virtualDemoCache.key!==key)virtualDemoCache={key,p:V.demoReplay(cfg)};
  return virtualDemoCache.p;
 }
 return vaultPassphrase&&market.virtual_boost?.schema===1&&market.virtual_boost?.mode==="paper"?market.virtual_boost:null;
}
function virtualChart(points){
 const data=points.filter(p=>Number.isFinite(p.value)).slice(-260);
 if(data.length<2)return '<p class="muted">Il grafico apparirà dopo almeno due sedute valorizzate.</p>';
 const lo=Math.min(...data.map(x=>x.value)),hi=Math.max(...data.map(x=>x.value)),range=hi-lo||1;
 const ys=v=>170-(v-lo)/range*142;
 const line=data.map((p,i)=>(45+i/(data.length-1)*610).toFixed(2)+','+ys(p.value).toFixed(2)).join(' ');
 return '<svg class="chart virtual-chart" viewBox="0 0 700 205" role="img" aria-label="Andamento del capitale virtuale"><line x1="45" y1="170" x2="655" y2="170" stroke="currentColor" opacity=".2"/><polyline points="'+line+'" fill="none" stroke="#15917c" stroke-width="2.7"/><text x="45" y="16" fill="currentColor" font-size="12">'+esc(money(hi))+'</text><text x="45" y="187" fill="currentColor" font-size="12">'+esc(data[0].date)+'</text><text x="655" y="187" text-anchor="end" fill="currentColor" font-size="12">'+esc(data.at(-1).date)+'</text><text x="655" y="16" text-anchor="end" fill="currentColor" font-size="12">'+esc(money(data.at(-1).value))+'</text></svg>';
}
function virtualPortfolio(){
 const book=virtualBook(),cfg=book?.config||V.settings(),publicStatus=publicMarket.virtual_boost_status?.state;
 const lead=head("Portafoglio virtuale BOOST",demoMode?"Simulazione su dati sintetici · separata dai dati reali":"Paper trading automatico dei candidati BOOST · nessun ordine reale",book?btn("virtualExport","Esporta operazioni")+btn("refresh","Aggiorna","primary"):btn("refresh","Aggiorna","primary"));
 const rule='<div class="panel"><div class="panel-head"><div><h2>Regole della simulazione</h2><p>Acquisti alla prossima apertura dopo un segnale BOOST idoneo</p></div><span class="tag watch">Trailing '+number(cfg.trailingPct,0)+'%</span></div><div class="stats">'+stat("Capitale iniziale",money(cfg.initialCapital),"Solo virtuale")+stat("Per operazione",money(cfg.orderBudget),"Budget comprensivo di costi")+stat("Nuovi segnali al giorno",number(cfg.maxNew,0),"Priorità per BOOST Score")+stat("Commissioni",number(cfg.commission.rate*100,2)+"% ",money(cfg.commission.min)+" – "+money(cfg.commission.max))+'</div><p class="tiny">Quote intere, una posizione per ISIN, liquidità finita. Trailing stop calcolato sul massimo di chiusura osservato: vendita alla prossima apertura verificata, non garantita al prezzo di stop. Dividendi, imposte e slippage non inclusi; rettifiche non confermate sospendono la posizione. Nessun acquisto retroattivo.</p></div>';
 if(!book)return lead+'<div class="panel">'+empty(publicMarket.private_available?(vaultPassphrase?"Portafoglio in preparazione":"Sblocca il portafoglio virtuale"):"In attesa dell’archivio privato",publicStatus==="error"?"Il simulatore ha rilevato un errore; la raccolta prezzi prosegue.":publicMarket.private_available?"La simulazione automatica sarà disponibile dopo la prima scansione con il nuovo motore e dati verificati.":"La raccolta pubblica conserva solo la diagnostica: attiva l’archivio cifrato per registrare gli acquisti simulati ad ogni scansione, anche a PC spento.",(publicMarket.private_available?(vaultPassphrase?btn("refresh","Rileggi archivio","primary"):btn("unlock","Sblocca archivio","primary")):btn("vaultHelp","Attiva archivio","primary"))+btn("demo","Prova la demo"))+'</div>'+rule;
 const s=V.summary(book),stale=!demoMode&&(collectionPaused()||publicMarket.offline||publicStatus==="error"||market.updated_at!==publicMarket.updated_at);
 const current=s.current&&!stale,pc=percent(s.returnPct),pnl=s.profit;
 const note=demoMode?"Risultati dimostrativi · storico sintetico":stale?"Ultimo archivio disponibile · non aggiornato":book.status==="waiting_data"?"In attesa di dati originali verificati":book.status==="waiting_coverage"?"Nuovi acquisti sospesi: copertura BOOST insufficiente":"Simulazione attiva";
 const positions=book.positions.map(x=>'<tr><td><b>'+esc(x.symbol)+'</b><span class="cell-name">'+esc(x.entryDate)+' · score '+number(x.score,0)+'</span></td><td>'+number(x.qty,0)+'</td><td>'+money(x.entryPrice)+'</td><td>'+money(x.mark)+'<span class="cell-name">'+esc(x.markDate)+(x.blocked?' · '+esc(x.blocked):'')+'</span></td><td>'+money(x.peak*(1-cfg.trailingPct/100))+'</td><td class="'+color(x.qty*x.mark-x.cost)+'">'+money(x.qty*x.mark-x.cost)+'<span class="cell-name">'+percent((x.qty*x.mark/x.cost-1)*100)+'</span></td></tr>').join("");
 const orders=book.orders.map(x=>'<tr><td><b>'+esc(x.symbol)+'</b></td><td>'+tag({key:x.side==="buy"?"watch":"risk",label:x.side==="buy"?"Acquisto":"Vendita"})+'</td><td>'+esc(x.signalDate)+'</td><td>'+esc(x.dueDate)+'</td><td>'+ (x.side==="buy"?number(x.score,0)+"/100":"Trailing stop")+'</td></tr>').join("");
 const events=book.events.filter(x=>x.type!=="signal").slice(-200).reverse().map(x=>'<tr><td>'+esc(x.date)+'</td><td><b>'+esc(x.symbol)+'</b></td><td>'+esc(x.type==="buy"?"Acquisto":x.type==="sell"?"Vendita":"Annullato")+'</td><td>'+number(x.qty,0)+'</td><td>'+money(x.price)+'</td><td>'+money(x.fee)+'</td><td class="'+color(x.profit)+'">'+money(x.profit)+(Number.isFinite(x.returnPct)?'<span class="cell-name">'+percent(x.returnPct)+'</span>':'')+'</td><td>'+esc(x.reason||("Score "+number(x.score,0)))+'</td></tr>').join("");
 const form=demoMode?'<div class="panel"><h2>Parametri demo</h2><form id="virtual-demo-form" class="form-grid"><div class="field"><label for="virtual-capital">Capitale iniziale (€)</label><input id="virtual-capital" name="capital" type="number" min="100" max="10000000" step="100" value="'+cfg.initialCapital+'" required></div><div class="field"><label for="virtual-budget">Budget per ETF (€)</label><input id="virtual-budget" name="budget" type="number" min="50" max="10000000" step="50" value="'+cfg.orderBudget+'" required></div><div class="field"><label for="virtual-stop">Trailing stop (%)</label><input id="virtual-stop" name="stop" type="number" min="1" max="50" step="1" value="'+cfg.trailingPct+'" required></div><div class="field"><label for="virtual-max">Nuovi ETF al giorno</label><input id="virtual-max" name="maxNew" type="number" min="1" max="20" value="'+cfg.maxNew+'" required></div><button class="primary span2" type="submit">Ricalcola demo</button></form></div>':"";
 return lead+'<div class="panel"><div class="row split"><b>'+esc(note)+'</b><span class="tiny">'+esc(book.lastSession||"Nessuna seduta")+' · Copertura '+number(book.coverage*100,0)+'%</span></div></div>'+
 '<div class="stats">'+stat(current?"Valore portafoglio":"Ultima stima disponibile",money(s.nav),money(cfg.initialCapital)+" iniziali")+stat("Rendimento virtuale",pc,money(pnl)+" P/L",color(pnl))+stat("Liquidità",money(s.cash),"Capitale non investito")+stat("Posizioni aperte",book.positions.length,book.orders.length+" ordini virtuali in attesa")+'</div>'+
 '<div class="stats">'+stat("P/L realizzato",money(s.realized),s.closed+" vendite",color(s.realized))+stat("P/L non realizzato",money(s.unrealized),current?"Posizioni valorizzate":"Ultimi valori noti",color(s.unrealized))+stat("Operazioni in utile",s.winRate===null?"—":number(s.winRate,0)+"%","Su vendite concluse")+stat("Costi simulati",money(s.fees),"Commissioni pagate")+'</div>'+
 '<div class="panel"><h2>Andamento del capitale virtuale</h2>'+virtualChart(book.equity)+'</div>'+
 '<div class="panel"><h2>Posizioni aperte</h2>'+(positions?'<div class="table-wrap"><table><thead><tr><th>ETF / ingresso</th><th>Quote</th><th>Prezzo acquisto</th><th>Ultimo prezzo</th><th>Trailing stop</th><th>P/L</th></tr></thead><tbody>'+positions+'</tbody></table></div>':'<p class="muted">Nessuna posizione virtuale aperta.</p>')+'</div>'+
 '<div class="panel"><h2>Ordini virtuali in attesa</h2>'+(orders?'<div class="table-wrap"><table><thead><tr><th>ETF</th><th>Tipo</th><th>Segnale</th><th>Seduta prevista</th><th>Criterio</th></tr></thead><tbody>'+orders+'</tbody></table></div>':'<p class="muted">Nessun ordine virtuale in attesa.</p>')+'</div>'+
 '<div class="panel"><h2>Storico operazioni</h2>'+(events?'<div class="table-wrap"><table><thead><tr><th>Data</th><th>ETF</th><th>Tipo</th><th>Quote</th><th>Prezzo</th><th>Costi</th><th>P/L</th><th>Motivo</th></tr></thead><tbody>'+events+'</tbody></table></div><p class="tiny">Ultime 200 esecuzioni o annullamenti. Il file esportato include tutti gli eventi.</p>':'<p class="muted">Non ci sono ancora esecuzioni.</p>')+'</div>'+rule+form;
}

function portfolio(){
 const rows=state.holdings.map(h=>{
  const f=funds[h.symbol],m=f?.m,value=m&&f.fresh?h.qty*m.price:null,pl=Number.isFinite(value)&&h.qty>0&&h.cost>0?value-h.qty*h.cost:null;
  return '<tr><td><b>'+esc(h.symbol)+'</b><span class="cell-name">'+esc(f?.isin||"ISIN da verificare")+'</span></td><td>'+number(h.qty,3)+'</td><td>'+money(h.cost)+'</td><td>'+money(value)+'</td><td class="'+color(pl)+'">'+money(pl)+'</td><td>'+number(h.target,1)+'%</td><td>'+btn("edit","Modifica","outline small",h.symbol)+' '+btn("remove","Rimuovi","danger-btn small",h.symbol)+'</td></tr>';
 }).join("");
 const p=E.plan(state.holdings,funds,state.settings);
 return head("Il mio portafoglio","Le posizioni vengono salvate esclusivamente sul dispositivo.",btn("add","＋ Aggiungi ETF","primary")+btn("exportBackup","Backup JSON"))+
 '<div class="stats">'+stat("ETF",state.holdings.length,"Posizioni locali")+stat("Valore noto",p.complete?money(p.totalKnown):"—",p.complete?"Totale ai prezzi disponibili":"Dati incompleti")+stat("Obiettivi",number(state.holdings.reduce((a,h)=>a+h.target,0),1)+"%","Pesi normalizzati nel piano")+stat("Valori aggiornati",p.rows.filter(r=>r.fund?.fresh).length,"Posizioni con data valida")+'</div><div class="panel"><div class="panel-head"><h2>Posizioni</h2></div>'+
 (rows?'<div class="table-wrap"><table><thead><tr><th>Strumento / ISIN</th><th>Quote</th><th>Prezzo medio</th><th>Valore</th><th>P/L nominale</th><th>Target</th><th>Gestisci</th></tr></thead><tbody>'+rows+'</tbody></table></div>':empty("Nessuna posizione","Puoi aggiungere un ETF anche con zero quote, se vuoi iniziare a monitorarlo.",btn("add","Aggiungi ETF","primary")))+'</div><div class="panel"><h2>Protezione dei dati</h2><p class="muted">Il portafoglio, le quantità e gli importi non vengono inviati a GitHub. Se un ETF non è presente nello scanner, puoi esportare soltanto l’elenco dei ticker da aggiungere all’universo pubblico.</p><div class="actions">'+btn("exportSymbols","Esporta solo ticker")+btn("importBackup","Ripristina backup")+'</div></div>';
}
function chartSpark(b){const a=b.slice(-65).map(r=>r[3]);if(a.length<2)return"";let lo=Math.min(...a),hi=Math.max(...a);if(hi===lo)hi=lo+1;const points=a.map((v,i)=>(i/(a.length-1)*250).toFixed(2)+","+(48-(v-lo)/(hi-lo)*40).toFixed(2)).join(" ");return '<svg class="chart" viewBox="0 0 250 54" aria-label="Andamento ultime sedute"><polyline points="'+points+'" fill="none" stroke="'+(a.at(-1)>=a[0]?"#15917c":"#cc7468")+'" stroke-width="2.3"/></svg>';}
function boostState(){return E.boostScreen(funds,demoMode?E.demo():market,{demo:demoMode});}
function opportunityState(b=boostState()){return B.screen(b,funds[demoMode?"DEMO-WORLD":market.benchmark],{demo:demoMode,evidence:state.evidence});}
const pp=x=>Number.isFinite(x)?(x>0?"+":"")+number(x)+" p.p.":"—";
const evidenceId=f=>f.isin||f.symbol;
const evidenceLabels={yes:"Sì",no:"No",positive:"Positivi",neutral:"Neutri",negative:"Negativi"};
const evidenceValue=x=>x.options?(evidenceLabels[x.rec?.value]||"—"):number(x.rec?.value,2);
function portfolioInfo(f){return B.portfolioContext(f,state.holdings,funds,catalog);}
function evidenceSummary(f){const e=f.e;return demoMode?"Dati sintetici":e.missing?e.missing+" verifiche esterne mancanti":e.warnings?e.warnings+" avvertenze dichiarate":"Controlli compilati manualmente";}
function evidenceList(f){
 const e=B.evidenceStatus(state.evidence[evidenceId(f)],f.m?.date||null);
 return '<h3>Verifiche esterne (manuali)</h3><p class="tiny">Compila soltanto dati documentati; nessuna fonte automatica attiva. Le osservazioni scadute non valgono. I dati restano sul dispositivo.</p>'+
 e.items.map(x=>'<div class="alert-item"><div class="row split"><b>'+esc(x.label)+'</b>'+tag({key:x.status==="block"?"risk":x.status==="warning"||x.status==="missing"?"watch":"wait",label:x.status==="missing"?"Non verificato / scaduto":x.status==="block"?"Ostacolo dichiarato":x.status==="warning"?"Attenzione":"Dichiarato"})+'</div>'+(x.rec?'<p class="tiny">'+esc(evidenceValue(x))+' · '+esc(x.rec.date)+' · '+esc(x.rec.source)+'</p>':'')+btn("editEvidence","Inserisci / modifica","outline small",f.symbol+"|"+x.key)+'</div>').join("");
}
function editEvidence(symbol,key){
 if(demoMode)return;const f=funds[symbol],field=B.evidenceFields.find(x=>x.key===key);if(!f||!field)return;
 const rec=state.evidence[evidenceId(f)]?.[key],value=rec?.value;
 const input=field.options?'<select id="ev-value" name="value" required><option value="">Seleziona</option>'+field.options.map(o=>'<option value="'+o+'" '+(o===value?"selected":"")+'>'+esc(evidenceLabels[o])+'</option>').join("")+'</select>':'<input id="ev-value" name="value" type="number" step="any" min="'+(field.min??0)+'" max="'+field.max+'" required value="'+esc(value??"")+'">';
 dialog('<h2>'+esc(field.label)+'</h2><p class="muted">'+esc(f.symbol)+'</p><form id="evidence-form" class="form-grid"><input type="hidden" name="symbol" value="'+esc(symbol)+'"><input type="hidden" name="key" value="'+esc(key)+'"><div class="field span2"><label for="ev-value">Valore</label>'+input+'</div><div class="field span2"><label for="ev-date">Data di riferimento del dato</label><input id="ev-date" name="date" type="date" required value="'+esc(rec?.date||f.m?.date||"")+'"></div><div class="field span2"><label for="ev-source">Fonte precisa (es. pagina emittente, listino o Fineco)</label><input id="ev-source" name="source" required maxlength="500" value="'+esc(rec?.source||"")+'"></div><button class="primary span2" type="submit">Salva dato locale</button></form>'+(rec?'<div class="gap"></div>'+btn("clearEvidence","Rimuovi osservazione","outline",symbol+"|"+key):"")+'<p class="tiny">Dichiarazione dell’utente, non verifica del provider. Non genererà ordini o segnali automatici.</p>');
}
function showEvidence(symbol){if(demoMode)return;const f=funds[symbol];if(f)dialog('<h2>'+esc(symbol)+'</h2>'+evidenceList(f));}
function card(f){
 const m=f.m,g=f.group,t=f.t,p=portfolioInfo(f);
 return '<article class="fund-card boost-card"><div class="fund-title"><div class="grow"><div class="ticker">'+esc(f.symbol)+'</div><div class="fund-name">'+esc(f.name)+'</div><div class="subtle">'+esc(f.isin||"")+'</div></div><div><div class="fund-price">'+money(m.price)+'</div><div class="subtle">'+esc(m.date)+'</div></div></div>'+
 '<p class="boost-meta">'+esc(f.category.replace(/^Azionario (?:tematico|settoriale|regionale): /,""))+' · '+esc(t.kind)+'</p>'+
 '<div class="fund-metrics"><div><span>vs '+(demoMode?"benchmark demo":"SWDA")+' · 20 sedute</span><b class="'+color(t.rel20)+'">'+pp(t.rel20)+'</b></div><div><span>vs '+(demoMode?"benchmark demo":"SWDA")+' · 60 sedute</span><b class="'+color(t.rel60)+'">'+pp(t.rel60)+'</b></div><div><span>Accelerazione relativa</span><b class="'+color(t.acceleration)+'">'+pp(t.acceleration)+'</b></div><div><span>Max drawdown 60 sedute</span><b class="negative">'+percent(t.dd60)+'</b></div></div>'+
 '<div class="meter-label"><span>Score opportunità</span><b>'+number(f.score,0)+'/100</b></div>'+meter(f.score)+'<p class="tiny">'+esc(evidenceSummary(f))+(p.same?' · Già in portafoglio':p.related?' · Esposizione affine già presente':'')+'</p><div class="row split">'+tag({key:"watch",label:demoMode?"Simulazione":"Candidato tecnico"})+btn("details","Analisi","outline small",f.symbol)+'</div></article>';
}
function coverageMessage(b){
 return 'Copertura '+b.count+'/'+b.total+' ETF BOOST confrontabili ('+number(b.coverage*100,0)+'%). Servono almeno '+E.BOOST_MIN_COUNT+' strumenti, '+number(E.BOOST_MIN_COVERAGE*100,0)+'% dell’universo classificato e benchmark aggiornato nella stessa seduta. '+(b.validBenchmark?'Benchmark verificato.':'Benchmark non aggiornato o assente.');
}
function catalogOverview(){
 if(demoMode)return '';
 const c=catalogStatus;if(!c)return '<div class="panel"><h2>Catalogo esteso</h2><p class="tiny">Verifica del catalogo Xetra in attesa.</p></div>';
 const total=c.combined_candidates??c.curated??baseCatalog.length;
 const sourceLink='<a href="https://www.cashmarket.deutsche-boerse.com/resource/blob/1528/b52ea43a2edac92e8283d40645d1c076/data/t7-xetr-allTradableInstruments.csv" target="_blank" rel="noopener noreferrer">File ufficiale Xetra (CSV)</a>';
 return '<div class="panel"><h2>Catalogo esteso ETF</h2><div class="stats">'+stat("Censiti in EUR",number(total,0),"ISIN distinti, Milano + Xetra")+stat("UCITS verificati",number(c.curated??baseCatalog.length,0),"Catalogo ETFplus")+stat("Nuovi candidati",number(c.new_candidates??0,0),"UCITS e categoria da verificare")+stat("Prezzi originali validi",number(publicMarket.collection_totals?.ok??(publicMarket.attempts||[]).filter(x=>x.status==="ok").length,0),"Controlli di qualità")+stat("Prezzi recuperati",number(publicMarket.collection_totals?.repaired??0,0),"Solo ricerca, in verifica")+'</div><p class="tiny">'+esc(c.status==="ok"?"Fonte verificata il "+c.checked_on+"; riferimento T7: "+c.source_date:"Ultimo catalogo non aggiornato: nuovo tentativo necessario.")+' · '+sourceLink+'. Non rappresenta tutti gli ETF europei né la negoziabilità Fineco. I nuovi ETF sono solo ricerca finché UCITS e categoria non sono verificati. '+(vaultPassphrase?"Archivio esteso sbloccato.":"Elenco esteso e prezzi privati disponibili dopo l’attivazione dell’archivio.")+'</p></div>';
}
function recoveryOverview(){
 if(demoMode)return '';
 const totals=publicMarket.collection_totals||{},v=repairValidation;
 return '<div class="panel"><h2>Recupero dati Yahoo</h2><div class="stats">'+stat("Originali validi",number(totals.ok??0,0),"Controlli di qualità")+stat("Recuperati",number(totals.repaired??0,0),"Rettifiche in verifica")+stat("Solo storico / errori",number((totals.stale??0)+(totals.error??0),0),"Non operativi")+stat("In attesa",number(totals.pending??0,0),"Campione dello scan")+'</div><p class="tiny">Il recupero automatico usa repair=True solo quando i prezzi originali sono incompleti o incoerenti. Le serie ricostruite non alimentano BOOST, PAC o avvisi.</p>'+(v?'<p class="tiny">Collaudo manuale separato, '+esc(v.session)+': '+esc(String(v.close_matches))+'/'+esc(String(v.sample_size))+' chiusure coerenti con il riferimento di Borsa Italiana entro lo 0,1%; '+esc(String(v.volume_exact_matches))+'/'+esc(String(v.sample_size))+' volumi identici. Adj Close e storico non verificati da fonte indipendente. Il test non conferma automaticamente le scansioni successive.</p>':'')+'</div>';
}
function rotationOverview(){
 if(demoMode)return '';
 const r=publicMarket.rotation;if(!r)return '<div class="panel"><h2>Rotazione automatica</h2><p class="tiny">In attesa del primo blocco di diagnostica estesa.</p></div>';
 const priv=r.mode==="private_rotation",done=priv?(r.attempted_distinct??0):(r.attempted_in_cycle??0),remaining=priv?(r.remaining??0):(r.remaining_after_batch??0),last=r.last_batch||{},total=r.catalog_count??0;
 const identity=publicMarket.research_identity_counts||{},previous=r.previous_identity_probe;
 const h=publicMarket.research_history_stats,plan=publicMarket.scan_plan,cycle=r.cycle_counts;
 const errors=publicMarket.research_error_counts||{},labels={isin:"Identità ISIN",instrument_type:"Tipo strumento",currency:"Valuta",exchange:"Mercato",provider_limit:"Limite provider",history_quality:"Qualità storico",provider_error:"Errore provider",other:"Altro"};
 return '<div class="panel"><h2>Rotazione automatica Xetra</h2><div class="stats">'+stat(priv?"Tentati distinti":"Tentati nel ciclo",number(done,0),"Candidati, non prezzi validati")+stat("Ancora in attesa",number(remaining,0),"Catalogo di riferimento "+number(total,0))+stat("Recuperati ultimo blocco",number((last.ok??0)+(last.repaired??0),0),"Solo ricerca")+stat("Errori ultimo blocco",number(last.error??0,0),"Da diagnosticare")+'</div><p class="tiny">'+esc(priv?(collectionPaused()?"Archivio cifrato presente; raccolta sospesa, dati dell’ultimo blocco.":"Archivio privato attivo: gli storici vengono conservati e aggiornati."):"Ciclo "+(r.cycle??1)+": senza archivio privato si conservano soltanto avanzamento ed esiti aggregati, non le serie prezzi. Nuovi ISIN inseriti prima del checkpoint saranno tentati nel ciclo successivo.")+' '+esc(collectionPaused()?"Le nuove scansioni sono sospese.":r.catalog_status==="stale"?"Fonte catalogo non aggiornata; rotazione sospesa.":"Il carico si riduce automaticamente quando il tasso di errori è elevato.")+'</p>'+(Object.keys(identity).length?'<p class="tiny">Identità delle serie accettate: '+esc('ISIN da lookup + catalogo: '+number(identity.provider_isin??0,0)+' · Catalogo Xetra + scheda e serie Yahoo: '+number(identity.catalog_quote_chart??0,0)+' (ISIN non restituito)')+'</p>':'')+(previous?'<p class="tiny">Nuova regola ISIN: precedente prova '+esc(number(previous.attempted,0)+' tentati, '+number(previous.errors,0)+' errori')+'; ripetuta nel nuovo ciclo senza sommarla al conteggio.</p>':'')+(cycle?'<p class="tiny">Ciclo: '+esc(number(cycle.ok??0,0)+' originali · '+number(cycle.repaired??0,0)+' recuperati · '+number(cycle.stale??0,0)+' solo storico · '+number(cycle.error??0,0)+' errori')+'</p>':'')+(plan&&!collectionPaused()?'<p class="tiny">Programma: '+esc(number(plan.runs_per_day,0)+' blocchi/giorno · massimo '+number(plan.batch_target,0)+' candidati/blocco · circa '+number(Math.ceil(remaining/(plan.runs_per_day*plan.batch_target)),0)+' giorni minimi residui, se tutti i blocchi procedono al massimo ritmo.')+'</p>':'')+(h?'<p class="tiny">Storici del blocco: '+esc(number(h.accepted_histories,0)+' accettati · '+number(h.bars_total,0)+' sedute complessive · mediana '+number(h.bars_median,0)+' sedute · copertura mediana '+number(h.coverage_median_pct,1)+'%.')+'</p><p class="tiny">Storici salvati in archivio: '+esc(number(h.stored_histories,0))+' · '+esc(collectionPaused()?'Ultimo archivio disponibile · raccolta sospesa':h.archive_active?'Archivio attivo':'Archivio non aggiornato in questo blocco')+'</p>':'')+(Object.keys(errors).length?'<p class="tiny">Errori del blocco: '+esc(Object.entries(errors).map(([k,v])=>(labels[k]||k)+': '+v).join(' · '))+'</p>':'')+'</div>';
}
function universeDiagnostic(b){
 const all=b.diagnostics.length?b.diagnostics:Object.values(funds).map(f=>({symbol:f.symbol,category:f.category,eligible:false,status:f.status,reason:"Universo non verificato",comparable:false}));
 const map=new Map(catalog.map(x=>[x.symbol,x]));const query=universeQuery.trim().toUpperCase();
 const rows=all.filter(r=>!query||[r.symbol,r.category,map.get(r.symbol)?.isin,map.get(r.symbol)?.name].some(x=>String(x||"").toUpperCase().includes(query)));
 const pages=Math.max(1,Math.ceil(rows.length/50));universePage=Math.min(universePage,pages-1);const shown=rows.slice(universePage*50,(universePage+1)*50);
 return '<details id="universe-diagnostic" class="panel" '+(universeQuery||universePage?'open':'')+'><summary>Universo e qualità dati ('+all.length+')</summary><form id="universe-search" class="actions"><input name="query" aria-label="Cerca ticker, ISIN o nome" placeholder="Cerca ticker, ISIN o nome" value="'+esc(universeQuery)+'"><button type="submit" class="secondary">Cerca</button></form><div class="table-wrap"><table><thead><tr><th>ETF / ISIN</th><th>Categoria</th><th>BOOST</th><th>Dati</th><th></th></tr></thead><tbody>'+shown.map(r=>{const c=map.get(r.symbol),official=c&&typeof c.source==="string"&&c.source.startsWith("https://www.borsaitaliana.it/");return '<tr><td><b>'+esc(r.symbol)+'</b>'+(c?'<span class="cell-name">'+esc(c.name)+'</span><span class="cell-name">'+esc(c.isin)+'</span>':'')+(official?'<span class="cell-name"><a href="'+esc(c.source)+'" target="_blank" rel="noopener noreferrer">Scheda ufficiale</a></span>':'')+'</td><td>'+esc(r.category)+'</td><td>'+esc(r.eligible?"Incluso":c?.research_only?"In verifica":"Escluso / benchmark")+'</td><td>'+esc(r.comparable?"Confrontabile":r.status==="repaired"?"Recuperato / in verifica":r.status==="stale"?"Solo storico":r.status==="error"?"Errore dati":r.status==="pending"?"Da acquisire":r.status==="ok"?"Non confrontabile":r.status)+(r.reason?'<span class="cell-name">'+esc(r.reason)+'</span>':'')+'</td><td>'+ (funds[r.symbol]?.m?btn("details","Storico / analisi","outline small",r.symbol):"—")+(!demoMode&&funds[r.symbol]?btn("evidence","Verifiche esterne","outline small",r.symbol):"")+'</td></tr>'}).join("")+'</tbody></table></div><div class="row split"><span class="tiny">'+rows.length+' risultati · Pagina '+(universePage+1)+'/'+pages+'</span><div class="actions">'+(universePage?btn("universePrev","Precedente","outline small"):"")+(universePage+1<pages?btn("universeNext","Successiva","outline small"):"")+'</div></div><p class="tiny">Elenco diagnostico, non una classifica. ETF monetari, obbligazionari, core globale e strumenti non classificati sono esclusi dal BOOST; i nuovi candidati non generano segnali PAC fino alla verifica di idoneità.</p></details>';
}
function boostReplayPanel(){
 const result=boostReplay;
 return '<details id="boost-replay" class="panel" '+(result?'open':'')+'><summary>Confronto storico sperimentale dei filtri</summary><p class="tiny">Test locale sul catalogo attuale: osservazioni ogni 21 sedute, €1.000 teorici per candidato e confronto con SWDA nello stesso intervallo. Entrata all’apertura successiva; orizzonti 63/126/252 sedute; proxy total return e commissioni configurate uguali per ETF e benchmark. Solo prezzi originali; nessun dato esterno futuro. Campione attuale e finestre sovrapposte: rischio di bias di sopravvivenza, non test fuori campione né strategia di portafoglio.</p>'+
 btn("boostReplay","Confronta filtri precedenti e nuovi","outline")+
 (!result?'':!result.dates?'<p class="tiny">Nessun periodo con dati originali e copertura sufficienti. Sblocca l’archivio quando sono disponibili storici idonei.</p>':'<p class="tiny">'+(demoMode?"SERIE SINTETICHE — ":"Ricerca storica — ")+result.dates+' date confrontabili: '+esc(result.start)+' — '+esc(result.end)+'</p><div class="table-wrap"><table><thead><tr><th>Sedute</th><th>Modello</th><th>Esiti</th><th>Excess medio</th><th>Esiti sopra SWDA</th><th>Mancanti</th></tr></thead><tbody>'+result.rows.flatMap(r=>[["Precedente",r.old],["Nuovo",r.new]].map(([label,x])=>'<tr><td>'+r.horizon+'</td><td>'+label+'</td><td>'+ (x.count||0)+'</td><td>'+pp(x.mean)+'</td><td>'+ (Number.isFinite(x.winRate)?number(x.winRate,0)+"%":"—")+'</td><td>'+x.missing+'</td></tr>')).join("")+'</tbody></table></div><p class="tiny">Percentuale storica, non probabilità futura. Nessuna promozione automatica del modello.</p>')+'</details>';
}
function sparceroOverview(){
 if(demoMode)return "";
 const r=sparceroStatus;
 if(!r)return '<div class="panel"><h2>Raccolta Sparcero</h2><p class="tiny">In attesa del riepilogo della fonte. Market data by Sparcero.</p></div>';
 const total=r.catalogue||0,attempted=r.attempted_distinct||0,saved=r.stored_histories||0;
 if(r.strategy==="sector_dynamic"){
  const n=r.daily_target||0,a=r.daily_attempted||0,stale=r.offline||r.updated_at&&Date.now()-Date.parse(r.updated_at)>18*3600*1000;
  const status=stale?"Riepilogo non aggiornato":r.state==="provider_cooldown"?"Provider in pausa":"Ultimo blocco eseguito";
  return '<div class="panel"><div class="panel-head"><div><h2>Raccolta settoriale Sparcero</h2><p>'+esc(status)+' · cutoff '+esc(r.cutoff||"—")+'</p></div>'+tag({key:"watch",label:"Ricerca"})+'</div><div class="stats">'+stat("ETF di riferimento",number(r.reference_count||0,0))+stat("Candidati dinamici",number(r.dynamic_count||0,0))+stat("Tentati nel piano",number(a,0)+"/"+number(n,0))+stat("Storici nel piano",number(r.daily_stored||0,0),"Cutoff corrente")+'</div>'+ (n?meter(100*a/n):"")+'<p class="tiny">Catalogo: '+number(total,0)+' identità; non è l’obiettivo di raccolta. Archivio conservato: '+number(saved,0)+' ETF, '+number(r.bars_total||0,0)+' barre. Quotazioni recenti compatibili: '+number(r.quote_recent||0,0)+' · variazioni verificabili: '+number(r.light_quote_matches||0,0)+' · esplorazione senza quotazione: '+number(r.exploratory_count||0,0)+'. Nessuna raccolta indiscriminata della totalità del catalogo.</p><p class="tiny">Market data by Sparcero · <a href="https://sparcero.com/mifid-ii-data-licence/" target="_blank" rel="noopener noreferrer">Licenza</a></p></div>';
 }

 const stale=r.offline||r.updated_at&&Date.now()-Date.parse(r.updated_at)>18*3600*1000;
 const cooldown=r.provider_guard?.resume_after;
 const state=r.state==="waiting_first_run"?"Programmato · primo blocco in attesa":stale?"Ultimo riepilogo disponibile · non aggiornato":cooldown&&Date.parse(cooldown)>Date.now()?"In pausa · limite o errore del provider":"Ultimo blocco eseguito · solo ricerca";
 const date=r.updated_at?new Date(r.updated_at).toLocaleString("it-IT"):"—";
 const last=r.last_batch||{},v=r.venues||{};
 return '<div class="panel"><div class="panel-head"><div><h2>Raccolta automatica Sparcero</h2><p>'+esc(state)+' · '+esc(date)+'</p></div>'+tag({key:stale||r.state==="provider_cooldown"?"watch":"neutral",label:"Solo ricerca"})+'</div>'+
 '<div class="stats">'+stat("ETF censiti",total?number(total,0):"—","Milano + Xetra, EUR")+stat("ETF tentati",total?number(attempted,0):"—","Identità distinte")+stat("Storici cifrati",number(saved,0),"Non rettificati")+stat("Barre archiviate",number(r.bars_total||0,0),"Sedute chiuse")+'</div>'+
 (total?'<div class="row split"><b>Avanzamento storico</b><span>'+number(100*saved/total,1)+'%</span></div>'+meter(100*saved/total):'')+
 '<p class="tiny">Archivio separato · '+number(r.runs_per_day||4,0)+' blocchi al giorno · fino a 60 ETF per blocco. Ultimo blocco: '+number(last.completed||0,0)+' tentati, '+number(last.stored||0,0)+' salvati, '+number(last.empty||0,0)+' vuoti, '+number(last.deferred||0,0)+' rinviati. Serie conformi al calendario al momento del download: '+number(r.calendar_pass_at_collection||0,0)+'.</p>'+
 (total?'<p class="tiny">Milano: '+number(v.XMIL?.stored_histories||0,0)+'/'+number(v.XMIL?.catalogue||0,0)+' · Xetra: '+number(v.XETR?.stored_histories||0,0)+'/'+number(v.XETR?.catalogue||0,0)+'. Ultima seduta salvata: '+esc(r.latest_stored_session||"—")+'.</p>':'')+
 '<p class="tiny">'+(cooldown&&Date.parse(cooldown)>Date.now()?"Nuove richieste non prima di "+esc(new Date(cooldown).toLocaleString("it-IT"))+". ":"")+'Prezzi grezzi, senza rettifiche dividendi/split; nessun segnale finanziario da questa fonte. Market data by Sparcero · <a href="https://sparcero.com/mifid-ii-data-licence/" target="_blank" rel="noopener noreferrer">Licenza</a>.</p></div>';
}
function sectorChart(r){
 const a=Array.isArray(r.chart)?r.chart.filter(p=>typeof p.date==="string"&&Number.isFinite(p.r)):[],valid=a.filter(p=>Number.isFinite(Date.parse(p.date)));
 if(!valid.length)return '<p class="tiny">Il grafico partirà dalla prima osservazione tecnica registrata. Nessun segnale ricostruito a posteriori.</p>';
 const vals=valid.flatMap(p=>[p.r,...(Number.isFinite(p.swda)?[p.swda]:[])]),lo=Math.min(0,...vals)-1,hi=Math.max(0,...vals)+1,
 t0=Date.parse(valid[0].date),t1=Date.parse(valid.at(-1).date),x=p=>60+(Date.parse(p.date)-t0)/(t1-t0||1)*580,y=v=>225-(v-lo)/(hi-lo)*190;
 const n=v=>Number(v).toFixed(2),line=k=>{let path="",open=false;for(const p of valid){if(!Number.isFinite(p[k])){open=false;continue;}path+=(open?"L":"M")+n(x(p))+" "+n(y(p[k]))+" ";open=true;}return path;};
 let svg='<svg class="chart sector-chart" viewBox="0 0 700 260" role="img" aria-label="Variazione grezza dalla prima osservazione">';
 for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4;svg+='<line x1="60" x2="640" y1="'+n(y(v))+'" y2="'+n(y(v))+'" stroke="currentColor" opacity=".12"/><text x="54" y="'+n(y(v)+5)+'" text-anchor="end" fill="currentColor" font-size="16">'+esc(number(v,1))+'%</text>';}
 svg+='<line x1="60" x2="640" y1="'+n(y(0))+'" y2="'+n(y(0))+'" stroke="currentColor" opacity=".5" stroke-dasharray="4 4"/><path d="'+line("r")+'" fill="none" stroke="#15917c" stroke-width="3"/><path d="'+line("swda")+'" fill="none" stroke="#6b80a8" stroke-width="2" stroke-dasharray="6 4"/>';
 svg+='<circle cx="'+n(x(valid.at(-1)))+'" cy="'+n(y(valid.at(-1).r))+'" r="5" fill="#15917c"/><text x="60" y="249" fill="currentColor" font-size="16">'+esc(valid[0].date)+'</text>';
 if(t1!==t0)svg+='<text x="640" y="249" text-anchor="end" fill="currentColor" font-size="16">'+esc(valid.at(-1).date)+'</text>';
 return svg+'</svg><div class="legend"><span>● ETF · prezzo grezzo</span><span>– – SWDA · sedute coincidenti</span></div><p class="tiny">'+(valid.length===1?"Prima osservazione: un solo punto registrato. ":"")+'Base: chiusura disponibile al momento della prima osservazione, non prezzo di acquisto. Rettifiche e dividendi non verificati.</p>';
}
function scenarioStore(){
 try{const x=JSON.parse(localStorage.getItem(KEY+"-sector-scenarios")||"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}
}
function sectorScenario(r){
 const old=scenarioStore()[r.id]||{},base=Number.isFinite(old.entry)&&old.entry>0?old.entry:r.reference_close,
 target=[30,40,50].includes(old.target)?old.target:40,trail=Number.isFinite(old.trail)&&old.trail>=1&&old.trail<=50?old.trail:10;
 // No claim of actual stop activation. An observed-price example is not an executed trade.
 const peak=Number.isFinite(r.reference_close)&&r.chart?.length?Math.max(...r.chart.map(p=>r.reference_close*(1+p.r/100))):null;
 const trailLevel=Number.isFinite(peak)?peak*(1-trail/100):null;
 return '<div class="panel"><h3>Strategia di uscita · simulazione</h3><p class="tiny">Parametri locali, non sono ordini o istruzioni. Il trailing esemplificativo usa il massimo delle chiusure osservate dal radar, non il massimo dall’acquisto: non rappresenta una posizione reale.</p>'+
 '<form id="sector-scenario-form" class="form-grid"><input type="hidden" name="key" value="'+esc(r.id)+'"><div class="field"><label>Prezzo di riferimento scenario (€)</label><input name="entry" type="number" min="0.0001" max="10000000" step="any" value="'+(Number.isFinite(base)?base.toFixed(4):"")+'" required></div><div class="field"><label>Obiettivo</label><select name="target">'+[30,40,50].map(n=>'<option value="'+n+'" '+(n===target?"selected":"")+'>'+n+'%</option>').join("")+'</select></div><div class="field"><label>Trailing esemplificativo (%)</label><input name="trail" type="number" min="1" max="50" step=".1" value="'+trail+'" required></div><button type="submit" class="outline">Ricalcola scenario</button></form>'+
 '<div class="fund-metrics"><div><span>Obiettivo teorico</span><b>'+money(Number.isFinite(base)?base*(1+target/100):null)+'</b></div><div><span>Trailing sul radar</span><b>'+money(trailLevel)+'</b></div><div><span>Segnale di uscita</span><b>Non validato</b></div><div><span>Ingresso</span><b>Non validato</b></div></div><p class="tiny">Alternativa da testare: uscita per deterioramento del catalizzatore, obiettivi parziali o stop proporzionato alla volatilità. Prezzo di uscita non garantito.</p></div>';
}
function researchGauge(rating){
 const vote=rating&&Number.isFinite(rating.vote)?Math.max(1,Math.min(10,rating.vote)):null;
 const xy=(angle,r)=>{const a=angle*Math.PI/180;return [+(100+r*Math.cos(a)).toFixed(2),+(82-r*Math.sin(a)).toFixed(2)];};
 const arc=(a,b)=>{const p=xy(a,64),q=xy(b,64);return "M "+p.join(" ")+" A 64 64 0 0 1 "+q.join(" ");};
 const colors=["#bc5e57","#cfa36a","#a7a69d","#80a98b","#287d62"];
 const tracks=colors.map((c,i)=>'<path d="'+arc(178-i*36,146-i*36)+'" stroke="'+(vote===null?"#c9d1cf":c)+'" stroke-width="13" fill="none" stroke-linecap="round"/>').join("");
 const end=vote===null?null:xy(180-(vote-1)*180/9,52);
 const label=vote===null?"N/D":number(vote,1)+" / 10";
 const band=vote===null?"Dati non sufficienti":vote>=8?"Potenziale tecnico elevato":vote>=6?"Potenziale tecnico discreto":vote>=4?"Potenziale tecnico moderato":"Potenziale tecnico debole";
 return '<div class="research-gauge"><svg viewBox="0 0 200 101" role="img" aria-label="'+esc("Voto tecnico "+label)+'">'+tracks+(end?'<line x1="100" y1="82" x2="'+end[0]+'" y2="'+end[1]+'" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="100" cy="82" r="5" fill="currentColor"/>':'')+'<text x="23" y="98" font-size="10" text-anchor="middle" fill="currentColor">1</text><text x="177" y="98" font-size="10" text-anchor="middle" fill="currentColor">10</text></svg><strong class="gauge-value">'+esc(label)+'</strong><span class="tiny">'+esc(band)+'</span></div>';
}
function etfThesis(r,rating){
 if(!rating)return "Dati aggiornati o qualità insufficiente: nessuna tesi tecnica di ingresso valutabile.";
 const m=r.metrics,positive=[];
 if(m.recovery)positive.push("recupero dopo una fase di debolezza");
 if(m.r5>0)positive.push("ultime 5 sedute "+percent(m.r5));
 if(m.acc>0)positive.push("accelerazione "+number(m.acc,1)+" p.p.");
 if(m.rvol>=1.15)positive.push("volumi "+number(m.rvol,2)+"×");
 if(m.spike?.change>=10)positive.push("scatto recente "+percent(m.spike.change));
 const why=positive.length?"Elementi favorevoli: "+positive.slice(0,3).join(", ")+".":"Non emergono sufficienti conferme tecniche di crescita.";
 const risks=[];
 if(m.overextended)risks.push("prezzo già molto esteso");
 if(m.turnover<50000)risks.push("controvalore basso");
 if(m.volatility>=65)risks.push("volatilità elevata");
 if(m.r5<=0)risks.push("rialzo non confermato");
 if(!risks.length)risks.push("volatilità annualizzata "+percent(m.volatility));
 return why+" Rischio: "+risks.slice(0,2).join(", ")+". "+(!rating.sectorEvidence?"Dati settoriali non completi. ":"")+"Catalizzatori specifici non verificati.";
}
const THEME_DRIVERS={
 "Difesa":["Nuovi contratti, programmi di spesa e bilanci per la difesa.","defen[cs]e|military|aerospace"],
 "Uranio":["Domanda dei reattori, nuovi contratti di fornitura e offerta mineraria.","uranium|nuclear"],
 "Semiconduttori":["Ordini di chip, investimenti in fabbriche e domanda di data center.","semiconductor|chip|data cent"],
 "Cybersecurity":["Budget per sicurezza informatica, obblighi normativi e nuovi contratti.","cyber|digital security"],
 "Intelligenza artificiale":["Investimenti in infrastrutture AI, domanda di calcolo e monetizzazione.","artificial intelligence|data cent|\\bAI\\b"],
 "Quantum computing":["Progressi tecnologici verificati, contratti commerciali e finanziamenti.","quantum"],
 "Biotecnologie":["Risultati clinici, decisioni regolatorie, partnership e finanziamenti.","biotech|pharma|clinical"],
 "Energia pulita":["Incentivi, nuovi progetti, costo dei finanziamenti e domanda elettrica.","renewable|clean energy|solar|hydrogen"],
 "Energia":["Domanda e offerta delle materie prime energetiche, investimenti e margini.","oil|gas|energy"],
 "Minatori oro":["Prezzo dell’oro, costi estrattivi e tassi reali.","gold|real rates"],
 "Minatori rame":["Domanda industriale, elettrificazione e offerta di rame.","copper"],
 "Minatori argento":["Domanda industriale e finanziaria di argento, costi estrattivi.","silver"],
 "Terre rare":["Vincoli di offerta, domanda industriale e politiche sulle materie prime.","rare earth|critical mineral"],
 "Litio e batterie":["Prezzi del litio, domanda di batterie e capacità produttiva.","lithium|battery|batteries"],
 "Spazio":["Nuovi contratti, missioni e crescita dei ricavi commerciali.","space|satellite|launch"],
 "Robotica":["Ordini industriali, automazione e investimenti produttivi.","robot|automation"],
 "Infrastrutture digitali":["Capex nei data center, domanda di capacità e vincoli energetici.","data cent|digital infrastructure"],
 "Infrastrutture":["Piani infrastrutturali, assegnazioni di appalti e costo del capitale.","infrastructure"],
 "Cloud":["Spesa IT, crescita dei servizi cloud e margini.","cloud"],
 "Sanità":["Risultati aziendali, approvazioni regolatorie e politiche sanitarie.","health|pharma"],
 "Finanziari":["Curva dei tassi, margini bancari e qualità del credito.","bank|credit|interest rate"],
 "Industriali":["Ordini, produzione, investimenti e ciclo industriale.","industrial|manufacturing"],
 "Acqua":["Investimenti nelle reti, regolazione e spesa per infrastrutture idriche.","water"],
 "Tecnologia / Nasdaq":["Risultati delle maggiori società tecnologiche, capex e costo del capitale.","technology|artificial intelligence|interest rate"],
 "USA":["Utili societari, politica monetaria e dati macroeconomici USA.","federal reserve|fomc|united states|interest rate"],
 "Europa":["Utili, politica monetaria BCE, domanda e investimenti in Europa.","euro area|european|ECB"],
 "USA small cap":["Costo del credito, domanda domestica e utili delle piccole imprese.","small cap|federal reserve|credit"],
 "Europa small cap":["Costo del credito, ripresa della domanda europea e utili delle piccole imprese.","small cap|euro area|credit"],
 "Emergenti":["Dinamica del dollaro, flussi, crescita e politiche monetarie locali.","emerging market|dollar"],
 "Emergenti ex Cina":["Dinamica del dollaro, crescita e politiche monetarie locali.","emerging market|dollar"],
 "India":["Crescita, utili, credito e decisioni della banca centrale indiana.","india"],
 "Taiwan":["Domanda tecnologica globale, esportazioni e rischi geopolitici.","taiwan|semiconductor"],
 "Giappone":["Yen, utili, domanda globale e politica monetaria giapponese.","japan|yen"],
 "Corea del Sud":["Esportazioni tecnologiche, valuta e ciclo industriale.","korea|semiconductor"],
 "Brasile":["Materia prime, tassi locali, valuta e crescita economica.","brazil"],
 "Messico":["Ciclo industriale nordamericano, investimenti e politiche commerciali.","mexico"],
 "Vietnam":["Esportazioni, investimenti produttivi, credito e crescita interna.","vietnam"]
};
function sectorContext(theme,snapshot){
 const rule=THEME_DRIVERS[theme],pattern=rule?new RegExp(rule[1],"i"):null;
 const links=(snapshot?.news?.items||[]).filter(n=>pattern?.test(n.title||"")).slice(0,3).map(n=>{
  try{const u=new URL(n.url);if(u.protocol!=="https:"||!["www.ecb.europa.eu","www.federalreserve.gov"].includes(u.hostname))return "";return '<p class="tiny"><b>'+esc(n.source)+'</b> · '+esc(n.published_at?.slice(0,10))+' · <a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(n.title)+'</a></p>';}catch{return "";}
 }).filter(Boolean);
 return '<h3>Catalizzatori da verificare</h3><p>'+esc(rule?rule[0]:"Utili, domanda, investimenti, cambiamenti normativi e notizie specifiche del settore.")+'</p><p class="tiny">Sono ipotesi di ricerca, non eventi accertati. Il feed settoriale e i fondamentali non sono ancora integrati.</p><h3>Notizie disponibili</h3>'+(links.length?links.join("")+'<p class="tiny">Titoli di contesto associati per parola chiave; il loro impatto sul settore non è dimostrato.</p>':'<p class="tiny">Nessun titolo pertinente nel feed macro BCE/Fed. Nessun catalizzatore fondamentale confermato.</p>');
}
function sectorMotivation(sec,rating){
 if(!rating)return "Dati non sufficienti per una valutazione tecnica attuale.";
 const s="Proxy "+number(sec.count,0)+": rendimento 5 sedute "+percent(sec.r5)+", 20 sedute "+percent(sec.r20)+"; accelerazione "+number(sec.acc,1)+" p.p.";
 const signals=sec.recoveries>0?number(sec.recoveries,0)+" proxy in recupero tecnico.":sec.hype>0?number(sec.hype,0)+" proxy in momentum.":"Nessun pattern confermato nei proxy.";
 return s+" "+signals+" Non è una misura dei fondamentali o della probabilità di crescita.";
}
function themeDetails(theme){
 if(!researchWatch||!vaultPassphrase||demoMode)return;
 const sec=researchWatch.sectors?.find(x=>x.name===theme);if(!sec)return;
 const rating=B.researchTop3(researchWatch,sparceroStatus).sectorRatings.get(theme);
 dialog('<h2>'+esc(theme)+'</h2><p class="muted">Analisi settoriale · 40 sedute</p>'+researchGauge(rating)+'<h3>Motivazione del voto</h3><p>'+esc(sectorMotivation(sec,rating))+'</p>'+sectorContext(theme,researchWatch)+'<p class="tiny">Voto tecnico, non probabilità. Pesi: rendimento a 5 sedute 35%, 20 sedute 25%, accelerazione 30%, pattern dei proxy 10%. I proxy non misurano il flusso di capitali o la composizione delle imprese.</p>');
}
function sectorDetails(id){
 if(!researchWatch||!vaultPassphrase||demoMode)return;
 const r=researchWatch.funds.find(x=>x.id===id);if(!r)return;
 const m=r.metrics||{},since=r.chart?.at(-1)?.r,rating=B.researchTop3(researchWatch,sparceroStatus).ratings.get(r.id);
 dialog('<h2>'+esc(r.symbol)+' · '+esc(r.name)+'</h2><p class="muted">'+esc(r.isin)+' · '+esc(r.mic)+' · '+esc(r.theme)+' · '+(r.classification==="name_hypothesis"?"Tema ipotizzato dal nome, UCITS e Fineco da verificare":"Categoria di catalogo")+'</p><div class="row split">'+tag({key:"watch",label:r.state})+'<b>'+money(r.close)+' · '+esc(r.latest||"—")+'</b></div>'+
 researchGauge(rating)+'<h3>Tesi tecnica di ingresso</h3><p>'+esc(etfThesis(r,rating))+'</p><p class="tiny">Voto 1–10: priorità tecnica, non probabilità di raggiungere +30% o +50%.</p><details class="panel"><summary>Pesi del voto</summary><p class="tiny">Momentum 25%, accelerazione 20%, volumi 15%, ampiezza 15%, forza del settore 10%, pattern 10%, liquidità 5%. Penalità fino a 15 punti per volatilità, drawdown ed estensione. Dati di tema mancanti non producono punti.</p></details>'+
 '<div class="stats">'+stat("Dalla prima osservazione",percent(since),r.first_observed_at?new Date(r.first_observed_at).toLocaleDateString("it-IT"):"Nessuna osservazione",color(since))+stat("5 sedute",percent(m.r5),"Prezzo non rettificato",color(m.r5))+'</div>'+sectorChart(r)+
 '<div class="fund-metrics"><div><span>Rialzo · 40 sedute</span><b>N/D</b></div><div><span>Ribasso · 40 sedute</span><b>N/D</b></div><div><span>+30% prima dello stop · 40 sedute</span><b>N/D</b></div><div><span>+50% prima dello stop · 40 sedute</span><b>N/D</b></div></div><p class="tiny">Probabilità non calcolabili: prezzi rettificati e validazione fuori campione mancanti. Non equivalgono a zero.</p>'+
 '<div class="fund-metrics">'+[["20 sedute",percent(m.r20)],["Accelerazione (p.p.)",number(m.acc)],["Volumi 5/20",Number.isFinite(m.rvol)?number(m.rvol,2)+"×":"—"],["Drawdown",percent(m.drawdown)],["Volatilità annualizzata",percent(m.volatility)],["Controvalore mediano",money(m.turnover)]].map(([l,v])=>'<div><span>'+esc(l)+'</span><b>'+esc(v)+'</b></div>').join("")+'</div>'+
 (m.spike?'<p class="tiny">Scatto grezzo massimo recente: '+percent(m.spike.change)+' dal '+esc(m.spike.from)+' al '+esc(m.spike.to)+'</p>':'')+
 '<div class="actions">'+realBuyButton(r)+'</div>'+sectorScenario(r)+'<p class="tiny">Notizie macro nella home; catalizzatori, fondamentali, sovrapposizioni, spread e corporate actions specifici non verificati. Non usare il radar come raccomandazione.</p>');
}
function sectorCard(r,rating){
 const m=r.metrics||{},p=r.chart?.at(-1)?.r;
 return '<div class="fund-card sector-card"><div class="row split"><div><h3>'+esc(r.symbol)+'</h3><p class="tiny">'+esc(r.name)+' · '+esc(r.theme)+'</p></div>'+tag({key:"watch",label:r.state})+'</div>'+researchGauge(rating)+'<p class="tiny">'+esc(etfThesis(r,rating))+'</p><div class="fund-metrics"><div><span>5 sedute</span><b class="'+color(m.r5)+'">'+percent(m.r5)+'</b></div><div><span>Dal radar</span><b class="'+color(p)+'">'+percent(p)+'</b></div><div><span>Rialzo / ribasso</span><b>N/D</b></div><div><span>+30 / +50%</span><b>N/D</b></div></div><div class="row split"><span class="tiny">'+esc(r.latest||"Storico da acquisire")+' · '+(r.classification==="name_hypothesis"?"Tema da verificare":"Catalogo")+'</span>'+btn("sectorDetails","Apri scheda","outline small",r.id)+realBuyButton(r)+'</div></div>';
}
function sectorResearchPage(){
 const r=researchWatch, s=sparceroStatus||{};
 const header='<div class="panel"><div class="panel-head"><div><h2>BOOSTER · radar tattico</h2><p>Obiettivo +30% / +50% · orizzonte iniziale 40 sedute (circa 8 settimane)</p></div>'+tag({key:"watch",label:"Prezzi grezzi"})+'</div><p class="tiny">Osservazione tecnica, non segnali d’acquisto o vendita. Nessuna probabilità inventata.</p>'+(vaultPassphrase?'<div class="row split"><span class="tiny">'+esc(rememberUntil?"Dispositivo ricordato fino al "+new Date(rememberUntil).toLocaleDateString("it-IT"):"Sblocco valido per la sessione")+'</span>'+btn("lock","Blocca archivio","outline small")+'</div>':'')+'</div>';
 if(!r)return header+realPortfolioPanel()+'<div class="panel">'+empty(vaultPassphrase?"Radar in preparazione":"Sblocca il radar ETF",vaultPassphrase?"La prima fotografia cifrata della selezione settoriale non è ancora disponibile.":"Le osservazioni, le schede e i grafici sono cifrati; usa la stessa password dell’archivio.",vaultPassphrase?btn("refresh","Rileggi dati","primary"):btn("unlock","Sblocca archivio","primary"))+'</div>';
 const all=r.funds.filter(x=>!x.archived),query=sectorQuery.toUpperCase(),top=B.researchTop3(r,s);
 const filtered=all.filter(x=>!query||[x.symbol,x.isin,x.name,x.theme].some(v=>String(v||"").toUpperCase().includes(query)));
 const page=filtered.slice(0,sectorShown),news=r.news?.items||[],sources=r.news?.status||{},benchmark=r.market?.benchmark;
 const group=(title,rows)=>'<details class="panel"><summary>'+esc(title)+' ('+rows.length+')</summary>'+(rows.length?'<div class="cards">'+rows.slice(0,12).map(f=>sectorCard(f,top.ratings.get(f.id))).join("")+'</div>':'<p class="muted">Nessun candidato tecnico in questa categoria.</p>')+'</details>';
 const topCards=top.rows.map((x,i)=>{
  const f=x.fund,m=f.metrics;
  return '<div class="fund-card sector-card top3-card"><div class="row split"><div><h3>'+esc((i+1)+". "+f.symbol)+'</h3><p class="tiny">'+esc(f.name+" · "+f.theme)+'</p></div>'+tag({key:"watch",label:"Priorità tecnica"})+'</div>'+researchGauge(x)+'<p class="tiny">'+esc(etfThesis(f,x))+'</p><div class="fund-metrics"><div><span>Probabilità +30%</span><b>N/D</b></div><div><span>Probabilità +50%</span><b>N/D</b></div><div><span>5 sedute</span><b class="'+color(m.r5)+'">'+percent(m.r5)+'</b></div><div><span>Volumi 5/20</span><b>'+number(m.rvol,2)+'×</b></div></div><div class="row split"><span class="tiny">'+esc(f.classification==="name_hypothesis"?"Tema, UCITS e Fineco da verificare":"Categoria di catalogo")+'</span>'+btn("sectorDetails","Apri scheda","outline small",f.id)+realBuyButton(f)+'</div></div>';
 }).join("");
 const sectorTopPanel='<div class="panel"><div class="panel-head"><div><h2>Top 3 settori</h2><p>Priorità tecnica · '+top.sectorRows.length+'/3</p></div></div><p class="tiny">Punteggio da 1 a 10, non probabilità. Tocca il settore per leggere la motivazione e i catalizzatori.</p>'+
 (top.sectorRows.length?'<div class="cards sector-grid">'+top.sectorRows.map((x,i)=>'<div class="fund-card theme-card"><h3>'+btn("themeDetails",(i+1)+". "+x.sector.name,"theme-title",x.sector.name)+'</h3>'+researchGauge(x.rating)+'<div class="fund-metrics"><div><span>5 sedute</span><b class="'+color(x.sector.r5)+'">'+percent(x.sector.r5)+'</b></div><div><span>Accel.</span><b>'+number(x.sector.acc,1)+' p.p.</b></div></div>'+btn("themeDetails","Analisi e catalizzatori","outline small",x.sector.name)+'</div>').join("")+'</div>':'<p class="muted">Nessun settore con dati e conferme tecniche sufficienti.</p>')+'</div>';
 const topPanel='<div class="panel"><div class="panel-head"><div><h2>Radar delle opportunità</h2><p>Top 3 BOOSTER · '+top.rows.length+'/3 candidati tecnici</p></div>'+tag({key:"watch",label:"Ricerca"})+'</div><p class="tiny">Classifica provvisoria per priorità tecnica, non per probabilità. Orizzonte 40 sedute; obiettivi +30% e +50% prima dello stop da validare. Nessuna raccomandazione.</p>'+
 (top.rows.length?'<div class="cards sector-grid top3-grid">'+topCards+'</div>':'<p class="muted">'+(top.blocked?"Nessuna classifica aggiornata: verifica fonte e disponibilità dati.":"Nessun candidato soddisfa i filtri tecnici.")+'</p>')+
 '<p class="tiny">Probabilità N/D: serie rettificate e validazione fuori campione mancanti. Non vengono forzati tre candidati né attribuite percentuali dal punteggio.</p></div>';
 return header+(r.offline||s.offline||Date.now()-Date.parse(r.updated_at)>18*3600*1000?'<div class="panel"><b>Ultima fotografia disponibile · non aggiornata</b><p class="tiny">Nessun segnale attuale. Ultimo aggiornamento: '+esc(r.updated_at||"—")+'</p></div>':'')+topPanel+realPortfolioPanel()+sectorTopPanel+
 '<details id="sector-explore" class="panel"><summary>Analisi completa · '+number(all.length,0)+' ETF in ricerca</summary><div class="panel"><h2>Mercato e settori</h2><div class="row split"><b>'+esc(r.market?.phase||"Non disponibile")+'</b><span>'+percent(benchmark?.r20)+' · SWDA 20 sedute</span></div><p class="tiny">Solo regime tecnico del benchmark; ciclo macro globale non verificato · seduta '+esc(benchmark?.date||"—")+'.</p>'+
 (r.sectors?.length?'<div class="table-wrap"><table><thead><tr><th>Tema</th><th>Proxy</th><th>5 sedute ↑</th><th>Accel. (p.p.)</th><th>Voto /10</th></tr></thead><tbody>'+B.sectorSort(r.sectors).map(x=>'<tr><td>'+btn("themeDetails",x.name,"theme-title",x.name)+'</td><td>'+number(x.count,0)+'</td><td class="'+color(x.r5)+'">'+percent(x.r5)+'</td><td>'+number(x.acc)+'</td><td>'+number(top.sectorRatings.get(x.name)?.vote,1)+'</td></tr>').join("")+'</tbody></table></div>':'<p class="tiny">Copertura settoriale in attesa di dati coerenti.</p>')+'<p class="tiny">Ordine crescente per rendimento delle ultime 5 sedute. Accel. = rendimento ultime 20 sedute meno rendimento 20 sedute precedenti (p.p., mediana dei proxy). I proxy non misurano i flussi di capitale.</p></div>'+
 '<div class="panel"><h2>Lista di monitoraggio</h2><div class="stats">'+stat("Osservazioni attive",number(r.active_watch,0),"Non segnali")+stat("Candidati in ricerca",number(all.length,0),"Inclusi in attesa")+stat("Ingressi verificati","0","Qualità/validazione in attesa")+stat("Archiviate",number(r.archived_count||0,0),"Orizzonte o listing conclusi")+'</div>'+
 '<form id="sector-search" class="actions"><input name="query" aria-label="Cerca ETF" placeholder="Ticker, ISIN o settore" value="'+esc(sectorQuery)+'"><button type="submit" class="secondary">Cerca</button></form>'+
 (page.length?'<div class="cards sector-grid">'+page.map(f=>sectorCard(f,top.ratings.get(f.id))).join("")+'</div>':'<p class="muted">Nessun ETF corrispondente.</p>')+
 (filtered.length>page.length?btn("sectorMore","Mostra altri ETF","outline"):"")+'<p class="tiny">Mostrati '+page.length+' di '+filtered.length+'. Nessun nuovo acquisto è suggerito automaticamente se non ci sono dati validati.</p></div>'+
 group("Momentum tecnico",all.filter(x=>x.metrics?.hype))+group("Recuperi tecnici",all.filter(x=>x.metrics?.recovery))+group("ETF +5% o più nelle ultime 5 sedute",all.filter(x=>x.metrics?.r5>=5))+group("Scatti grezzi +10% in massimo 5 sedute",all.filter(x=>x.metrics?.spike))+
 '<div class="panel"><h2>Notizie di contesto</h2><p class="tiny">RSS ufficiali BCE e Federal Reserve. Non attribuiti automaticamente a un ETF: fonti settoriali e fondamentali specifici ancora da integrare.</p>'+
 (news.length?news.slice(0,6).map(n=>{let u;try{u=new URL(n.url);if(u.protocol!=="https:"||!["www.ecb.europa.eu","www.federalreserve.gov"].includes(u.hostname))return "";}catch{return "";}return '<p class="tiny"><b>'+esc(n.source)+'</b> · '+esc(n.published_at?.slice(0,10))+' · <a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(n.title)+'</a></p>';}).join(""):'<p class="muted">Nessuna notizia verificata disponibile nel feed.</p>')+
 '<p class="tiny">'+esc(Object.entries(sources).map(([k,v])=>k+": "+(v.state==="ok"?v.count+" titoli":"non disponibile")).join(" · "))+'</p></div>'+
 (r.archived_watch?.length?'<details class="panel"><summary>Osservazioni archiviate</summary>'+r.archived_watch.map(x=>'<p class="tiny">'+esc(x.name+" · "+x.first_observed_at.slice(0,10)+" · "+x.reason)+'</p>').join("")+'</details>':'')+'</details>'+
 '<p class="tiny">Market data by Sparcero. Dati grezzi, non rettificati; raccolta e osservazioni distinte da PAC, ordini e portafogli virtuali operativi.</p>';
}

function scanner(){
 if(!demoMode&&sparceroStatus?.strategy==="sector_dynamic")return head("Opportunità BOOST","Ricerca settoriale e monitoraggio tattico")+sectorResearchPage()+sparceroOverview()+'<details class="panel"><summary>Diagnostica storica Yahoo</summary>'+rotationOverview()+recoveryOverview()+'</details>';
 const b=boostState(),selection=opportunityState(b),list=selection.candidates;
 const reference=demoMode?"il benchmark sintetico":"SWDA (MSCI World)";
 return head("Opportunità BOOST","ETF da valutare per una possibile sovraperformance rispetto a "+reference+".")+realPortfolioPanel()+sparceroOverview()+
 (selection.ready?'<p class="boost-meta">Seduta '+esc(b.date)+' · '+list.length+' opportunità tecniche · massimo una per categoria</p>':'')+
 (!selection.ready?'<div class="panel">'+empty("Nessuna opportunità verificata",collectionPaused()&&!demoMode?(sparceroStarted()?"Raccolta di ricerca separata; nessun segnale verificato.":"Raccolta sospesa. Nessuna nuova quotazione o segnale verificato."):"Benchmark o copertura non sufficienti per pubblicare candidati.")+'</div>':
 (list.length?'<div class="cards boost-cards">'+list.map(card).join("")+'</div>':'<div class="panel">'+empty("Nessun candidato BOOST","Nessun ETF supera i filtri tecnici e di rischio nelle categorie selezionate. Non è necessario acquistare.")+'</div>'))+
 '<details class="panel boost-diagnostics" '+(universeQuery||universePage||boostReplay?'open':'')+'><summary>Metodo e qualità dati</summary><p class="tiny">'+esc(coverageMessage(b))+'</p>'+
 '<p class="tiny">Prima le tre categorie in trend relativo e assoluto positivo, con almeno l’80% dei proxy confrontabili e il 60% in sovraperformance. Poi massimo un ETF per categoria. Campione ETF, non ampiezza delle azioni sottostanti; una categoria con un solo prodotto è un proxy singolo.</p>'+
 '<p class="tiny">Filtri tecnici: BOOST ≥ 65; RSI 40–78; distanza SMA50 da −2% a +18%; volatilità 60 sedute ≤ 55%; drawdown massimo 60 sedute non oltre 25%; information ratio positivo; almeno 18/20 sedute con volume e controvalore mediano ≥ €50.000 (solo una sede, non spread/AUM). Score sperimentale: 50% BOOST, 20% information ratio, 15% accelerazione, 15% volume relativo 5/20. Soglie non calibrate.</p>'+
 '<p class="tiny">Regime benchmark: '+esc(selection.marketRegime||"non disponibile")+'. I dati mancanti non valgono come segnali. Il portafoglio virtuale conserva il modello precedente; il nuovo filtro non è validato fuori campione.</p>'+
 (selection.evaluations.some(x=>x.reasons.length)?'<details><summary>Motivi di esclusione</summary>'+selection.evaluations.filter(x=>x.reasons.length).map(x=>'<p class="tiny">'+esc(x.symbol+": "+x.reasons.join("; "))+'</p>').join("")+'</details>':'')+
 (selection.groups.length?'<div class="panel"><h2>Categorie selezionate</h2>'+selection.groups.map(g=>'<p class="tiny">'+esc(g.category)+' · '+g.count+' ETF · 20 sedute '+number(g.relative20)+' p.p. · 60 sedute '+number(g.relative60)+' p.p.</p>').join("")+'</div>':'')+
 '<p class="tiny">Controlli esterni: spread, TER, patrimonio, flussi, componenti sottostanti, catalizzatori, sovrapposizione reale, KID, UCITS e Fineco. In assenza di fonti abilitate, si possono documentare manualmente nell’analisi o nella diagnostica. Non sono verifiche automatiche.</p>'+boostReplayPanel()+catalogOverview()+rotationOverview()+recoveryOverview()+universeDiagnostic(b)+'</details>';
}
function marketPage(){
 const b=boostState(),groups={};for(const f of b.comparable){const k=f.category;(groups[k]??=[]).push(f);}
 const rows=Object.entries(groups).map(([name,group])=>({name,n:group.length,m20:group.reduce((a,f)=>a+f.m.m20,0)/group.length,m60:group.reduce((a,f)=>a+f.m.m60,0)/group.length,relative:group.reduce((a,f)=>a+f.m.relative,0)/group.length})).sort((a,b)=>b.relative-a.relative);
 return head("Market Intelligence","Forza relativa dei settori e delle aree geografiche rispetto al benchmark globale.")+
 '<div class="panel"><div class="panel-head"><div><h2>Rotazione per categoria</h2><p>Media equiponderata dei soli ETF BOOST confrontabili · Benchmark '+esc(demoMode?"DEMO-WORLD":market.benchmark)+'</p></div></div>'+(b.ready&&rows.length?'<div class="table-wrap"><table><thead><tr><th>Categoria</th><th>ETF</th><th>20 sedute</th><th>60 sedute</th><th>Forza relativa</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b>'+esc(r.name)+'</b></td><td>'+r.n+'</td><td class="'+color(r.m20)+'">'+percent(r.m20)+'</td><td class="'+color(r.m60)+'">'+percent(r.m60)+'</td><td class="'+color(r.relative)+'">'+percent(r.relative)+'</td></tr>').join("")+'</tbody></table></div>':empty("Rotazione sospesa",coverageMessage(b),demoMode?"":btn("demo","Prova demo")))+
 '<div class="message">I rendimenti non misurano i flussi di capitale. Campione pilota: una categoria con un solo ETF non rappresenta l’intero settore; nessuna conclusione sull’intero mercato.</div></div>';
}
function backtestPage(){
 const list=Object.values(funds).filter(f=>f.bars.length>=250);
 if(!list.some(f=>f.symbol===backSymbol))backSymbol=list[0]?.symbol||"";
 const canRun=!!backSymbol;
 const result=backResult.length>0;
 return head("Backtest e strategie","Confronta sette regole PAC con versamenti uguali e commissioni.")+
 '<div class="panel"><form id="backtest-form" class="form-grid"><div class="field"><label for="back-symbol">ETF da simulare</label><select id="back-symbol" name="symbol">'+(list.length?list.map(f=>'<option value="'+esc(f.symbol)+'" '+(f.symbol===backSymbol?"selected":"")+'>'+esc(f.symbol+" — "+f.name)+'</option>').join(""):'<option value="">Nessuno storico</option>')+'</select></div><div class="field"><label for="years">Periodo richiesto</label><select id="years" name="years">'+[1,3,5,10].map(n=>'<option '+(backYears===n?"selected":"")+' value="'+n+'">'+n+' anni</option>').join("")+'</select></div><div class="field"><label>Versamento mensile</label><input readonly value="'+esc(money(state.settings.monthly))+'"></div><button type="submit" class="primary" '+(canRun?"":"disabled")+'>Esegui backtest</button></form><p class="tiny">I segnali usano soltanto la seduta precedente; acquisti all’apertura successiva con quote frazionarie rettificate (proxy total return), costi Fineco stimati, nessuna tassazione. Durata effettiva mostrata nella tabella. Non equivale alla replica di ordini reali.</p></div>'+
 (result?'<div class="panel"><div class="panel-head"><div><h2>Capitale nel tempo · '+esc(backBenchmark)+'</h2><p>'+esc(backResult[0].start+' → '+backResult[0].end)+'</p></div>'+btn("exportBacktest","Esporta risultati","outline small")+'</div><div id="chart-holder"></div></div><div class="panel"><h2>Portafogli virtuali · confronto storico</h2><div class="gap"></div><div class="table-wrap"><table><thead><tr><th>Strategia</th><th>Versato</th><th>Valore finale</th><th>P/L vs versato</th><th>Drawdown TWR</th><th>Costi</th><th>Liquidità</th></tr></thead><tbody>'+[...backResult].sort((a,b)=>b.value-a.value).map(r=>'<tr><td><b>'+esc(r.label)+'</b><span class="cell-name">'+r.trades+' acquisti</span></td><td>'+money(r.paid)+'</td><td><b>'+money(r.value)+'</b></td><td class="'+color(r.returnPct)+'">'+percent(r.returnPct)+'</td><td class="negative">'+percent(r.maxDD)+'</td><td>'+money(r.fees)+'</td><td>'+money(r.cash)+'</td></tr>').join("")+'</tbody></table></div><p class="tiny">Il miglior risultato passato non prova un vantaggio futuro. Non vengono ottimizzate automaticamente le soglie né promossi i modelli.</p></div>':empty("Nessun backtest eseguito",canRun?"Scegli un ETF e avvia il confronto.":"Per iniziare importa uno storico o apri la simulazione dimostrativa.",canRun?"":btn("importCsv","Importa storico")+btn("demo","Prova demo")));
}
function drawChart(){
 const holder=$("#chart-holder");if(!holder)return;
 const palette=["#657e9a","#b07d42","#087e80","#7d5bb0","#b65776","#6d994a","#2c67b3"];
 const ref=backResult[0].equity, count=ref.length;if(count<2)return;
 const max=Math.max(...backResult.flatMap(r=>r.equity.map(e=>e.value)),...ref.map(e=>e.paid),1)*1.05;
 const x=i=>58+i/(count-1)*615,y=v=>235-v/max*205;
 let svg='<svg class="chart" viewBox="0 0 700 265" aria-label="Grafico capitale virtuale">';
 for(let k=0;k<=4;k++){const v=max*k/4;svg+='<line x1="58" x2="673" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#d7e1e8" stroke-width="1"/><text x="54" y="'+(y(v)+3)+'" text-anchor="end" class="chart-label">'+number(v/1000,0)+'k €</text>';}
 for(let k=0;k<4;k++){const i=Math.round((count-1)*k/3);svg+='<text x="'+x(i)+'" y="253" text-anchor="'+(k===0?"start":k===3?"end":"middle")+'" class="chart-label">'+esc(ref[i].date.slice(0,7))+'</text>';}
 const step=Math.max(1,Math.floor(count/250)),pathFor=(arr,field)=>arr.map((r,i)=>i%step===0||i===count-1?(i===0?"M":"L")+x(i).toFixed(2)+" "+y(r[field]).toFixed(2):"").filter(Boolean).join(" ");
 svg+='<path d="'+pathFor(ref,"paid")+'" fill="none" stroke="#95a0ab" stroke-width="1.5" stroke-dasharray="4 4"/>';
 backResult.forEach((r,i)=>svg+='<path d="'+pathFor(r.equity,"value")+'" fill="none" stroke="'+palette[i]+'" stroke-width="'+(r.key==="optimized"?3:1.55)+'"/>');svg+='</svg>';
 holder.innerHTML=svg+'<div class="legend">'+backResult.map((r,i)=>'<span><svg width="11" height="9" viewBox="0 0 11 9"><circle cx="4.5" cy="4.5" r="4" fill="'+palette[i]+'"/></svg> '+esc(r.label)+'</span>').join("")+'<span>– – Capitale versato</span></div>';
}
function historyPage(){
 return head("Storico delle analisi","Fotografie salvate sul dispositivo, senza ricostruire segnali retroattivi.",btn("record","Salva fotografia","primary")+btn("exportHistory","Esporta storico"))+
 '<div class="panel">'+(state.history.length?'<div class="table-wrap"><table><thead><tr><th>Data acquisizione</th><th>ETF</th><th>Score</th><th>Stato</th><th>Data quotazione</th></tr></thead><tbody>'+[...state.history].reverse().flatMap(a=>a.rows.map(r=>'<tr><td>'+esc(new Date(a.at).toLocaleString("it-IT"))+'</td><td>'+esc(r.symbol)+'</td><td>'+number(r.score,0)+'</td><td>'+esc(r.status)+'</td><td>'+esc(r.date)+'</td></tr>')).join("")+'</tbody></table></div>':empty("Storico vuoto","Le fotografie vengono salvate solo quando sono disponibili dati validi.",btn("record","Salva fotografia")) )+'</div>';
}
function alerts(){
 const rows=E.plan(state.holdings,funds,state.settings).rows.filter(r=>r.fund?.fresh&&r.sig.key==="buy");
 return head("Avvisi","Finestre PAC candidate per gli ETF monitorati.",btn("notify","Test notifica locale","primary"))+
 '<div class="panel"><div class="panel-head"><h2>Avvisi attivi</h2><span class="tag">'+rows.length+'</span></div>'+ (rows.length?rows.map(r=>'<div class="alert-item"><div class="row split"><b>'+esc(r.symbol)+'</b>'+tag(r.sig)+'</div><p class="muted">PAC Score '+r.m.pac+'/100 · Seduta '+esc(r.m.date)+' · Stima '+money(r.amount)+'</p>'+btn("details","Apri analisi","outline small",r.symbol)+'</div>').join(""):empty("Nessun avviso attivo","Quando arriveranno dati validi e un ETF supererà la soglia, apparirà qui."))+'</div><div class="panel"><h2>Consegna notifiche</h2><p class="muted">Il test locale funziona se il browser concede il permesso. Le notifiche server a telefono chiuso, compresa l’eventuale integrazione ntfy, non sono ancora configurate: serve un canale separato e una verifica di consegna.</p></div>';
}
function settingsPage(){
 const s=state.settings, data=demoMode?E.demo():market;
 return head("Impostazioni e diagnostica","Parametri indipendenti, backup e stato del flusso dati.")+
 '<div class="main-grid"><div><div class="panel"><div class="panel-head"><h2>Commissioni di acquisto</h2></div><form id="fees-form" class="form-grid"><div class="field"><label for="rate">Percentuale (%)</label><input id="rate" name="rate" type="number" min="0" max="10" step=".01" value="'+s.rate+'" required></div><div class="field"><label for="minFee">Minimo (€)</label><input id="minFee" name="minFee" type="number" min="0" max="100" step=".01" value="'+s.minFee+'" required></div><div class="field"><label for="maxFee">Massimo (€)</label><input id="maxFee" name="maxFee" type="number" min="0" max="1000" step=".01" value="'+s.maxFee+'" required></div><div class="field"><label for="theme">Tema</label><select id="theme" name="theme"><option value="light" '+(s.theme==="light"?"selected":"")+'>Chiaro</option><option value="dark" '+(s.theme==="dark"?"selected":"")+'>Scuro</option></select></div><button class="primary span2" type="submit">Salva impostazioni</button></form><p class="tiny">Tariffa predefinita esemplificativa, da confermare con il broker. Puoi correggerla e indicare i singoli ETF senza commissione nel portafoglio.</p></div><div class="panel"><h2>Backup e importazione</h2><p class="muted">Esportazione locale dei dati. Non include segreti o credenziali.</p><div class="actions">'+btn("exportBackup","Esporta backup")+btn("importBackup","Ripristina backup")+btn("exportSymbols","Esporta universo")+btn("importCsv","Importa CSV")+'</div></div><div class="panel"><h2>Ottimizza algoritmo</h2><p class="muted">Esporta risultati e copia il prompt per confrontare le regole con ChatGPT. Nessuna modifica automatica dei parametri.</p><div class="actions">'+btn("optPrompt","Copia prompt")+btn("exportBacktest","Esporta backtest")+'</div></div></div><div><div class="panel"><h2>Diagnostica</h2><div class="gap"></div><div class="row split"><span>Ultimo tentativo</span><b>'+esc(data.updated_at?new Date(data.updated_at).toLocaleString("it-IT"):"Non eseguito")+'</b></div><div class="gap"></div><div class="row split"><span>Dati provider validi</span><b>'+data.attempts.filter(a=>a.status==="ok").length+'</b></div><div class="gap"></div><div class="row split"><span>Recuperati, in verifica</span><b>'+data.attempts.filter(a=>a.status==="repaired").length+'</b></div><div class="gap"></div><div class="row split"><span>Errori / storico non aggiornato</span><b>'+data.attempts.filter(a=>["error","stale"].includes(a.status)).length+'</b></div>'+data.attempts.filter(a=>a.status!=="ok").slice(0,50).map(a=>'<p class="tiny">'+esc(a.symbol+": "+(a.reason||"Errore"))+'</p>').join("")+'<div class="gap"></div>'+btn("refresh","Rileggi snapshot","secondary")+'</div><div class="panel"><h2>Versione 0.5.9</h2><p class="tiny">Acquisizione a blocchi, recupero Yahoo repair e diagnostica distinta dai dati originali; raccolta privata cifrata. La copertura e il feed live vanno verificati prima dell’uso operativo.</p></div></div></div>';
}
function dialog(html){$("#dialog-content").innerHTML=html;if(!$("#dialog").open)$("#dialog").showModal();}
function closeDialog(){$("#dialog").close();}
function holdingForm(symbol){
 const h=state.holdings.find(x=>x.symbol===symbol);
 const options=[...new Map([...catalog,...Object.values(funds)].map(f=>[f.symbol,f])).values()].map(f=>'<option value="'+esc(f.symbol)+'">'+esc(f.name)+'</option>').join("");
 dialog('<h2>'+(h?"Modifica ETF":"Aggiungi ETF")+'</h2><p class="muted">Inserisci il ticker (es. SWDA), il simbolo Yahoo (.MI o .DE) o un ISIN del catalogo. Se non corrisponde a un ETF identificato rimarrà in attesa.</p><form id="holding-form" class="form-grid"><input type="hidden" name="original" value="'+esc(h?.symbol||"")+'"><div class="field span2"><label for="symbol">Ticker o ISIN</label><input name="symbol" id="symbol" required maxlength="30" list="ticker-options" value="'+esc(h?.symbol||"")+'" placeholder="SWDA.MI"><datalist id="ticker-options">'+options+'</datalist></div><div class="field"><label for="qty">Quote possedute</label><input id="qty" name="qty" type="number" step=".001" min="0" max="1000000000" required value="'+(h?.qty??0)+'"></div><div class="field"><label for="cost">Prezzo medio (€)</label><input id="cost" name="cost" type="number" step=".01" min="0" max="1000000000" required value="'+(h?.cost??0)+'"></div><div class="field"><label for="target">Peso obiettivo (%)</label><input id="target" name="target" type="number" step=".1" min="0" max="100" required value="'+(h?.target??0)+'"></div><div class="field"><label class="check"><input name="commissionFree" type="checkbox" '+(h?.commissionFree?"checked":"")+'> Commissione zero</label></div><button type="submit" class="primary span2">Salva ETF</button></form>');
}
function details(symbol){
 const f=funds[symbol],m=f?.m;
 if(!m){dialog('<h2>'+esc(symbol)+'</h2><p class="muted">Non ci sono prezzi sufficienti o l’archivio è bloccato. Se il ticker non è nel catalogo, esportalo per aggiungerlo all’universo; puoi anche importare uno storico per ricerca.</p><div class="actions">'+btn("exportSymbols","Esporta ticker")+btn("importCsv","Importa CSV")+'</div>');return;}
 const candidate=tab==="scanner"?opportunityState().candidates.find(x=>x.symbol===symbol):null;
 if(candidate){
  const t=candidate.t,g=candidate.group,p=portfolioInfo(f);
  dialog('<h2>'+esc(symbol)+'</h2><p class="muted">'+esc(f.name)+' · '+esc(t.kind)+'</p><div class="row split">'+tag({key:"watch",label:demoMode?"Candidato simulato":"Candidato tecnico"})+'<div><span class="score-num">'+candidate.score+'</span><span class="muted"> /100 opportunità</span></div></div>'+meter(candidate.score)+chartSpark(f.bars)+'<div class="fund-metrics">'+[["Forza rel. 5",pp(t.rel5)],["Forza rel. 20",pp(t.rel20)],["Forza rel. 60",pp(t.rel60)],["Forza rel. 120",pp(t.rel120)],["Accelerazione relativa",pp(t.acceleration)],["Information ratio 60",number(t.informationRatio,2)],["Volatilità 60 annualizzata",number(t.vol60)+"%"],["Max drawdown 60",percent(t.dd60)],["RSI",number(m.rsi)],["Distanza SMA50",percent(t.dist50)],["Volume medio 5 / 20",number(t.rvol5,2)+"×"],["Controvalore mediano 20",money(t.turnover)],["Sedute con volume",t.volumeDays+"/20"]].map(([l,v])=>'<div><span>'+esc(l)+'</span><b>'+esc(v)+'</b></div>').join("")+'</div><p class="tiny">Categoria: '+g.count+' ETF · excess medio 20: '+pp(g.relative20)+' · excess medio 60: '+pp(g.relative60)+' · '+(g.count===1?"proxy singolo; ampiezza non stimabile":number(g.breadth*100,0)+"% proxy forti")+'.</p><p class="tiny">Seduta: '+esc(m.date)+' · Fonte: '+esc(f.source)+' · ISIN: '+esc(f.isin||"non confermato")+' · Nessuna garanzia di sovraperformance.</p>'+
   '<p class="tiny">Portafoglio locale: '+(p.same?"ETF già presente. ":p.related?p.related+" posizioni della stessa categoria. ":"Nessuna posizione affine identificata. ")+p.known+'/'+p.total+' posizioni classificate. Non misura la sovrapposizione delle aziende sottostanti.</p>'+
   (demoMode?'<p class="tiny">Verifiche esterne non disponibili in demo.</p>':btn("evidence","Verifiche esterne ("+candidate.e.missing+" mancanti)","outline",symbol))+'<div class="gap"></div>'+btn("copySymbol","Copia analisi","outline"));
  return;
 }
 const sig=f.fresh?E.signal(m,state.settings.threshold):{key:"missing",label:f.data_origin==="repaired"?"Ricostruito / solo ricerca":"Solo storico / dati non aggiornati"};
 dialog('<h2>'+esc(symbol)+'</h2><p class="muted">'+esc(f.name)+'</p><div class="row split">'+tag(sig)+'<div><span class="score-num">'+(f.fresh?m.pac:"—")+'</span><span class="muted"> /100 PAC</span></div></div>'+meter(f.fresh?m.pac:null,trendClass(m))+chartSpark(f.bars)+'<div class="fund-metrics">'+[[f.data_origin==="repaired"?"Chiusura ricostruita":"Prezzo chiusura",money(m.price)],["RSI",number(m.rsi)],["Drawdown",percent(m.dd)],["20 sedute",percent(m.m20)],["60 sedute",percent(m.m60)],["Forza rel.",percent(m.relative)],["Distanza SMA200",percent(m.dist200)],["RVOL",number(m.rvol,2)],["Volatilità ann.",number(m.volatility)+"%"]].map(([l,v])=>'<div><span>'+l+'</span><b>'+esc(v)+'</b></div>').join("")+'</div><p class="tiny">Seduta: '+esc(m.date)+' · Fonte: '+esc(f.source)+' · ISIN: '+esc(f.isin||"non confermato")+' · '+esc(f.currency||"")+' · UCITS / Fineco: non verificati.</p><details open><summary>Componenti del PAC Score'+(f.fresh?'':' · solo storico')+'</summary>'+m.weights.map(w=>'<div class="gap"></div><div class="meter-label"><span>'+esc(w.label)+' · '+w.weight+'%</span><b>'+number(w.value,0)+'/100</b></div>'+meter(w.value)).join("")+'</details><div class="gap"></div><div class="actions">'+btn("copySymbol","Copia analisi","secondary",symbol)+btn("addFrom","Aggiungi al portafoglio","outline",symbol)+'</div>');
}
function download(name,data,type="application/json"){const blob=new Blob([typeof data==="string"?data:jsonSafe(data)],{type});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
async function copy(value){try{await navigator.clipboard.writeText(value);}catch{const t=document.createElement("textarea");t.value=value;document.body.append(t);t.select();const ok=document.execCommand("copy");t.remove();if(!ok){toast("Impossibile copiare automaticamente.");return;}}toast("Copiato");}
function record(){const rows=E.plan(state.holdings,funds,state.settings).rows.filter(r=>r.fund?.fresh&&r.m).map(r=>({symbol:r.symbol,score:r.m.pac,date:r.m.date,status:r.sig.label}));if(!rows.length){toast("Nessun dato aggiornato da archiviare.");return;}const prev=state.history.at(-1);if(prev&&JSON.stringify(prev.rows)===JSON.stringify(rows)){toast("Fotografia già presente.");return;}state.history.push({at:new Date().toISOString(),rows});persist();toast("Fotografia salvata");render();}
function openPicker(mode){pickerMode=mode;const p=$("#file-picker");p.accept=mode==="csv"?".csv,text/csv":".json,application/json";p.value="";p.click();}
function vaultHelp(){dialog('<h2>Archivio privato</h2><p>Il workflow pubblica soltanto diagnostica e, se configurato, dati cifrati con AES-256-GCM. Crea nel repository <b>ETF SCANNER</b> un Actions repository secret chiamato <code>ETF_DATA_PASSPHRASE</code> (password casuale, unica, almeno 20 caratteri). Non inserirla nel codice o in ChatGPT. Dopo una scansione riuscita, usa la stessa password qui.</p><p class="tiny">Lo sblocco è temporaneo per impostazione predefinita. Con Ricorda questo dispositivo, il browser può riaprire l’archivio per 30 giorni. Se la perdi, lo storico cifrato non è recuperabile. Prima di attivare la raccolta completa verifica le condizioni d’uso del provider. Non è stato attivato alcun abbonamento.</p>');}
function unlockForm(){
 if(!archiveAvailable()){vaultHelp();return;}
 const canRemember=typeof ETFVault!=="undefined"&&ETFVault.supported();
 dialog('<h2>Sblocca radar ETF</h2><p class="muted">Usa la password dell’archivio impostata su GitHub. Non viene inviata al server.</p><form id="vault-form" class="form-grid"><div class="field span2"><label for="vault-pass">Password archivio</label><input id="vault-pass" name="passphrase" type="password" minlength="20" maxlength="256" required autocomplete="off"></div>'+(canRemember?'<div class="field span2"><label class="row"><input type="checkbox" name="remember" value="yes"> Ricorda questo dispositivo (30 giorni)</label><p class="tiny">Solo su un dispositivo personale: chi accede a questo browser potrà aprire l’archivio. La password è cifrata localmente.</p></div>':'<p class="tiny span2">Lo sblocco persistente non è disponibile in questo browser.</p>')+'<button class="primary span2" type="submit">Sblocca</button></form>');
}
function clearVault(){
 clearReal();
 vaultGeneration++;vaultPassphrase="";researchWatch=null;rememberUntil=0;clearTimeout(rememberTimer);rememberTimer=null;
 market=publicMarket;catalog=baseCatalog;backResult=[];
 if($("#dialog").open)closeDialog();$("#dialog-content").innerHTML="";
 rebuild();render();
}
async function lockVault(){
 clearVault();
 try{if(typeof ETFVault!=="undefined"&&ETFVault.supported())await ETFVault.forget();
  try{localStorage.setItem(DEVICE_LOCK_KEY,String(Date.now())+"-"+Math.random());}catch{}
  toast("Archivio bloccato; sblocco persistente rimosso.");
 }catch{toast("Archivio bloccato in questa sessione, ma memoria locale non cancellabile. Cancella i dati del sito dal browser.");}
}
function checkDeviceExpiry(){
 clearTimeout(rememberTimer);rememberTimer=null;
 if(!rememberUntil)return;
 const left=rememberUntil-Date.now();
 if(left<=0){void lockVault();return;}
 rememberTimer=setTimeout(checkDeviceExpiry,Math.min(left,24*60*60*1000));
}
window.addEventListener("focus",checkDeviceExpiry);
document.addEventListener("visibilitychange",checkDeviceExpiry);
window.addEventListener("storage",ev=>{if(ev.key===DEVICE_LOCK_KEY)clearVault();});
async function readPrivate(passphrase,generation){
 const r=await fetch("market.sealed.json",{cache:"no-cache"});if(!r.ok)throw Error("Archivio non disponibile");
 const d=await ETFVault.open(await r.json(),passphrase);
 if(generation!==vaultGeneration)return false;
 if(d.updated_at!==publicMarket.sealed_updated_at)throw Error("Snapshot cifrato e diagnostica non sincronizzati");
 if(r.headers.get("X-Offline")==="1"||d.updated_at!==publicMarket.updated_at||publicMarket.offline)d.funds=d.funds.map(f=>({...f,status:"stale"}));
 catalog=Array.isArray(d.catalog)?d.catalog:baseCatalog;market={...d,private_available:true};return true;
}
async function readSectorWatch(passphrase,generation){
 if(!sparceroStatus?.watch_available){if(generation===vaultGeneration)researchWatch=null;return false;}
 const r=await fetch("booster-watch.sealed.json",{cache:"no-cache"});if(!r.ok)throw Error("Radar non disponibile");
 const d=await ETFVault.open(await r.json(),passphrase);
 if(generation!==vaultGeneration)return false;
 if(d.kind!=="booster-sector-watch"||d.operational!==false||d.updated_at!==sparceroStatus.watch_updated_at||!Array.isArray(d.funds))throw Error("Radar non sincronizzato");
 researchWatch={...d,offline:r.headers.get("X-Offline")==="1"||sparceroStatus.offline};return true;
}
async function unlockVault(passphrase,{remember=false,expires=0,automatic=false}={}){const generation=++vaultGeneration;try{
 const legacy=publicMarket.private_available?await readPrivate(passphrase,generation).catch(()=>false):false;
 const radar=await readSectorWatch(passphrase,generation).catch(()=>{if(generation===vaultGeneration)researchWatch=null;return false;});
 if(generation!==vaultGeneration)return false;
 if(!legacy&&!radar)throw Error("Nessun archivio sbloccabile");
 if(automatic&&expires<=Date.now())throw Error("Sblocco scaduto");
 let savedUntil=expires,persistenceError=false;
 if(!automatic&&typeof ETFVault!=="undefined"&&ETFVault.supported()){
  try{savedUntil=remember?await ETFVault.remember(passphrase):(await ETFVault.forget(),0);}
  catch{persistenceError=true;savedUntil=0;try{await ETFVault.forget();}catch{}}
 }
 if(generation!==vaultGeneration)return false;
 vaultPassphrase=passphrase;rememberUntil=savedUntil;
 await loadReal(generation);if(generation!==vaultGeneration)return false;await syncReal();if(generation!==vaultGeneration)return false;
 if(!automatic){if($("#dialog").open)closeDialog();$("#dialog-content").innerHTML="";}
 checkDeviceExpiry();rebuild();render();
 if(!automatic)toast(persistenceError?"Archivio sbloccato; impossibile ricordare il dispositivo.":savedUntil?"Archivio sbloccato. Dispositivo ricordato per 30 giorni.":"Archivio sbloccato in questa sessione.");
 return true;
 }catch{if(generation===vaultGeneration){clearReal();vaultPassphrase="";researchWatch=null;market=publicMarket;catalog=baseCatalog;rememberUntil=0;rebuild();render();if(!automatic)toast("Sblocco non riuscito: verifica password e disponibilità dell’archivio.");}return false;}}
async function restoreDevice(){
 if(typeof ETFVault==="undefined"||!ETFVault.supported()||!archiveAvailable()||vaultPassphrase)return;
 const generation=vaultGeneration;
 try{const item=await ETFVault.restore();if(!item||generation!==vaultGeneration||vaultPassphrase||$("#dialog").open)return;
  await unlockVault(item.passphrase,{expires:item.expires,automatic:true});
 }catch{/* No access to local storage: fall back to manual unlock. */}
}
async function refresh(){
 feedPolicy={state:"awaiting_authorization"};
 try{const r=await fetch("sparcero-status.json",{cache:"no-cache"});if(!r.ok)throw Error();const d=await r.json();if(d.schema!==1||d.provider!=="Sparcero"||d.collection_mode!=="raw_research_archive"||d.operational!==false)throw Error();sparceroStatus={...d,offline:r.headers.get("X-Offline")==="1"};}catch{if(sparceroStatus)sparceroStatus={...sparceroStatus,offline:true};}

 try{const r=await fetch("feed-policy.json",{cache:"no-cache"});if(r.ok&&r.headers.get("X-Offline")!=="1"){const d=await r.json();if(d.schema===1&&d.state==="authorized"&&d.provider==="Yahoo Finance via yfinance"&&[20,60,90,120].includes(d.batch_target)&&typeof d.authorization_reference==="string"&&d.authorization_reference.trim())feedPolicy=d;}}catch{}
 try{const c=await fetch("catalog.json",{cache:"no-cache"});if(c.ok){const d=await c.json();if(d.schema===2&&Array.isArray(d.universe)){baseCatalog=d.universe;catalog=baseCatalog;}}}catch{}
 try{const c=await fetch("catalog-status.json",{cache:"no-cache"});if(c.ok){const d=await c.json();if(d.schema===1)catalogStatus=c.headers.get("X-Offline")==="1"?{...d,status:"stale"}:d;}}catch{}
 try{const r=await fetch("repair-validation.json",{cache:"no-cache"});if(r.ok){const d=await r.json();if(d.schema===1)repairValidation=d;}}catch{}
 try{const r=await fetch("market.json",{cache:"no-cache"});if(!r.ok)throw Error();const d=await r.json();if(d.schema!==1||d.project!=="etf-scanner"||!Array.isArray(d.funds)||!Array.isArray(d.attempts))throw Error();
  // Legacy public snapshots are intentionally not loaded by the private-data UI.
  publicMarket={...d,funds:[],offline:r.headers.get("X-Offline")==="1"};market=publicMarket;
  if(vaultPassphrase&&publicMarket.private_available){const gen=vaultGeneration;try{await readPrivate(vaultPassphrase,gen);}catch{if(gen===vaultGeneration){toast("Archivio precedente non disponibile; verifica separata del radar.");}}}
 }catch{toast("Diagnostica non disponibile. Nessun segnale nuovo.");publicMarket={...publicMarket,offline:true};market={...market,funds:market.funds.map(f=>({...f,status:"stale"}))};}
 if(vaultPassphrase){const gen=vaultGeneration;try{await readSectorWatch(vaultPassphrase,gen);}catch{if(gen===vaultGeneration)researchWatch=null;}}
 await syncReal();rebuild();render();}

function exportSymbols(){const universe=state.holdings.map(h=>h.symbol).filter(s=>!/^DEMO-/.test(s)&&!(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(s)));if(!universe.length){toast("Nessun ticker reale esportabile.");return;}download("etf-universe-tickers.txt",universe.join(","),"text/plain");}
function showDemo(){
 const next=!demoMode;if($("#dialog").open)closeDialog();$("#dialog-content").innerHTML="";demoMode=next;state=readLocal(next?DEMOKEY:KEY);if(next&&!state.holdings.length){state.holdings=[{symbol:"DEMO-WORLD",qty:22,cost:101,target:60,commissionFree:true},{symbol:"DEMO-SECTOR",qty:6,cost:82,target:25,commissionFree:false},{symbol:"DEMO-BOND",qty:12,cost:95,target:15,commissionFree:false}];persist();}
 backResult=[];backSymbol="";rebuild();render();}
document.addEventListener("click",async ev=>{
 const b=ev.target.closest("button");if(!b)return;
 if(b.dataset.view){changeTab(b.dataset.view);return;}
 const a=b.dataset.action,v=b.dataset.value;
 if(!a)return;
 if(a==="universeNext"||a==="universePrev"){universePage=Math.max(0,universePage+(a==="universeNext"?1:-1));render();view.querySelector(".boost-diagnostics")?.setAttribute("open","");view.querySelector("#universe-diagnostic")?.setAttribute("open","");}
 if(a==="add"||a==="edit")holdingForm(v);
 if(a==="addFrom"){closeDialog();if(state.holdings.some(h=>h.symbol===v)){toast("ETF già presente");return;}holdingForm("");$("#symbol").value=v;}
 if(a==="remove"){dialog('<h2>Rimuovere '+esc(v)+'?</h2><p>La posizione sarà cancellata da questo portafoglio locale.</p>'+btn("confirmRemove","Rimuovi","danger-btn",v));}
 if(a==="confirmRemove"){state.holdings=state.holdings.filter(h=>h.symbol!==v);persist();closeDialog();render();}
 if(a==="boostReplay"){
  b.disabled=true;b.textContent="Calcolo…";const source=demoMode?E.demo():market,mode=demoMode;
  setTimeout(()=>{if(mode!==demoMode||(!mode&&source!==market))return;boostReplay=B.replay(E,source,{demo:mode,commission:{rate:state.settings.rate/100,min:state.settings.minFee,max:state.settings.maxFee}});render();},30);
 }
 if(a==="details")details(v);
 if(a==="evidence")showEvidence(v);
 if(a==="editEvidence"){const [symbol,key]=v.split("|");editEvidence(symbol,key);}
 if(a==="clearEvidence"&&!demoMode){const [symbol,key]=v.split("|"),f=funds[symbol];if(f&&state.evidence[evidenceId(f)]){delete state.evidence[evidenceId(f)][key];persist();render();showEvidence(symbol);}}
 if(a==="demo")showDemo();
 if(a==="vaultHelp")vaultHelp();
 if(a==="unlock")unlockForm();
 if(a==="lock")await lockVault();
 
 if(a==="refresh")await refresh();
 if(a==="sectorDetails")sectorDetails(v);
 if(a==="themeDetails")themeDetails(v);
 if(a==="sectorMore"){sectorShown+=12;render();view.querySelector("#sector-explore")?.setAttribute("open","");}
 if(a==="virtualView")changeTab("virtual");
 if(a==="virtualExport"){const book=virtualBook();if(book)download("etf-boost-virtual-"+(demoMode?"demo":"paper")+".json",{project:"etf-scanner",simulation:book});}
 if(a==="record")record();
 if(a==="exportBackup")download("etf-scanner-backup"+(demoMode?"-demo":"")+".json",{project:"etf-scanner",demo:demoMode,state});
 if(a==="exportHistory")download("etf-scanner-history.json",state.history);
 if(a==="exportSymbols")exportSymbols();
 if(a==="exportBacktest"){if(!backResult.length){toast("Esegui prima un backtest.");return;}download("etf-backtest-"+backBenchmark+".json",{demo:demoMode,symbol:backBenchmark,results:backResult});}
 if(a==="importBackup")openPicker("backup");
 if(a==="importCsv"){if($("#dialog").open)closeDialog();openPicker("csv");}
 if(a==="copy")copy("Analizza criticamente questo PAC sperimentale. Non trattare gli score come probabilità. "+jsonSafe({demo:demoMode,data: E.plan(state.holdings,funds,state.settings).rows.map(r=>({symbol:r.symbol,score:r.fund?.fresh?r.m?.pac:null,date:r.m?.date,amount:r.amount,status:r.sig.label}))}));
 if(a==="copySymbol")copy("Analizza criticamente l'ETF senza dare per certi i segnali. "+jsonSafe({demo:demoMode,symbol:v,metrics:funds[v]?.m,source:funds[v]?.source,verified:funds[v]?.fresh}));
 if(a==="optPrompt")copy("Valuta il backtest allegato, confronta costi, liquidità, rischio e benchmark PAC tradizionale. Controlla bias e sensibilità. Non promuovere automaticamente nuove soglie. Proponi un test fuori campione.");
 if(a==="notify"){
  if(!("Notification"in window)){toast("Notifiche non supportate dal browser.");return;}
  try{const permission=await Notification.requestPermission();if(permission!=="granted"){toast("Permesso non concesso.");return;}const reg=await navigator.serviceWorker?.getRegistration();if(reg)await reg.showNotification("ETF Scanner",{body:"Notifica locale di prova, nessun segnale di mercato."});else new Notification("ETF Scanner",{body:"Notifica locale di prova."});toast("Notifica di test richiesta al browser.");}catch{toast("Notifica locale non disponibile.");}
 }
});
document.addEventListener("submit",ev=>{
 const f=ev.target;if(!["pac-form","holding-form","fees-form","backtest-form","vault-form","virtual-demo-form","evidence-form"].includes(f.id))return;ev.preventDefault();const d=new FormData(f);
 if(f.id==="evidence-form"){
  if(demoMode)return;const symbol=String(d.get("symbol")),key=String(d.get("key")),fund=funds[symbol],field=B.evidenceFields.find(x=>x.key===key);if(!fund||!field)return;
  const id=evidenceId(fund),raw=String(d.get("value")||"").trim();if(!raw){toast("Dato mancante");return;}
  const rec={value:field.options?raw:Number(raw),date:String(d.get("date")),source:String(d.get("source"))};
  if(rec.date>new Date().toISOString().slice(0,10)){toast("Data futura non valida");return;}
  const next=B.safeEvidence({...state.evidence,[id]:{...state.evidence[id],[key]:rec}});
  if(!next[id]?.[key]){toast("Dato o fonte non validi");return;}state.evidence=next;persist();render();showEvidence(symbol);toast("Verifica dichiarata salvata sul dispositivo");return;
 }
 if(f.id==="vault-form"){const pass=String(d.get("passphrase")||"");const remember=d.get("remember")==="yes";f.reset();unlockVault(pass,{remember});return;}
 const n=k=>Number(d.get(k));
 if(f.id==="virtual-demo-form"){if(!demoMode)return;state.virtualDemo=V.settings({initialCapital:n("capital"),orderBudget:n("budget"),trailingPct:n("stop"),maxNew:n("maxNew")});virtualDemoCache=null;persist();render();toast("Demo ricalcolata");return;}
 if(f.id==="pac-form"){Object.assign(state.settings,{monthly:n("monthly"),available:n("available"),daysLeft:n("daysLeft"),threshold:n("threshold"),mode:d.get("mode")});backResult=[];persist();render();toast("Piano ricalcolato");}
 if(f.id==="fees-form"){if(n("maxFee")<n("minFee")){toast("Il massimo non può essere inferiore al minimo");return;}Object.assign(state.settings,{rate:n("rate"),minFee:n("minFee"),maxFee:n("maxFee"),theme:d.get("theme")});backResult=[];boostReplay=null;persist();render();toast("Impostazioni salvate");}
 if(f.id==="holding-form"){const symbol=resolveSymbol(String(d.get("symbol")));const original=String(d.get("original"));
  if(!/^[A-Z0-9][A-Z0-9.=-]{0,29}$/.test(symbol)){toast("Ticker o ISIN non valido");return;}
  const existing=state.holdings.some(h=>h.symbol!==original&&(h.symbol===symbol||(funds[symbol]?.isin&&funds[h.symbol]?.isin===funds[symbol].isin)));
  if(existing){toast("ETF o ISIN già presente");return;}
  const h={symbol,qty:n("qty"),cost:n("cost"),target:n("target"),commissionFree:d.has("commissionFree")};const i=state.holdings.findIndex(x=>x.symbol===original);if(i>=0)state.holdings[i]=h;else state.holdings.push(h);persist();closeDialog();render();toast("ETF salvato");}
 if(f.id==="backtest-form"){
  const symbol=String(d.get("symbol"));if(!funds[symbol])return;backSymbol=symbol;backYears=n("years");const holdings=state.holdings.find(h=>h.symbol===symbol);
  const commission=holdings?.commissionFree?{rate:0}:{rate:state.settings.rate/100,min:state.settings.minFee,max:state.settings.maxFee};
  f.querySelector("button").disabled=true;f.querySelector("button").textContent="Calcolo…";setTimeout(()=>{backResult=E.backtest(funds[symbol].bars,{monthly:state.settings.monthly,years:backYears,threshold:state.settings.threshold,commission});backBenchmark=symbol;render();if(!backResult.length)toast("Storico o budget insufficiente");},30);
 }
});
$("#file-picker").addEventListener("change",async ev=>{
 const file=ev.target.files[0];if(!file)return;if(file.size>5e6){toast("File troppo grande");return;}
 try{
 const raw=await file.text();
 if(pickerMode==="backup"){const d=JSON.parse(raw);if(d.project!=="etf-scanner"||d.demo!==demoMode||!d.state)throw Error("Backup non compatibile con questa modalità");if(!window.confirm("Sostituire il portafoglio e la configurazione locali con il backup?"))return;state=safeState(d.state);persist();rebuild();render();toast("Backup ripristinato");}
 if(pickerMode==="csv"){const lines=raw.trim().split(/\r?\n/);const delimiter=lines[0].includes(";")?";":",",header=lines.shift().toLowerCase().split(delimiter).map(s=>s.trim().replace(/^"|"$/g,""));
 const idx=(...names)=>header.findIndex(h=>names.includes(h));const di=idx("date","data"),oi=idx("open","apertura"),ci=idx("close","chiusura"),ai=idx("adj close","adj_close","adjusted_close","chiusura_rettificata"),vi=idx("volume");
 if([di,oi,ci,ai,vi].some(x=>x<0))throw Error("CSV richiesto: Date, Open, Close, Adj Close, Volume");const bars=lines.filter(x=>x.trim()).map(line=>{const x=line.split(delimiter).map(v=>v.trim().replace(/^"|"$/g,""));const value=i=>delimiter===";"?Number(x[i].replace(",",".")):Number(x[i]);return [x[di],value(oi),value(ci),value(ai),value(vi)];}).sort((a,b)=>a[0].localeCompare(b[0]));
 if(!E.validBars(bars)||bars.length<220)throw Error("Minimo 220 barre univoche, date ISO e numeri positivi");
 const symbol=String(window.prompt("Ticker del CSV (es. SWDA.MI)",file.name.replace(/\.csv$/i,"").toUpperCase())||"").trim().toUpperCase();if(!/^[A-Z0-9][A-Z0-9.=-]{0,29}$/.test(symbol))throw Error("Ticker non valido");
 if(market.funds.some(f=>f.symbol===symbol))throw Error("Il ticker esiste già nel feed; usa un identificativo CSV distinto");
 state.imports=state.imports.filter(f=>f.symbol!==symbol);state.imports.push({symbol,name:symbol,category:"Importato",currency:"EUR",status:"import",source:"CSV importato",bars});persist();backResult=[];backSymbol=symbol;rebuild();changeTab("backtest");toast("CSV importato per il backtest, non come segnale reale");}
 }catch(e){toast(e.message||"File non valido");}
});
$("#reload").addEventListener("click",refresh);
window.addEventListener("beforeinstallprompt",ev=>{ev.preventDefault();installEvent=ev;$("#install").hidden=false;});
$("#install").addEventListener("click",async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$("#install").hidden=true;}});
if("serviceWorker"in navigator&&location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(()=>{});
refresh().then(restoreDevice);
setInterval(()=>{if(!document.hidden&&!$("#dialog").open&&!realBusy&&realEnabled())void refresh();},15*60*1000);

document.addEventListener("submit",ev=>{if(ev.target.id!=="universe-search")return;ev.preventDefault();universeQuery=String(new FormData(ev.target).get("query")||"").slice(0,100);universePage=0;render();view.querySelector(".boost-diagnostics")?.setAttribute("open","");view.querySelector("#universe-diagnostic")?.setAttribute("open","");});


document.addEventListener("submit",ev=>{
 const f=ev.target;if(!["sector-search","sector-scenario-form"].includes(f.id))return;ev.preventDefault();const d=new FormData(f);
 if(f.id==="sector-search"){sectorQuery=String(d.get("query")||"").slice(0,100);sectorShown=12;render();view.querySelector("#sector-explore")?.setAttribute("open","");return;}
 const k=String(d.get("key")),r=researchWatch?.funds.find(x=>x.id===k),entry=Number(d.get("entry")),target=Number(d.get("target")),trail=Number(d.get("trail"));
 if(!r||!vaultPassphrase||!Number.isFinite(entry)||entry<=0||entry>10000000||![30,40,50].includes(target)||!Number.isFinite(trail)||trail<1||trail>50)return;
 try{const x=scenarioStore();x[k]={entry,target,trail};localStorage.setItem(KEY+"-sector-scenarios",JSON.stringify(x));}catch{toast("Impossibile salvare scenario");return;}
 $("#dialog-content").innerHTML="";closeDialog();sectorDetails(k);
});
