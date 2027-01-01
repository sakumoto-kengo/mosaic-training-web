// MOSIC-Lab's original, display-only layered coordinate surface.
// Board coordinates are authored by the material creator, not inferred as legal moves.
export const BOARD_SIZE=7;
const SIDES=['first','second'];
export function validateBoard(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.pieces)||value.pieces.length>140)throw new Error('多層盤面には最大140個の pieces 配列が必要です。');
 const seen=new Set();
 const pieces=value.pieces.map(p=>{
  if(!p||!Number.isInteger(p.layer)||p.layer<1||p.layer>BOARD_SIZE||!Number.isInteger(p.row)||!Number.isInteger(p.col)||p.row<0||p.col<0||p.row>BOARD_SIZE-p.layer||p.col>BOARD_SIZE-p.layer||!SIDES.includes(p.side))throw new Error('盤面座標・段・コマの色が不正です。');
  const key=p.layer+':'+p.row+':'+p.col;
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
export function renderBoard(board,el,{layer=0,onLayerChange=()=>{}}={}){
 let selected=Number.isInteger(layer)&&layer>=0&&layer<=BOARD_SIZE?layer:0;
 const grid=el('div',{class:'layer-board',role:'group','aria-label':'多層盤面'});
 const count=el('p',{class:'board-count meta','aria-live':'polite'});
 const buttons=Array.from({length:BOARD_SIZE+1},(_,i)=>el('button',{type:'button',class:'board-layer-button','aria-pressed':String(i===selected),on:{click:()=>{selected=i;onLayerChange(i);draw();}}},i===0?'全段':i+'段'));
 function point(p,cls,attrs={},label=null){
  const {x,y}=gridPosition(p);
  return el('span',{class:cls,'data-x':x,'data-y':y,'data-layer':p.layer,...attrs},label);
 }
 function draw(){
  const {shown,empty}=visiblePoints(board,selected);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
  grid.replaceChildren(
   ...empty.map(p=>point(p,'board-point',{'aria-hidden':'true'})),
   ...shown.map(p=>point(p,'board-piece '+p.side,{role:'img','aria-label':p.layer+'段 '+(p.row+1)+'行 '+(p.col+1)+'列 '+sideName(p.side)},p.layer>1?String(p.layer):null)));
  count.textContent=(selected===0?'全段':selected+'段')+' · 黒 '+shown.filter(p=>p.side==='first').length+' / 白 '+shown.filter(p=>p.side==='second').length;
 }
 const legend=el('div',{class:'board-legend'},
  el('span',{},el('i',{class:'board-swatch first','aria-hidden':'true'}),'先手・黒'),
  el('span',{},el('i',{class:'board-swatch second','aria-hidden':'true'}),'後手・白'),
  el('span',{},'数字＝段'));
 const surface=el('section',{class:'common-board','aria-label':'盤面表示'},legend,grid,
  el('div',{class:'board-layer-controls',role:'group','aria-label':'表示する段'},buttons),count);
 draw();
 return surface;
}
