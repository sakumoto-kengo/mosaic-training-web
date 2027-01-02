// Original two-player network territory game, independent of the training puzzles.
import {createMatch} from './core.mjs';

export const SIZE=6, CELLS=SIZE*SIZE, MAX_PLY=24, BEACON_LIMIT=3;
const EMPTY=-1;
const directions=[[-1,0],[1,0],[0,-1],[0,1]];
const neighbors=Array.from({length:CELLS},(_,i)=>{
 const row=Math.floor(i/SIZE),col=i%SIZE;
 return directions.map(([dr,dc])=>[row+dr,col+dc])
  .filter(([r,c])=>r>=0&&r<SIZE&&c>=0&&c<SIZE).map(([r,c])=>r*SIZE+c);
});
const coordinate=i=>String.fromCharCode(65+i%SIZE)+(Math.floor(i/SIZE)+1);
const turn=state=>state.ply%2;
const initial=(config={})=>{
 if(config===null||typeof config!=='object'||Array.isArray(config)||Object.keys(config).length)throw new Error('Unsupported game configuration');
 return {ply:0,ground:Array(CELLS).fill(EMPTY),beacons:Array(CELLS).fill(false)};
};
const countBeacons=(state,side)=>state.beacons.reduce((n,b,i)=>n+Number(b&&state.ground[i]===side),0);
function moves(state){
 if(state.ply>=MAX_PLY)return [];
 const side=turn(state),canBuild=countBeacons(state,side)<BEACON_LIMIT,actions=[];
 for(let i=0;i<CELLS;i++){
  if(state.ground[i]===EMPTY)actions.push({id:'g:'+i,label:'Claim '+coordinate(i)});
  else if(canBuild&&state.ground[i]===side&&!state.beacons[i])actions.push({id:'b:'+i,label:'Beacon '+coordinate(i)});
 }
 return actions;
}
function apply(state,id){
 const match=typeof id==='string'&&/^([gb]):(0|[1-9][0-9]?)$/.exec(id);
 if(!match||state.ply>=MAX_PLY)throw new Error('Illegal move');
 const i=Number(match[2]),kind=match[1],side=turn(state);
 if(i>=CELLS||(kind==='g'?state.ground[i]!==EMPTY:
  state.ground[i]!==side||state.beacons[i]||countBeacons(state,side)>=BEACON_LIMIT))throw new Error('Illegal move');
 const next={ply:state.ply+1,ground:state.ground.slice(),beacons:state.beacons.slice()};
 if(kind==='g')next.ground[i]=side;
 else next.beacons[i]=true;
 return next;
}
export function scoreBreakdown(state,side){
 if(side!==0&&side!==1)throw new Error('Invalid side');
 let ground=0,largestGroup=0,beaconPoints=0,activeBeacons=0;
 const visited=new Set();
 for(let i=0;i<CELLS;i++){
  if(state.ground[i]!==side)continue;
  ground++;
  if(state.beacons[i]){
   const active=neighbors[i].filter(j=>state.ground[j]===side).length>=2;
   beaconPoints+=active?3:1;
   activeBeacons+=Number(active);
  }
  if(visited.has(i))continue;
  const stack=[i];visited.add(i);let size=0;
  while(stack.length){
   const j=stack.pop();size++;
   for(const n of neighbors[j])if(state.ground[n]===side&&!visited.has(n)){
    visited.add(n);stack.push(n);
   }
  }
  largestGroup=Math.max(largestGroup,size);
 }
 return {ground,largestGroup,beaconPoints,activeBeacons,total:ground+largestGroup+beaconPoints};
}
function evaluate(state,side){return scoreBreakdown(state,side).total-scoreBreakdown(state,1-side).total;}
function result(state){
 if(state.ply<MAX_PLY)return null;
 const diff=evaluate(state,0);
 return diff>0?0:diff<0?1:'draw';
}
export const linkBeaconEngine=Object.freeze({id:'link-beacon',version:'1.0.0',initial,turn,moves,apply,result,evaluate});
export function createLinkBeaconMatch(options){return createMatch(linkBeaconEngine,options);}
