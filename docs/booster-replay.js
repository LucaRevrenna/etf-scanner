/* Out-of-sample diagnostic of a fixed weekly-rise rule. No probability publication
   without independently verified point-in-time adjusted data and sufficient
   non-overlapping observations. Never sends orders. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BoosterReplay=api;})(globalThis,function(){
"use strict";
const horizons=[5,10,20],targets=[5,10,20,40],MIN=50;
const unavailable=reason=>({ready:false,reason,probability:null,rows:[]});
function valid(b){return Array.isArray(b)&&b.length>=80&&b.every((r,i)=>Array.isArray(r)&&r.length===3&&/^\d{4}-\d{2}-\d{2}$/.test(r[0])&&(!i||r[0]>b[i-1][0])&&r.slice(1).every(x=>Number.isFinite(x)&&x>0));}
function wilson(k,n){const z=1.96,p=k/n,d=1+z*z/n,m=(p+z*z/(2*n))/d,w=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;return {low:Math.max(0,m-w),high:Math.min(1,m+w)};}
function replay(dataset,{holdoutStart}={}){
 if(!dataset||dataset.adjustment!=="verified-total-return"||dataset.independentVerification!==true||dataset.pointInTime!==true||typeof dataset.source!=="string"||!dataset.source.trim())return unavailable("Serie rettificate point-in-time non verificate");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(holdoutStart||""))return unavailable("Data di holdout non dichiarata");
 const all=dataset.funds;if(!Array.isArray(all))return unavailable("Dati assenti");
 const bench=all.find(f=>f.id===dataset.benchmark);if(!valid(bench?.bars))return unavailable("Benchmark non valido");
 const sessions=bench.bars.map(b=>b[0]),funds=all.filter(f=>f!==bench&&f.eligible===true&&valid(f.bars)&&f.bars.length===sessions.length&&f.bars.every((b,i)=>b[0]===sessions[i]));
 if(!funds.length)return unavailable("Nessuna serie confrontabile");
 const rows=[];
 for(const h of horizons){
  const events=[];
  // One event per non-overlapping market time window across all funds.
  // Select strongest weekly gain by rule fixed before inspecting outcomes.
  for(let i=5;i+h<sessions.length;i++){
   if(sessions[i]<holdoutStart)continue;
   const picks=funds.map(f=>({f,r:100*(f.bars[i][2]/f.bars[i-5][2]-1)})).filter(x=>x.r>=5).sort((a,b)=>b.r-a.r||a.f.id.localeCompare(b.f.id));
   if(!picks.length)continue;
   const f=picks[0].f,entry=f.bars[i+1][1],benchmarkEntry=bench.bars[i+1][1],end=f.bars[i+h][2],max=Math.max(...f.bars.slice(i+1,i+h+1).map(b=>b[2]));
   events.push({gain:100*(max/entry-1),excess:100*(end/entry-bench.bars[i+h][2]/benchmarkEntry)});
   i+=h; // do not reuse an overlapping window
  }
  for(const target of targets){const n=events.length,k=events.filter(e=>e.gain>=target).length;rows.push({horizon:h,target,n,hits:k,estimate:n>=MIN?k/n:null,interval:n>=MIN?wilson(k,n):null,meanExcess:n?events.reduce((a,e)=>a+e.excess,0)/n:null});}
 }
 return {ready:rows.some(r=>r.estimate!==null),reason:"Frequenze storiche fuori campione, non probabilità predittive calibrate; no costi o slippage",probability:null,holdoutStart,rows};
}
return {replay,wilson,MIN};
});
