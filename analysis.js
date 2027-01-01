// Exact minimax over the validated, immutable finite teaching graph.
const cache=new WeakMap();
export function analyzeScenario(s){
 if(cache.has(s))return cache.get(s);
 const by=new Map(s.nodes.map(n=>[n.id,n])), incoming=new Map(s.nodes.map(n=>[n.id,0]));
 for(const n of s.nodes)for(const m of n.moves)incoming.set(m.to,incoming.get(m.to)+1);
 const ready=[...incoming].filter(([,v])=>v===0).map(([id])=>id),order=[];
 while(ready.length){const id=ready.pop();order.push(id);for(const m of by.get(id).moves){const v=incoming.get(m.to)-1;incoming.set(m.to,v);if(!v)ready.push(m.to);}}
 if(order.length!==s.nodes.length)throw new Error('循環する教材です。');
 const result=new Map();
 for(const id of order.reverse()){
  const n=by.get(id);
  if(n.turn==='end'){result.set(id,{score:n.score,moves:[],best:[],turn:n.turn});continue;}
  const moves=n.moves.map(m=>({...m,score:result.get(m.to).score})).sort((a,b)=>n.turn==='player'?b.score-a.score:a.score-b.score);
  const score=moves[0].score;
  result.set(id,{score,turn:n.turn,moves:moves.map(m=>({...m,loss:Math.max(0,n.turn==='player'?score-m.score:m.score-score)})),best:moves.filter(m=>m.score===score).map(m=>m.id)});
 }
 cache.set(s,result);return result;
}
export function getAnalysis(s,id){
 const a=analyzeScenario(s).get(id);if(!a)throw new Error('局面が見つかりません。');return a;
}
export function bestLine(s,id){
 const rows=[];let a=getAnalysis(s,id);
 while(a.turn!=='end'){const m=a.moves[0];rows.push({from:id,to:m.to,side:a.turn,moveId:m.id,...m});id=m.to;a=getAnalysis(s,id);}
 return {rows,end:id,score:a.score};
}
// Only completed moves are reviewed; incorrect rejected puzzle attempts are
// not falsely counted as played moves.
export function reviewPath(s,start,path){
 let id=start;const scores=[getAnalysis(s,id).score],rows=[];
 for(const p of path){
  const a=getAnalysis(s,id),m=a.moves.find(x=>x.id===p.moveId);
  if(p.from!==id||!m||m.to!==p.to||a.turn!==p.side)throw new Error('記録の手順が教材と一致しません。');
  rows.push({from:id,to:m.to,side:a.turn,label:m.label,explanation:m.explanation,score:m.score,loss:m.loss,best:a.best.includes(m.id),moveId:m.id});
  id=m.to;scores.push(getAnalysis(s,id).score);
 }
 const own=rows.filter(r=>r.side==='player');
 return {rows,scores,end:id,own:own.length,optimal:own.filter(r=>r.best).length,maxLoss:Math.max(0,...own.map(r=>r.loss))};
}
