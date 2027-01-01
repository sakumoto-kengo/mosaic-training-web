// Browser-independent UI preferences and keyboard shortcut interpretation.
export const DEFAULT_FILTERS={mode:'all',theme:'all',difficulty:'all',levelSource:'auto'};
export function normalizeFilters(raw,themes){
 const r=raw&&typeof raw==='object'?raw:{};
 const choose=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;
 return {mode:choose(r.mode,['all','recommended','review','due','new'],'all'),
  theme:choose(r.theme,['all',...themes],'all'),
  difficulty:choose(r.difficulty,['all','1','2','3','4','5'],'all'),
  levelSource:choose(r.levelSource,['auto','author'],'auto')};
}
export function shortcutAction(e,context){
 if(e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.repeat||e.isComposing)return null;
 const target=e.target;
 if(target?.isContentEditable||target?.closest?.('input,textarea,select,[contenteditable],button,a,summary,[role="button"],[role="textbox"]'))return null;
 if(context==='choice'&&/^[1-9]$/.test(e.key))return {type:'choice',index:Number(e.key)-1};
 if(context==='review'){
  const direction={ArrowLeft:'previous',ArrowRight:'next',Home:'first',End:'last'}[e.key];
  if(direction)return {type:'review',direction};
 }
 return null;
}
