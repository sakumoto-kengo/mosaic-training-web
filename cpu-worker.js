import {chooseCPU,validatePack} from './engine.js?v=1.0';
self.onmessage=({data})=>{try{const s=validatePack({version:1,scenarios:[data.scenario]}).scenarios[0];self.postMessage({token:data.token,...chooseCPU(s,data.nodeId,data.level,{profile:data.profile})});}catch(e){self.postMessage({token:data.token,error:e.message});}};
