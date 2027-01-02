import {renderBoard} from './board.js?v=0.9';
import {validatePack,nodeAt,bestMoves,moveTo,stats,CPU_PROFILES,normalizeCPUProfile,practiceNodes,buildPracticeCourse,TACTIC_TAGS} from './engine.js?v=1.0';
import {getAnalysis,bestLine,reviewPath} from './analysis.js';
import {newDraft,copyDraft,addBranch,expandLeaf,removeBranch,parsePosition,checkedDraft,applyBoardText} from './editor.js?v=1.0';
import {buildPuzzleBank,reviewProgress,selectQuestions,recordEvent,validateAttemptDetails,eventInfo} from './puzzles.js?v=0.9';
import {normalizeFilters,shortcutAction} from './ui.js';
import {demoPack} from './demo.js?v=1.0';
import {initial,load,save} from './storage.js?v=1.0';
import {isToken,syncPacks,keepToken,recallToken,forgetToken,SyncFailure,syncFailureMessage} from './sync.js?v=0.10';

const $=s=>document.querySelector(s);
const root=$('#main');
const demo=validatePack(demoPack).scenarios;
let state=initial(), page='home', session=null, course=null, puzzle=null, selectedReview=null, dbOK=true, saveError='', queue=Promise.resolve(), notice='', worker=null, serial=0, lastCpu=0, timer=null, puzzleMode='all', puzzleTheme='all', puzzleDifficulty='all', puzzleCursor=0, puzzleLevelSource='auto', puzzleListPage=0, bankCache=null;
let analysisScenario='',analysisNode='',analysisTrail=[],reviewIndex=0,draft=null,draftNode='',editorError='';
const themes=['序盤','中盤','終盤','攻防','連鎖','その他'];
function el(tag,attrs={},...children){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(v===undefined||v===null||v===false)continue;
    if(k==='class')e.className=v;
    else if(k==='text')e.textContent=v;
    else if(k==='on')Object.entries(v).forEach(([evt,cb])=>e.addEventListener(evt,cb));
    else if(k==='value')e.value=v;
    else if(k==='checked')e.checked=Boolean(v);
    else e.setAttribute(k,v===true?'':String(v));
  }
  for(const c of children.flat(Infinity)) if(c!=null)e.append(c instanceof Node?c:document.createTextNode(String(c)));
  return e;
}
const button=(text,fn,cls='',disabled=false)=>el('button',{type:'button',class:cls,disabled,on:{click:fn}},text);
const tag=(t,neutral=false)=>el('span',{class:'tag'+(neutral?' neutral':'')},t);
const box=(cls,...children)=>el('div',{class:cls},children);
const sub=t=>el('p',{class:'sub'},t);
function field(title,options,value,onChange){
  const id='f-'+title.replace(/[^\p{L}\p{N}]/gu,'');
  const s=el('select',{id,on:{change:e=>onChange(e.target.value)}},options.map(o=>el('option',{value:o[0]},o[1])));
  s.value=String(value);
  return box('field',el('label',{for:id},title),s);
}
function heading(title,description){return box('page-head',box('',el('h1',{},title),description&&sub(description)));}
function status(text,kind=''){return text?el('div',{role:'status',class:'notice '+kind},text):null;}
function catalog(){return [...demo,...state.packs.flatMap(p=>p.scenarios)];}
function isDemo(s){return demo.some(d=>d.id===s.id);}
function scenariosById(id){return catalog().find(s=>s.id===id);}
function persist(){
  if(!dbOK)return;
  const snap=structuredClone(state);
  queue=queue.then(()=>save(snap)).catch(e=>{saveError='端末への保存に失敗しました。バックアップを書き出してください。'; console.error(e);if(page==='library')render();else root.prepend(status(saveError,'error'));});
}
function focusTop(){
  root.focus?.({preventScroll:true});
  globalThis.scrollTo?.({top:0,left:0,behavior:'auto'});
}
function setPage(p,close=true){
  if(close){puzzle=null;
   if(page==='cpu'&&p!=='cpu'){
    if(session?.finished)session=null;
    else pauseSession(false);
   }
  }
  page=p;notice='';render();focusTop();
  document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.page===(p==='editor'?'library':p));if(b.dataset.page===(p==='editor'?'library':p))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
}
function cancelCPU(){serial++;clearTimeout(lastCpu);if(worker){worker.terminate();worker=null;}}
function render(){
  const active=document.activeElement,hadFocus=active&&root.contains?.(active),id=hadFocus?active.id:null;
  const content={home:home,cpu:cpu,puzzle:puzzles,history:historyPage,library:library,analysis:analysisPage,editor:editorPage}[page]();
  root.replaceChildren(content);
  if(saveError)root.prepend(status(saveError,'error'));
  if(hadFocus&&active!==root){const next=id?document.getElementById?.(id):null;(next??root).focus?.({preventScroll:true});}
}
function crumb(s){return [tag(s.theme),tag('難易度 '+s.difficulty,true),tag(isDemo(s)?'サンプル教材':'取り込み教材',true)];}
function statCards(){
 const st=stats(state.attempts);
 return box('kpi',box('',el('b',{},state.sessions.length),el('span',{},'完了セッション')),box('',el('b',{},st.count),el('span',{},'問題演習')),box('',el('b',{},st.count?st.rate+'%':'—'),el('span',{},'正答率')));
}
function home(){
 const bank=puzzleBank(),progress=reviewProgress(bank,state.attempts),due=bank.items.filter(x=>progress.get(x.key).due).length;
 return box('',syncToken?box('sync-home',status(syncMessage,syncError?'error':'ok'),button('同期設定',()=>setPage('library'),'ghost')):null,box('hero',el('div',{class:'eyebrow'},'TRAIN · ANALYZE · REVIEW'),el('h1',{},'次の一手を、考える。'),sub('分岐教材を用いたCPU応手練習とタクティカル問題。独自ゲームLINK BEACONの自由対局も選べます。'),box('actions',button('CPU応手練習',()=>setPage('cpu'),'primary'),button('問題を解く',()=>setPage('puzzle')),el('a',{class:'free-match-link',href:'./free-match/index.html'},'自由対局（独自ゲーム）'),due?button('復習する（'+due+'問）',()=>{puzzleMode='due';puzzleTheme='all';puzzleDifficulty='all';saveFilters();puzzleListPage=0;setPage('puzzle');}):null,session?.paused?button('中断した練習',()=>setPage('cpu')):course&&course.results.length<course.queue.length?button('連続練習の続き',()=>setPage('cpu')):null)),statCards(),box('view-section',el('h2',{},'練習メニュー'),box('cards',
 box('card',el('h2',{},'CPU応手練習'),sub('教材内の選択肢をCPUが評価し、設定された難易度で応手します。'),box('actions',button('練習を始める',()=>setPage('cpu'),'primary'))),
 box('card',el('h2',{},'タクティカル問題'),sub('盤面から最善手を1回選び、正誤を確認します。'),box('actions',button('問題一覧',()=>setPage('puzzle'),'primary'))),
 box('card',el('h2',{},'棋譜・成績'),sub('完了した練習と問題正答率を端末内で振り返ります。'),box('actions',button('記録を見る',()=>{selectedReview=null;setPage('history');}))),
 box('card',el('h2',{},'局面分析'),sub('候補手を比較し、最善の分岐と評価を確認できます。'),box('actions',button('局面を分析',()=>setPage('analysis')))),
 box('card',el('h2',{},'教材管理'),sub('自作の局面・分岐データを編集・取り込み、バックアップできます。'),box('actions',button('教材を管理',()=>setPage('library')))))),box('callout','サンプルはオリジナルの分岐教材・説明用の多層盤面です。特定のゲームの対局ルールや公式CPUを再現するものではありません。評価は教材に記載された結果だけに基づきます。'));
}
let chosenScenario='',chosenStart='';
const cpuLabel=p=>CPU_PROFILES[normalizeCPUProfile(p)].label;
const coursePending=()=>Boolean(course&&course.results.length<course.queue.length);
const practiceLocked=()=>Boolean(session&&!session.finished)||coursePending();
function courseSummary(){
 if(!course)return null;
 const total=course.queue.length,done=course.results.length,own=course.results.reduce((a,r)=>a+r.own,0),optimal=course.results.reduce((a,r)=>a+r.optimal,0);
 return box('card spaced',el('h2',{},done===total?'連続練習完了':'連続練習'),box('result-item',el('span',{},'完了ラウンド'),el('b',{},done+' / '+total+' 回')),el('progress',{max:total,value:done,'aria-label':'連続練習の進捗'}),box('result-item',el('span',{},'最善着手'),el('b',{},own?optimal+' / '+own+' 手（'+Math.round(100*optimal/own)+'%）':'—')),sub('各ラウンドの棋譜は個別保存。教材内の評価に基づく成績です。'));
}
function startNextRound(){
 if(!coursePending()||(session&&!session.finished))return;
 const next=course.queue[course.results.length],s=scenariosById(next.scenarioId);
 if(!s||!practiceNodes(s).some(n=>n.id===next.startNode)){notice='教材が見つかりません。完了したラウンドは保存済みです。';course=null;session=null;render();return;}
 startSession(s,next.startNode,course.profile,course);
}
function cpu(){
 if(!session&&course)return box('',heading('CPU応手練習'),courseSummary(),box('actions',coursePending()?button('次のラウンド',startNextRound,'primary'):null,button('終了して練習設定',resetSession,'ghost')));
 if(session?.paused)return box('',heading('CPU応手練習'),box('card pause-card',el('h2',{},'中断中の練習'),sub(session.scenario.title+' · '+session.path.length+'手 · Lv.'+session.level+' · '+cpuLabel(session.profile)),box('result-item',el('span',{},'残り時間'),el('b',{class:'clock'},clock(remaining(session)))),box('actions',button('練習を再開',resumeSession,'primary'),button('終了して練習設定',resetSession,'ghost'))),sub('ページ移動中は時間を止めます。タブを閉じたり再読み込みすると中断中の練習は失われます。'));
 if(session)return practiceView(session);
 const all=catalog(), available=all.filter(s=>practiceNodes(s,state.settings.side).length);
 const chosen=available.find(s=>s.id===chosenScenario);
 if(!chosen && chosenScenario!=='random'){chosenScenario='random';chosenStart='';}
 const starts=chosen?practiceNodes(chosen,state.settings.side):[];
 if(chosen&&!starts.some(n=>n.id===chosenStart))chosenStart=starts.find(n=>n.id===chosen.start)?.id??starts[0]?.id??'';
 return box('',heading('CPU応手練習','教材の分岐上でCPUと交互に判断する練習です。'),box('card form',
 el('h2',{},'練習設定'),
 box('form-grid',
 field('開始手番',[['any','ランダム・指定なし'],['player','自分から'],['cpu','CPUから']],state.settings.side,v=>{state.settings.side=v;chosenStart='';state.settings.chosenStart='';persist();render();}),
 field('難易度',[1,2,3,4,5].map(i=>[i,'Lv.'+i+['　ランダム','　1手評価','　2手評価','　先読み','　深い探索'][i-1]]),state.settings.level,v=>{state.settings.level=+v;persist();}),
 field('CPUの応手傾向',Object.entries(CPU_PROFILES).map(([k,p])=>[k,p.label]),state.settings.cpuProfile,v=>{state.settings.cpuProfile=normalizeCPUProfile(v);persist();render();}),
 field('自分の持ち時間',[['0','無制限'],['5','5分'],['10','10分'],['15','15分']],state.settings.time,v=>{state.settings.time=+v;persist();}),
 field('評価表示',[['off','OFF'],['on','ON']],state.settings.showEval?'on':'off',v=>{state.settings.showEval=v==='on';persist();}),
 field('連続練習回数',[1,3,5,10].map(n=>[n,n===1?'1回（単発）':n+'回']),state.settings.cpuRounds,v=>{state.settings.cpuRounds=+v;persist();render();})),
 field('使用教材',[['random','ランダムに選択'],...available.map(s=>[s.id,s.title])],chosenScenario||'random',v=>{chosenScenario=v;chosenStart='';state.settings.chosenScenario=v;state.settings.chosenStart='';persist();render();}),
 chosen?field('開始局面',starts.map(n=>[n.id,n.title+'（'+who(n.turn)+'）'+(n.id===chosen.start?' · 教材の開始':'' )]),chosenStart,v=>{chosenStart=v;state.settings.chosenStart=v;persist();render();}):null,
 sub(state.settings.level===1?'Lv.1 は応手傾向にかかわらず無作為に選択します。':CPU_PROFILES[state.settings.cpuProfile].description+' 傾向によって最善応手以外も選びます。'),
 state.settings.cpuRounds>1?sub('各ラウンドで時計をリセットし、終了のたびに棋譜を保存します。教材未指定なら一巡するまで同じ教材を繰り返しません。'):null,
 CPU_PROFILES[state.settings.cpuProfile].tag&&!(chosen?[chosen]:available).some(s=>s.nodes.some(n=>n.turn==='cpu'&&n.moves.some(m=>m.tactic===CPU_PROFILES[state.settings.cpuProfile].tag)))?status('選択範囲に該当戦術タグがありません。この場合は標準応手になります。'):null,
 chosen?box('callout',chosen.description):available.length?box('callout','条件に合う教材の中からランダムに選択します。'):status('指定した手番の教材がありません。教材を追加するか、手番を変更してください。','error'),
 box('actions',button('練習開始',()=>{
   const plan=buildPracticeCourse(available,{side:state.settings.side,scenarioId:chosenScenario,startId:chosenStart,rounds:state.settings.cpuRounds});
   if(!plan.length)return;
   if(plan.length===1){const next=plan[0];startSession(scenariosById(next.scenarioId),next.startNode);}
   else{course={id:uid(),queue:plan,results:[],profile:state.settings.cpuProfile,level:state.settings.level,time:state.settings.time,showEval:state.settings.showEval};startNextRound();}
 },'primary',!available.length),button('教材を追加',()=>setPage('library'),'ghost'))));
}
function startSession(s,start=s.start,profile=state.settings.cpuProfile,run=null){
 if(!practiceNodes(s).some(n=>n.id===start))return;
 boardViewLayer=0;cancelCPU();const now=Date.now();
 const time=run?.time??state.settings.time;
 if(!run)course=null;
 session={scenario:s,nodeId:start,startNode:start,profile:normalizeCPUProfile(profile),path:[],level:run?.level??state.settings.level,time,
 remainingMs:time*60000,turnAt:now,busy:false,paused:false,finished:false,feedback:'',timeout:false,logged:false,showEval:run?.showEval??state.settings.showEval,...(run?{courseId:run.id,courseRound:run.results.length+1,courseSize:run.queue.length}:{})};
 render();focusTop();startTimer();maybeCPU();
}
function startTimer(){
 clearInterval(timer);
 timer=setInterval(()=>{if(!session||session.finished||session.paused||session.time===0)return;
 const ms=remaining(session);
 const c=$('.clock');if(c)c.textContent=clock(ms);
 if(ms<=0&&nodeAt(session.scenario,session.nodeId).turn==='player'){session.timeout=true;finishSession();}
 },200);
}
function remaining(s){return s.time===0?Infinity:Math.max(0,s.remainingMs-(nodeAt(s.scenario,s.nodeId).turn==='player'&&!s.finished&&!s.paused?Date.now()-s.turnAt:0));}
function clock(ms){if(!Number.isFinite(ms))return '∞';let sec=Math.ceil(ms/1000);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
function stepSession(moveId,expected){
 const s=session;if(!s||s.finished||s.paused||nodeAt(s.scenario,s.nodeId).turn!==expected)return;
 if(expected==='player'&&s.time){s.remainingMs=remaining(s);if(s.remainingMs<=0){s.timeout=true;finishSession();return;}}
 const {move,node}=moveTo(s.scenario,s.nodeId,moveId);
 s.path.push({from:s.nodeId,moveId:move.id,label:move.label,to:node.id,side:expected,explanation:move.explanation});
 s.nodeId=node.id;boardViewLayer=0;s.turnAt=Date.now();s.busy=false;s.feedback=move.explanation;
 if(node.turn==='end')finishSession();else{render();maybeCPU();}
}
function maybeCPU(){
 if(!session||session.finished||session.paused||session.busy||nodeAt(session.scenario,session.nodeId).turn!=='cpu')return;
 const s=session;s.busy=true;render();
 const token=++serial;
 try{
   worker=new Worker('./cpu-worker.js?v=1.0',{type:'module'});
   const finish=()=>{worker?.terminate();worker=null;clearTimeout(lastCpu);};
   worker.onmessage=({data})=>{
     if(data.token!==token||serial!==token||session!==s)return;
     finish();s.busy=false;
     if(data.error){s.feedback='CPU探索エラー: '+data.error;render();return;}
     stepSession(data.move,'cpu');
   };
   worker.onerror=()=>{if(session!==s||serial!==token)return;finish();s.busy=false;s.feedback='CPU処理を再試行してください。';render();};
   worker.postMessage({token,scenario:s.scenario,nodeId:s.nodeId,level:s.level,profile:s.profile});
   lastCpu=setTimeout(()=>{if(session!==s||serial!==token)return;finish();s.busy=false;s.feedback='CPUの時間上限に達しました。再試行してください。';render();},5500);
 }catch(e){s.busy=false;s.feedback='CPU処理を開始できません: '+e.message;render();}
}
function undoSession(){
 const s=session;if(!s||s.finished||s.paused)return;
 let i=s.path.length-1;while(i>=0&&s.path[i].side!=='player')i--;
 if(i<0)return;
 if(s.time)s.remainingMs=remaining(s);
 cancelCPU();s.nodeId=s.path[i].from;s.path=s.path.slice(0,i);s.busy=false;s.feedback='直前の自分の着手に戻りました。消費した時間は戻りません。';s.turnAt=Date.now();render();
}
function pauseSession(show=true){
 const s=session;if(!s||s.finished||s.paused)return;
 if(s.time)s.remainingMs=remaining(s);
 if(s.time&&s.remainingMs<=0&&nodeAt(s.scenario,s.nodeId).turn==='player'){s.timeout=true;finishSession();return;}
 cancelCPU();clearInterval(timer);timer=null;s.paused=true;s.busy=false;
 if(show){render();focusTop();}
}
function resumeSession(){
 const s=session;if(!s?.paused)return;
 s.paused=false;s.turnAt=Date.now();render();focusTop();startTimer();maybeCPU();
}
function resetSession(){
 cancelCPU();clearInterval(timer);timer=null;session=null;course=null;setPage('cpu');
}
function openRecord(id){if(!id)return;selectedReview=id;reviewIndex=0;setPage('history');}
function finishSession(){
 const s=session;if(!s||s.finished)return;
 if(s.time)s.remainingMs=remaining(s);
 cancelCPU();clearInterval(timer);s.finished=true;s.busy=false;
 const n=nodeAt(s.scenario,s.nodeId);
 if(!s.logged){s.logged=true;s.recordId=uid();state.sessions.push({id:s.recordId,at:new Date().toISOString(),scenarioId:s.scenario.id,title:s.scenario.title,level:s.level,profile:s.profile,startNode:s.startNode,score:s.timeout?null:n.score,timeout:s.timeout,path:structuredClone(s.path),...(s.courseId?{courseId:s.courseId,courseRound:s.courseRound,courseSize:s.courseSize}:{})});state.sessions=state.sessions.slice(-1000);
 if(course&&s.courseId===course.id&&s.courseRound===course.results.length+1){const d=reviewPath(s.scenario,s.startNode,s.path);course.results.push({recordId:s.recordId,own:d.own,optimal:d.optimal});}
 persist();}
 render();
}
let boardViewLayer=0;
function visual(n,options={}){
 if(n.board)return box('position-visual has-board',renderBoard(n.board,el,{layer:boardViewLayer,onLayerChange:v=>boardViewLayer=v,...options}));
 return box('position-visual',n.position.length?el('table',{class:'diagram','aria-label':'教材の局面図'},el('tbody',{},n.position.map(r=>el('tr',{},r.map(c=>el('td',{},c)))))):box('empty',el('h3',{},n.title),sub('この局面には図がありません。記述と選択肢を使用します。')));
}
function historyList(path){
 return path.length?el('ol',{class:'history-list'},path.map((m,i)=>el('li',{},el('span',{},(i+1)+'. '+(m.side==='cpu'?'CPU':'自分')),el('b',{},m.label)))):box('empty','まだ着手がありません');
}
function practiceView(s){
 const n=nodeAt(s.scenario,s.nodeId),finished=s.finished;
 const available=n.turn==='player'&&!finished&&!s.busy;
 const targets=available?n.moves.filter(m=>m.at):[];
 const choose=id=>{
   if(page!=='cpu'||session!==s||s.nodeId!==n.id||s.finished||s.busy||nodeAt(s.scenario,s.nodeId).turn!=='player')return;
   if(n.moves.some(m=>m.id===id))stepSession(id,'player');
 };
 const previous=s.path.at(-1),last=previous?nodeAt(s.scenario,previous.from).moves.find(m=>m.id===previous.moveId)?.at:null;
 const analysis=s.showEval&&n.turn!=='end'?bestMoves(s.scenario,n.id):null;
 const headingArea=box('session-head',box('',el('h2',{},'CPU応手練習'),el('div',{class:'meta'},s.scenario.title+' · Lv.'+s.level+' · '+cpuLabel(s.profile)+(s.courseId?' · '+s.courseRound+'/'+s.courseSize+'回目':''))),el('span',{class:'clock','aria-label':'残り時間'},clock(remaining(s))));
 const choices=n.moves.map((m,i)=>{
   const score=analysis?.moves.find(x=>x.id===m.id)?.score;
   return el('button',{type:'button',class:'choice',disabled:!available,'aria-keyshortcuts':i<9?String(i+1):undefined,on:{click:()=>choose(m.id)}},el('span',{class:'letter'},String.fromCharCode(65+i%26)),el('span',{},m.label),score!=null?el('span',{class:'score'},score>0?'+'+score:score):null);
 });
 const activeText=finished?'練習終了':n.turn==='cpu'?(s.busy?'CPUが思考中…':'CPUの手番'):'あなたの手番';
 const controls=finished?[s.courseId&&coursePending()?button('次のラウンド',startNextRound,'primary'):null,button('結果を検討',()=>openRecord(s.recordId),s.courseId&&coursePending()?'ghost':'primary'),!coursePending()?button('同じ教材で再練習',()=>startSession(s.scenario,s.startNode,s.profile)):null,button('練習設定',resetSession,'ghost')]:[
  button('待った',undoSession,'ghost',!s.path.some(m=>m.side==='player')),
  button(s.showEval?'評価を隠す':'評価を表示',()=>{s.showEval=!s.showEval;render();},'ghost'),
  n.turn==='cpu'&&!s.busy?button('CPU再試行',maybeCPU):null,button('中断',()=>pauseSession(),'ghost')];
 return box('practice-page',headingArea,s.courseId&&finished?courseSummary():null,box('practice active-practice',box('card position-card',
 box('',...crumb(s.scenario)),el('div',{class:'turn-state spaced',role:'status','aria-live':'polite'},activeText),el('h2',{class:'position-title'},n.title),sub(n.description),visual(n,{targets,onMove:choose,last}),
 n.board&&targets.length?status(s.feedback,finished?'ok':''):null,
 n.turn==='end'?box('callout','教材上の終端評価: '+(n.score>0?'+':'')+n.score):null,
 analysis?el('p',{class:'meta'},'教材内の全分岐評価（実戦の最善手を保証しません）'):null,
 s.timeout?status('持ち時間切れです。','error'):null),
 box('card decision-card',el('h2',{},finished?'結果':n.turn==='player'?'選択肢':'応手'),n.board&&targets.length?null:status(s.feedback,finished?'ok':''),
 finished?box('callout',s.timeout?'時間切れ':('教材スコア '+n.score)):box('choice-list',choices),
 available?el('p',{class:'shortcut-hint meta'},'キーボード：上から1〜9で選択'):null,
 box('actions practice-actions',controls),
 el('details',{class:'record-details',open:s.historyOpen===true,on:{toggle:e=>{s.historyOpen=e.target.open;}}},el('summary',{},'練習記録（'+s.path.length+'手）'),historyList(s.path)))));
}
function puzzleView(p){
 const n=nodeAt(p.scenario,p.nodeId),start=nodeAt(p.scenario,p.start);
 const failed=p.finished&&!p.correct;
 const answers=failed?getAnalysis(p.scenario,p.start).best:null;
 const targets=!p.finished?start.moves:failed?start.moves.filter(m=>m.id===p.wrong||answers.includes(m.id)):[];
 const last=p.correct&&p.finished?start.moves.find(m=>m.id===p.path[0]?.moveId)?.at:null;
 const choose=id=>{if(page==='puzzle'&&puzzle===p&&!p.finished)answer(id);};
 const message=p.finished?(p.correct?'正解':'不正解'):'最善手を選んでください';
 const recorded=p.scenario.exerciseType==='evaluated-position';
 return box('puzzle-play',box('session-head',el('h2',{},'タクティカル問題'),tag('Lv.'+p.level,true)),
  box('card puzzle-board-card',
   el('div',{class:'puzzle-result '+(p.finished?(p.correct?'correct':'incorrect'):'waiting'),role:'status','aria-live':'polite'},message),
   recorded?el('p',{class:'meta'},(p.scenario.playerSide==='first'?'先手（黒）':'後手（白）')+'の手番 · 提供済み評価記録'):null,
   visual(n,{targets,onMove:choose,hideLabels:true,wrong:p.wrong,revealIds:answers,last}),
   recorded&&p.finished?sub('着手位置のみを表示。評価記録内の判定であり、その後の変化は表示しません。'):null,
   box('puzzle-controls',
    p.finished?button('次の問題',()=>nextPuzzle(p.scenario.id+':'+p.start),'primary'):null,
    p.finished?button('結果を検討',()=>openRecord(p.recordId),'ghost'):null,
    button('問題一覧',()=>{puzzle=null;notice='';render();focusTop();},'ghost'))));
}
function puzzleBank(){
 const all=catalog();
 if(!bankCache||bankCache.all.length!==all.length||all.some((s,i)=>s!==bankCache.all[i]))bankCache={all,bank:buildPuzzleBank(all,{boardOnly:true})};
 return bankCache.bank;
}
function filteredPuzzles(){
 const bank=puzzleBank(),progress=reviewProgress(bank,state.attempts);
 return {bank,progress,items:selectQuestions(bank,progress,{mode:puzzleMode,theme:puzzleTheme,difficulty:puzzleDifficulty,levelSource:puzzleLevelSource})};
}
function saveFilters(){state.settings.puzzleFilters={mode:puzzleMode,theme:puzzleTheme,difficulty:puzzleDifficulty,levelSource:puzzleLevelSource};persist();}
function changePuzzleFilter(update){notice='';update();saveFilters();puzzleListPage=0;puzzleCursor=0;render();}
function progressText(r){
 if(!r.attempted)return '未回答';
 if(!r.correct)return '要復習';
 if(r.due)return '復習期限';
 return '次回 '+new Date(r.dueAt).toLocaleDateString('ja-JP');
}
function puzzles(){
 if(puzzle)return puzzleView(puzzle);
 const {bank,progress,items:options}=filteredPuzzles();
 const count=f=>bank.items.filter(x=>f(progress.get(x.key))).length;
 const totalPages=Math.max(1,Math.ceil(options.length/24));puzzleListPage=Math.min(puzzleListPage,totalPages-1);
 const listed=options.slice(puzzleListPage*24,(puzzleListPage+1)*24);
 return box('',heading('タクティカル問題','盤面をタップして最善手を選びます。1問につき1回の回答。同率最良手はすべて正解です。'), 
 notice?status(notice):null,box('kpi',box('',el('b',{},bank.items.length),el('span',{},'利用可能な問題')),box('',el('b',{},count(r=>r.due)),el('span',{},'復習期限の問題')),box('',el('b',{},count(r=>!r.attempted)),el('span',{},'未回答'))),
 box('card form',box('form-grid',
 field('出題モード',[['all','総合問題'],['recommended','おすすめ順'],['review','誤答復習'],['due','復習期限'],['new','未回答']],puzzleMode,v=>changePuzzleFilter(()=>puzzleMode=v)),
 field('テーマ',[['all','すべて'],...themes.map(t=>[t,t])],puzzleTheme,v=>changePuzzleFilter(()=>puzzleTheme=v)),
 field('難易度の基準',[['auto','分岐から自動推定'],['author','教材作成者の設定']],puzzleLevelSource,v=>changePuzzleFilter(()=>puzzleLevelSource=v)),
 field('難易度',[['all','すべて'],...[1,2,3,4,5].map(i=>[i,'Lv.'+i])],puzzleDifficulty,v=>changePuzzleFilter(()=>puzzleDifficulty=v))),
 sub('自動難易度は最善手順の長さ・選択肢数・評価差に基づく目安です。実測レーティングではありません。'),
 box('actions',button('演習開始（'+options.length+'問）',()=>nextPuzzle(),'primary',!options.length)),
 options.length?null:status('該当する問題がありません。条件を変更してください。')),
 box('view-section',el('h2',{},'問題一覧（'+options.length+'問）'),
 sub('全候補 '+bank.rawCount+'件 ／ 重複除外 '+bank.duplicateCount+'件。復習は誤答直後、連続正解で1・3・7・14・30日後。'+(bank.unmappedCount?' 座標未設定の問題 '+bank.unmappedCount+'件は出題対象外です。':'')),
 box('library-list',listed.length?listed.map(x=>{const r=progress.get(x.key);return box('library-item',box('',el('h3',{},x.s.title+' / '+x.n.title),tag(x.s.theme),tag('推定 Lv.'+x.level,true),tag('設定 Lv.'+x.s.difficulty,true),tag(progressText(r),!r.due),el('p',{},x.branchCount+'候補・最善手順で自分の手番 最大'+x.ownDepth+'回'+(x.aliases.length>1?'・同一問題 '+x.aliases.length+'件':''))),button('解く',()=>startPuzzle(x)))}):box('empty','該当する問題がありません。')),
 totalPages>1?box('actions',button('前のページ',()=>{puzzleListPage--;render();},'ghost',puzzleListPage===0),el('span',{class:'meta'},(puzzleListPage+1)+' / '+totalPages),button('次のページ',()=>{puzzleListPage++;render();},'ghost',puzzleListPage+1>=totalPages)):null));
}
function nextPuzzle(exclude=''){
 const {bank,items}=filteredPuzzles(),canonical=bank.byKey.get(exclude)?.key??exclude;
 const candidates=items.filter(x=>x.key!==canonical);
 if(!candidates.length){puzzle=null;notice=exclude?'現在の条件では次の問題がありません。':'該当する問題がありません。';render();focusTop();return;}
 const index=items.findIndex(x=>x.key===canonical);
 const next=puzzleMode!=='all'?candidates[0]:index>=0?items[(index+1)%items.length]:candidates[puzzleCursor++%candidates.length];
 startPuzzle(next);
}
function startPuzzle(x){
 const item=puzzleBank().byKey.get(x.key);
 if(!item){puzzle=null;notice='この局面には盤面から回答できる問題がありません。';render();focusTop();return;}
 boardViewLayer=0;notice='';
 puzzle={scenario:x.s,nodeId:x.n.id,start:x.n.id,path:[],correct:null,wrong:'',finished:false,logged:false,events:[],startedAt:Date.now(),level:puzzleLevelSource==='author'?x.s.difficulty:item.level};render();focusTop();
}
function logPuzzle(p){
 if(p.logged||!p.finished)return;p.logged=true;p.recordId=uid();
 state.attempts.push({id:p.recordId,key:p.scenario.id+':'+p.start,scenarioId:p.scenario.id,title:p.scenario.title,theme:p.scenario.theme,correct:p.correct,completed:true,answerMode:'single',at:new Date().toISOString(),durationMs:Math.max(0,Math.min(7*86400000,Date.now()-p.startedAt)),events:structuredClone(p.events),path:structuredClone(p.path)});
 state.attempts=state.attempts.slice(-3000);persist();
}
function answer(moveId){
 const p=puzzle;if(!p||p.finished||nodeAt(p.scenario,p.nodeId).turn!=='player')return;
 const n=nodeAt(p.scenario,p.start),m=n.moves.find(m=>m.id===moveId);
 if(!m?.at)return;
 const r=getAnalysis(p.scenario,p.start);
 p.correct=r.best.includes(moveId);p.finished=true;boardViewLayer=0;
 if(p.correct){
  const {move,node}=moveTo(p.scenario,p.start,moveId);
  p.path.push({from:n.id,moveId:move.id,label:move.label,to:node.id,side:n.turn,explanation:move.explanation});
  p.nodeId=node.id;
 }else{
  recordEvent(p.events,{kind:'wrong',step:0,nodeId:p.start,moveId});p.wrong=moveId;
 }
 logPuzzle(p);render();
}
const fmt=v=>v>0?'+'+v:String(v);
const who=t=>t==='player'?'自分':t==='cpu'?'CPU':'終端';
function configurePractice(s,id=s.start){
 if(practiceLocked())return;
 if(!practiceNodes(s).some(n=>n.id===id))return;
 session=null;course=null;chosenScenario=s.id;chosenStart=id;state.settings.chosenScenario=s.id;state.settings.chosenStart=id;state.settings.side='any';persist();setPage('cpu');
}
function openAnalysis(s,id=s.start){analysisScenario=s.id;analysisNode=id;analysisTrail=[];setPage('analysis');}
function candidates(s,id,choose=null,played=''){
 const a=getAnalysis(s,id);
 return a.moves.length?box('candidate-list',a.moves.map(m=>box('candidate'+(m.loss===0?' best':''),
 box('candidate-main',el('b',{},m.label),box('candidate-tags',m.loss===0?tag('最善'):null,m.id===played?tag('実際の手',true):null)),
 box('candidate-meta',el('b',{},fmt(m.score)),el('span',{},'損失 '+m.loss),choose?button('進む',()=>choose(m.to),'ghost'):null),
 m.explanation?sub(m.explanation):null))):box('callout','これ以上の分岐はありません。');
}
function analysisPage(){
 const all=catalog(),s=all.find(x=>x.id===analysisScenario)??all[0];
 if(!s)return box('',heading('局面分析'),status('教材がありません。'));
 analysisScenario=s.id;if(!s.nodes.some(n=>n.id===analysisNode)){analysisNode=s.start;analysisTrail=[];}
 const n=nodeAt(s,analysisNode),a=getAnalysis(s,n.id),line=bestLine(s,n.id);
 return box('',heading('局面分析','教材内のすべての分岐を比較した評価です。実戦の最善手や勝率を示すものではありません。'),
 status(notice,'ok'),box('card form',box('form-grid',field('教材',all.map(x=>[x.id,x.title]),s.id,v=>{analysisScenario=v;analysisNode='';analysisTrail=[];render();}),field('局面',s.nodes.map(x=>[x.id,x.title+'（'+who(x.turn)+'）']),n.id,v=>{analysisNode=v;analysisTrail=[];render();}))),
 box('practice',box('card position-card',box('',...crumb(s)),el('h2',{},n.title),sub(n.description),visual(n),
 box('result-item',el('span',{},who(n.turn)+' / 教材評価'),el('b',{class:'analysis-score'},fmt(a.score))),
 box('actions',button('戻る',()=>{analysisNode=analysisTrail.pop();render();},'ghost',!analysisTrail.length),button('開始局面',()=>{analysisNode=s.start;analysisTrail=[];render();},'ghost'),button('この局面を解く',()=>{setPage('puzzle');startPuzzle({s,n,key:s.id+':'+n.id});},'primary',!puzzleBank().byKey.has(s.id+':'+n.id)),button('この局面からCPU練習',()=>configurePractice(s,n.id),'ghost',!practiceNodes(s).some(x=>x.id===n.id)||practiceLocked()),button('教材を複製・編集',()=>openEditor(s)))),
 box('card',el('h2',{},'候補手比較'),sub('評価が同率なら、すべて最善候補です。損失は手番側に不利な評価差。'),candidates(s,n.id,to=>{analysisTrail.push(n.id);analysisNode=to;render();}),el('h3',{class:'spaced'},'最善手順の一例'),line.rows.length?historyList(line.rows):box('empty','終端局面'),sub('到達評価 '+fmt(line.score)))));
}
function selectReview(id){selectedReview=id;reviewIndex=0;render();focusTop();}
function historyPage(){
 const st=stats(state.attempts), rows=Object.fromEntries(themes.map(t=>[t,stats(state.attempts.filter(x=>x.theme===t))]));
 const results=[...state.sessions].reverse(),attempts=[...state.attempts].reverse();
 const record=[...results,...attempts].find(r=>r.id===selectedReview);
 const profiles=Object.fromEntries(Object.keys(CPU_PROFILES).map(k=>[k,{count:0,timeouts:0,own:0,optimal:0}]));
 for(const r of results.slice(0,100)){
   const row=profiles[normalizeCPUProfile(r.profile)];row.count++;if(r.timeout)row.timeouts++;
   const s=scenariosById(r.scenarioId);if(!s)continue;
   try{const d=reviewPath(s,r.startNode??s.start,r.path);row.own+=d.own;row.optimal+=d.optimal;}catch{/* keep count, omit invalid comparisons */}
 }
 return box('',heading('棋譜・成績','この端末で完了した練習を振り返ります。'),statCards(),
 record?review(record):null,
 box('cards',box('card',el('h2',{},'テーマ別正答率'),Object.entries(rows).map(([t,r])=>box('result-item',el('span',{},t),el('b',{},r.count?r.rate+'%（'+r.solved+'/'+r.count+'問）':'—')))),
 box('card',el('h2',{},'最近の問題'),attempts.length?attempts.slice(0,30).map(a=>box('result-item',box('',el('b',{},a.title),el('div',{class:'meta'},new Date(a.at).toLocaleString('ja-JP'))),button(a.correct?'正解 · 検討':'要復習 · 検討',()=>selectReview(a.id)))):box('empty','まだ問題演習がありません。'))),
 box('view-section',el('h2',{},'CPU傾向別の成績'),box('card',sub('直近100件の完了・時間切れ記録。教材内での最善着手率であり、対人勝率ではありません。'),Object.entries(profiles).map(([k,r])=>box('result-item',box('',el('b',{},cpuLabel(k)),el('div',{class:'meta'},r.count+'件 · 時間切れ '+r.timeouts+'件')),el('b',{},r.own?Math.round(100*r.optimal/r.own)+'%（'+r.optimal+'/'+r.own+'手）':'—'))))),
 box('view-section',el('h2',{},'CPU練習履歴'),box('card',results.length?results.slice(0,50).map(r=>box('result-item',box('',el('b',{},r.title),el('div',{class:'meta'},'Lv.'+r.level+' · '+cpuLabel(r.profile)+(r.courseId?' · 連続 '+r.courseRound+'/'+r.courseSize:'')+' · '+new Date(r.at).toLocaleString('ja-JP'))),button(r.timeout?'時間切れ':'評価 '+r.score,()=>selectReview(r.id)))):box('empty','まだ完了した練習がありません。'))));
}
function review(r){
 const close=()=>{selectedReview=null;render();};
 try{
 const s=scenariosById(r.scenarioId);if(!s)throw new Error('教材が見つかりません。');
 const start=r.key?r.key.split(':')[1]:(r.startNode??s.start),data=reviewPath(s,start,r.path);
 reviewIndex=Math.max(0,Math.min(data.rows.length,reviewIndex));
 const step=reviewIndex?data.rows[reviewIndex-1]:null,n=nodeAt(s,step?.to??start);
 const compare=step?.from??start,limit=Math.max(1,...data.scores.map(Math.abs));
 const go=i=>{reviewIndex=i;render();};
 return box('card spaced',box('session-head',box('',el('h2',{},'練習の検討'),sub(r.title+(r.key?'':' · '+cpuLabel(r.profile)))),button('閉じる',close,'ghost')),
 box('kpi',box('',el('b',{},data.own?data.optimal+'/'+data.own:'—'),el('span',{},'自分の最善着手')),box('',el('b',{},data.own?data.maxLoss:'—'),el('span',{},'最大評価損失')),box('',el('b',{},fmt(data.scores.at(-1))),el('span',{},'最終局面評価'))),
 r.key?sub((r.answerMode==='single'?'1手問題の回答記録。':'問題の正誤は記録に基づきます。')+'選ばれなかった誤答は採用手の評価損失に含めません。'+(r.completed===false?' この問題は途中終了です。':'')+(r.durationMs!==undefined?' 所要時間 '+Math.round(r.durationMs/1000)+'秒。':'')):null,
 r.events?.length?box('view-section',el('h3',{},'誤答・解答表示の記録'),r.events.map(e=>{const info=eventInfo(s,e);return box('result-item',box('',el('b',{},e.kind==='wrong'?'誤答：'+info.label:info.label),el('div',{class:'meta'},e.step+'手後'+(info.loss!==null?' ／ 評価損失 '+info.loss:''))),button('局面を見る',()=>go(e.step),'ghost'));})):null,
 box('practice',box('position-card',el('h3',{},n.title),sub(n.description),visual(n,{last:step?nodeAt(s,step.from).moves.find(m=>m.id===step.moveId)?.at:null}),box('result-item',el('span',{},reviewIndex+' / '+data.rows.length+'手'),el('b',{},fmt(data.scores[reviewIndex]))),
 box('actions',button('最初',()=>go(0),'ghost',!reviewIndex),button('前の手',()=>go(reviewIndex-1),'ghost',!reviewIndex),button('次の手',()=>go(reviewIndex+1),'ghost',reviewIndex===data.rows.length),button('最後',()=>go(data.rows.length),'ghost',reviewIndex===data.rows.length),button('局面分析',()=>openAnalysis(s,n.id)),button('この局面からCPU練習',()=>configurePractice(s,n.id),'ghost',!practiceNodes(s).some(x=>x.id===n.id)||practiceLocked())),el('p',{class:'shortcut-hint meta'},'キーボード：← → / Home / End')),
 box('',el('h3',{},step?'着手前の候補手':'開始局面の候補手'),step?status(who(step.side)+'：'+step.label+' / 損失 '+step.loss,step.best?'ok':'error'):null,candidates(s,compare,null,step?.moveId))),
 el('h3',{class:'spaced'},'評価の推移'),sub('正の値は自分有利、負の値はCPU有利。教材スコアの推移であり、勝率ではありません。'),
 box('timeline',data.scores.map((v,i)=>box('timeline-row',button(i===0?'開始':i+'. '+data.rows[i-1].label,()=>go(i),i===reviewIndex?'primary':'ghost'),el('meter',{min:-limit,max:limit,low:-limit,high:limit,optimum:limit,value:v,'aria-label':i+'手目の評価 '+fmt(v)}),el('b',{},fmt(v))))));
 }catch(e){return box('card',status('検討できません: '+e.message,'error'),button('閉じる',close,'ghost'));}
}
function editField(label,value,change,area=false,type='text'){
 const id='edit-'+label.replace(/[^\p{L}\p{N}]/gu,'');
 const e=el(area?'textarea':'input',{id,type:area?undefined:type,value,on:{input:x=>change(x.target.value)}});
 return box('field',el('label',{for:id},label),e);
}
function openEditor(s){
 draft=s?copyDraft(s,'custom-'+uid()):newDraft('custom-'+uid());draftNode=draft.start;editorError='';setPage('editor');
}
function editAction(fn){try{fn();editorError='';}catch(e){editorError=e.message;}render();}
function editorPage(){
 if(!draft)return box('',heading('教材編集'),button('新規教材',()=>openEditor()));
 const d=draft,n=d.nodes.find(x=>x.id===draftNode)??d.nodes[0];draftNode=n.id;
 const saveDraft=()=>editAction(()=>{
  const p=checkedDraft(d);if(catalog().length-demo.length>=1000)throw new Error('保存できる教材は最大1000件です。');
  // Keep existing IDs and records immutable; a revised copy is a new scenario.
  if(scenariosById(d.id))throw new Error('教材IDが重複しています。');
  if(state.packs.at(-1)?.scenarios.length<100)state.packs.at(-1).scenarios.push(p.scenarios[0]);else state.packs.push(p);
  persist();draft=null;openAnalysis(p.scenarios[0]);notice='教材を保存しました。';render();
 });
 return box('',heading('教材編集','自作の分岐教材を作成します。既存データは変更せず、新しい教材として端末内に保存します。'),
 status(editorError,'error'),box('card form',el('h2',{},'教材情報'),box('form-grid',editField('教材名',d.title,v=>d.title=v),field('テーマ',themes.map(x=>[x,x]),d.theme,v=>d.theme=v),field('難易度',[1,2,3,4,5].map(x=>[x,'Lv.'+x]),d.difficulty,v=>d.difficulty=+v)),editField('教材の説明',d.description,v=>d.description=v,true)),
 box('card form spaced',el('h2',{},'局面・選択肢 ('+d.nodes.length+'局面)'),field('編集する局面',d.nodes.map(x=>[x.id,x.title+' / '+who(x.turn)+' ['+x.id+']']),n.id,v=>{draftNode=v;editorError='';render();}),
 n.id===d.start?field('開始手番',[['player','自分'],['cpu','CPU']],n.turn,v=>editAction(()=>{if(v===n.turn)return;for(const x of d.nodes)if(x.turn!=='end')x.turn=x.turn==='player'?'cpu':'player';})):null,
 editField('局面名',n.title,v=>n.title=v),editField('局面の説明',n.description,v=>n.description=v,true),
 editField('テキスト局面図（行ごとに改行・列は | で区切る）',n.position.map(r=>r.join(' | ')).join('\n'),v=>n.position=parsePosition(v),true),
 editField('多層盤面（JSON、任意）',n.boardText??(n.board?JSON.stringify(n.board,null,2):''),v=>n.boardText=v,true),
 sub('例: {"pieces":[{"layer":1,"row":0,"col":0,"side":"first"}]}。行・列は0始まり。候補手ごとに着手座標を設定すると、盤面をタップして選択できます。合法手の自動生成は行いません。'),
 box('actions',button('盤面をプレビュー',()=>editAction(()=>applyBoardText(n)),'ghost')),
 n.board?visual(n):null,
 editField(n.turn==='end'?'終端評価':'途中評価',n.turn==='end'?n.score:n.estimate,v=>{n[n.turn==='end'?'score':'estimate']=v.trim()===''?NaN:Number(v);},false,'number'),
 n.turn==='end'?box('actions',button('この終端を展開',()=>editAction(()=>expandLeaf(d,n.id)))):box('candidate-list',n.moves.map((m,i)=>box('candidate',editField('選択肢 '+(i+1),m.label,v=>m.label=v),editField('解説 '+(i+1),m.explanation,v=>m.explanation=v,true),field('戦術タグ '+(i+1),[['','指定なし'],...Object.entries(TACTIC_TAGS)],m.tactic??'',v=>{if(v)m.tactic=v;else delete m.tactic;}),editField('着手座標 '+(i+1)+'（段,行,列・任意）',m.atText??(m.at?[m.at.layer,m.at.row,m.at.col].join(','):''),v=>m.atText=v),box('actions',button('遷移先を編集',()=>{draftNode=m.to;render();},'ghost'),button('分岐を削除',()=>editAction(()=>removeBranch(d,n.id,m.id)),'ghost',n.moves.length<2)))),button('分岐追加',()=>editAction(()=>addBranch(d,n.id)))),
 box('actions',button('検証して保存',saveDraft,'primary'),button('教材管理へ戻る',()=>setPage('library'),'ghost'))));
}
const uid=()=>crypto.randomUUID?.()??('r-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const PACK_BYTES=4*1024*1024, BACKUP_BYTES=64*1024*1024;
function download(name,data){
 const isBackup=data?.format==='tactic-lab-backup-v1';
 const blob=new Blob([JSON.stringify(data,null,isBackup?0:2)],{type:'application/json'});
 if(blob.size>(isBackup?BACKUP_BYTES:PACK_BYTES)){notice='書き出し失敗: サイズ上限を超えました。教材ごとのバックアップをご利用ください。';render();return;}
 const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function validateHistory(records,kind,known){
 if(!Array.isArray(records)||records.length>(kind==='attempts'?3000:1000)) throw new Error('バックアップ内の記録数が不正です。');
 return records.map(r=>{
  if(!r||typeof r.id!=='string'||r.id.length>100||!known.has(r.scenarioId)||typeof r.title!=='string'||r.title.length>100||!Number.isFinite(Date.parse(r.at))||!Array.isArray(r.path)||r.path.length>64)throw new Error('バックアップ内の記録が不正です。');
  const path=r.path.map(m=>{
    if(!m||!['player','cpu'].includes(m.side)||!['from','to','moveId','label','explanation'].every(k=>typeof m[k]==='string'&&m[k].length<=600))throw new Error('記録内の着手が不正です。');
    const s=known.get(r.scenarioId), n=nodeAt(s,m.from), target=moveTo(s,m.from,m.moveId);
    if(target.node.id!==m.to||n.turn!==m.side||target.move.label!==m.label)throw new Error('教材と履歴の内容が一致しません。');
    return {from:m.from,to:m.to,moveId:m.moveId,label:m.label,side:m.side,explanation:target.move.explanation};
  });
  if(path.some((m,i)=>i>0&&path[i-1].to!==m.from))throw new Error('履歴の手順がつながっていません。');
  const base={id:r.id,at:r.at,scenarioId:r.scenarioId,title:r.title,path};
  if(kind==='attempts'){
    const n=r.key?.split(':');
    if(typeof r.correct!=='boolean'||!n||n.length!==2||n[0]!==r.scenarioId||!themes.includes(r.theme)||!known.get(r.scenarioId).nodes.some(x=>x.id===n[1]&&x.turn==='player')|| (path.length&&path[0].from!==n[1]))throw new Error('正答履歴が不正です。');
    return {...base,key:r.key,theme:r.theme,correct:r.correct,...validateAttemptDetails(known.get(r.scenarioId),n[1],path,r)};
  }
  const s=known.get(r.scenarioId),startNode=r.startNode??s.start;
  if(![1,2,3,4,5].includes(r.level)||typeof r.timeout!=='boolean'||(!r.timeout&&(typeof r.score!=='number'||!Number.isFinite(r.score)))||!practiceNodes(s).some(n=>n.id===startNode)||(path.length&&path[0].from!==startNode)||(r.profile!==undefined&&(typeof r.profile!=='string'||!Object.hasOwn(CPU_PROFILES,r.profile))))throw new Error('CPU履歴が不正です。');
  let courseData={};
  if(r.courseId!==undefined||r.courseRound!==undefined||r.courseSize!==undefined){
   if(typeof r.courseId!=='string'||!r.courseId||r.courseId.length>100||![3,5,10].includes(r.courseSize)||!Number.isInteger(r.courseRound)||r.courseRound<1||r.courseRound>r.courseSize)throw new Error('連続練習の記録が不正です。');
   courseData={courseId:r.courseId,courseRound:r.courseRound,courseSize:r.courseSize};
  }
  return {...base,level:r.level,startNode,profile:normalizeCPUProfile(r.profile),timeout:r.timeout,score:r.timeout?null:r.score,...courseData};
 });
}
let importBusy=false,syncBusy=false,connectionBusy=false,syncToken=null,syncMessage='',syncError=false,syncLast=0,remembered=false;
function syncRender(){if(page==='home'||page==='library'||(page==='puzzle'&&!puzzle))render();}
function mergePacks(packs,backups=[],receipts=null){
  let attempts=[],sessions=[];
  const old=catalog(),known=new Map(old.map(s=>[s.id,s])),before=puzzleBank().items.length;
  const added=[];
  for(const p of packs){for(const s of p.scenarios){
    if(known.has(s.id)){
      if(JSON.stringify(known.get(s.id))!==JSON.stringify(s))throw new Error('異なる内容の同じIDが存在します。');
    }else{known.set(s.id,s);added.push(s);}
  }}
  if(known.size-demo.length>1000)throw new Error('保存できる教材は最大1000件です。');
  for(const raw of backups){attempts.push(...validateHistory(raw.attempts,'attempts',known));sessions.push(...validateHistory(raw.sessions,'sessions',known));}
  const combined=[...state.packs.flatMap(p=>p.scenarios),...added],nextPacks=[];
  for(let i=0;i<combined.length;i+=100)nextPacks.push({version:1,scenarios:combined.slice(i,i+100)});
  const nextAttempts=[...state.attempts],nextSessions=[...state.sessions];
  for(const [items,incoming,limit] of [[nextAttempts,attempts,3000],[nextSessions,sessions,1000]]){
    const ids=new Set(items.map(x=>x.id));for(const i of incoming)if(!ids.has(i.id)){items.push(i);ids.add(i.id);}
    items.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));if(items.length>limit)items.splice(0,items.length-limit);
  }
  const after=buildPuzzleBank([...demo,...combined],{boardOnly:true}).items.length;
  state.packs=nextPacks;state.attempts=nextAttempts;state.sessions=nextSessions;
  if(receipts)state.settings.syncReceipts={...(state.settings.syncReceipts??{}),...receipts};
  return {added:added.length,questions:Math.max(0,after-before)};
}
async function syncNow(){
 if(!syncToken||syncBusy||importBusy||!dbOK)return false;
 syncBusy=true;syncError=false;syncMessage='非公開の問題を確認中…';syncLast=Date.now();syncRender();
 try{
  const result=await syncPacks(syncToken,{receipts:state.settings.syncReceipts??{},knownIds:new Set(catalog().map(s=>s.id)),onBatch:async(packs,receipts)=>{
   const result=mergePacks(packs.map(validatePack),[],receipts);
   // Preserve the import and existing records in one IndexedDB snapshot.
   try{persist();await queue;if(saveError)throw Error();}catch{throw new SyncFailure('S-SAVE');}
   return result;
  }});
  syncMessage='同期完了：新規問題 '+result.questions+'問（保管庫 '+result.total+'問）'+(result.remaining?'。残りは次回同期します。':'。');
  return true;
 }catch(e){syncError=true;syncMessage=syncFailureMessage(e);return false;}
 finally{syncBusy=false;syncRender();}
}
async function connect(token,remember){
 if(connectionBusy||syncBusy||importBusy)return;
 if(!isToken(token)){syncError=true;syncMessage=syncFailureMessage(new SyncFailure('P-TOKEN'));syncRender();return;}
 connectionBusy=true;syncToken=token;remembered=false;
 try{
  // Replacing a connection removes any old stored credential first.
  await forgetToken();
  const ok=await syncNow();
  if(!ok){syncToken=null;return;}
  if(remember){try{await keepToken(token);remembered=true;}catch{syncMessage+=' 接続の端末保存に失敗しました。このタブ内のみ接続します。';}}
 }catch{syncToken=null;syncError=true;syncMessage='接続設定を更新できませんでした。';}
 finally{connectionBusy=false;syncRender();}
}
async function disconnect(){
 if(connectionBusy||syncBusy)return;
 connectionBusy=true;syncToken=null;remembered=false;
 try{await forgetToken();syncError=false;syncMessage='接続を解除しました。取り込み済み問題と成績は残ります。';}
 catch{syncError=true;syncMessage='端末に保存した接続を削除できませんでした。ブラウザのサイトデータを削除するかGitHubでトークンを失効させてください。';}
 finally{connectionBusy=false;syncRender();}
}
function syncCard(){
 const pw=el('input',{type:'password',id:'sync-token',autocomplete:'off',spellcheck:'false',autocapitalize:'off',placeholder:'Fine-grained token',disabled:connectionBusy||!dbOK});
 const remember=el('input',{type:'checkbox',id:'sync-remember',disabled:connectionBusy||!dbOK});
 const info=syncToken?sub(remembered?'この端末に接続を保存済み。サイトを開くと自動同期します。':'このタブを開いている間だけ接続します。'):sub('GitHubの問題専用Privateリポジトリ（mosaic-training-puzzles）のContents: Read-onlyに限定したFine-grained tokenを登録してください。');
 return box('card sync-card',el('h2',{},'非公開問題の自動同期'),info,
 syncToken?box('actions',button('今すぐ同期',syncNow,'primary',syncBusy||importBusy||connectionBusy),button('接続を解除',disconnect,'ghost',syncBusy||connectionBusy)):
 box('',box('field sync-field',el('label',{for:'sync-token'},'読み取り専用トークン'),pw),
 box('sync-opt',remember,el('label',{for:'sync-remember'},'この端末に接続を保存（個人端末のみ）')),
 sub('トークンはGitHub APIへの読み取り通信にだけ使用。保存を選ぶと端末内で暗号化しますが、同じサイトのコードから利用できます。共有端末では保存しないでください。'),
 box('actions',button('接続して同期',()=>{const t=pw.value.trim(),r=remember.checked;pw.value='';connect(t,r);},'primary',connectionBusy||importBusy||!dbOK))),
 status(syncMessage,syncError?'error':'ok'));
}

async function importFiles(files){
 const list=Array.from(files??[]);if(!list.length||importBusy||syncBusy||connectionBusy)return;
 if(list.length>100||list.some(f=>f.size>BACKUP_BYTES)||list.reduce((sum,f)=>sum+f.size,0)>BACKUP_BYTES){notice='読み込み失敗: 一度に100ファイル、合計64 MiB以内です。';render();return;}
 importBusy=true;notice='読み込み中…';render();
 try{
  let packs=[];
  const backups=[];
  for(const file of list){
   const raw=JSON.parse(await file.text());
   if(raw?.format==='tactic-lab-backup-v1'){
    if(!Array.isArray(raw.packs)||raw.packs.length>100)throw new Error('バックアップの教材数が不正です。');
    packs.push(...raw.packs.map(validatePack));backups.push(raw);
   }else{if(file.size>PACK_BYTES)throw new Error('教材ファイルは4 MiB以内です。');packs.push(validatePack(raw));}
  }
  const result=mergePacks(packs,backups);
  persist();notice='追加内容を読み込みました。追加教材 '+result.added+'件。新規問題 '+result.questions+'問。既存教材は変更していません。';
 }catch(e){notice='読み込み失敗: '+e.message;}
 finally{importBusy=false;render();}
}
function library(){
 const all=catalog();
 const input=el('input',{class:'file-input',type:'file',accept:'.json,application/json',multiple:true,disabled:importBusy||syncBusy||connectionBusy,'aria-label':'JSON教材またはバックアップ',on:{change:e=>importFiles(e.target.files)}});
 return box('',heading('教材管理','研究データや自身で作成した教材は公開ファイルに含めず、端末内で取り込みます。'),
 box('actions',button('新規教材を作成',()=>openEditor(),'primary'),draft?button('編集中の教材に戻る',()=>setPage('editor')):null),
 syncCard(),box('cards',box('card',el('h2',{},'教材を取り込む'),sub('複数のJSON教材・問題パックをまとめて選択できます。1教材4 MiB以内、一度に100ファイル・合計64 MiB以内。盤面問題は自動で問題一覧に追加します。'),input,status(notice,notice.startsWith('読み込み失敗')?'error':'ok'),box('actions',button('教材の形式サンプル',()=>download('scenario-example.json',demoPack),'ghost'))),
 box('card',el('h2',{},'バックアップ'),sub('教材と練習履歴をJSONで保存します。別の端末ではこのファイルを読み込めます。ブラウザ内のデータは削除される可能性があります。大容量の場合は教材ごとにバックアップしてください。'),box('actions',button('バックアップ書き出し',()=>download('tactic-lab-backup.json',{format:'tactic-lab-backup-v1',packs:state.packs,attempts:state.attempts,sessions:state.sessions}),'primary')))),
 box('view-section',el('h2',{},'利用可能な教材（'+all.length+'件）'),box('library-list',all.map(s=>box('library-item',box('',el('h3',{},s.title),...crumb(s),el('p',{},s.description)),box('actions',s.exerciseType==='evaluated-position'?tag('評価記録問題',true):button('CPU練習',()=>configurePractice(s,s.start),'ghost',practiceLocked()),button('分析',()=>openAnalysis(s)),button('複製・編集',()=>openEditor(s)),button('教材別バックアップ',()=>download('tactic-lab-'+s.id+'.json',{format:'tactic-lab-backup-v1',packs:demo.some(d=>d.id===s.id)?[]:[{version:1,scenarios:[s]}],attempts:state.attempts.filter(r=>r.scenarioId===s.id),sessions:state.sessions.filter(r=>r.scenarioId===s.id)}),'ghost')))))));
}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.page===page)return;if(b.dataset.page==='history')selectedReview=null;setPage(b.dataset.page);}));
document.addEventListener?.('keydown',e=>{
 const active=page==='cpu'?session:null;
 const context=active&&!active.finished&&!active.paused&&!active.busy&&nodeAt(active.scenario,active.nodeId).turn==='player'?'choice':page==='history'&&selectedReview?'review':null;
 const action=shortcutAction(e,context);if(!action)return;
 if(action.type==='choice'){
  const m=nodeAt(active.scenario,active.nodeId).moves[action.index];if(!m)return;e.preventDefault();stepSession(m.id,'player');
 }else{
  const r=[...state.sessions,...state.attempts].find(x=>x.id===selectedReview);if(!r)return;
  e.preventDefault();const last=r.path.length;reviewIndex=action.direction==='first'?0:action.direction==='last'?last:Math.max(0,Math.min(last,reviewIndex+(action.direction==='next'?1:-1)));render();
 }
});
try{
 const saved=await load();
 if(saved?.version!==1||!Array.isArray(saved.packs)||!Array.isArray(saved.sessions)||!Array.isArray(saved.attempts))throw new Error('データ形式が不正です。');
 state=saved;
 state.packs=state.packs.map(validatePack);
 state.settings={...initial().settings,...state.settings};
 state.settings.cpuProfile=normalizeCPUProfile(state.settings.cpuProfile);
 if(![1,3,5,10].includes(state.settings.cpuRounds))state.settings.cpuRounds=1;
 if(![1,2,3,4,5].includes(state.settings.level))state.settings.level=3;
 if(![0,5,10,15].includes(state.settings.time))state.settings.time=0;
 if(!['any','player','cpu'].includes(state.settings.side))state.settings.side='any';
 const filters=normalizeFilters(state.settings.puzzleFilters,themes);
 puzzleMode=filters.mode;puzzleTheme=filters.theme;puzzleDifficulty=filters.difficulty;puzzleLevelSource=filters.levelSource;
 chosenScenario=typeof state.settings.chosenScenario==='string'&&catalog().some(s=>s.id===state.settings.chosenScenario)?state.settings.chosenScenario:'random';
 chosenStart=typeof state.settings.chosenStart==='string'?state.settings.chosenStart:'';
}catch(e){dbOK=false;state=initial();saveError='端末内データベースを利用できません。このセッションのデータはバックアップしてください。';console.error(e);}
render();

if(globalThis.isSecureContext&&globalThis.crypto?.subtle&&dbOK){
 // The connection vault is never included in normal app storage/backups.
 (async()=>{try{const cached=await recallToken();if(!connectionBusy&&!syncToken&&cached){syncToken=cached;remembered=true;await syncNow();}}catch{syncError=true;syncMessage='保存済みの接続設定を読み込めませんでした。再接続してください。';syncRender();}})();
 const autoSync=()=>{if(!connectionBusy&&document.visibilityState==='visible'&&Date.now()-syncLast>15*60*1000)syncNow();};
 document.addEventListener('visibilitychange',autoSync);
 setInterval(autoSync,15*60*1000);
}
