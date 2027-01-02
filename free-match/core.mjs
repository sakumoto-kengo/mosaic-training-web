// Generic two-person zero-sum match coordinator. No board rules or game assets.
// Integrate a locally trusted, authorized engine; never fetch or evaluate remote code.
const SIDES=[0,1];
const WIN=1_000_000_000;
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const clone=value=>structuredClone(value);
const isSide=x=>SIDES.includes(x);
const isMoveId=x=>typeof x==='string'&&x.length>0&&x.length<=128;
const other=side=>1-side;
const STOP=Symbol('search-limit');

export function validateEngine(engine){
 assert(engine&&typeof engine.id==='string'&&engine.id.length>0&&engine.id.length<=100,'Engine ID required');
 assert(typeof engine.version==='string'&&engine.version.length>0&&engine.version.length<=100,'Engine version required');
 for(const key of ['initial','turn','moves','apply','result','evaluate'])assert(typeof engine[key]==='function','Engine function missing: '+key);
 return engine;
}
function terminal(engine,state){
 const r=engine.result(state);
 assert(r===null||r==='draw'||isSide(r),'Invalid result');
 return r;
}
function actor(engine,state){
 const side=engine.turn(state);assert(isSide(side),'Invalid turn');return side;
}
function legal(engine,state){
 if(terminal(engine,state)!==null)return [];
 const actions=engine.moves(state);
 assert(Array.isArray(actions)&&actions.length>0&&actions.length<=10000,'Invalid legal move list');
 const ids=new Set();
 for(const action of actions){
  assert(action&&isMoveId(action.id)&&!ids.has(action.id),'Invalid or duplicate move ID');
  assert(typeof action.label==='string'&&action.label.length<=200,'Invalid move label');
  ids.add(action.id);
 }
 return actions;
}
function advance(engine,state,id){
 assert(isMoveId(id)&&legal(engine,state).some(m=>m.id===id),'Illegal move');
 // A state-transition implementation receives a private copy.
 const next=engine.apply(clone(state),id);
 assert(next!==null&&typeof next==='object','Invalid next state');
 const r=terminal(engine,next);if(r===null){actor(engine,next);legal(engine,next);}
 return next;
}
function score(engine,state,cpu,result){
 if(result==='draw')return 0;
 if(result!==null)return result===cpu?WIN:-WIN;
 const value=engine.evaluate(state,cpu);
 assert(typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e6,'Invalid evaluation');
 return value;
}
export function searchCPU(engine,state,cpu,{maxDepth=5,maxNodes=30000,timeMs=350,now=()=>performance.now()}={}){
 validateEngine(engine);assert(isSide(cpu)&&terminal(engine,state)===null&&actor(engine,state)===cpu,'Not CPU turn');
 assert(Number.isInteger(maxDepth)&&maxDepth>=1&&maxDepth<=64,'Invalid search depth');
 assert(Number.isInteger(maxNodes)&&maxNodes>=1&&maxNodes<=5_000_000,'Invalid node limit');
 assert(Number.isFinite(timeMs)&&timeMs>=0&&timeMs<=30000,'Invalid time limit');
 const start=now(),end=start+timeMs;let count=0,limited=false;
 let root=legal(engine,state),best={id:root[0].id,value:null,depth:0};
 function check(){
  if(count>=maxNodes||now()>=end)throw STOP;
  count++;
 }
 function visit(position,depth,alpha,beta){
  check();const r=terminal(engine,position);
  if(r!==null||depth===0)return score(engine,position,cpu,r);
  const maximizing=actor(engine,position)===cpu;
  const choices=legal(engine,position);let v=maximizing?-Infinity:Infinity;
  for(const m of choices){
   // apply() is assumed trusted, pure, and reasonably bounded per the contract.
   const next=engine.apply(clone(position),m.id);
   const x=visit(next,depth-1,alpha,beta);
   if(maximizing){v=Math.max(v,x);alpha=Math.max(alpha,v);}
   else{v=Math.min(v,x);beta=Math.min(beta,v);}
   if(alpha>=beta)break;
  }
  return v;
 }
 for(let depth=1;depth<=maxDepth;depth++){
  try{
   let value=-Infinity,move=null;
   for(const m of root){
    if(count>=maxNodes||now()>=end)throw STOP;
    const next=engine.apply(clone(state),m.id);
    const v=visit(next,depth-1,value,Infinity);
    if(v>value){value=v;move=m.id;}
   }
   best={id:move,value,depth};
   root=[root.find(m=>m.id===move),...root.filter(m=>m.id!==move)];
   // A completed minimax result at terminal magnitude is a proved outcome at this depth.
   // A losing result need not be a proved loss unless the full tree was searched.
   if(value===WIN)break;
  }catch(e){if(e!==STOP)throw e;limited=true;break;}
 }
 return {...best,nodes:count,limited};
}
export function createMatch(engine,{humanSide=0,config={}}={}){
 validateEngine(engine);assert(isSide(humanSide),'Invalid human side');
 const initialConfig=clone(config);
 let state=engine.initial(clone(initialConfig));assert(state!==null&&typeof state==='object','Invalid initial state');
 const snapshots=[clone(state)],history=[];
 if(terminal(engine,state)===null){actor(engine,state);legal(engine,state);}
 function info(){
  const result=terminal(engine,state);
  return {engineId:engine.id,engineVersion:engine.version,humanSide,cpuSide:other(humanSide),state:clone(state),turn:result===null?actor(engine,state):null,result,legalMoves:legal(engine,state).map(m=>({id:m.id,label:m.label})),history:clone(history)};
 }
 function play(id,side){
  assert(terminal(engine,state)===null&&actor(engine,state)===side,'Wrong turn or match ended');
  const move=legal(engine,state).find(m=>m.id===id);assert(move,'Illegal move');
  const next=advance(engine,state,id);
  history.push({side,id,label:move.label});state=next;snapshots.push(clone(state));
  return info();
 }
 function playHuman(id){return play(id,humanSide);}
 function playCPU(options){
  const cpu=other(humanSide);
  const search=searchCPU(engine,state,cpu,options);
  return {search,match:play(search.id,cpu)};
 }
 function undoRound(){
  // Roll back to before the last human action, including subsequent CPU actions.
  let i=history.length-1;while(i>=0&&history[i].side!==humanSide)i--;
  if(i<0)return info();
  state=clone(snapshots[i]);snapshots.length=i+1;history.length=i;return info();
 }
 function exportRecord(){
  return {format:'generic-match-v1',engineId:engine.id,engineVersion:engine.version,humanSide,config:clone(initialConfig),moves:history.map(m=>({side:m.side,id:m.id}))};
 }
 return {info,playHuman,playCPU,undoRound,exportRecord,
  // Only for strict replay after checking adapter version and turn.
  replayMove:(id,side)=>{assert(isSide(side),'Invalid turn');return play(id,side);}};
}
export function restoreMatch(engine,record){
 validateEngine(engine);
 assert(record?.format==='generic-match-v1'&&record.engineId===engine.id&&record.engineVersion===engine.version,'Engine version mismatch');
 assert(isSide(record.humanSide)&&Array.isArray(record.moves)&&record.moves.length<=10000,'Invalid match record');
 const match=createMatch(engine,{humanSide:record.humanSide,config:record.config});
 for(const m of record.moves){assert(m&&isSide(m.side)&&isMoveId(m.id),'Invalid recorded move');match.replayMove(m.id,m.side);}
 return match;
}
