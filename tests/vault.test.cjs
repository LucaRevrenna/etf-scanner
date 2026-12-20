const {test}=require('node:test');const assert=require('node:assert/strict');const {execFileSync}=require('node:child_process');const V=require('../docs/vault.js');
test('Python AES-GCM interoperabile con Web Crypto; chiave errata rifiutata',async()=>{
 const pass='test-only-unique-passphrase-0000';
 const env=JSON.parse(execFileSync('python',['-c',`from data_vault import seal; import json; print(json.dumps(seal({'project':'etf-scanner','schema':1,'funds':[],'attempts':[]},'${pass}')))`],{encoding:'utf8'}));
 assert.equal((await V.open(env,pass)).project,'etf-scanner');
 await assert.rejects(V.open(env,'not-the-correct-passphrase-0000'));
 env.rounds=1;await assert.rejects(V.open(env,pass));
});
