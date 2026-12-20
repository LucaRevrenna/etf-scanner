/* Lightweight static render check; not a substitute for real browser testing. */
const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const ETF=require("../docs/engine.js");
const elements=new Map(),storage=new Map();
const el=s=>{if(!elements.has(s))elements.set(s,{innerHTML:"",textContent:"",className:"",hidden:false,classList:{toggle(){}},addEventListener(){},setAttribute(){},removeAttribute(){}});return elements.get(s)};
const ctx=vm.createContext({ETF,Intl,Date,JSON,Number,Math,URL,setTimeout,clearTimeout,console,
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 document:{querySelector:el,querySelectorAll:()=>[],body:el("body"),addEventListener(){}},
 window:{addEventListener(){},scrollTo(){}},navigator:{},location:{protocol:"http:"},
 fetch:async()=>({ok:true,json:async()=>({project:"etf-scanner",schema:1,updated_at:null,benchmark:"SWDA.MI",funds:[],attempts:[]}),headers:{get:()=>null}})});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../docs/app.js"),"utf8"),ctx);
test("tutte le schermate generano HTML in condizioni reali e demo",async()=>{
 await new Promise(r=>setImmediate(r));
 const tabs=["pac","scanner","portfolio","market","backtest","history","alerts","settings"];
 for(const tab of tabs){vm.runInContext("changeTab("+JSON.stringify(tab)+")",ctx);assert(el("#view").innerHTML.includes("<h1>"));}
 vm.runInContext("showDemo()",ctx);
 for(const tab of tabs){vm.runInContext("changeTab("+JSON.stringify(tab)+")",ctx);assert(el("#view").innerHTML.includes("<h1>"));}
 vm.runInContext("changeTab('pac')",ctx);assert(el("#view").innerHTML.includes("DEMO-WORLD"));
 assert(el("#banner").innerHTML.includes("Modalità dimostrativa"));
 vm.runInContext("showDemo()",ctx);assert(!el("#view").innerHTML.includes("DEMO-WORLD"));
});
test("escape HTML per stringhe di provenienza esterna",()=>assert.equal(vm.runInContext("esc('<img onerror=alert(1)>')",ctx),"&lt;img onerror=alert(1)&gt;"));
