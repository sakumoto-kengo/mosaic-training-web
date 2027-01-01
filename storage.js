const KEY='tactic-lab-v1';
export const initial=()=>({version:1,packs:[],attempts:[],sessions:[],settings:{level:3,time:0,side:'any',showEval:false,cpuProfile:'standard',chosenStart:'',cpuRounds:1}});
let dbPromise;
function open(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(KEY,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('data');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('保存先が使用中です。'));
  });
  return dbPromise;
}
export async function load(){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('data'),r=tx.objectStore('data').get('state');r.onsuccess=()=>resolve(r.result??initial());r.onerror=()=>reject(r.error);});}
export async function save(state){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(structuredClone(state),'state');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('保存が中断されました。'));});}
