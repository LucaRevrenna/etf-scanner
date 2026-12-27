"use strict";
/* This module uses the same unlock session as the encrypted radar.
   The ledger is deliberately NOT part of app.js state/exportBackup. */
const RP=ETFReal;
let realBook=null,realRaw=null,realError=false,realBusy=false,realLoadSequence=0;
const realEnabled=()=>!demoMode&&Boolean(vaultPassphrase);
const realBlocked=()=>B.researchTop3(researchWatch,sparceroStatus).blocked;
function clearReal(){realLoadSequence++;realBook=null;realRaw=null;realError=false;realBusy=false;}
async function loadReal(generation=vaultGeneration){
 const seq=++realLoadSequence;
 try{
  const raw=localStorage.getItem(RP.KEY);
  const book=raw?await RP.open(JSON.parse(raw),vaultPassphrase):RP.empty();
  if(generation!==vaultGeneration||seq!==realLoadSequence||!vaultPassphrase)return;
  realRaw=raw;realBook=book;realError=false;
 }catch{if(generation===vaultGeneration&&seq===realLoadSequence){realBook=null;realRaw=null;realError=true;}}
}
async function saveReal(book,{replace=false}={}){
 if(!realEnabled()||realBusy)return false;
 const generation=vaultGeneration,pass=vaultPassphrase;
 realBusy=true;
 try{
  const expected=replace?localStorage.getItem(RP.KEY):realRaw;
  if(localStorage.getItem(RP.KEY)!==expected)throw Error("Portafoglio modificato in un’altra scheda. Rileggi prima di salvare.");
  const sealed=JSON.stringify(await RP.seal(book,pass));
  if(generation!==vaultGeneration||!realEnabled())return false;
  if(localStorage.getItem(RP.KEY)!==expected)throw Error("Portafoglio modificato in un’altra scheda. Rileggi prima di salvare.");
  localStorage.setItem(RP.KEY,sealed);realRaw=sealed;realBook=book;realError=false;return true;
 }catch(e){if(generation===vaultGeneration)toast(e.message||"Salvataggio cifrato non riuscito");return false;}
 finally{if(generation===vaultGeneration)realBusy=false;}
}
async function syncReal(){
 if(!realEnabled()||!realBook||realBusy)return;
 const next=JSON.parse(JSON.stringify(realBook));
 if(RP.sync(next,researchWatch,realBlocked()))await saveReal(next);
}
window.addEventListener("storage",async ev=>{
 if(ev.key!==RP.KEY||!realEnabled())return;
 await loadReal();if(realEnabled()){if($("#dialog").open)closeDialog();$("#dialog-content").innerHTML="";render();}
});
function realBuyButton(r){
 if(!realEnabled()||!realBook||!RP.listing(r))return "";
 const count=realBook.lots.filter(l=>l.isin===r.isin&&RP.balance(l).remaining>0).length;
 return btn("realBuy",count?"Acquistato · altra tranche":"Acquistato","primary small",r.id);
}
function realInput(name,label,val,min,max,step="any"){
 return '<div class="field"><label for="real-'+name+'">'+esc(label)+'</label><input id="real-'+name+'" name="'+name+'" type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(val??"")+'" required></div>';
}
function realDate(min,value=RP.today()){return '<div class="field"><label for="real-date">Data</label><input id="real-date" name="date" type="date" min="'+esc(min)+'" max="'+RP.today()+'" value="'+esc(value)+'" required></div>';}
function realDialog(html){if($("#dialog").open)closeDialog();dialog(html);}
function realLot(id){return realBook?.lots.find(l=>l.id===id);}
function realBuy(id){
 const r=researchWatch?.funds.find(x=>x.id===id);
 if(!realEnabled()||!realBook||!RP.listing(r))return;
 const prev=realBook.lots.find(l=>l.isin===r.isin&&RP.balance(l).remaining>0);
 const suggested=RP.trailDefault(!realBlocked()?r.metrics?.volatility:null);
 realDialog('<h2>Acquistato · '+esc(r.symbol)+'</h2><p>'+esc(r.name)+' · '+esc(r.isin)+' · '+esc(r.mic)+' · EUR</p><p class="tiny">Registra esclusivamente un acquisto già eseguito su questa quotazione. Nessun ordine al broker.'+(prev?" Un’altra tranche sarà registrata separatamente.":"")+'</p><form method="dialog" id="real-buy-form" class="form-grid"><input type="hidden" name="record_id" value="'+esc(id)+'">'+realDate("2000-01-01")+realInput("price","Prezzo effettivo per quota (€)","",.000001,1e7)+realInput("qty","Numero di quote","",.000001,1e9)+realInput("fee","Commissioni acquisto (€)",0,0,1e7)+realInput("trail","Trailing indicativo (%)",suggested,1,50,.1)+'<div class="span2 panel"><b>Investimento totale: <span id="real-total">—</span></b><p class="tiny">Stop iniziale e trailing su chiusure, configurabili; ipotesi non validate. Obiettivi lordi +30% e +50%.</p></div><button class="primary span2" type="submit">Registra acquisto</button></form>');
}
function realSale(id){
 const l=realLot(id);if(!realEnabled()||!l)return;
 const b=RP.balance(l);if(!b.remaining)return;
 realDialog('<h2>Venduto · '+esc(l.symbol)+'</h2><p>Quote disponibili: '+number(b.remaining,6)+' · registrazione manuale, anche parziale.</p><form method="dialog" id="real-sale-form" class="form-grid"><input type="hidden" name="record_id" value="'+esc(id)+'">'+realDate(l.sales.at(-1)?.date||l.date)+realInput("price","Prezzo vendita effettivo (€)","",.000001,1e7)+realInput("qty","Quote vendute",b.remaining,.000001,b.remaining)+realInput("fee","Commissioni vendita (€)",0,0,1e7)+'<button class="primary span2" type="submit">Registra vendita</button></form>');
}
function realMark(id){
 const l=realLot(id);if(!realEnabled()||!l||!RP.balance(l).remaining)return;
 realDialog('<h2>Quotazione manuale · '+esc(l.symbol)+'</h2><p class="tiny">Inserisci una chiusura EUR verificata sul broker della stessa sede. Rimane una stima dichiarata, non genera avvisi tecnici automatici.</p><form method="dialog" id="real-mark-form" class="form-grid"><input type="hidden" name="record_id" value="'+esc(id)+'">'+realDate(l.date)+realInput("price","Chiusura per quota (€)","",.000001,1e7)+'<button class="primary span2" type="submit">Salva quotazione</button></form>');
}
function realCheck(id){
 const l=realLot(id);if(!realEnabled()||!l||!RP.balance(l).remaining)return;
 realDialog('<h2>Verifica fondamentali · '+esc(l.symbol)+'</h2><p class="tiny">Controlla KID, emittente, partecipazioni, utili, flussi e notizie specifiche; registra l’esito e una fonte consultata. Il feed macro non li verifica automaticamente.</p><form method="dialog" id="real-check-form" class="form-grid"><input type="hidden" name="record_id" value="'+esc(id)+'">'+realDate(l.date)+'<div class="field"><label>Esito</label><select name="status"><option value="uncertain">Incerto / da approfondire</option><option value="unchanged">Tesi invariata</option><option value="worsened">Deterioramento significativo</option></select></div><div class="field span2"><label>Fonte (nome o URL)</label><input name="source" required maxlength="300"></div><div class="field span2"><label>Motivazione</label><textarea name="note" required maxlength="1500" rows="3"></textarea></div><button class="primary span2" type="submit">Registra verifica</button></form>');
}
function realTrail(id){
 const l=realLot(id);if(!realEnabled()||!l||!RP.balance(l).remaining)return;
 realDialog('<h2>Strategia di uscita · '+esc(l.symbol)+'</h2><p class="tiny">La distanza è una regola di monitoraggio indicativa, non un ordine inserito sul broker. Il livello sale con il massimo prezzo rilevato; modificare la distanza può cambiare il livello.</p><form method="dialog" id="real-trail-form" class="form-grid"><input type="hidden" name="record_id" value="'+esc(id)+'">'+realInput("trail","Trailing (%)",l.trail,1,50,.1)+'<button class="primary span2" type="submit">Salva strategia</button></form>');
}
function realChart(l){
 const rows=RP.chart(l);
 return sectorChart({chart:rows}).replace('Variazione grezza dalla prima osservazione','Rendimento della tranche dall’acquisto').replace('● ETF · prezzo grezzo','● Tranche · rendimento con commissioni registrate').replace('Base: chiusura disponibile al momento della prima osservazione, non prezzo di acquisto. Rettifiche e dividendi non verificati.','Base: costo effettivo della tranche; vendite registrate incluse. SWDA: chiusura del giorno di acquisto, senza commissioni. Nessun dato interpolato; dividendi, imposte e rettifiche non inclusi.').replace('Prima osservazione: un solo punto registrato.','Solo un punto registrato.');
}
function realAlternatives(l){
 const owned=new Set(realBook.lots.filter(x=>RP.balance(x).remaining).map(x=>x.isin));
 owned.add(l.isin);
 const alt=B.researchTop3(researchWatch,sparceroStatus).rows.filter(x=>!owned.has(x.fund.isin));
 return '<h3>Alternative già monitorate</h3>'+(alt.length?alt.map(x=>'<div class="row split"><div><b>'+esc(x.fund.symbol)+'</b><p class="tiny">'+esc(x.fund.theme)+' · voto '+number(x.vote,1)+'/10</p></div>'+btn("sectorDetails","Apri scheda","outline small",x.fund.id)+'</div>').join(""):'<p class="tiny">Nessuna alternativa idonea nella classifica attuale.</p>')+'<p class="tiny">Solo candidati tecnici; non istruzioni di reinvestimento.</p>';
}
function realDetails(id){
 const l=realLot(id);if(!realEnabled()||!l)return;
 const v=RP.valuation(l,researchWatch,realBlocked());
 const source=v.latest?(v.manual?"Manuale":v.current?"Sparcero · ultima seduta":"Ultimo prezzo conservato")+' · '+v.latest.date:"Nessuna quotazione dall’acquisto";
 const saleRows=l.sales.map(s=>'<tr><td>'+esc(s.date)+'</td><td>'+number(s.qty,6)+'</td><td>'+money(s.price)+'</td><td>'+money(s.fee)+'</td><td>'+money(s.qty*s.price-s.fee)+'</td></tr>').join("");
 realDialog('<h2>'+esc(l.symbol)+' · '+esc(l.name)+'</h2><p class="muted">'+esc(l.isin)+' · '+esc(l.mic)+' · EUR · acquisto '+esc(l.date)+'</p>'+tag(v.alert)+'<p>'+esc(v.alert.reason)+'</p><div class="stats">'+stat("Investimento",money(v.cost),"Inclusa commissione di acquisto")+stat("Valore residuo",money(v.value),source)+stat("Rendimento",percent(v.ret),"Inclusi realizzi, al lordo imposte",color(v.ret))+stat("Utile / perdita",money(v.pnl),"Realizzato "+money(v.realized),color(v.pnl))+'</div><div class="fund-metrics"><div><span>Prezzo di carico</span><b>'+money(l.price)+'</b></div><div><span>Quote residue / acquistate</span><b>'+number(v.remaining,6)+' / '+number(l.qty,6)+'</b></div><div><span>Ultima chiusura rilevata</span><b>'+money(v.quote)+'</b></div><div><span>SWDA · prezzo</span><b>'+percent(v.benchmark)+'</b></div></div>'+realChart(l)+(v.remaining?'<div class="panel"><h3>Strategia di uscita</h3><div class="fund-metrics"><div><span>Primo target +30%</span><b>'+money(l.price*1.3)+'</b></div><div><span>Secondo target +50%</span><b>'+money(l.price*1.5)+'</b></div><div><span>Massimo rilevato</span><b>'+money(v.peak)+'</b></div><div><span>Trailing '+number(l.trail,1)+'%</span><b>'+money(v.stop)+'</b></div></div><p class="tiny">Livelli teorici su prezzo lordo, massimo delle chiusure disponibili dall’acquisto (non intraday). Se il primo target viene raggiunto, valuta una presa parziale; al secondo, valuta chiusura o trailing. Nessun prezzo garantito. Prezzi grezzi, corporate actions non verificate.</p>'+btn("realTrail","Modifica trailing","outline small",id)+'</div><div class="panel"><h3>Controllo fondamentali</h3>'+tag({key:v.checkFresh&&v.check?.status==="worsened"?"risk":"watch",label:v.facts})+(v.check?'<p>'+esc(v.check.note)+'</p><p class="tiny">'+esc(v.check.date+' · '+v.check.source)+(v.checkFresh?"":" · verifica da aggiornare")+'</p>':'<p class="tiny">Nessuna verifica specifica registrata. Assenza di dati non significa assenza di rischi.</p>')+btn("realCheck","Registra verifica","outline small",id)+'</div><div class="actions">'+btn("realSale","Venduto","primary",id)+btn("realMark","Aggiorna prezzo manualmente","outline",id)+'</div>':"")+
 (saleRows?'<h3>Vendite registrate</h3><div class="table-wrap"><table><thead><tr><th>Data</th><th>Quote</th><th>Prezzo</th><th>Commissione</th><th>Incasso</th></tr></thead><tbody>'+saleRows+'</tbody></table></div>':"")+(v.relative!==null?'<p class="tiny">Differenza prezzo ETF vs SWDA su date comuni: '+number(v.relative,1)+' p.p. (non rendimento netto; base ETF effettiva, SWDA chiusura).</p>':"")+realAlternatives(l));
}
function realPortfolioPanel(){
 if(demoMode)return "";
 const title='<div class="panel-head"><div><h2>Portafoglio Booster Reale</h2><p>Acquisti registrati da te · separato dal virtuale</p></div></div>';
 if(!vaultPassphrase)return '<div class="panel real-panel">'+title+'<p class="tiny">Posizioni e importi cifrati sul dispositivo.</p>'+btn("unlock","Sblocca portafoglio","outline small")+'</div>';
 if(!realBook)return '<div class="panel real-panel">'+title+'<p class="tiny">'+(realError?"Archivio locale non leggibile. Nessun dato sovrascritto. Ripristina un backup compatibile o verifica la password.":"Caricamento archivio privato…")+'</p>'+btn("realImport","Importa backup cifrato","outline small")+'</div>';
 const t=RP.totals(realBook,researchWatch,realBlocked()),position=l=>{const v=RP.valuation(l,researchWatch,realBlocked());return '<article class="fund-card real-card"><div class="row split"><div><h3>'+esc(l.symbol)+'</h3><p class="tiny">'+esc(l.mic)+' · '+esc(l.date)+' · '+number(v.remaining,6)+' quote residue</p></div>'+tag(v.alert)+'</div><div class="fund-metrics"><div><span>Investito</span><b>'+money(v.cost)+'</b></div><div><span>Valore residuo</span><b>'+money(v.value)+'</b></div><div><span>Rendimento</span><b class="'+color(v.ret)+'">'+percent(v.ret)+'</b></div><div><span>Utile/perdita</span><b class="'+color(v.pnl)+'">'+money(v.pnl)+'</b></div></div><p class="tiny">'+esc(v.latest?(v.manual?"Manuale":v.current?"Ultima seduta":"Prezzo non aggiornato")+' · '+v.latest.date:"Prezzo mancante")+' · '+esc(v.facts)+'</p>'+btn("realDetails","Apri posizione","outline small",l.id)+'</article>';};
 const active=realBook.lots.filter(l=>RP.balance(l).remaining),closed=realBook.lots.filter(l=>!RP.balance(l).remaining);
 const alerts=active.map(l=>({l,v:RP.valuation(l,researchWatch,realBlocked())})).filter(x=>x.v.alert.key==="risk");
 return '<div class="panel real-panel">'+title+(realBook.lots.length?'<div class="stats">'+stat("Capitale investito (storico)",money(t.cost))+stat("Capitale a carico residuo",money(t.remainingCost))+stat("Valore residuo",money(t.value),t.valued+'/'+t.open+' con prezzo')+stat("Rendimento complessivo",percent(t.ret),"Su capitale cumulativo",color(t.ret))+stat("Utile / perdita totale",money(t.pnl),"Al lordo imposte",color(t.pnl))+stat("Realizzato",money(t.realized),"Vendite e commissioni",color(t.realized))+'</div>':'<p>Tocca <b>Acquistato</b> nella scheda di un ETF del radar per registrare il tuo primo acquisto.</p>')+
 (alerts.length?'<div class="real-warning"><b>⚠ '+alerts.length+' posizioni da verificare</b>'+alerts.map(x=>'<p>'+esc(x.l.symbol+' · '+x.v.alert.label)+' '+btn("realDetails","Apri","outline small",x.l.id)+'</p>').join("")+'</div>':'')+(t.notCurrent?'<p class="tiny">'+t.notCurrent+' posizioni senza prezzo attuale coerente: stime conservate o mancanti, non segnali. Puoi registrare una chiusura manuale.</p>':'')+
 (active.length?'<div class="cards">'+active.map(position).join("")+'</div>':"")+(closed.length?'<details><summary>Operazioni chiuse ('+closed.length+')</summary><div class="cards">'+closed.map(position).join("")+'</div></details>':"")+
 '<p class="tiny">Rendimento aggregato = (incassi + valore residuo − costo cumulativo) / costo cumulativo; non time-weighted e non annualizzato. Le reinvestizioni sono nuove tranche. Prezzi di chiusura grezzi: dividendi, split, imposte e commissioni future non inclusi. Avvisi visibili nell’app aperta, non push in background; nessuna verifica automatica dei fondamentali.</p><div class="actions">'+(realRaw?btn("realExport","Esporta backup cifrato","outline small"):"")+btn("realImport","Importa backup cifrato","outline small")+'</div><p class="tiny">Solo questo browser: per passare da PC a telefono, esporta e importa il backup con la stessa password. L’importazione sostituisce le posizioni locali; non c’è sincronizzazione cloud.</p></div>';
}
document.addEventListener("click",ev=>{
 const b=ev.target.closest("button");if(!b||!realEnabled())return;
 const a=b.dataset.action,id=b.dataset.value;
 if(a==="realBuy")realBuy(id);
 if(a==="realDetails")realDetails(id);
 if(a==="realSale")realSale(id);
 if(a==="realMark")realMark(id);
 if(a==="realCheck")realCheck(id);
 if(a==="realTrail")realTrail(id);
 if(a==="realExport"&&realRaw){download("etf-booster-reale-cifrato.json",realRaw);toast("Backup cifrato esportato");}
 if(a==="realImport"){if($("#dialog").open)closeDialog();$("#real-file").value="";$("#real-file").click();}
});
document.addEventListener("input",ev=>{
 const f=ev.target.closest("#real-buy-form");if(!f)return;
 const d=new FormData(f),total=Number(d.get("price"))*Number(d.get("qty"))+Number(d.get("fee"));
 $("#real-total").textContent=total>0&&Number.isFinite(total)?money(total):"—";
});
document.addEventListener("submit",async ev=>{
 const f=ev.target,formId=f.getAttribute?.("id");
 if(!["real-buy-form","real-sale-form","real-mark-form","real-check-form","real-trail-form"].includes(formId))return;
 ev.preventDefault();if(!realEnabled()||!realBook||realBusy)return;
 const d=new FormData(f),id=String(d.get("record_id")),date=String(d.get("date")),n=k=>Number(d.get(k)),next=JSON.parse(JSON.stringify(realBook));
 const l=next.lots.find(x=>x.id===id);let newId=id;
 try{
  if(formId==="real-buy-form"){
   const r=researchWatch?.funds.find(x=>x.id===id);newId=RP.add(next,r,{date,price:n("price"),qty:n("qty"),fee:n("fee"),trail:n("trail")});RP.sync(next,researchWatch,realBlocked());
  }else if(!l)throw Error("Posizione non trovata");
  else if(formId==="real-sale-form")RP.sale(l,{date,price:n("price"),qty:n("qty"),fee:n("fee")});
  else if(formId==="real-mark-form")RP.manualPoint(l,{date,price:n("price")});
  else if(formId==="real-check-form")RP.fundamental(l,{date,status:String(d.get("status")),source:String(d.get("source")).trim(),note:String(d.get("note")).trim()});
  else if(formId==="real-trail-form"){const trail=n("trail");if(!Number.isFinite(trail)||trail<1||trail>50)throw Error("Trailing non valido");l.trail=trail;}
  const submit=f.querySelector('button[type="submit"]');submit.disabled=true;
  const ok=await saveReal(next);submit.disabled=false;if(!ok)return;
  closeDialog();$("#dialog-content").innerHTML="";render();realDetails(newId);toast("Portafoglio reale salvato e cifrato");
 }catch(e){toast(e.message||"Dati non validi");}
});
document.querySelector("#real-file").addEventListener("change",async ev=>{
 const file=ev.target.files[0];if(!file||!realEnabled()||realBusy)return;
 if(file.size>15e6){toast("Backup troppo grande");return;}
 const generation=vaultGeneration;
 try{
  const next=await RP.open(JSON.parse(await file.text()),vaultPassphrase);
  if(generation!==vaultGeneration||!realEnabled())return;
  if(!window.confirm("Sostituire il portafoglio booster reale locale con questo backup cifrato? Esporta prima quello attuale se vuoi conservarlo."))return;
  if(await saveReal(next,{replace:true})){await syncReal();render();toast("Backup cifrato ripristinato");}
 }catch{if(generation===vaultGeneration)toast("Backup non compatibile, danneggiato o password errata. Dati locali non modificati.");}
});
