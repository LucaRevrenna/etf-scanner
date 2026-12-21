const test=require("node:test"),assert=require("node:assert/strict"),V=require("../docs/virtual.js");
const days=[];for(let d=new Date("2025-01-02T00:00:00Z");days.length<255;d.setUTCDate(d.getUTCDate()+1))if(![0,6].includes(d.getUTCDay()))days.push(d.toISOString().slice(0,10));
const symbols=["WORLD.MI","A.MI","B.MI","C.MI"];
const cfg={initialCapital:10000,orderBudget:1000,trailingPct:10,maxNew:3,commission:{rate:.0019,min:2.95,max:19}};
function snap(i,opts={}){
 const funds=symbols.map((symbol,k)=>{
  const bars=days.slice(0,i+1).map((date,j)=>{
   const close=50*Math.exp((k?.0045:.0001)*j)*(opts.crash&&k===1&&j>=232?.75:1),open=close*.999;
   return [date,open,close,close,10000];
  });
  if(opts.revise&&symbol==="A.MI")bars[231][3]*=.9;
  return {symbol,isin:symbol,category:k?"Tematico":"Azionario globale",source:"Yahoo Finance",quote_type:"ETF",data_origin:opts.repaired===symbol?"repaired":"original",research_only:opts.research===symbol,status:opts.repaired===symbol?"repaired":"ok",currency:"EUR",exchange:"MIL",verified_at:days[i]+"T20:00:00Z",quality:{latest_expected_session:days[i],latest_available_session:days[i]},bars};
 });
 return {benchmark:symbols[0],requested_symbols:Object.fromEntries(funds.map(f=>[f.symbol,f.category])),updated_at:days[i]+"T20:00:00Z",funds,attempts:funds.map(f=>({symbol:f.symbol,status:f.status}))};
}
const step=(i,p,opts={},c=cfg)=>V.advance(snap(i,opts),p,{MIL:days[i+1]},c);
test("eligible close queues signal; next observed session opens whole shares; no duplicate on repeated scans",()=>{
 const a=step(230,null);assert.equal(a.orders.length,3);assert.equal(a.positions.length,0);assert.equal(a.cash,10000);
 assert.deepEqual(step(230,a),a);
 const b=step(231,a);assert.equal(b.positions.length,3);assert.equal(b.orders.length,0);
 assert.equal(b.events.filter(e=>e.type==="buy").length,3);assert(b.cash<10000&&b.cash>7000);
 assert.equal(b.positions[0].entryPrice,snap(231).funds.find(f=>f.symbol===b.positions[0].symbol).bars.at(-1)[1]);
 assert.deepEqual(step(231,b),b);
});
test("trailing stop signals at close, executes next open, realized P/L includes both fees",()=>{
 let p=step(231,step(230,null));const original=p.positions.find(x=>x.symbol==="A.MI");
 p=step(232,p,{crash:true});assert(p.positions.some(x=>x.symbol==="A.MI"));assert(p.orders.some(x=>x.side==="sell"&&x.symbol==="A.MI"&&x.dueDate===days[233]));
 p=step(233,p,{crash:true});assert(!p.positions.some(x=>x.symbol==="A.MI"));
 const sale=p.events.find(x=>x.type==="sell");assert.equal(sale.date,days[233]);assert(sale.profit<0);
 assert.equal(sale.profit,Math.round((sale.amount-original.cost)*100)/100);
 assert.equal(V.summary(p).closed,1);
});
test("repaired or research-only data cannot produce live paper signals",()=>{
 for(const bad of [{repaired:"A.MI"},{research:"A.MI"},{repaired:"WORLD.MI"}]){
  const p=step(230,null,bad);assert.equal(p.orders.length,0);assert.equal(p.positions.length,0);
 }
});
test("missed due date cannot execute retroactively",()=>{
 const p=step(232,step(230,null));assert.equal(p.events.filter(x=>x.type==="buy").length,0);
 assert.equal(p.events.filter(x=>x.type==="cancel").length,3);
 assert(p.orders.every(o=>o.signalDate===days[232]&&o.dueDate===days[233]));
});
test("missing and revised data freeze existing position; no invented sell or mark",()=>{
 const p=step(231,step(230,null));const mark=p.positions.find(x=>x.symbol==="A.MI").mark;
 for(const opts of [{repaired:"A.MI"},{revise:true}]){
  const n=step(232,p,opts);const x=n.positions.find(x=>x.symbol==="A.MI");
  assert(x.blocked);assert.equal(x.mark,mark);assert.equal(V.summary(n).current,false);
  assert(!n.orders.some(o=>o.side==="sell"&&o.symbol==="A.MI"));
 }
});
test("cash limits and separate demo; deterministic, completed synthetic trades",()=>{
 const small=step(230,null,{}, {initialCapital:1500,orderBudget:1000});assert.equal(small.orders.length,1);
 const p=V.demoReplay();assert.equal(p.mode,"demo");assert(p.events.some(x=>x.type==="buy"));assert(p.events.some(x=>x.type==="sell"));assert(p.equity.length>1);assert.deepEqual(V.demoReplay(),p);
 assert.throws(()=>V.advance(snap(230),p,{MIL:days[231]},cfg),/schema\/mode/);
});
