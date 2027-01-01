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
// Report only fixed diagnostic codes and messages, never raw response/error text.
const messages={
 'P-TOKEN':'Fine-grained personal access token を再入力してください。',
 'P-PRIVATE':'指定の非公開問題保管庫を確認できません。',
 'I-FORMAT':'問題一覧の形式を検証できません。サイトの管理者にお知らせください。',
 'F-FORMAT':'問題ファイルの形式を検証できません。サイトの管理者にお知らせください。',
 'F-HASH':'問題ファイルの整合性を確認できません。再同期してください。',
 'F-CRYPTO':'端末で整合性検証を実行できません。Safariなどの通常のブラウザで開いてください。',
 'S-IMPORT':'問題の取り込みに失敗しました。同じIDの異なる教材や教材上限がないか確認してください。',
 'S-SAVE':'端末への保存を確認できません。容量やブラウザのサイトデータ設定を確認してください。'
};
const stageNames={P:'保管庫への接続',I:'問題一覧の取得',F:'問題ファイルの取得'};
export class SyncFailure extends Error{
 constructor(code){super(code);this.code=code;this.name='SyncFailure';}
}
export function syncFailureMessage(error){
 const code=error instanceof SyncFailure?error.code:'S-IMPORT';
 if(messages[code])return '同期できませんでした（'+code+'）。'+messages[code]+' 取り込み済みの問題は保持されます。';
 const [stage,reason]=code.split('-');
 const details={
  '401':'トークンが無効、失効、または期限切れです。GitHubで確認してください。',
  '403':'トークンの権限またはGitHubの利用制限を確認してください。',
  '404':stage==='P'?'トークンに mosaic-training-puzzles のアクセス権があるか確認してください。':'対象ファイルが見つかりません。サイトの管理者にお知らせください。',
  '429':'GitHubの利用制限に達しました。しばらく待って再試行してください。',
  HTTP:'GitHubから正常な応答がありません。時間を置いて再試行してください。',
  NET:'GitHubへ通信できません。通常のSafariでサイトを開き直し、ネット接続を確認してください。',
  TIME:'GitHubへの通信がタイムアウトしました。時間を置いて再試行してください。',
  DATA:'GitHubからの応答を検証できません。サイトの管理者にお知らせください。'
 };
 if(!Object.hasOwn(stageNames,stage)||!Object.hasOwn(details,reason))return '同期できませんでした（S-IMPORT）。'+messages['S-IMPORT']+' 取り込み済みの問題は保持されます。';
 return stageNames[stage]+'に失敗しました（'+code+'）。'+details[reason]+' 取り込み済みの問題は保持されます。';
}
async function api(token,path,limit,request,stage){
 if(!isToken(token))throw new SyncFailure('P-TOKEN');
 if(path!==''&&path!=='/contents/index.json'&&!/^\/contents\/pack-[a-f0-9]{64}\.json$/.test(path))throw new SyncFailure(stage+'-DATA');
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);
 try{
  const res=await request(BASE+path,{method:'GET',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!res.ok)throw new SyncFailure(stage+'-'+([401,403,404,429].includes(res.status)?res.status:'HTTP'));
  // Bound the response and keep credentials confined to the exact GitHub endpoint.
  const length=Number(res.headers?.get('content-length'));
  if(length>limit)throw new SyncFailure(stage+'-DATA');
  const reader=res.body?.getReader?.();
  let data;
  if(reader){
   const chunks=[];let size=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw new SyncFailure(stage+'-DATA');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});}
   data=new Uint8Array(size);let off=0;for(const c of chunks){data.set(c,off);off+=c.length;}
  }else{
   // Older embedded browsers may not expose streams. Accept only a bounded declared response.
   if(!Number.isFinite(length)||length<=0||typeof res.arrayBuffer!=='function')throw new SyncFailure(stage+'-DATA');
   data=new Uint8Array(await res.arrayBuffer());if(data.length>limit)throw new SyncFailure(stage+'-DATA');
  }
  try{return JSON.parse(dec.decode(data));}catch{throw new SyncFailure(stage+'-DATA');}
 }catch(e){if(e instanceof SyncFailure)throw e;throw new SyncFailure(stage+'-'+(controller.signal.aborted||e?.name==='AbortError'?'TIME':'NET'));}
 finally{clearTimeout(timeout);}
}
async function file(token,name,max,request,stage){
 const result=await api(token,'/contents/'+name,Math.ceil(max*1.5)+16384,request,stage);
 try{
  if(result?.type!=='file'||result.name!==name||result.encoding!=='base64'||!Number.isInteger(result.size)||result.size<1||result.size>max||typeof result.content!=='string')throw Error();
  const raw=Uint8Array.from(atob(result.content.replace(/\s/g,'')),s=>s.charCodeAt(0));if(raw.length!==result.size)throw Error();
  return raw;
 }catch{throw new SyncFailure(stage+'-DATA');}
}
export async function syncPacks(token,{receipts={},knownIds=new Set(),request=(...args)=>globalThis.fetch(...args),cryptoAPI=globalThis.crypto,onBatch,maxBatches=20}={}){
 const meta=await api(token,'',65536,request,'P');
 if(meta?.full_name!==REPO||meta.private!==true||(meta.visibility!==undefined&&meta.visibility!=='private'))throw new SyncFailure('P-PRIVATE');
 let index;
 try{index=verifyIndex(JSON.parse(dec.decode(await file(token,'index.json',MAX_INDEX,request,'I'))));}
 catch(e){if(e instanceof SyncFailure)throw e;throw new SyncFailure('I-FORMAT');}
 const pending=index.packs.filter(p=>{const ids=receipts[p.sha256];return !Array.isArray(ids)||ids.length!==p.count||new Set(ids).size!==p.count||ids.some(id=>!ITEM.test(id)||!knownIds.has(id));});
 let added=0,questions=0,batches=0,done=0;
 while(done<pending.length&&batches<maxBatches){
  const group=pending.slice(done,done+8),payloads=[],next={};
  for(const p of group){
   const raw=await file(token,p.name,MAX_PACK,request,'F');
   let digest;try{digest=await sha(raw,cryptoAPI);}catch{throw new SyncFailure('F-CRYPTO');}
   if(raw.length!==p.bytes||digest!==p.sha256)throw new SyncFailure('F-HASH');
   try{
    const pack=JSON.parse(dec.decode(raw));
    if(pack?.version!==1||!Array.isArray(pack.scenarios)||pack.scenarios.length!==p.count||pack.scenarios.some(s=>!ITEM.test(s?.id)||s.exerciseType!=='evaluated-position'))throw Error();
    const ids=pack.scenarios.map(s=>s.id);if(new Set(ids).size!==ids.length)throw Error();
    payloads.push(pack);next[p.sha256]=ids;
   }catch{throw new SyncFailure('F-FORMAT');}
  }
  let result;try{result=await onBatch(payloads,next);}catch(e){if(e instanceof SyncFailure)throw e;throw new SyncFailure('S-IMPORT');}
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
