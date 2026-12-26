/* ETF Scanner private market snapshot, authenticated decryption in the browser only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ETFVault=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const ROUNDS=600000, FORMAT='AES-256-GCM/PBKDF2-SHA256/gzip';
const b64=s=>{if(typeof s!=='string'||s.length>55000000)throw Error('Dimensione non valida');return Uint8Array.from(atob(s),x=>x.charCodeAt(0));};
async function open(envelope,passphrase){
 if(typeof passphrase!=='string'||[...passphrase].length<20||[...passphrase].length>256)throw Error('Password da 20 a 256 caratteri');
 if(!envelope||envelope.schema!==1||envelope.project!=='etf-scanner'||envelope.rounds!==ROUNDS||envelope.format!==FORMAT)throw Error('Formato archivio non valido');
 const salt=b64(envelope.salt),iv=b64(envelope.nonce),cipher=b64(envelope.ciphertext);
 if(salt.length!==16||iv.length!==12||cipher.length>40000000)throw Error('Archivio non valido');
 const enc=new TextEncoder(),material=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ROUNDS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode('etf-scanner-market-v1')},key,cipher);
 const raw=await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
 const data=JSON.parse(raw);
 if(data.schema!==1||data.project!=='etf-scanner'||!Array.isArray(data.funds)||!Array.isArray(data.attempts))throw Error('Snapshot non ETF Scanner');
 return data;
}
// Opt-in local convenience, not a second authentication factor. The same browser
// origin can use the non-exportable key. Never send or store a clear passphrase.
const DEVICE_DB='etf-scanner-device-v1', STORE='unlock', ID='current', TTL=30*24*60*60*1000;
let sequence=Promise.resolve();
function queue(fn){const next=sequence.then(fn,fn);sequence=next.catch(()=>{});return next;}
function supported(){return !!(globalThis.isSecureContext&&globalThis.indexedDB&&globalThis.crypto?.subtle);}
async function deviceOp(mode,action){
 if(!supported())throw Error('Memoria protetta non disponibile');
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open(DEVICE_DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Memoria locale occupata'));
 });
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),request=action(tx.objectStore(STORE));let result;
  request.onsuccess=()=>{result=request.result;};
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||Error('Memoria locale non disponibile'));tx.onabort=()=>reject(tx.error||Error('Operazione annullata'));
 });}finally{db.close();}
}
function aad(expires){return new TextEncoder().encode('etf-scanner-device-v1:'+expires);}
function forget(){return queue(()=>deviceOp('readwrite',s=>s.delete(ID)));}
function remember(passphrase){return queue(async()=>{
 if(typeof passphrase!=='string'||[...passphrase].length<20||[...passphrase].length>256)throw Error('Password non valida');
 const expires=Date.now()+TTL,iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(expires)},key,new TextEncoder().encode(passphrase));
 await deviceOp('readwrite',s=>s.put({schema:1,key,iv,cipher,expires},ID));
 return expires;
 });}
function restore(){return queue(async()=>{
 const r=await deviceOp('readonly',s=>s.get(ID));if(!r)return null;
 try{
  if(r.schema!==1||!Number.isSafeInteger(r.expires)||r.expires<=Date.now()||r.expires>Date.now()+TTL||r.key?.extractable!==false||r.key?.algorithm?.name!=='AES-GCM'||r.iv?.length!==12)throw Error('Sblocco scaduto o non valido');
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:aad(r.expires)},r.key,r.cipher);
  const passphrase=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if([...passphrase].length<20||[...passphrase].length>256)throw Error('Sblocco non valido');
  return {passphrase,expires:r.expires};
 }catch{await deviceOp('readwrite',s=>s.delete(ID));return null;}
 });}
return {open,remember,restore,forget,supported};
});
