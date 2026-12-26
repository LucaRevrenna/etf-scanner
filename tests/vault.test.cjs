const {test}=require('node:test');const assert=require('node:assert/strict');const {execFileSync}=require('node:child_process');const V=require('../docs/vault.js');
test('Python AES-GCM interoperabile con Web Crypto; chiave errata rifiutata',async()=>{
 const pass='test-only-unique-passphrase-0000';
 const env=JSON.parse(execFileSync('python',['-c',`from data_vault import seal; import json; print(json.dumps(seal({'project':'etf-scanner','schema':1,'funds':[],'attempts':[]},'${pass}')))`],{encoding:'utf8'}));
 assert.equal((await V.open(env,pass)).project,'etf-scanner');
 await assert.rejects(V.open(env,'not-the-correct-passphrase-0000'));
 env.rounds=1;await assert.rejects(V.open(env,pass));
});

test('ricorda dispositivo: chiave non esportabile, cifratura, revoca e scadenza',async()=>{
 // Minimal IndexedDB test double with structured cloning and real Web Crypto.
 const store=new Map(),oldDB=globalThis.indexedDB,oldSecure=globalThis.isSecureContext;
 const db={close(){},objectStoreNames:{contains:()=>true},transaction(){
  const tx={objectStore(){const req=fn=>{const r={};queueMicrotask(()=>{r.result=fn();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;};return {get:k=>req(()=>structuredClone(store.get(k))),put:(v,k)=>req(()=>{store.set(k,structuredClone(v));return k;}),delete:k=>req(()=>{store.delete(k);})};}};return tx;
 }};
 globalThis.isSecureContext=true;globalThis.indexedDB={open(){const r={result:db};queueMicrotask(()=>r.onsuccess?.());return r;}};
 try{
  const phrase='test-only-device-passphrase-0000';assert.equal(await V.restore(),null);
  const expiry=await V.remember(phrase),record=store.get('current');
  assert(expiry>Date.now()+29*86400*1000);assert.equal(record.key.extractable,false);
  await assert.rejects(crypto.subtle.exportKey('raw',record.key));assert(!JSON.stringify(record).includes(phrase));
  assert.deepEqual(await V.restore(),{passphrase:phrase,expires:expiry});
  await V.forget();assert.equal(await V.restore(),null);
  await V.remember(phrase);store.get('current').expires=Date.now()-1;assert.equal(await V.restore(),null);assert.equal(store.has('current'),false);
  await V.remember(phrase);new Uint8Array(store.get('current').cipher)[0]^=1;assert.equal(await V.restore(),null);
  // Queued forgetting cannot be overtaken by a save begun before lock.
  const saving=V.remember(phrase),forgetting=V.forget();await saving;await forgetting;assert.equal(await V.restore(),null);
 }finally{if(oldDB===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=oldDB;if(oldSecure===undefined)delete globalThis.isSecureContext;else globalThis.isSecureContext=oldSecure;}
});
