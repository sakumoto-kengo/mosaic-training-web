// The worker only receives local game state, never training data or credentials.
import {chooseLinkBeaconCPU} from './cpu-levels.mjs';
self.addEventListener('message',({data})=>{
 const {requestId,state,cpu,level,seed}=data;
 try{
  const search=chooseLinkBeaconCPU(state,cpu,{level,seed});
  self.postMessage({requestId,id:search.id,depth:search.depth,nodes:search.nodes});
 }catch{
  self.postMessage({requestId,error:true});
 }
});
