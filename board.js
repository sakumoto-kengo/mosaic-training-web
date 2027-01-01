// MOSAIC-LAB's original layered coordinate surface.
// Board coordinates are authored by the material creator, not inferred as legal moves.
export const BOARD_SIZE=7;
const SIDES=['first','second'];
export function validateCoordinate(p){
 if(!p||!Number.isInteger(p.layer)||p.layer<1||p.layer>BOARD_SIZE||!Number.isInteger(p.row)||!Number.isInteger(p.col)||p.row<0||p.col<0||p.row>BOARD_SIZE-p.layer||p.col>BOARD_SIZE-p.layer)throw new Error('盤面座標・段が不正です。');
 return {layer:p.layer,row:p.row,col:p.col};
}
export const coordinateKey=p=>p.layer+':'+p.row+':'+p.col;
export function validateBoard(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.pieces)||value.pieces.length>140)throw new Error('多層盤面には最大140個の pieces 配列が必要です。');
 const seen=new Set();
 const pieces=value.pieces.map(p=>{
  const coord=validateCoordinate(p);
  if(!SIDES.includes(p.side))throw new Error('コマの色が不正です。');
  const key=coordinateKey(coord);
  if(seen.has(key))throw new Error('同じ段・座標に複数のコマがあります。');
  seen.add(key);return {layer:p.layer,row:p.row,col:p.col,side:p.side};
 });
 pieces.sort((a,b)=>a.layer-b.layer||a.row-b.row||a.col-b.col);
 return {pieces};
}
export const gridPosition=({layer,row,col})=>({x:2*col+layer-1,y:2*row+layer-1});
export function visiblePoints(board,layer){
 const shown=board.pieces.filter(p=>layer===0||p.layer===layer);
 const ground=layer||1,size=BOARD_SIZE-ground+1;
 const occupied=new Set(shown.filter(p=>p.layer===ground).map(p=>p.row+':'+p.col));
 const empty=[];
 for(let row=0;row<size;row++)for(let col=0;col<size;col++)if(!occupied.has(row+':'+col))empty.push({layer:ground,row,col});
 return {shown,empty};
}
const sideName=side=>side==='first'?'先手（黒）':'後手（白）';
// Projected circles closer than one base cell may overlap. In all-layer
// view those targets change the view, never silently choose a move.
export function targetConflicts(targets){
 const groups=new Set();
 for(let i=0;i<targets.length;i++)for(let j=i+1;j<targets.length;j++){
  const a=gridPosition(targets[i].at),b=gridPosition(targets[j].at);
  if(targets[i].at.layer!==targets[j].at.layer&&Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2){groups.add(targets[i].id);groups.add(targets[j].id);}
 }
 return groups;
}
export function renderBoard(board,el,{layer=0,onLayerChange=()=>{},targets=[],onMove=null,wrong='',last=null,hideLabels=false,revealIds=null}={}){
 let selected=Number.isInteger(layer)&&layer>=0&&layer<=BOARD_SIZE?layer:0;
 const grid=el('div',{class:'layer-board',role:'group','aria-label':'多層盤面'});
 const count=el('p',{class:'board-count meta','aria-live':'polite'});
 const instructions=el('p',{class:'board-instructions meta','aria-live':'polite'});
 const revealed=revealIds!==null,correctIds=new Set(revealIds??[]);
 const correctLayers=new Set(targets.filter(t=>correctIds.has(t.id)).map(t=>t.at.layer));
 const candidateLayers=new Set(targets.map(t=>t.at.layer));
 const conflicts=targetConflicts(targets);
 const selectLayer=i=>{selected=i;onLayerChange(i);draw();};

 const buttons=Array.from({length:BOARD_SIZE+1},(_,i)=>el('button',{type:'button',class:'board-layer-button'+(candidateLayers.has(i)?' has-targets':'')+(correctLayers.has(i)?' answer-layer':''),'aria-pressed':String(i===selected),on:{click:()=>selectLayer(i)}},i===0?'全段':i+'段'+(correctLayers.has(i)?' ✓':'')));
 function point(p,cls,attrs={},label=null,tag='span'){
  const {x,y}=gridPosition(p);
  return el(tag,{class:cls,'data-x':x,'data-y':y,'data-layer':p.layer,...attrs},label);
 }
 function draw(){
  const {shown,empty}=visiblePoints(board,selected);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
  const candidates=targets.filter(t=>selected===0||t.at.layer===selected);
  if(revealed)candidates.sort((a,b)=>Number(correctIds.has(a.id))-Number(correctIds.has(b.id)));
  const targetKeys=new Set(candidates.map(t=>coordinateKey(t.at)));
  const lastKey=last?coordinateKey(last):null;
  const targetButton=t=>{
   const ambiguous=!revealed&&selected===0&&conflicts.has(t.id);
   const label=t.at.layer+'段 '+(t.at.row+1)+'行 '+(t.at.col+1)+'列';
   if(revealed){
    const correct=correctIds.has(t.id);
    return point(t.at,'board-target revealed '+(correct?'correct':'wrong'),{'data-move':t.id,role:'img','aria-label':(correct?'正解：':'不正解：')+label},correct?'✓':'×');
   }
   const name=label+(hideLabels?'':' '+t.label);
   return point(t.at,'board-target'+(t.id===wrong?' wrong':'')+(ambiguous?' ambiguous':''),{
    type:'button','data-move':t.id,'aria-label':(ambiguous?'段を表示：':'着手：')+name+(t.id===wrong?'（不正解）':''),
    title:ambiguous?'まず対象の段を表示':name,
    on:{click:()=>ambiguous?selectLayer(t.at.layer):onMove?.(t.id)}
   },t.id===wrong?'×':t.at.layer>1?String(t.at.layer):'＋','button');
  };
  grid.replaceChildren(
   ...empty.filter(p=>!targetKeys.has(coordinateKey(p))).map(p=>point(p,'board-point',{'aria-hidden':'true'})),
   ...shown.map(p=>point(p,'board-piece '+p.side+(coordinateKey(p)===lastKey?' last-piece':''),{role:'img','aria-label':p.layer+'段 '+(p.row+1)+'行 '+(p.col+1)+'列 '+sideName(p.side)+(coordinateKey(p)===lastKey?'・直前の着手':'')},p.layer>1?String(p.layer):null)),
   ...candidates.map(targetButton));
  instructions.textContent=revealed?(candidates.length?'緑の ✓ が正解、赤い × が選んだ位置です。':'✓ のある段を選ぶと正解の位置が見られます。'):!targets.length?'':!candidates.length?'この段に候補はありません。緑の印がある段を選んでください。':selected===0&&candidates.some(t=>conflicts.has(t.id))?'緑の候補点をタップ。重なる候補は段を切り替えて選択します。':'緑の候補点をタップして着手。候補の正解・不正解は着手前には表示しません。';
  count.textContent=(selected===0?'全段':selected+'段')+' · 黒 '+shown.filter(p=>p.side==='first').length+' / 白 '+shown.filter(p=>p.side==='second').length;
 }
 const legend=el('div',{class:'board-legend'},
  el('span',{},el('i',{class:'board-swatch first','aria-hidden':'true'}),'先手・黒'),
  el('span',{},el('i',{class:'board-swatch second','aria-hidden':'true'}),'後手・白'),
  el('span',{},'数字＝段'));
 const surface=el('section',{class:'common-board','aria-label':'盤面表示'},legend,targets.length?instructions:null,grid,
  el('div',{class:'board-layer-controls',role:'group','aria-label':'表示する段'},buttons),count);
 draw();
 return surface;
}
