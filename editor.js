import {validateBoard,validateCoordinate} from './board.js';
import {validatePack} from './engine.js?v=0.8';
const leaf=(id,score=0)=>({id,title:'新しい結果',description:'結果の説明を入力してください。',turn:'end',position:[],score,moves:[]});
const edge=(id,to,label)=>({id,to,label,explanation:''});
export function newDraft(id){
 return {id,title:'新しい教材',description:'判断の目的を入力してください。',theme:'その他',difficulty:1,start:'root',nodes:[
 {id:'root',title:'開始局面',description:'局面の説明を入力してください。',turn:'player',position:[],estimate:0,moves:[edge('a','result-a','選択肢 A'),edge('b','result-b','選択肢 B')]},leaf('result-a',1),leaf('result-b',0)]};
}
export function copyDraft(source,id){const s=structuredClone(source);s.id=id;delete s.exerciseType;delete s.playerSide;s.title=(s.title.slice(0,92)+'（コピー）');return s;}
const get=(s,id)=>{const n=s.nodes.find(n=>n.id===id);if(!n)throw new Error('局面が見つかりません。');return n;};
function nextId(s,prefix='n'){let i=1;const ids=new Set(s.nodes.map(n=>n.id));while(ids.has(prefix+i))i++;return prefix+i;}
export function addBranch(s,id){
 const n=get(s,id);if(n.turn==='end')throw new Error('先に終端局面を展開してください。');
 if(n.moves.length>=80||s.nodes.length>=1500)throw new Error('教材の上限に達しました。');
 const to=nextId(s);let i=1;while(n.moves.some(m=>m.id==='m'+i))i++;
 n.moves.push(edge('m'+i,to,'選択肢 '+(n.moves.length+1)));s.nodes.push(leaf(to));return to;
}
export function expandLeaf(s,id){
 const n=get(s,id);if(n.turn!=='end')throw new Error('終端局面ではありません。');
 const parents=s.nodes.filter(x=>x.moves.some(m=>m.to===id));
 if(!parents.length||parents.some(x=>x.turn!==parents[0].turn))throw new Error('異なる手番から到達する終端局面は展開できません。');
 if(s.nodes.length+2>1500)throw new Error('教材の上限に達しました。');
 n.turn=parents[0].turn==='player'?'cpu':'player';n.estimate=n.score;delete n.score;
 addBranch(s,id);addBranch(s,id);
}
export function removeBranch(s,id,moveId){
 const n=get(s,id);if(n.moves.length<2)throw new Error('選択肢は最低1件必要です。');
 if(!n.moves.some(m=>m.id===moveId))throw new Error('選択肢が見つかりません。');
 n.moves=n.moves.filter(m=>m.id!==moveId);
 const by=new Map(s.nodes.map(n=>[n.id,n])),seen=new Set(),q=[s.start];
 while(q.length){const x=q.pop();if(seen.has(x))continue;seen.add(x);for(const m of by.get(x).moves)q.push(m.to);}
 s.nodes=s.nodes.filter(n=>seen.has(n.id));
}
export const parsePosition=text=>text.trim()===''?[]:text.trim().split(/\r?\n/).map(r=>r.split('|').map(c=>c.trim()));
export function applyBoardText(n){
 if(typeof n.boardText!=='string')return;
 if(!n.boardText.trim()){delete n.board;delete n.boardText;return;}
 let raw;try{raw=JSON.parse(n.boardText);}catch{throw new Error('多層盤面のJSONが不正です: '+n.title);}
 n.board=validateBoard(raw);delete n.boardText;
}
export function applyMoveText(m){
 if(typeof m.atText!=='string')return;
 if(!m.atText.trim()){delete m.at;delete m.atText;return;}
 const parts=m.atText.trim().split(/\s*,\s*/);
 if(parts.length!==3||parts.some(x=>!/^\d+$/.test(x)))throw new Error('着手座標は 段,行,列 の3つの整数で指定してください。');
 const [layer,row,col]=parts.map(Number);m.at=validateCoordinate({layer,row,col});delete m.atText;
}
export function checkedDraft(s){
 const copy=structuredClone(s);for(const n of copy.nodes){applyBoardText(n);for(const m of n.moves??[])applyMoveText(m);}
 return validatePack({version:1,scenarios:[copy]});
}
