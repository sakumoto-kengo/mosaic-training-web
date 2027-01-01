// Read-only, explicit private repository connection. No credentials in URL,
// persistent app state, backups, logs, or any non-GitHub request.
const BASE='https://api.github.com/repos/sakumoto-kengo/mosaic-training-puzzles';
const REPO='sakumoto-kengo/mosaic-training-puzzles';
const HEX=/^[a-f0-9]{64}$/;
const ITEM=/^ep-[a-f0-9]{60}$/;
export const isToken=t=>typeof t==='string'&&/^github_pat_[A-Za-z0-9_]{20,250}$/.test(t);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const MAX_PACK=512*1024;
const MAX_INDEX=512*1024;
export function verifyIndex(x){
 if(x?.version!==1||!Array.isArray(x.packs)||x.packs.length>1000||!Number.isInteger(x.total)||x.total<0||x.total>1000)throw Error('問題一覧の形式が不正です。');
 const seen=new Set();let count=0;
 for(const p of x.packs){
  if(!p||!HEX.test(p.sha256)||p.name!=='pack-'+p.sha256+'.json'||seen.has(p.sha256)||!Number.isInteger(p.bytes)||p.bytes<1||p.bytes>MAX_PACK||!Number.isInteger(p.count)||p.count<1||p.count>100)throw Error('問題一覧の形式が不正です。');
  seen.add(p.sha256);count+=p.count;
 }
 if(count!==x.total)throw Error('問題一覧の合計が不正です。');
 return x;
}
async function sha(bytes,cryptoAPI){return [...new Uint8Array(await cryptoAPI.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function api(token,path,limit,request){
 if(!isToken(token))throw Error('Fine-grained token を入力してください。');
 if(path!==''&&path!=='/contents/index.json'&&!/^\/contents\/pack-[a-f0-9]{64}\.json$/.test(path))throw Error('接続先が不正です。');
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const res=await request(BASE+path,{method:'GET',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!res.ok){
   if([401,403,404].includes(res.status))throw Error('接続権限・有効期限・GitHubの利用制限を確認してください。');
   throw Error('GitHubから読み込めませんでした。');
  }
  // Byte cap even if the server returns an invalid or oversized response.
  const reader=res.body?.getReader();if(!reader)throw Error('応答を読み込めません。');
  const chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('応答サイズ上限を超えました。');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  const data=new Uint8Array(size);let off=0;for(const c of chunks){data.set(c,off);off+=c.length;}
  return JSON.parse(dec.decode(data));
 }finally{clearTimeout(timeout);}
}
async function file(token,name,max,request){
 const result=await api(token,'/contents/'+name,Math.ceil(max*1.5)+16384,request);
 if(result?.type!=='file'||result.name!==name||result.encoding!=='base64'||!Number.isInteger(result.size)||result.size<1||result.size>max||typeof result.content!=='string')throw Error('問題ファイルの形式が不正です。');
 const raw=Uint8Array.from(atob(result.content.replace(/\s/g,'')),s=>s.charCodeAt(0));if(raw.length!==result.size)throw Error('問題ファイルのサイズが一致しません。');
 return raw;
}
export async function syncPacks(token,{receipts={},knownIds=new Set(),request=globalThis.fetch,cryptoAPI=globalThis.crypto,onBatch,maxBatches=20}={}){
 const meta=await api(token,'',65536,request);
 if(meta?.full_name!==REPO||meta.private!==true||meta.visibility!=='private')throw Error('非公開の問題専用保管庫を確認できません。');
 const index=verifyIndex(JSON.parse(dec.decode(await file(token,'index.json',MAX_INDEX,request))));
 const pending=index.packs.filter(p=>{const ids=receipts[p.sha256];return !Array.isArray(ids)||ids.length!==p.count||new Set(ids).size!==p.count||ids.some(id=>!ITEM.test(id)||!knownIds.has(id));});
 let added=0,questions=0,batches=0,done=0;
 while(done<pending.length&&batches<maxBatches){
  const group=pending.slice(done,done+8),payloads=[],next={};
  for(const p of group){
   const raw=await file(token,p.name,MAX_PACK,request);
   if(raw.length!==p.bytes||await sha(raw,cryptoAPI)!==p.sha256)throw Error('問題ファイルの整合性を確認できません。');
   const pack=JSON.parse(dec.decode(raw));
   if(pack?.version!==1||!Array.isArray(pack.scenarios)||pack.scenarios.length!==p.count||pack.scenarios.some(s=>!ITEM.test(s?.id)||s.exerciseType!=='evaluated-position'))throw Error('評価記録問題の形式が不正です。');
   const ids=pack.scenarios.map(s=>s.id);if(new Set(ids).size!==ids.length)throw Error('問題IDが重複しています。');
   payloads.push(pack);next[p.sha256]=ids;
  }
  const result=await onBatch(payloads,next);
  added+=result.added;questions+=result.questions;done+=group.length;batches++;
 }
 return {added,questions,total:index.total,remaining:pending.length-done};
}
// Separate origin-local store; an opt-in encrypted record (nonextractable key).
// Same-origin code can still use the key: do not remember on shared devices.
function vault(){return new Promise((resolve,reject)=>{
 const req=indexedDB.open('mosaic-lab-sync-v1',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('vault');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('接続設定を保存できません。'));req.onblocked=()=>reject(Error('接続設定を開けません。'));
 });}
async function access(mode,action){const db=await vault();try{return await new Promise((resolve,reject)=>{
 const tx=db.transaction('vault',mode);let r;try{r=action(tx.objectStore('vault'));}catch(e){reject(e);return;}
 tx.oncomplete=()=>resolve(r?.result);tx.onerror=tx.onabort=()=>reject(Error('接続設定の保存に失敗しました。'));
 });}finally{db.close();}}
export async function keepToken(token){
 if(!isToken(token))throw Error('接続設定が不正です。');
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(token));
 await access('readwrite',s=>s.put({key,iv,cipher},'token'));
}
export async function recallToken(){const v=await access('readonly',s=>s.get('token'));if(!v)return null;const token=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:v.iv},v.key,v.cipher));return isToken(token)?token:null;}
export async function forgetToken(){await access('readwrite',s=>s.delete('token'));}
