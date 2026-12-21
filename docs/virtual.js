/* ETF BOOST paper portfolio: one shared engine for scheduled scans and demo.
   No broker, no real orders, no retrospective signals, no repaired data. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./engine.js"));else root.ETFVirtual=factory(root.ETF);})(typeof globalThis!=="undefined"?globalThis:this,function(E){
"use strict";
const DEFAULT={initialCapital:10000,orderBudget:1000,trailingPct:10,maxNew:3,commission:{rate:.0019,min:2.95,max:19}};
const finite=Number.isFinite,round=x=>Math.round(x*100)/100;
function settings(raw={}){
 const b=(v,d,min,max)=>finite(v)&&v>=min&&v<=max?v:d;
 const initialCapital=b(raw.initialCapital,DEFAULT.initialCapital,100,1e7), orderBudget=Math.min(initialCapital,b(raw.orderBudget,DEFAULT.orderBudget,50,1e7));
 const c=raw.commission||{},min=b(c.min,2.95,0,1000),max=Math.max(min,b(c.max,19,0,1000));
 return {initialCapital,orderBudget,trailingPct:b(raw.trailingPct,10,1,50),maxNew:Math.floor(b(raw.maxNew,3,1,20)),commission:{rate:b(c.rate,.0019,0,.1),min,max}};
}
function initial(config={},demo=false){const cfg=settings(config);return {schema:1,mode:demo?"demo":"paper",config:cfg,cash:cfg.initialCapital,positions:[],orders:[],events:[],equity:[],lastSignalDate:null,lastSession:null,status:"waiting_data",coverage:0,updatedAt:null};}
const ID=f=>f.isin||f.symbol;
const dateOK=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d);
const near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=Math.max(1e-6,Math.abs(a)*1e-4);
function anchor(r){return {date:r[0],close:r[2],adjusted:r[3]};}
function comparableAnchor(f,a,row){const old=f.bars.find(r=>r[0]===a.date);return !!old&&near(old[2],a.close)&&near(old[3],a.adjusted)&&near(row[3]/row[2],old[3]/old[2]);}
function summary(p){
 const value=p.positions.reduce((s,x)=>s+x.qty*x.mark,0),cost=p.positions.reduce((s,x)=>s+x.cost,0),cash=p.cash,nav=round(cash+value);
 const sold=p.events.filter(x=>x.type==="sell"),realized=round(sold.reduce((s,x)=>s+x.profit,0)),unrealized=round(value-cost);
 const current=p.status!=="waiting_data"&&p.positions.every(x=>!x.blocked&&x.markDate===p.lastSession);
 return {cash:round(cash),marketValue:round(value),cost:round(cost),nav,profit:round(nav-p.config.initialCapital),returnPct:100*(nav/p.config.initialCapital-1),realized,unrealized,closed:sold.length,winRate:sold.length?100*sold.filter(x=>x.profit>0).length/sold.length:null,fees:round(p.events.reduce((s,x)=>s+(x.fee||0),0)),current};
}
function advance(snapshot,prior=null,nextSessions={},config={},demo=false){
 // Copy state so failed or repeated invocations cannot mutate a saved checkpoint.
 const p=prior?JSON.parse(JSON.stringify(prior)):initial(config,demo);
 if(p.schema!==1||p.mode!==(demo?"demo":"paper"))throw Error("Virtual portfolio schema/mode mismatch");
 const cfg=p.config,now=new Date(snapshot.updated_at||"invalid"),attempts=new Map((snapshot.attempts||[]).map(a=>[a.symbol,a.status]));
 const validFunds=(snapshot.funds||[]).filter(f=>{
  if(!E.validBars(f.bars)||f.bars.length<220)return false;
  if(demo)return f.source==="DEMO";
  return attempts.get(f.symbol)==="ok"&&f.data_origin==="original"&&!f.research_only&&E.isRecent(f,now)&&
   f.quality?.latest_expected_session===f.bars.at(-1)[0]&&f.quality?.latest_available_session===f.bars.at(-1)[0];
 });
 const bench=validFunds.find(f=>f.symbol===snapshot.benchmark),session=bench?.bars.at(-1)?.[0];
 p.updatedAt=snapshot.updated_at||null;
 if(!dateOK(session)||p.lastSession&&session<p.lastSession){p.status="waiting_data";return p;}
 const map=Object.fromEntries(validFunds.filter(f=>f.bars.at(-1)[0]===session).map(f=>[f.symbol,{...f,fresh:true,m:E.metrics(f.bars,f.bars.length-1,bench.bars)}]));
 const screen=E.boostScreen(map,snapshot,{demo});p.coverage=screen.coverage;p.status=screen.ready?"active":"waiting_coverage";p.lastSession=session;
 const event=(type,o,extra={})=>p.events.push({type,symbol:o.symbol,identity:o.identity,date:session,signalDate:o.signalDate,...extra});
 const next=f=>nextSessions[demo?"DEMO":f.exchange];
 const due=f=>{const d=next(f);return dateOK(d)&&d>session?d:null;};
 const refreshPosition=(pos,f,row)=>{pos.mark=row[2];pos.markDate=session;pos.peak=Math.max(pos.peak,row[2]);pos.anchor=anchor(row);pos.blocked=null;};
 const pending=[];
 // At most the known next session's opening; never fill a missed opening using hindsight.
 for(const o of [...p.orders].sort((a,b)=>(a.side==="sell"?0:1)-(b.side==="sell"?0:1))){
  if(session<o.dueDate){pending.push(o);continue;}
  if(session>o.dueDate){event("cancel",o,{reason:"Seduta prevista non verificata in tempo",side:o.side});continue;}
  const f=map[o.symbol],row=f?.bars.at(-1);
  if(!f||ID(f)!==o.identity){pending.push(o);continue;}
  if(!comparableAnchor(f,o.anchor,row)){event("cancel",o,{reason:"Rettifica o identità dei prezzi da verificare",side:o.side});continue;}
  const price=row[1];
  if(o.side==="buy"){
   if(p.positions.some(x=>x.identity===o.identity)){event("cancel",o,{reason:"Posizione già aperta",side:o.side});continue;}
   const q=E.sharesFor(Math.min(o.budget,p.cash),price,cfg.commission);
   if(q.qty<1||q.total>p.cash+1e-8){event("cancel",o,{reason:"Liquidità o importo insufficiente",side:o.side});continue;}
   p.cash=round(p.cash-round(q.total));
   const pos={symbol:o.symbol,identity:o.identity,qty:q.qty,entryPrice:price,entryDate:session,signalDate:o.signalDate,score:o.score,cost:round(q.total),entryFee:round(q.fee),mark:price,markDate:session,peak:price,anchor:o.anchor,blocked:null};
   refreshPosition(pos,f,row);p.positions.push(pos);event("buy",o,{qty:q.qty,price,fee:round(q.fee),amount:round(q.total),score:o.score});
  }else{
   const i=p.positions.findIndex(x=>x.symbol===o.symbol&&x.identity===o.identity);
   if(i<0){event("cancel",o,{reason:"Posizione non presente",side:o.side});continue;}
   const x=p.positions[i],gross=x.qty*price,fee=E.fee(gross,cfg.commission),proceeds=round(gross-fee);
   p.cash=round(p.cash+proceeds);p.positions.splice(i,1);
   event("sell",o,{qty:x.qty,price,fee:round(fee),amount:proceeds,entryDate:x.entryDate,entryPrice:x.entryPrice,profit:round(proceeds-x.cost),returnPct:100*(proceeds/x.cost-1),reason:"Trailing stop su chiusura"});
  }
 }
 p.orders=pending;
 // Previous raw and adjusted closing anchor must still agree. No synthetic price or
 // split/dividend assumption is made; ambiguous corporate actions suspend that position.
 for(const pos of p.positions){
  const f=map[pos.symbol],row=f?.bars.at(-1);
  if(!f||ID(f)!==pos.identity){pos.blocked="Dati originali non disponibili";continue;}
  if(!comparableAnchor(f,pos.anchor,row)){pos.blocked="Rettifica prezzi: verifica necessaria";continue;}
  refreshPosition(pos,f,row);
  const stop=pos.peak*(1-cfg.trailingPct/100);
  if(row[2]<=stop&&!p.orders.some(o=>o.identity===pos.identity&&o.side==="sell")&&due(f)){
   const o={side:"sell",symbol:pos.symbol,identity:pos.identity,signalDate:session,dueDate:due(f),anchor:anchor(row)};
   p.orders.push(o);event("signal",o,{side:"sell",dueDate:o.dueDate,reason:"Trailing stop su chiusura"});
  }
 }
 // New signals only from today's full eligible BOOST ranking; not historical replay
 // of real data. Demo uses a separate synthetic timeline.
 if(screen.ready&&(!p.lastSignalDate||session>p.lastSignalDate)){
  p.lastSignalDate=session;
  let left=p.cash-p.orders.filter(o=>o.side==="buy").reduce((s,o)=>s+o.budget,0),n=0;
  for(const f of screen.candidates){
   const identity=ID(f),d=due(f);
   if(n>=cfg.maxNew||left<cfg.orderBudget-1e-8)break;
   if(!d||p.positions.some(x=>x.identity===identity)||p.orders.some(o=>o.identity===identity)||p.events.some(e=>e.type==="sell"&&e.identity===identity&&e.date===session))continue;
   const o={side:"buy",symbol:f.symbol,identity,signalDate:session,dueDate:d,budget:cfg.orderBudget,score:f.boostScore,anchor:anchor(f.bars.at(-1))};
   p.orders.push(o);left-=o.budget;n++;event("signal",o,{side:"buy",score:o.score,dueDate:d});
  }
 }
 const s=summary(p);
 if(s.current){
  const point={date:session,value:s.nav};
  if(p.equity.at(-1)?.date===session)p.equity[p.equity.length-1]=point;else p.equity.push(point);
 }
 return p;
}
function demoReplay(config={}){
 const snap=E.demo(),days=snap.funds[0].bars.map(r=>r[0]);
 let p=initial(config,true);
 for(let i=Math.max(220,days.length-126);i<days.length;i++){
  const funds=snap.funds.map(f=>({...f,bars:f.bars.slice(0,i+1)}));
  p=advance({...snap,updated_at:days[i]+"T20:00:00Z",funds},p,{DEMO:days[i+1]},config,true);
 }
 return p;
}
return {DEFAULT,settings,initial,advance,summary,demoReplay};
});
