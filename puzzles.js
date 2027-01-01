// Extract questions from user-supplied, validated teaching graphs. No rules
// engine, external service, or generated moves are used.
import {analyzeScenario,getAnalysis} from './analysis.js';
import {nodeAt} from './engine.js?v=1.0';
const DAY=86400000;
const INTERVALS=[1,3,7,14,30];
export const MAX_EVENTS=128;

// Exact canonicalization by string interning, not a probabilistic hash.
// IDs and edge ordering are irrelevant; descriptions, diagrams and
// labeled continuations must match. Different themes remain distinct.
export function buildPuzzleBank(scenarios,{boardOnly=false}={}){
 const groups=new Map(),intern=new Map(),byKey=new Map();let rawCount=0,unmappedCount=0;
 const internId=value=>{const key=JSON.stringify(value);if(!intern.has(key))intern.set(key,intern.size+1);return intern.get(key);};
 for(const s of scenarios){
  const nodes=new Map(s.nodes.map(n=>[n.id,n])),signatures=new Map(),depths=new Map();
  // analyzeScenario inserts descendants before parents.
  for(const [id,a] of analyzeScenario(s)){
   const n=nodes.get(id);
   const edges=n.moves.map(m=>JSON.stringify([m.label,m.explanation,m.at??null,signatures.get(m.to)])).sort();
   signatures.set(id,internId([n.title,n.description,n.turn,n.position,n.board??null,n.score??null,n.estimate??null,edges]));
   // Longest number of own decisions along an optimal-vs-optimal line.
   depths.set(id,(n.turn==='player'?1:0)+Math.max(0,...a.moves.filter(m=>m.loss===0).map(m=>depths.get(m.to))));
  }
  for(const n of s.nodes){
   const a=getAnalysis(s,n.id),bad=a.moves.filter(m=>m.loss>0);
   if(n.turn!=='player'||!bad.length||n.moves.length<2)continue;
   if(boardOnly&&(!n.board||!n.moves.every(m=>m.at))){unmappedCount++;continue;}
   rawCount++;
   const key=s.id+':'+n.id,signature=s.theme+':'+(s.exerciseType??'authored')+':'+(s.playerSide??'')+':'+signatures.get(n.id);
   if(groups.has(signature)){const item=groups.get(signature);item.aliases.push(key);byKey.set(key,item);continue;}
   const ownDepth=depths.get(n.id),branchCount=n.moves.length;
   // Transparent heuristic, not a rating calibrated on actual players.
   const closeAlternative=bad.length>1&&bad[0].loss<=Math.max(...bad.map(m=>m.loss))*.25;
   const level=Math.min(5,1+(ownDepth>=2?1:0)+(ownDepth>=4?1:0)+(branchCount>=4?1:0)+(branchCount>=8?1:0)+(closeAlternative?1:0));
   const item={s,n,key,aliases:[key],level,ownDepth,branchCount,closeAlternative};
   groups.set(signature,item);byKey.set(key,item);
  }
 }
 return {items:[...groups.values()],byKey,rawCount,duplicateCount:rawCount-groups.size,unmappedCount};
}

export function reviewProgress(bank,attempts,now=Date.now()){
 const rows=new Map();
 // Sort stably in case old imports are unordered. Times are absolute.
 const sorted=[...attempts].filter(a=>Number.isFinite(Date.parse(a.at))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 for(const a of sorted){
  const item=bank.byKey.get(a.key);if(!item)continue;
  const previous=rows.get(item.key);
  const correct=a.correct===true&&a.completed!==false;
  const at=Date.parse(a.at);
  // Extra correct practice before the scheduled due date preserves the
  // current interval; it must not postpone the next scheduled review.
  const early=correct&&previous?.correct&&at<previous.dueAt;
  const streak=correct?early?previous.streak:(previous?.streak??0)+1:0;
  const days=correct?INTERVALS[Math.min(streak-1,INTERVALS.length-1)]:0;
  rows.set(item.key,{attempted:true,attempts:(previous?.attempts??0)+1,streak,correct,at,dueAt:early?previous.dueAt:at+days*DAY});
 }
 return new Map(bank.items.map(x=>{
  const r=rows.get(x.key);
  return [x.key,r?{...r,due:r.dueAt<=now}:{attempted:false,attempts:0,streak:0,correct:null,due:false,dueAt:null}];
 }));
}
// Recommended order: incorrect, scheduled due, new, then later review.
// Deterministic tie-break and a filter for modes, not an opaque rating.
export function selectQuestions(bank,progress,{mode='all',theme='all',difficulty='all',levelSource='auto'}={}){
 const priority=x=>{const r=progress.get(x.key);return !r.attempted?2:!r.correct?0:r.due?1:3;};
 const items=bank.items.filter(x=>{
  const r=progress.get(x.key);
  return (theme==='all'||x.s.theme===theme)&&(difficulty==='all'||String(levelSource==='author'?x.s.difficulty:x.level)===String(difficulty))&&
  (mode==='review'?r.attempted&&!r.correct:mode==='due'?r.due:mode==='new'?!r.attempted:true);
 });
 if(mode==='recommended'||mode==='due'||mode==='review'||mode==='new')items.sort((a,b)=>priority(a)-priority(b)||(progress.get(a.key).dueAt??Infinity)-(progress.get(b.key).dueAt??Infinity)||a.level-b.level||a.key.localeCompare(b.key));
 return items;
}

export function recordEvent(events,event){
 if(events.length>=MAX_EVENTS)return;
 if(!events.some(e=>e.kind===event.kind&&e.step===event.step&&e.moveId===event.moveId))events.push(event);
}

// Verify optional v0.3 history fields against the actual accepted path.
// Legacy attempts remain valid without fabricated mistakes or completion flags.
export function validateAttemptDetails(s,start,path,raw){
 const out={};
 const single=raw.answerMode==='single';
 if(raw.answerMode!==undefined&&!single)throw new Error('問題の回答方式が不正です。');
 if(single){
  if(raw.completed!==true)throw new Error('1手問題の完了状態が不正です。');
  out.answerMode='single';
 }
 if(raw.completed!==undefined){
  if(typeof raw.completed!=='boolean'||(raw.correct&&!raw.completed))throw new Error('問題の完了状態が不正です。');
  const end=nodeAt(s,path.at(-1)?.to??start);
  if(!single&&raw.completed!==(end.turn==='end'))throw new Error('問題の完了状態が手順と一致しません。');
  out.completed=raw.completed;
 }
 if(raw.durationMs!==undefined){
  if(!Number.isSafeInteger(raw.durationMs)||raw.durationMs<0||raw.durationMs>7*DAY)throw new Error('問題の所要時間が不正です。');
  out.durationMs=raw.durationMs;
 }
 if(raw.events!==undefined){
  if(!Array.isArray(raw.events)||raw.events.length>MAX_EVENTS||(raw.correct&&raw.events.length))throw new Error('問題の誤答記録が不正です。');
  out.events=raw.events.map(e=>{
   if(!e||!['wrong','reveal'].includes(e.kind)||!Number.isInteger(e.step)||e.step<0||e.step>path.length)throw new Error('問題の誤答記録が不正です。');
   const nodeId=e.step===0?start:path[e.step-1].to,a=getAnalysis(s,nodeId);
   if(e.nodeId!==nodeId||a.turn!=='player')throw new Error('誤答記録の局面が一致しません。');
   if(e.kind==='wrong'){
    if(!a.moves.some(m=>m.id===e.moveId&&m.loss>0))throw new Error('誤答記録の選択肢が不正です。');
    return {kind:e.kind,step:e.step,nodeId,moveId:e.moveId};
   }
   return {kind:e.kind,step:e.step,nodeId};
  });
 }
 if(single){
  const a=getAnalysis(s,start);
  const events=out.events??[];
  if(raw.correct){
   if(path.length!==1||path[0].from!==start||path[0].side!=='player'||!a.best.includes(path[0].moveId)||events.length)throw new Error('1手問題の正答記録が不正です。');
  }else if(path.length!==0||events.length!==1||events[0].kind!=='wrong'||events[0].step!==0||events[0].nodeId!==start)throw new Error('1手問題の誤答記録が不正です。');
 }
 return out;
}

export function eventInfo(s,e){
 const a=getAnalysis(s,e.nodeId);
 if(e.kind==='reveal')return {label:'解答を表示',loss:null};
 const m=a.moves.find(m=>m.id===e.moveId);
 if(!m)throw new Error('誤答の選択肢が見つかりません。');
 return {label:m.label,loss:m.loss};
}
