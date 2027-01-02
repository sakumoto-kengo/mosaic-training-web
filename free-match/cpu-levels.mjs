// CPU policies for the original Link Beacon game; the rules and record format stay unchanged.
import {searchCPU} from './core.mjs';
import {linkBeaconEngine as engine,SIZE,CELLS,MAX_PLY} from './link-beacon.mjs';
export const CPU_PROFILE_VERSION=1;
export const DEFAULT_LEVEL='normal';
export const CPU_LEVELS=Object.freeze({
 easy:Object.freeze({label:'イージー',description:'隙のある着手で、ルールや基本の練習。',maxDepth:1,maxNodes:100,timeMs:100}),
 normal:Object.freeze({label:'ノーマル',description:'2手先の得点を読み、僅差の候補には変化をつける標準CPU。',maxDepth:2,maxNodes:2500,timeMs:220}),
 hard:Object.freeze({label:'ハード',description:'連結・拡張・ビーコンを評価して深く読むCPU。',maxDepth:4,maxNodes:12000,timeMs:850}),
});
export function validLevel(level){return typeof level==='string'&&Object.hasOwn(CPU_LEVELS,level);}
export function validSeed(seed){return Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff;}
const neighbors=Array.from({length:CELLS},(_,i)=>{
 const r=Math.floor(i/SIZE),c=i%SIZE;
 return [r>0?i-SIZE:-1,r<SIZE-1?i+SIZE:-1,c>0?i-1:-1,c<SIZE-1?i+1:-1].filter(n=>n>=0);
});
const center=Array.from({length:CELLS},(_,i)=>SIZE-1-(Math.abs(Math.floor(i/SIZE)-(SIZE-1)/2)+Math.abs(i%SIZE-(SIZE-1)/2)));
const mix=x=>{x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return (x^(x>>>16))>>>0;};
const tie=(seed,ply,action)=>mix(seed^Math.imul(ply+1,0x9e3779b9)^Math.imul(Number(action.id.slice(2))+1,0x85ebca6b)^(action.id[0]==='b'?0xc2b2ae35:0));
function localOrder(state,action,side){
 const i=Number(action.id.slice(2)),adj=neighbors[i];
 let own=0,enemy=0,empty=0;
 for(const j of adj){if(state.ground[j]===side)own++;else if(state.ground[j]===-1)empty++;else enemy++;}
 // Claims with several links or blocking opposing expansion are inspected first.
 if(action.id[0]==='g')return 8*own+3*enemy+center[i]+empty;
 // Early construction sacrifices expansion; activated beacons become more urgent late.
 return (own>=2?13:0)+2*own+(state.ply>=18?8:0);
}
function orderedMoves(state,seed){
 const side=engine.turn(state);
 return engine.moves(state).map(action=>({action,priority:localOrder(state,action,side),tie:tie(seed,state.ply,action)}))
  .sort((a,b)=>b.priority-a.priority||a.tie-b.tie||a.action.id.localeCompare(b.action.id)).map(x=>x.action);
}
function potential(state,side){
 let frontier=0,centrality=0,links=0,beaconGrowth=0;
 for(let i=0;i<CELLS;i++){
  const owner=state.ground[i];let own=0,empty=0;
  for(const j of neighbors[i]){if(state.ground[j]===side)own++;else if(state.ground[j]===-1)empty++;}
  if(owner===-1&&own>0)frontier++;
  if(owner!==side)continue;
  centrality+=center[i];links+=own;
  if(state.beacons[i]&&own<2&&own+empty>=2)beaconGrowth+=own===1?2:1;
 }
 return 4*frontier+2*centrality+3*links+5*beaconGrowth;
}
export function evaluatePosition(state,side){
 const score=engine.evaluate(state,side);
 // Gradually retire future-potential terms as the game approaches its exact final score.
 return 100*score+Math.trunc((potential(state,side)-potential(state,1-side))*(MAX_PLY-state.ply)/MAX_PLY);
}
// The standard sparring profile deliberately leaves some room for variation:
 // a deterministic perturbation of at most 1.25 points in nonterminal evaluations.
function normalEvaluation(state,side,seed){
 let hash=seed^Math.imul(state.ply+1,0x9e3779b9);
 for(let i=0;i<CELLS;i++)hash=mix(hash^Math.imul(i+1, (state.ground[i]+2)+(state.beacons[i]?4:0)));
 const noise=mix(hash)%251-125;
 return 100*engine.evaluate(state,side)+(side===0?noise:-noise);
}
export function chooseLinkBeaconCPU(state,cpu,{level=DEFAULT_LEVEL,seed=0,deterministicBudget=false}={}){
 if(!validLevel(level)||!validSeed(seed))throw new Error('Invalid CPU profile');
 if((cpu!==0&&cpu!==1)||engine.result(state)!==null||engine.turn(state)!==cpu)throw new Error('Not CPU turn');
 const profile=CPU_LEVELS[level],moves=orderedMoves(state,seed);
 if(level==='easy'){
  // A seeded choice among the better half of immediate-score moves; no opponent search.
  const candidates=moves.map(action=>{
   const next=engine.apply(state,action.id),result=engine.result(next);
   const value=result===cpu?1e9:result===1-cpu?-1e9:result==='draw'?0:engine.evaluate(next,cpu);
   return {action,value,tie:tie(seed,state.ply,action)};
  }).sort((a,b)=>b.value-a.value||a.tie-b.tie);
  const count=Math.ceil(candidates.length/2);
  const pick=candidates[mix(seed^Math.imul(state.ply+1,0x27d4eb2d))%count];
  return {id:pick.action.id,depth:1,nodes:moves.length,limited:false};
 }
 const searchEngine={...engine,moves:s=>orderedMoves(s,seed),evaluate:level==='hard'?evaluatePosition:(s,side)=>normalEvaluation(s,side,seed)};
 return searchCPU(searchEngine,state,cpu,{maxDepth:profile.maxDepth,maxNodes:profile.maxNodes,timeMs:profile.timeMs,...(deterministicBudget?{now:()=>0}:{})});
}
