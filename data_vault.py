"""Private ETF snapshot envelope: AES-256-GCM, PBKDF2-SHA256, gzip.
Public GitHub/Pages receives only authenticated ciphertext and non-price diagnostics.
Never print secrets, plaintext or key material. No external storage service.
"""
import base64, gzip, hashlib, json, os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROUNDS=600_000
AAD=b'etf-scanner-market-v1'

def encode(b): return base64.b64encode(b).decode('ascii')
def decode(s): return base64.b64decode(s,validate=True)
def key_for(passphrase, salt):
    if not isinstance(passphrase,str) or len(passphrase)<20 or len(passphrase)>256:
        raise ValueError('Passphrase ETF: minimo 20 e massimo 256 caratteri; usare una password casuale e unica')
    return hashlib.pbkdf2_hmac('sha256',passphrase.encode('utf-8'),salt,ROUNDS,32)
def seal(data,passphrase):
    salt=os.urandom(16); nonce=os.urandom(12)
    payload=gzip.compress(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode(),mtime=0)
    cipher=AESGCM(key_for(passphrase,salt)).encrypt(nonce,payload,AAD)
    return {'schema':1,'project':'etf-scanner','format':'AES-256-GCM/PBKDF2-SHA256/gzip','rounds':ROUNDS,'salt':encode(salt),'nonce':encode(nonce),'ciphertext':encode(cipher)}
def unseal(envelope,passphrase):
    if envelope.get('project')!='etf-scanner' or envelope.get('schema')!=1 or envelope.get('rounds')!=ROUNDS or envelope.get('format')!='AES-256-GCM/PBKDF2-SHA256/gzip':
        raise ValueError('Formato archivio cifrato incompatibile')
    salt,nonce,cipher=map(decode,(envelope['salt'],envelope['nonce'],envelope['ciphertext']))
    if len(salt)!=16 or len(nonce)!=12 or len(cipher)>40_000_000: raise ValueError('Dimensione archivio non valida')
    data=json.loads(gzip.decompress(AESGCM(key_for(passphrase,salt)).decrypt(nonce,cipher,AAD)))
    if data.get('project')!='etf-scanner' or data.get('schema')!=1 or not isinstance(data.get('funds'),list): raise ValueError('Snapshot non ETF SCANNER')
    return data
