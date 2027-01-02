import {createLinkBeaconMatch,linkBeaconEngine,scoreBreakdown,SIZE,CELLS,MAX_PLY,BEACON_LIMIT} from './link-beacon.mjs';
import {restoreMatch} from './core.mjs';
import {CPU_LEVELS,CPU_PROFILE_VERSION,DEFAULT_LEVEL,validLevel,validSeed} from './cpu-levels.mjs';

const KEY='mosaic-lab.link-beacon.match.v1', $=id=>document.getElementById(id);
const sideNames=['先手','後手'], coordinate=i=>String.fromCharCode(65+i%SIZE)+(Math.floor(i/SIZE)+1);
const cells=[];
let match,worker=null,timer=null,requestId=0,thinking=false,failed=false,storageIssue=false;
const newSeed=()=>Math.floor(Math.random()*0x100000000);
let cpuLevel=DEFAULT_LEVEL,cpuSeed=newSeed();
const exportRecord=()=>({...match.exportRecord(),cpuLevel,cpuSeed,cpuProfileVersion:CPU_PROFILE_VERSION});
try{
 const raw=localStorage.getItem(KEY);
 if(raw){
  if(raw.length>20000)throw new Error('Record size');
  const record=JSON.parse(raw);
  match=restoreMatch(linkBeaconEngine,record);
  // Stage 3 records have no profile metadata; retain history and default to normal.
  cpuLevel=validLevel(record.cpuLevel)?record.cpuLevel:DEFAULT_LEVEL;
  cpuSeed=validSeed(record.cpuSeed)?record.cpuSeed:0;
 }
}catch{storageIssue=true;}
if(!match)match=createLinkBeaconMatch();
$('side').value=String(match.info().humanSide);
$('difficulty').value=cpuLevel;
function updateLevelDescription(){
 const level=$('difficulty').value;
 $('difficulty-description').textContent=CPU_LEVELS[validLevel(level)?level:DEFAULT_LEVEL].description;
}
$('difficulty').addEventListener('change',updateLevelDescription);
updateLevelDescription();

for(let i=0;i<SIZE;i++){
 const col=document.createElement('span'),row=document.createElement('span');
 col.textContent=String.fromCharCode(65+i);row.textContent=String(i+1);
 document.querySelector('.column-labels').append(col);
 document.querySelector('.row-labels').append(row);
}
for(let i=0;i<CELLS;i++){
 const button=document.createElement('button');
 button.type='button';button.className='cell';button.dataset.cell=String(i);button.tabIndex=i===0?0:-1;
 button.addEventListener('focus',()=>{for(const cell of cells)cell.tabIndex=cell===button?0:-1;});
 button.addEventListener('keydown',event=>{
  const row=Math.floor(i/SIZE),col=i%SIZE;
  const next={ArrowLeft:col>0?i-1:i,ArrowRight:col<SIZE-1?i+1:i,ArrowUp:row>0?i-SIZE:i,ArrowDown:row<SIZE-1?i+SIZE:i}[event.key];
  if(next!==undefined){event.preventDefault();cells[next].focus();}
 });
 button.addEventListener('click',()=>humanAction(i));
 $('board').append(button);cells.push(button);
}
function persist(){
 try{
  localStorage.setItem(KEY,JSON.stringify(exportRecord()));
  storageIssue=false;
 }catch{storageIssue=true;}
}
function cancelCPU(){
 requestId++;thinking=false;
 if(timer!==null){clearTimeout(timer);timer=null;}
 if(worker){worker.terminate();worker=null;}
}
function cpuError(id){
 if(id!==requestId)return;
 cancelCPU();failed=true;render();
}
function startCPU(){
 const info=match.info();
 if(info.result!==null||info.turn!==info.cpuSide||thinking||failed)return;
 cancelCPU();
 const id=requestId;thinking=true;render();
 try{
  worker=new Worker(new URL('./match-worker.mjs',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{
   if(id!==requestId||data?.requestId!==id)return;
   const current=match.info();
   if(data.error||current.turn!==current.cpuSide||!current.legalMoves.some(m=>m.id===data.id)){cpuError(id);return;}
   cancelCPU();
   try{match.replayMove(data.id,current.cpuSide);}catch{failed=true;render();return;}
   persist();render();startCPU();
  };
  worker.onerror=()=>cpuError(id);
  worker.onmessageerror=()=>cpuError(id);
  timer=setTimeout(()=>cpuError(id),6000);
  worker.postMessage({requestId:id,state:info.state,cpu:info.cpuSide,level:cpuLevel,seed:cpuSeed});
 }catch{cpuError(id);}
}
function humanAction(i){
 const info=match.info();
 if(thinking||failed||info.result!==null||info.turn!==info.humanSide)return;
 const id=(info.state.ground[i]===-1?'g:':'b:')+i;
 if(!info.legalMoves.some(m=>m.id===id))return;
 match.playHuman(id);persist();render();startCPU();
}
function activeBeacon(state,i){
 const s=state.ground[i],r=Math.floor(i/SIZE),c=i%SIZE;
 return [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([y,x])=>y>=0&&y<SIZE&&x>=0&&x<SIZE&&state.ground[y*SIZE+x]===s).length>=2;
}
function render(){
 const info=match.info(),s=info.state,own=info.humanSide;
 const humanTurn=info.result===null&&info.turn===own&&!thinking&&!failed;
 const legal=new Set(info.legalMoves.map(m=>m.id));
 const last=info.history.at(-1)?.id;
 const isLast=i=>last?.split(':')[1]===String(i);
 for(let i=0;i<CELLS;i++){
  const cell=cells[i],owner=s.ground[i],ours=owner===own,beacon=s.beacons[i],active=beacon&&activeBeacon(s,i);
  const canClaim=humanTurn&&legal.has('g:'+i),canBuild=humanTurn&&legal.has('b:'+i);
  cell.className='cell'+(owner===-1?'':ours?' human':' cpu')+(canClaim?' can-claim':'')+(canBuild?' can-build':'')+(isLast(i)?' last':'');
  cell.setAttribute('aria-disabled',String(!canClaim&&!canBuild));
  const description=owner===-1?'空き':(ours?'あなた':'CPU')+(beacon?(active?'・有効ビーコン':'・ビーコン'):'・基盤');
  cell.setAttribute('aria-label',coordinate(i)+'、'+description+(canClaim?'、獲得可能':canBuild?'、ビーコン設置可能':''));
  const child=document.createElement('span');child.setAttribute('aria-hidden','true');
  if(owner!==-1){child.className='token'+(beacon?' beacon':'')+(active?' active':'');}
  else if(canClaim){child.className='hint';child.textContent='·';}
  cell.replaceChildren(child);
 }
 for(const [prefix,side] of [['human',own],['cpu',info.cpuSide]]){
  const score=scoreBreakdown(s,side);
  $(prefix+'-side').textContent=(prefix==='human'?'あなた':'CPU')+'・'+sideNames[side];
  $(prefix+'-score').textContent=score.total;
  $(prefix+'-breakdown').textContent='基盤 '+score.ground+' ＋連結 '+score.largestGroup+' ＋ビーコン '+score.beaconPoints;
 }
 $('moves-count').textContent=s.ply+' / '+MAX_PLY+'手';
 $('progress').value=s.ply;
 $('current-level').textContent='対局中のCPU：'+CPU_LEVELS[cpuLevel].label;
 const used=s.beacons.filter((b,i)=>b&&s.ground[i]===own).length;
 $('beacon-count').textContent='あなたのビーコン '+used+'/'+BEACON_LIMIT;
 const status=$('status');
 let kind='human',message='あなたの手番：空きマスを獲得するか、自分の基盤にビーコンを設置';
 if(info.result!==null){
  kind=info.result==='draw'?'draw':info.result===own?'win':'loss';
  message=kind==='draw'?'対局終了：引き分け':kind==='win'?'対局終了：あなたの勝ち':'対局終了：CPUの勝ち';
 }else if(failed){kind='error';message='CPUの思考を完了できませんでした。再試行してください。';}
 else if(info.turn===info.cpuSide){kind='cpu';message='CPUが考えています…';}
 status.dataset.kind=kind;
 if(status.textContent!==message)status.textContent=message;
 $('undo').disabled=!info.history.some(m=>m.side===own);
 $('retry').hidden=!failed;
 $('download').disabled=info.history.length===0;
 $('storage-note').textContent=storageIssue?'端末保存を読み込み・更新できませんでした。棋譜を書き出してください。':'現在の対局はこの端末に保存されます。';
 const history=$('history');
 history.replaceChildren(...info.history.map((m,i)=>{
  const li=document.createElement('li'),num=document.createElement('span'),who=document.createElement('span'),what=document.createElement('b');
  num.textContent=String(i+1);who.textContent=m.side===own?'あなた':'CPU';who.className=m.side===own?'human':'cpu';
  what.textContent=(m.id.startsWith('g:')?'獲得 ':'ビーコン ')+coordinate(Number(m.id.split(':')[1]));
  li.append(num,who,what);return li;
 }));
 history.scrollTop=history.scrollHeight;
 $('empty-history').hidden=info.history.length>0;
}
$('new-match').addEventListener('click',()=>{
 if(match.info().history.length&&match.info().result===null&&!window.confirm('現在の対局を終了して、新規対局を始めますか？'))return;
 cancelCPU();failed=false;
 cpuLevel=validLevel($('difficulty').value)?$('difficulty').value:DEFAULT_LEVEL;
 cpuSeed=newSeed();updateLevelDescription();
 match=createLinkBeaconMatch({humanSide:Number($('side').value)});
 persist();render();startCPU();
});
$('undo').addEventListener('click',()=>{
 if(!match.info().history.some(m=>m.side===match.info().humanSide))return;
 cancelCPU();failed=false;match.undoRound();persist();render();startCPU();
});
$('retry').addEventListener('click',()=>{failed=false;startCPU();});
$('download').addEventListener('click',()=>{
 if(!match.info().history.length)return;
 const blob=new Blob([JSON.stringify(exportRecord(),null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='link-beacon-match.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
window.addEventListener('pagehide',cancelCPU);
window.addEventListener('pageshow',e=>{if(e.persisted){render();startCPU();}});
render();startCPU();
