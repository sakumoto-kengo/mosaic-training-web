// Generic, finite decision-tree study. It does not implement any existing game's rules.
import {validateBoard,validateCoordinate,coordinateKey} from './board.js';
export const LEVELS = [
  {depth:1, ms:0, random:true}, {depth:1,ms:100},
  {depth:2,ms:300}, {depth:5,ms:1000}, {depth:64,ms:3000}
];
// Opponent styles use ONLY the authored finite graph and its supplied estimates.
export const TACTIC_TAGS=Object.freeze({
 attack:'攻撃',deny:'妨害',chain:'連鎖',upper:'上層',multilayerL:'多層L字'
});
export const CPU_PROFILES=Object.freeze({
 standard:{label:'標準（最善応手）',description:'指定した深さで最も厳しい応手を選ぶ。'},
 pressure:{label:'短期圧力型',description:'評価が近い候補の中から直後の自分側の評価が低い応手を優先。'},
 trap:{label:'反撃・誘導型',description:'評価が近い候補の中から次の判断で評価差が大きい応手を優先。'},
 variety:{label:'変化重視型',description:'評価が近い候補からランダムに選択し、異なる変化を練習。'},
 ...Object.fromEntries(Object.entries(TACTIC_TAGS).map(([tag,label])=>[tag,{label:label+'特化型',tag,description:'教材作成者が「'+label+'」と指定した評価の近い応手を優先。該当候補がなければ標準応手。'}]))
});
export const normalizeCPUProfile=p=>typeof p==='string'&&Object.hasOwn(CPU_PROFILES,p)?p:'standard';
export function practiceNodes(s,side='any'){
 if(s.exerciseType==='evaluated-position')return [];
 return s.nodes.filter(n=>n.turn!=='end'&&(side==='any'||n.turn===side));
}
// A course repeats an explicitly selected authored node, or shuffles eligible
// scenarios without repetition within each cycle. It never generates a move.
export function buildPracticeCourse(scenarios,{side='any',scenarioId='random',startId='',rounds=1,random=Math.random}={}){
 if(![1,3,5,10].includes(rounds))return [];
 const eligible=scenarios.filter(s=>practiceNodes(s,side).length);
 const picked=eligible.find(s=>s.id===scenarioId);
 const select=s=>{
   const nodes=practiceNodes(s,side);
   const start=nodes.find(n=>s===picked&&n.id===startId)??nodes.find(n=>n.id===s.start)??nodes[Math.floor(random()*nodes.length)];
   return {scenarioId:s.id,startNode:start.id};
 };
 if(picked)return Array.from({length:rounds},()=>select(picked));
 if(!eligible.length)return [];
 const out=[];
 while(out.length<rounds){
   const pool=[...eligible];
   for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
   for(const s of pool){out.push(select(s));if(out.length===rounds)break;}
 }
 return out;
}
const fail = msg => { throw new Error(msg); };
const str = (s, n=200) => typeof s === 'string' && s.length > 0 && s.length <= n;
const finite = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v)<=1e6;
const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const validId = v => typeof v === 'string' && ID.test(v);
export function validatePack(pack) {
  if (!pack || pack.version!==1 || !Array.isArray(pack.scenarios) || !pack.scenarios.length || pack.scenarios.length>100) fail('version:1、1〜100件の scenarios が必要です。');
  const ids = new Set();
  const scenarios = pack.scenarios.map(s=>{
    if(!s || !validId(s.id) || ids.has(s.id) || !str(s.title,100) || !str(s.description,1000) || !validId(s.start) || !Array.isArray(s.nodes) || s.nodes.length<2 || s.nodes.length>1500) fail('教材の ID・タイトル・説明・開始局面・局面数が不正です。');
    ids.add(s.id);
    if(!['序盤','中盤','終盤','攻防','連鎖','その他'].includes(s.theme)) fail('テーマが不正です: '+s.id);
    if(![1,2,3,4,5].includes(s.difficulty)) fail('難易度は1〜5です。');
    const seen=new Set(), nodes=s.nodes.map(n=>{
      if(!n || !validId(n.id) || seen.has(n.id) || !str(n.title,100) || !str(n.description,1000) || !['player','cpu','end'].includes(n.turn)) fail('局面の記述が不正です: '+s.id);
      seen.add(n.id);
      const pos=n.position??[];
      if(!Array.isArray(pos) || pos.length>12 || pos.some(r=>!Array.isArray(r)||r.length<1||r.length>12||r.some(c=>typeof c!=='string'||c.length>20))) fail('局面図は最大12×12の文字列配列です。');
      if(pos.some(r=>r.length!==pos[0]?.length)) fail('局面図の列数が一致しません。');
      const board=n.board===undefined?{}:{board:validateBoard(n.board)};
      if (n.turn==='end') {
        if(!finite(n.score) || (n.moves!=null && (!Array.isArray(n.moves)||n.moves.length))) fail('終端局面には数値 score が必要です。');
        return {id:n.id,title:n.title,description:n.description,turn:n.turn,position:pos.map(r=>[...r]),...board,score:n.score,moves:[]};
      }
      if(!finite(n.estimate) || !Array.isArray(n.moves)||n.moves.length<1||n.moves.length>80) fail('非終端には estimate と1〜80件の選択肢が必要です。');
      const ms=new Set(),coordinates=new Set();
      const moves=n.moves.map(m=>{
        if(!m ||!validId(m.id) || ms.has(m.id) || !str(m.label,120) ||!validId(m.to) || (m.explanation!=null && (typeof m.explanation!=='string'||m.explanation.length>600))) fail('選択肢が不正です。');
        ms.add(m.id);
        const at=m.at===undefined?undefined:validateCoordinate(m.at);
        const tactic=m.tactic;
        if(tactic!==undefined&&(typeof tactic!=='string'||!Object.hasOwn(TACTIC_TAGS,tactic)))fail('戦術タグが不正です。');
        if(at){
          const key=coordinateKey(at);
          if(!board.board)fail('着手座標には出発局面の盤面が必要です。');
          if(coordinates.has(key)||board.board.pieces.some(p=>coordinateKey(p)===key))fail('着手座標が重複しているか、既にコマがあります。');
          coordinates.add(key);
        }
        return {id:m.id,label:m.label,to:m.to,explanation:m.explanation??'',...(at?{at}:{}),...(tactic?{tactic}:{})};
      });
      return {id:n.id,title:n.title,description:n.description,turn:n.turn,position:pos.map(r=>[...r]),...board,estimate:n.estimate,moves};
    });
    const by=new Map(nodes.map(n=>[n.id,n]));
    if(!by.has(s.start)) fail('開始局面が見つかりません。');
    for(const n of nodes) for(const m of n.moves) {
      const t=by.get(m.to);
      if(!t) fail('遷移先が見つかりません: '+m.to);
      if(t.turn===n.turn) fail('手番を交代する必要があります。');
      if(m.at){
        const dest=new Map(t.board?.pieces.map(p=>[coordinateKey(p),p.side])??[]);
        if(!dest.has(coordinateKey(m.at)))fail('遷移先の盤面に着手したコマがありません: '+m.id);
        if(n.board.pieces.some(p=>dest.get(coordinateKey(p))!==p.side))fail('着手先の盤面で既存コマが変化しています: '+m.id);
      }
    }
    // DAG validation with iterative topological traversal (bounded depth and size).
    const incoming=new Map(nodes.map(n=>[n.id,0]));
    for(const n of nodes) for(const m of n.moves) incoming.set(m.to,incoming.get(m.to)+1);
    const q=[...incoming].filter(([,k])=>!k).map(([id])=>id), order=[];
    while(q.length){const id=q.pop();order.push(id);for(const m of by.get(id).moves){const left=incoming.get(m.to)-1;incoming.set(m.to,left);if(!left)q.push(m.to);}}
    if(order.length!==nodes.length) fail('循環する教材には対応しません。');
    const reachable=new Set([s.start]), depth=new Map([[s.start,0]]);
    for(const id of order) if(reachable.has(id)) for(const m of by.get(id).moves){
      reachable.add(m.to);depth.set(m.to,Math.max(depth.get(m.to)??0,depth.get(id)+1));
      if(depth.get(m.to)>64) fail('教材は最大64手の分岐に制限します。');
    }
    if(reachable.size!==nodes.length) fail('開始局面から到達不能な局面があります。');
    if(by.get(s.start).turn==='end') fail('開始局面は終端以外にしてください。');
    let mode={};
    if(s.exerciseType!==undefined||s.playerSide!==undefined){
      if(s.exerciseType!=='evaluated-position'||!['first','second'].includes(s.playerSide))fail('評価記録教材の種別・手番が不正です。');
      const root=by.get(s.start);
      if(root.turn!=='player'||!root.board||root.moves.length<2||nodes.length!==root.moves.length+1||root.moves.some(m=>!m.at))fail('評価記録教材は盤面付き1手問題に限ります。');
      const endings=root.moves.map(m=>({m,t:by.get(m.to)}));
      if(new Set(endings.map(({t})=>t.id)).size!==endings.length||endings.some(({m,t})=>t.turn!=='end'||!t.board||t.board.pieces.length!==root.board.pieces.length+1||!t.board.pieces.some(p=>coordinateKey(p)===coordinateKey(m.at)&&p.side===s.playerSide)||![-1,1].includes(t.score))||new Set(endings.map(({t})=>t.score)).size!==2)fail('評価記録教材の着手表示または評価値が不正です。');
      mode={exerciseType:s.exerciseType,playerSide:s.playerSide};
    }
    return {id:s.id,title:s.title,description:s.description,theme:s.theme,difficulty:s.difficulty,start:s.start,...mode,nodes};
  });
  return {version:1,scenarios};
}
export function nodeAt(s,id){const n=s.nodes.find(n=>n.id===id);if(!n)fail('局面が見つかりません。');return n;}
export function evaluate(s, root, {depth=64, deadline=Infinity, now=()=>performance.now()}={}) {
  const by=new Map(s.nodes.map(n=>[n.id,n])), memo=new Map();
  let visited=0, limited=false;
  function value(id, d){
    if(++visited % 64===0 && now()>=deadline) throw new Error('time');
    const n=by.get(id);
    if(n.turn==='end')return n.score;
    if(d<=0){limited=true;return n.estimate;}
    const key=id+':'+d;
    if(memo.has(key))return memo.get(key);
    const vals=n.moves.map(m=>value(m.to,d-1));
    const v=n.turn==='player'?Math.max(...vals):Math.min(...vals);
    memo.set(key,v);return v;
  }
  const node=by.get(root);if(!node)fail('局面が見つかりません。');
  if(node.turn==='end')return {moves:[],score:node.score,exact:true,visited};
  const moves=node.moves.map(m=>({...m,score:value(m.to,depth-1)}));
  moves.sort((a,b)=>node.turn==='player'?b.score-a.score:a.score-b.score);
  return {moves,score:moves[0].score,exact:!limited,visited,depth};
}
export function bestMoves(s,id){const r=evaluate(s,id);return {...r,best:r.moves.filter(m=>m.score===r.score).map(m=>m.id)};}
export function chooseCPU(s,id,level,{random=Math.random,now=()=>performance.now(),profile='standard'}={}){
  const n=nodeAt(s,id);if(n.turn!=='cpu') fail('CPU手番ではありません。');
  const cfg=LEVELS[level-1];if(!cfg)fail('不正な難易度。');
  if(cfg.random)return {move:n.moves[Math.min(n.moves.length-1,Math.floor(random()*n.moves.length))].id,depth:0,exact:false};
  const deadline=now()+cfg.ms;let last=evaluate(s,id,{depth:1,now});
  for(let d=2;d<=cfg.depth&&!last.exact&&now()<deadline;d++){
    try{last=evaluate(s,id,{depth:d,deadline,now});}catch(e){if(e.message!=='time')throw e;break;}
  }
  const style=normalizeCPUProfile(profile);
  const spread=last.moves.at(-1).score-last.score;
  // At higher levels the style may deviate only a small fraction of the
  // available score spread. Standard never deliberately sacrifices value.
  const margin=spread*([0,0.4,0.3,0.2,0.1][level-1]);
  let candidates=last.moves.filter(m=>m.score<=last.score+(style==='standard'?0:margin));
  const by=new Map(s.nodes.map(n=>[n.id,n]));
  const immediate=m=>{const q=by.get(m.to);return q.turn==='end'?q.score:q.estimate;};
  const swing=m=>{
    const q=by.get(m.to);
    if(q.turn!=='player')return 0;
    const vals=q.moves.map(immediate);
    return Math.max(...vals)-Math.min(...vals);
  };
  const tag=CPU_PROFILES[style].tag;
  if(tag){
    const tagged=candidates.filter(m=>m.tactic===tag);
    candidates=tagged.length?tagged:last.moves.filter(m=>m.score===last.score);
  }else if(style==='pressure'){
    const best=Math.min(...candidates.map(immediate));
    candidates=candidates.filter(m=>immediate(m)===best);
  }else if(style==='trap'){
    const best=Math.max(...candidates.map(swing));
    candidates=candidates.filter(m=>swing(m)===best);
  }
  return {move:candidates[Math.min(candidates.length-1,Math.floor(random()*candidates.length))].id,depth:last.depth,exact:last.exact};
}
export function moveTo(s,nodeId,moveId){const n=nodeAt(s,nodeId),m=n.moves.find(m=>m.id===moveId);if(!m)fail('選択肢が見つかりません。');return {move:m,node:nodeAt(s,m.to)};}
export function stats(attempts){const solved=attempts.filter(x=>x.correct).length;return {count:attempts.length,solved,rate:attempts.length?Math.round(100*solved/attempts.length):0};}
