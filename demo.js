// Original illustrative branching exercises; not sampled from any existing game.
const end=(id,title,score,description)=>({id,turn:'end',title,score,description});
const move=(id,label,to,explanation)=>({id,label,to,explanation});
const node=(id,title,description,turn,estimate,moves,position=[])=>({id,title,description,turn,estimate,moves,position});
export const demoPack={version:1,scenarios:[
{id:'fork-demo',title:'二つの狙いを残す',description:'相手が不利な応手を選ぶと仮定し、最も安全な分岐を探す創作教材。',theme:'攻防',difficulty:2,start:'start',nodes:[
node('start','次の選択は？','相手の応手によって最終評価が変わります。相手が最も厳しい応手を選んでも有利な方針を探してください。','player',0,[move('a','一つの狙いに集中','a1','大きな利益を狙えますが、反撃には弱い。'),move('b','二つの狙いを残す','b1','どちらの応手に対しても利益を残せます。'),move('c','守りに徹する','c1','損失は抑えられますが、利益は限定的です。')],[['狙い A','自分','狙い B'],['','相手','']]),
node('a1','相手の応手','相手が狙いを防ぐ可能性があります。','cpu',4,[move('a','受ける','ea'),move('b','反撃する','eb')]),
node('b1','相手の応手','相手は片方の狙いを妨げます。','cpu',3,[move('a','Aを妨げる','ec'),move('b','Bを妨げる','ed')]),
node('c1','相手の応手','安定した分岐です。','cpu',1,[move('a','手を進める','ee')]),
end('ea','大きな利益',7,'相手が反撃しなかった場合。'),end('eb','反撃を許した',-3,'最大利益だけでなく最悪の応手を考えましょう。'),end('ec','もう一方の狙い',4,'独立した二つの狙いを残せました。'),end('ed','別の狙い',4,'どちらの応手でも評価4を確保。'),end('ee','小さな利益',1,'堅実ですが、別案の最悪値を下回ります。')
]},
{id:'reply-demo',title:'応手を先読みする',description:'CPUが先に方針を選ぶ、複数手の創作教材。',theme:'中盤',difficulty:3,start:'start',nodes:[
node('start','相手の方針','CPUの選択を待ち、続く局面に対応してください。','cpu',0,[move('a','正面から迫る','p1'),move('b','側面から迫る','p2')]),
node('p1','正面からの圧力','相手の脅威に対応しつつ自分の利益を残す選択を探してください。','player',-1,[move('a','全部を守る','e1'),move('b','要点を確保する','c1')],[['圧力','要点',''],['','自分','']]),
node('p2','側面からの圧力','複数候補のうち、結果が安定している方を選びましょう。','player',1,[move('a','即時利益を取る','e2'),move('b','次の狙いを残す','c2')]),
node('c1','相手の反応','相手は評価が低い分岐を選びます。','cpu',2,[move('a','別の脅威','e3'),move('b','手を緩める','e4')]),
node('c2','相手の反応','残った狙いを確認します。','cpu',3,[move('a','応じる','e4'),move('b','反撃','e3')]),
end('e1','受け一辺倒',-1,'守るだけでは評価が改善しません。'),end('e2','即時利益',0,'後の利益を残す選択と比較しましょう。'),end('e3','安定した利益',2,'厳しい応手にも利益が残りました。'),end('e4','十分な利益',5,'相手が緩い応手を選んだ場合。')
]},
{id:'finish-demo',title:'同率の勝ち筋',description:'最終局面で複数の同等な選択があることを学ぶ創作教材。',theme:'終盤',difficulty:1,start:'start',nodes:[
node('start','最後の判断','終端評価が最も高い選択を探しましょう。','player',0,[move('a','左の経路を選ぶ','ea'),move('b','中央の経路を選ぶ','eb'),move('c','右の経路を選ぶ','ec')],[['左','中央','右'],['','自分','']]),
end('ea','最良の結果',5,'左と右は同率です。'),end('eb','利益が少ない',1,'中央は利益が少なくなります。'),end('ec','最良の結果',5,'右と左は同率です。')
]}
]};

// Independent original coordinate illustrations for each authored teaching node.
// These are snapshots, not a reconstruction of game positions or rule-based moves.
const samples=[
 [[1,2,1,'first'],[1,2,2,'second'],[1,3,1,'second'],[1,3,2,'first'],[1,2,3,'first'],[1,3,3,'second'],[1,4,2,'second'],[1,4,3,'first'],[2,2,1,'first'],[2,2,2,'second'],[2,3,2,'first']],
 [[1,1,2,'second'],[1,1,3,'first'],[1,2,2,'first'],[1,2,3,'second'],[1,2,4,'first'],[1,3,2,'second'],[1,3,3,'first'],[1,3,4,'second'],[2,1,2,'second'],[2,2,2,'first'],[2,2,3,'second']],
 [[1,1,2,'second'],[1,1,3,'first'],[1,2,2,'first'],[1,2,3,'second'],[1,2,4,'first'],[1,3,2,'second'],[1,3,3,'first'],[1,3,4,'second'],[1,4,2,'first'],[1,4,3,'second'],[1,4,4,'first'],[2,2,2,'first'],[2,2,3,'second'],[2,3,2,'second'],[2,3,3,'first'],[3,2,2,'first']]
];
const additions=[
 {a1:[[1,1,2,'first']],b1:[[1,4,1,'first']],c1:[[1,5,3,'first']],ea:[[1,1,2,'first'],[1,0,3,'second']],eb:[[1,1,2,'first'],[1,1,3,'second']],ec:[[1,4,1,'first'],[1,4,4,'second']],ed:[[1,4,1,'first'],[1,5,2,'second']],ee:[[1,5,3,'first'],[1,5,4,'second']]},
 {p1:[[1,0,3,'second']],p2:[[1,4,4,'second']],c1:[[1,0,3,'second'],[1,1,1,'first']],c2:[[1,4,4,'second'],[1,4,3,'first']],e1:[[1,0,3,'second'],[1,0,4,'first']],e2:[[1,4,4,'second'],[1,5,4,'first']],e3:[[1,0,3,'second'],[1,1,1,'first'],[1,4,4,'second'],[1,4,3,'first'],[1,5,3,'second']],e4:[[1,0,3,'second'],[1,1,1,'first'],[1,4,4,'second'],[1,4,3,'first'],[1,0,2,'second']]},
 {ea:[[1,3,1,'first']],eb:[[2,1,2,'first']],ec:[[1,3,5,'first']]}
];
demoPack.scenarios.forEach((s,i)=>{
 for(const n of s.nodes)n.board={pieces:[...samples[i],...(additions[i][n.id]??[])].map(([layer,row,col,side])=>({layer,row,col,side})).sort((a,b)=>a.layer-b.layer||a.row-b.row||a.col-b.col)};
});

// Explicit candidate-to-placement associations. These are authored
// illustrations and transitions, not generated legal moves.
const placements=[
 {start:[[1,1,2],[1,4,1],[1,5,3]],a1:[[1,0,3],[1,1,3]],b1:[[1,4,4],[1,5,2]],c1:[[1,5,4]]},
 {start:[[1,0,3],[1,4,4]],p1:[[1,0,4],[1,1,1]],p2:[[1,5,4],[1,4,3]],c1:[[1,5,3],[1,0,2]],c2:[[1,0,2],[1,5,3]]},
 {start:[[1,3,1],[2,1,2],[1,3,5]]}
];
demoPack.scenarios.forEach((s,i)=>{
 for(const n of s.nodes)n.moves?.forEach((m,j)=>{
  const [layer,row,col]=placements[i][n.id][j];m.at={layer,row,col};
 });
});

// These labels are author annotations on the original illustrative choices.
// They are not inferred from board geometry or a real game's rules.
const authoredTags=[
 {a1:{a:'deny',b:'attack'},b1:{a:'deny',b:'deny'}},
 {start:{a:'attack',b:'attack'},c1:{a:'attack'},c2:{a:'deny',b:'attack'}},
 {}
];
demoPack.scenarios.forEach((s,i)=>{
 for(const n of s.nodes)for(const m of n.moves??[]){
  const tag=authoredTags[i][n.id]?.[m.id];if(tag)m.tactic=tag;
 }
});
