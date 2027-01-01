import {chooseCPU,validatePack} from './engine.js';
self.onmessage=({data})=>{try{const s=validatePack({version:1,scenarios:[data.scenario]}).scenarios[0];self.postMessage({token:data.token,...chooseCPU(s,data.nodeId,data.level)});}catch(e){self.postMessage({token:data.token,error:e.message});}};
