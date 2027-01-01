import {SOURCES,id,cleanProfile,derive,seal,mask,importLegacyRows,parseConnectionInfo} from './core.js';
import {localEnvelope,readVault,migrateVault,readBackup} from './storage.js';
import {currentProfile,applyProfile,candidate,fillInput,activeProfileFrom,nativeConnectionState,waitNativeConnection} from './adapter.js';

import {probeTarget,probeModels,probeGenerate} from './probe.js';
import {APP_VERSION,checkExtensionUpdate,updateExtension,diskVersion,isMobileNav,shouldCloseCurrentNav} from './updater.js';

const NS='dot_api_manager_v1';
const q=(s,base=document)=>base.querySelector(s);
const node=(tag,css,text)=>{const n=document.createElement(tag);if(css)n.className=css;if(text!==undefined)n.textContent=text;return n;};
const I={key:'fa-key',plus:'fa-plus',search:'fa-magnifying-glass',moon:'fa-moon',sun:'fa-sun',settings:'fa-gear',box:'fa-box-archive',lock:'fa-lock',unlock:'fa-lock-open',close:'fa-xmark',edit:'fa-pen',check:'fa-check',eye:'fa-eye',hide:'fa-eye-slash',trash:'fa-trash',copy:'fa-copy',plug:'fa-plug',arrow:'fa-arrow-left',download:'fa-download',upload:'fa-upload',target:'fa-crosshairs',scan:'fa-file-import',swap:'fa-right-left',chevron:'fa-chevron-right',down:'fa-chevron-down',folder:'fa-folder',circle:'fa-circle',checked:'fa-circle-check',warning:'fa-circle-exclamation',spinner:'fa-spinner',pulse:'fa-wave-square',clipboard:'fa-paste',hand:'fa-hand-pointer',refresh:'fa-rotate',info:'fa-circle-info'};
function icon(name){const n=node('i','fa-solid '+I[name]);n.setAttribute('aria-hidden','true');return n;}
function button(label,ico,fn,cls=''){const n=node('button','dapi-btn '+cls);n.type='button';if(ico)n.append(icon(ico));if(label)n.append(node('span','',label));n.setAttribute('aria-label',label||ico);n.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();Promise.resolve().then(fn).catch(err=>notice(err?.message||'操作未完成',true));});return n;}
function iconButton(label,ico,fn,cls=''){const n=button('',ico,fn,'dapi-icon '+cls);n.setAttribute('aria-label',label);n.title=label;return n;}
function field(label,input,tip){const n=node('label','dapi-field');n.append(node('span','dapi-label',label),input);if(tip)n.append(node('small','dapi-muted',tip));return n;}
function textInput(value='',placeholder='',type='text'){const n=node('input','dapi-input');n.type=type;n.value=value;n.placeholder=placeholder;n.autocomplete='off';n.spellcheck=false;return n;}
function select(options,value){const n=node('select','dapi-input');for(const [v,label] of options){const o=node('option','',label);o.value=v;n.append(o);}n.value=value;return n;}
function row(...items){const n=node('div','dapi-row');n.append(...items);return n;}
let root,panel,body,header,footer,bar,launcher,menu,toast,quick,quickTarget,storeKey=NS,settingsKey=NS+'-prefs';
let opened=false,busy=false,screen='list',search='',data=null,vaultState=null,edit=null,editOriginal=null,pickTarget=null,picking=false,activeProfile='',activeState='unverified',connectingProfile='',failedProfile='',expandedProfile='',testProfile='',focusBefore=null,saveQueue=Promise.resolve(),lastNoticeTimer;
let closing=false,panelAnimation=null,reconcileTimer=null,reconcileVersion=0,probeBusy=false;
let prefs={theme:'auto',floating:true,quick:true,mobileNavClose:true};
const localGet=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const localSet=(k,v)=>{try{localStorage.setItem(k,v);}catch{throw Error('浏览器存储不可用或空间不足');}};
function loadVault(){
 try{
  const raw=localStorage.getItem(storeKey);
  vaultState={...readVault(raw),raw};
  data=vaultState.data??null;
 }catch{vaultState={kind:'error'};data=null;}
}
function notice(msg,error=false){if(!toast)return;toast.textContent=msg;toast.dataset.error=String(error);toast.hidden=false;clearTimeout(lastNoticeTimer);lastNoticeTimer=setTimeout(()=>toast.hidden=true,4500);}
function setPrefs(next){prefs={...prefs,...next};localSet(settingsKey,JSON.stringify(prefs));theme();syncVisibility();}
function theme(){root.dataset.theme=prefs.theme==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):prefs.theme;}
function motionAllowed(){return !matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof panel?.animate==='function';}
function syncVisibility(){if(quick)quick.hidden=true;panel.hidden=!opened&&!closing;launcher.hidden=opened||closing||!prefs.floating||picking;launcher.setAttribute('aria-expanded',String(opened));if(menu)menu.classList.toggle('dapi-selected',opened);root.classList.toggle('dapi-open',opened);}
function animateIn(){panelAnimation?.cancel();panel.style.pointerEvents='';if(motionAllowed()){panelAnimation=panel.animate([{opacity:.2,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'cubic-bezier(.2,.7,.3,1)'});}}
function show(view=screen==='locked'?'list':screen){
 const wasOpen=opened;if(!opened)focusBefore=document.activeElement;
 panelAnimation?.cancel();closing=false;opened=true;screen=data?view:'locked';syncVisibility();render();
 if(!wasOpen)animateIn();if(data)scheduleReconcile();
}
function close(animate=true){
 if(busy&&!connectingProfile)return;
 opened=false;if(screen==='list')expandedProfile='';if(screen==='fill'){screen='list';pickTarget=null;}picking=false;
 panelAnimation?.cancel();
 const finalize=()=>{if(opened)return;closing=false;panel.style.pointerEvents='';body.replaceChildren();syncVisibility();if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});};
 if(animate&&motionAllowed()&&!panel.hidden){closing=true;panel.style.pointerEvents='none';syncVisibility();panelAnimation=panel.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(12px)'}],{duration:145,easing:'ease-in'});panelAnimation.finished.then(finalize,()=>{});}else finalize();
}
function toggle(){opened?close():show();}
function mayLeaveEdit(){return screen!=='edit'||!edit||!(edit.name||edit.url||edit.keys.length||edit.model||edit.note||editOriginal)||confirm('离开当前编辑页会丢弃未保存改动，确定？');}
function goList(){if(!mayLeaveEdit())return;screen='list';edit=null;pickTarget=null;testProfile='';render();scheduleReconcile();}
function goScreen(view){if(screen===view)return;if(!mayLeaveEdit())return;edit=null;pickTarget=null;screen=view;render();}
async function persist(){
 if(!data)throw Error('本地存档尚不可用');
 const snapshot=JSON.stringify(localEnvelope(data));
 const task=saveQueue.catch(()=>{}).then(()=>{localSet(storeKey,snapshot);vaultState={kind:'local',raw:snapshot};});
 saveQueue=task;await task;
}
async function commit(next){const previous=data;data=next;try{await persist();}catch(e){data=previous;throw e;}}
async function run(fn){if(busy)return;busy=true;root.classList.add('dapi-busy');try{await fn();}finally{busy=false;root.classList.remove('dapi-busy');if(opened&&screen==='list')scheduleReconcile();}}
let currentUpdateDraw=null;
let updateState={kind:'idle',message:'当前版本 '+APP_VERSION,checking:false,ready:false};
function navClick(current,manager,action){
 if(current){if(shouldCloseCurrentNav({mobile:isMobileNav(),enabled:prefs.mobileNavClose,current,manager}))close();return;}
 action();
}
function render(){
 if(!opened)return;body.replaceChildren();header.replaceChildren();footer.replaceChildren();
 const title=node('div','dapi-brand'),mark=node('div','dapi-mark'),brandText=node('div','dapi-brand-text');mark.append(icon('key'));brandText.append(node('div','dapi-wordmark','墨钥'),node('span','dapi-caption','API 管理器'));title.append(mark,brandText);
 header.append(title);if(data&&screen!=='list')header.append(iconButton('返回列表','arrow',goList));
 const themeToggle=iconButton('主题切换',root.dataset.theme==='dark'?'sun':'moon',()=>{setPrefs({theme:root.dataset.theme==='dark'?'light':'dark'});themeToggle.replaceChildren(icon(root.dataset.theme==='dark'?'sun':'moon'));});
 header.append(themeToggle,iconButton('关闭','close',close,'dapi-can-close'));
 if(screen==='locked'||!data)renderLocked();
 else if(screen==='edit')renderEdit();
 else if(screen==='settings')renderSettings();
 else if(screen==='fill')renderFill();
 else if(screen==='import')renderImport();
 else if(screen==='test')renderTest();
 else renderList();
 const nav=(label,ico,fn,current=false,manager=false)=>button(label,ico,()=>navClick(current,manager,fn),'dapi-nav'+(current?' is-current':''));
 const manager=nav('管理器','key',goList,screen==='list'||screen==='locked',true);manager.classList.add('dapi-can-close');
 footer.append(manager,nav('新增','plus',()=>{if(!data)return notice('请先迁移或恢复存档');openEdit();},screen==='edit'),nav('导入','download',()=>data?goScreen('import'):notice('请先迁移或恢复存档'),screen==='import'),nav('设置','settings',()=>{if(!data)return notice('请先迁移或恢复存档');goScreen('settings');},screen==='settings'));

}
function renderLocked(){
 const old=vaultState?.kind==='encrypted';
 const box=node('div','dapi-lockbox'),emblem=node('div','dapi-lockmark');
 emblem.append(icon(old?'unlock':'warning'));
 box.append(emblem,node('h2','',old?'一次性迁移旧数据':'无法读取本地存档'),node('p','dapi-muted',old?'输入旧主密码，将原有配置和密钥转换为免密码本地存储。以后刷新无需再解锁。':'本地存档可能损坏或浏览器禁止存储。原数据不会被自动覆盖。'));
 if(old){
  const pass=textInput('','请输入旧主密码','password');pass.autocomplete='current-password';
  box.append(field('旧主密码',pass),node('p','dapi-fine','迁移后密钥将不再加密，同网址的脚本或能访问浏览器数据的人可能读取。'));
  const go=button('迁移并进入','unlock',()=>run(async()=>{
   if(!pass.value)throw Error('请输入原主密码');
   const value=pass.value;pass.value='';
   data=await migrateVault(localStorage,storeKey,vaultState.raw,value);
   vaultState={kind:'local'};screen='list';render();notice('迁移成功，以后无需密码');
  }),'dapi-primary');
  box.append(go);pass.addEventListener('keydown',e=>{if(e.key==='Enter')go.click();});
  box.append(button('先下载旧加密备份','download',()=>downloadBackup(vaultState.envelope,'墨钥-旧加密备份.json')));
 }else{
  box.append(button('重新读取','refresh',()=>{loadVault();screen=data?'list':'locked';render();}));
 }
 box.append(button('恢复备份','upload',importBackup),node('p','dapi-fine','旧加密备份仍需原主密码。未迁移的旧数据不会被自动清空。'));
 body.append(box);
}
function section(title,sub){const n=node('div','dapi-section-title');n.append(node('h2','',title));if(sub)n.append(node('span','dapi-muted dapi-section-badge',sub));return n;}
function renderList(){
 body.append(section('我的 API',data.profiles.length+' 个站点'));
 const controls=node('div','dapi-search');controls.append(icon('search'));const input=textInput(search,'搜索名称、地址、模型或备注');controls.append(input);body.append(controls);
 const list=node('div','dapi-list');body.append(list);
 function results(){
  list.replaceChildren();const term=search.toLowerCase();
  const matches=data.profiles.filter(p=>[p.name,p.url,p.model,p.note,SOURCES[p.source]?.label,...p.keys.map(k=>k.label)].join(' ').toLowerCase().includes(term));
  if(!matches.length){const blank=node('div','dapi-empty');blank.append(icon('folder'),node('h3','',term?'没有匹配配置':'还没有 API 配置'),node('p','dapi-muted',term?'试试其他关键词':'添加一个地址，集中管理多把密钥。'),button(term?'清除搜索':'新建配置',term?null:'plus',()=>{if(term){search='';input.value='';results();}else openEdit();},'dapi-primary'));list.append(blank);}
  for(const p of matches)list.append(card(p));
 }
 input.addEventListener('input',()=>{search=input.value;results();});results();
}
function rowFor(pid){return Array.from(body.querySelectorAll('.dapi-compact-card')).find(n=>n.dataset.profile===pid);}
function sitePresentation(pid){
 if(connectingProfile===pid)return {ico:'spinner',label:'连接中',state:'connecting'};
 if(activeProfile===pid){
  if(activeState==='connected')return {ico:'checked',label:'已连接',state:'connected'};
  if(activeState==='failed')return {ico:'warning',label:'未连通',state:'failed'};
  return {ico:'checked',label:'待验证',state:'unverified'};
 }
 if(failedProfile===pid)return {ico:'warning',label:'未连通',state:'failed'};
 return {ico:'circle',label:'使用',state:'idle'};
}
function updateIndicators(){
 if(!opened||screen!=='list')return;
 for(const n of body.querySelectorAll('.dapi-compact-card')){
  const b=n.querySelector('.dapi-site-select');if(!b)continue;
  const pid=n.dataset.profile,p=data?.profiles.find(x=>x.id===pid);if(!p)continue;
  const status=sitePresentation(pid);b.dataset.state=status.state;b.setAttribute('aria-pressed',String(activeProfile===pid));b.setAttribute('aria-label',status.label+' '+p.name);b.title=status.label;
  b.replaceChildren(icon(status.ico),node('span','dapi-site-label',status.label));n.classList.toggle('is-active',activeProfile===pid);
 }
}
function scheduleReconcile(){
 if(!data||!opened||screen!=='list')return;
 clearTimeout(reconcileTimer);const v=++reconcileVersion;
 reconcileTimer=setTimeout(async()=>{if(busy||connectingProfile||v!==reconcileVersion||!data||!opened||screen!=='list')return;
  const matched=await activeProfileFrom(data.profiles,activeProfile).catch(()=>'');
  if(v!==reconcileVersion||busy||!data||!opened)return;
  activeProfile=matched;activeState=matched?nativeConnectionState():'unverified';updateIndicators();
 },160);
}
function card(p){
 const expanded=expandedProfile===p.id;
 const n=node('article','dapi-card dapi-compact-card'+(expanded?' is-expanded':''));n.dataset.profile=p.id;
 const head=node('div','dapi-compact-head');
 const toggle=button(p.name,'chevron',()=>toggleDetails(p.id),'dapi-card-toggle');
 toggle.title=p.name;toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-controls','dapi-details-'+p.id);head.append(toggle);
 if(p.source!=='manual'){
  const state=sitePresentation(p.id);
  const b=button(state.label,state.ico,()=>connect(p.id),'dapi-site-select');b.dataset.state=state.state;b.setAttribute('aria-pressed',String(activeProfile===p.id));b.setAttribute('aria-label',state.label+' '+p.name);b.title=state.label;
  b.querySelector('span')?.classList.add('dapi-site-label');head.append(b);
 }else head.append(button('填入','target',()=>startPick(p.id),'dapi-small dapi-manual'));
 n.append(head);
 if(expanded)n.append(detailFold(p));
 return n;
}
function detailFold(p){
 const fold=node('div','dapi-detail-fold');fold.id='dapi-details-'+p.id;
 const details=node('div','dapi-card-details');
 const meta=row(node('span','dapi-muted',SOURCES[p.source].label+(p.mode==='proxy'?' · 反向代理':'')),iconButton('编辑 '+p.name,'edit',()=>openEdit(p)));
 meta.classList.add('dapi-detail-meta');details.append(meta);
 if(p.url)details.append(node('div','dapi-endpoint',p.url));
 if(p.model)details.append(node('div','dapi-model',p.model));
 if(p.note)details.append(node('p','dapi-note',p.note));
 const keyRow=node('div','dapi-keyrow');
 if(p.keys.length){
  const picker=select(p.keys.map(k=>[k.id,k.label+' · '+mask(k.value)]),p.selected);picker.setAttribute('aria-label','选择 '+p.name+' 的密钥');
  picker.addEventListener('change',()=>run(async()=>{const next=structuredClone(data);next.profiles.find(x=>x.id===p.id).selected=picker.value;await commit(next);if(activeProfile===p.id){activeProfile='';activeState='unverified';updateIndicators();notice('已选择密钥，再点击使用即可连接');}scheduleReconcile();}).catch(e=>{notice(e.message,true);picker.value=data.profiles.find(x=>x.id===p.id)?.selected||'';}));
  keyRow.append(icon('key'),picker);
 }else keyRow.append(icon('key'),node('span','dapi-muted','未添加密钥'));
 details.append(keyRow);
 const live=()=>data.profiles.find(x=>x.id===p.id);
 const actions=row(button('复制地址','copy',()=>{const v=live()?.url;if(!v)throw Error('此配置没有自定义地址');return copy(v);},'dapi-small'),button('复制密钥','copy',()=>{const item=live(),selected=item?.keys.find(k=>k.id===item.selected);if(!selected)throw Error('请先添加密钥');return copy(selected.value);},'dapi-small'),button('测试','pulse',()=>{testProfile=p.id;screen='test';render();},'dapi-small'));
 details.append(actions,button('填入其他插件的输入框','target',()=>startPick(p.id),'dapi-quiet dapi-detail-fill'));fold.append(details);return fold;
}
function toggleDetails(pid){
 const next=expandedProfile===pid?'':pid;expandedProfile=next;
 for(const n of body.querySelectorAll('.dapi-compact-card')){
  const show=n.dataset.profile===next;const old=n.querySelector('.dapi-detail-fold');const b=n.querySelector('.dapi-card-toggle');const already=b.getAttribute('aria-expanded')==='true';
  if(show===already)continue;
  b.setAttribute('aria-expanded',String(show));n.classList.toggle('is-expanded',show);
  if(show){
   old?.getAnimations?.().forEach(a=>a.cancel());old?.remove();
   const p=data.profiles.find(x=>x.id===n.dataset.profile);if(!p)continue;
   const fold=detailFold(p);n.append(fold);
   if(motionAllowed()){const h=fold.scrollHeight;fold.animate([{height:'0px',opacity:0},{height:h+'px',opacity:1}],{duration:155,easing:'ease-out'});}
  }else if(old){
   old.getAnimations?.().forEach(a=>a.cancel());
   if(motionAllowed()){const h=old.getBoundingClientRect().height;old.animate([{height:h+'px',opacity:1},{height:'0px',opacity:0}],{duration:145,easing:'ease-in',fill:'forwards'}).finished.then(()=>old.remove(),()=>old.remove());}else old.remove();
  }
 }
}
async function copy(value){if(!navigator.clipboard?.writeText)throw Error('当前浏览器不允许剪贴板，请使用填入功能');await navigator.clipboard.writeText(value);notice('已复制，剪贴板可能被其他应用读取');}
async function connect(pid){
 if(busy||connectingProfile)return;
 const p=data.profiles.find(x=>x.id===pid);if(!p)throw Error('配置不存在');
 const selected=p.keys.find(k=>k.id===p.selected);failedProfile='';connectingProfile=pid;root.classList.add('dapi-connecting');reconcileVersion++;updateIndicators();
 await run(async()=>{
  try{
   await applyProfile(p,selected,{beforeConnect:persist});activeProfile=pid;
   activeState=await waitNativeConnection(p);connectingProfile='';
   if(activeState==='connected')notice('站点已连接；发送能力可在测试中确认');
   else if(activeState==='failed'){failedProfile=pid;notice('酒馆未确认连接成功，请检查站点或进行独立测试',true);}
   else notice('站点已切换，酒馆未完成连通性验证');
  }catch(e){failedProfile=pid;connectingProfile='';notice(e.message,true);}
  finally{connectingProfile='';root.classList.remove('dapi-connecting');updateIndicators();}
 });
}
function openEdit(p){
 editOriginal=p?.id&&data.profiles.some(x=>x.id===p.id)?p.id:null;
 edit=p?structuredClone(p):{id:id(),name:'',source:'custom',mode:'custom',url:'',model:'',note:'',keys:[],selected:''};
 edit.id ||= id();if(!edit.selected&&edit.keys.length)edit.selected=edit.keys[0].id;screen='edit';render();
}
function renderEdit(){
 body.append(section(editOriginal?'编辑配置':'新增配置','仅存于当前浏览器'));
 const form=node('div','dapi-form');body.append(form);if(!editOriginal)form.append(button('智能粘贴导入','clipboard',()=>goScreen('import'),'dapi-import-entry'));
 const name=textInput(edit.name,'例如：GG 公益站');const source=select(Object.entries(SOURCES).map(([v,c])=>[v,c.label]),edit.source);
 const mode=select([['direct','官方直连'],['proxy','反向代理']],edit.mode);
 const url=textInput(edit.url,'https://example.com/v1','url'),model=textInput(edit.model,'例如：gemini-2.5-pro'),note=textInput(edit.note,'用途、额度或备注（可选）');
 let probe;const invalidate=()=>probe?.invalidate();
 const bind=(input,prop)=>input.addEventListener('input',()=>{edit[prop]=input.value;if(prop==='url')invalidate();if(prop==='model')probe?.syncModel(input.value);});
 bind(name,'name');bind(url,'url');bind(model,'model');bind(note,'note');
 form.append(field('名称',name),field('来源',source));
 const modeField=field('连接方式',mode),urlField=field('API 地址',url,'按服务商要求填写根地址；不要填写 /chat/completions。');
 form.append(modeField,urlField,field('模型 ID',model),field('备注',note));
 const update=()=>{const cfg=SOURCES[edit.source];modeField.hidden=!cfg.proxy;urlField.hidden=edit.mode==='direct';mode.value=edit.mode;};
 source.addEventListener('change',()=>{edit.source=source.value;edit.mode=source.value==='custom'?'custom':source.value==='manual'?'manual':'direct';edit.model='';model.value='';edit.keys=edit.keys.map(k=>({...k,nativeId:''}));update();invalidate();});
 mode.addEventListener('change',()=>{edit.mode=mode.value;update();invalidate();});update();
 const keyTitle=row(section('密钥',edit.keys.length+' 把'),button('添加','plus',()=>{edit.keys.push({id:id(),label:'密钥 '+(edit.keys.length+1),value:'',nativeId:''});if(!edit.selected)edit.selected=edit.keys.at(-1).id;render();},'dapi-small'));form.append(keyTitle);
 if(!edit.keys.length)form.append(node('p','dapi-muted','可添加多把密钥及备注。反向代理的密钥为代理密码。'));
 edit.keys.forEach((k,i)=>{
  const block=node('div','dapi-keyedit');
  const radio=node('input','dapi-radio');radio.type='radio';radio.name='dapi-key-select';radio.checked=edit.selected===k.id;radio.addEventListener('change',()=>{edit.selected=k.id;invalidate();});
  const lbl=textInput(k.label,'密钥备注');lbl.setAttribute('aria-label','密钥 '+(i+1)+' 的备注');lbl.addEventListener('input',()=>k.label=lbl.value);
  const secret=textInput(k.value,'输入密钥','password');secret.setAttribute('aria-label','密钥 '+(i+1));secret.addEventListener('input',()=>{k.value=secret.value;k.nativeId='';invalidate();});
  const eye=iconButton('显示密钥','eye',()=>{secret.type=secret.type==='password'?'text':'password';eye.replaceChildren(icon(secret.type==='text'?'hide':'eye'));});
  block.append(row(radio,lbl,iconButton('移除此密钥','trash',()=>{edit.keys=edit.keys.filter(x=>x!==k);if(edit.selected===k.id)edit.selected=edit.keys[0]?.id||'';render();})),row(secret,eye));form.append(block);
 });
 probe=renderProbe(()=>edit,{onModel:v=>{edit.model=v;model.value=v;}});form.append(probe.node);
 const buttons=row(button('取消','arrow',()=>{edit=null;screen='list';render();}),button('保存','check',()=>run(async()=>{
  const p=cleanProfile(edit),next=structuredClone(data);const i=next.profiles.findIndex(x=>x.id===p.id);if(i<0)next.profiles.push(p);else next.profiles[i]=p;
  await commit(next);edit=null;screen='list';render();notice('配置已保存');scheduleReconcile();
 }),'dapi-primary'));form.append(buttons);
 if(editOriginal)form.append(button('删除此配置','trash',()=>run(async()=>{if(!confirm('删除此配置及本地密钥？酒馆原生已保存的密钥不会被删除。'))return;await commit({profiles:data.profiles.filter(p=>p.id!==editOriginal)});edit=null;screen='list';render();notice('配置已删除');}),'dapi-danger'));
}
function renderImport(){
 body.append(section('导入配置','支持 New API'),node('p','dapi-fine','在 API 站点复制连接信息，然后粘贴下方。解析只在本地进行，确认后才保存或测试。'));
 const box=node('div','dapi-card dapi-import-box');
 const area=node('textarea','dapi-input dapi-paste-input');
 area.placeholder='{"_type":"newapi_channel_conn","key":"sk-…","url":"https://example.com"}';
 area.setAttribute('aria-label','连接信息 JSON');area.autocomplete='off';area.spellcheck=false;area.rows=4;area.maxLength=64000;
 box.append(field('粘贴连接信息',area),row(button('从剪贴板粘贴','clipboard',async()=>{if(!navigator.clipboard?.readText)throw Error('浏览器不支持读取剪贴板，请长按输入框手动粘贴');try{area.value=await navigator.clipboard.readText();}catch{throw Error('未获剪贴板权限，请手动粘贴');}}),button('识别并预填','check',()=>{const parsed=parseConnectionInfo(area.value);area.value='';openEdit(parsed);notice('已识别地址和密钥，确认资料后可测试');},'dapi-primary')));
 body.append(box,section('其他导入方式'));
 const group=node('div','dapi-settings');
 group.append(setting('读取当前酒馆连接','只读取地址、来源和模型',button('读取','scan',()=>{openEdit(currentProfile());notice('已读取当前地址与模型，密钥需手动补填');},'dapi-small')),setting('导入旧管理器','复制可识别的配置及可读密钥',button('导入','download',importLegacy,'dapi-small')),setting('恢复备份','支持普通及旧加密备份',button('恢复','upload',importBackup,'dapi-small')));
 body.append(group);
}
function renderTest(){
 const p=data.profiles.find(x=>x.id===testProfile);
 if(!p){screen='list';render();return;}
 body.append(section('连接测试',p.name),node('p','dapi-fine','独立测试不会切换酒馆当前站点，也不会发送现有聊天记录。'));
 const probe=renderProbe(()=>data.profiles.find(x=>x.id===testProfile)||p);
 body.append(probe.node,button('返回列表','arrow',goList));
}
function renderProbe(getProfile,{onModel}={}){
 const element=node('section','dapi-probe');
 const title=node('div','dapi-probe-heading');title.append(icon('pulse'),node('strong','','连接测试'));element.append(title,node('p','dapi-fine','获取模型列表无需生成消息；发送测试仅发送一条短消息，可能消耗少量额度。'));
 const result=node('div','dapi-probe-result');result.hidden=true;result.setAttribute('role','status');
 const modelInput=textInput(getProfile()?.model||'','输入或选择模型 ID');
 modelInput.setAttribute('aria-label','测试模型 ID');
 const models=select([['','从模型列表选择']],'');models.setAttribute('aria-label','测试可用模型');models.hidden=true;
 let transport='server',revision=0,working=false;
 const showResult=(kind,head,detail='')=>{result.hidden=false;result.dataset.kind=kind;result.replaceChildren(node('strong','',head));if(detail)result.append(node('p','',detail));};
 const setModel=v=>{modelInput.value=v||'';if(onModel)onModel(v||'');};
 models.addEventListener('change',()=>{if(models.value)setModel(models.value);});
 modelInput.addEventListener('input',()=>{if(onModel)onModel(modelInput.value);});
 const buttons=row();
 const check=button('检测连接','pulse',()=>runProbe(false),'dapi-primary');
 const generate=button('发送测试','plug',()=>runProbe(true),'dapi-small');
 buttons.append(check,generate);
 element.append(buttons,field('测试模型',modelInput),models,result);
 function invalidate(){revision++;transport='server';models.hidden=true;models.replaceChildren();result.hidden=true;}
 async function runProbe(generateMessage){
  if(working||probeBusy)return;
  const p=getProfile(),k=p?.keys.find(x=>x.id===p.selected)||p?.keys[0];
  let endpoint;
  try{endpoint=probeTarget(p);if(!k?.value)throw Error('请先添加并选择一把密钥');}
  catch(e){showResult('error','无法测试',e.message);return;}
  if(new URL(endpoint).protocol==='http:'&&!confirm('此地址使用 HTTP，密钥可能明文传输。仅在可信网络继续。'))return;
  const model=modelInput.value.trim()||p.model;
  if(generateMessage&&!model){showResult('error','请先选择模型','可先检测连接获取可用模型。');return;}
  if(generateMessage&&!confirm('将向当前站点发送一条极短的测试消息，可能产生少量额度费用。继续？'))return;
  working=true;probeBusy=true;check.disabled=generate.disabled=true;
  const stamp=++revision;
  showResult('pending',generateMessage?'正在发送测试…':'正在获取模型列表…','请稍候；测试不会修改当前酒馆连接。');
  try{
   if(generateMessage){
    const r=await probeGenerate(structuredClone(p),structuredClone(k),model,{via:transport});
    if(stamp!==revision)return;
    showResult(r.hasText?'success':'warning',r.hasText?'模型回复成功':'模型已返回响应，但没有文本',r.ms+' ms · '+(r.via==='server'?'酒馆后端':'浏览器直连')+(r.hasText?' · 回复：'+r.text:r.finish?' · '+r.finish:''));
   }else{
    const r=await probeModels(structuredClone(p),structuredClone(k));if(stamp!==revision)return;
    transport=r.via;models.replaceChildren();const blank=node('option','','从 '+r.models.length+' 个模型中选择');blank.value='';models.append(blank);
    for(const m of r.models){const opt=node('option','',m);opt.value=m;models.append(opt);}
    models.hidden=!r.models.length;
    if(modelInput.value&&r.models.includes(modelInput.value))models.value=modelInput.value;
    showResult(r.models.length?'success':'warning',r.models.length?'模型列表获取成功':'接口可访问，但模型列表为空',r.models.length+' 个模型 · '+r.ms+' ms · '+(r.via==='server'?'酒馆后端':'浏览器直连')+'。可任选一个模型进行发送测试。');
   }
  }catch(e){if(stamp===revision)showResult('error',generateMessage?'发送测试失败':'连接检测失败',e.message||'接口返回未知错误');}
  finally{working=false;probeBusy=false;check.disabled=generate.disabled=false;}
 }
 return {node:element,invalidate,syncModel:v=>{modelInput.value=v||'';}};
}

function setting(title,desc,control,ico){const n=node('div','dapi-setting');const info=node('div','dapi-setting-info');info.append(node('strong','',title),node('small','dapi-muted',desc));if(ico){const badge=node('span','dapi-setting-icon');badge.append(icon(ico));n.append(badge);}n.append(info,control);return n;}
function switchControl(label,value,fn){const toggle=node('input','dapi-switch');toggle.type='checkbox';toggle.checked=value;toggle.setAttribute('aria-label',label);toggle.addEventListener('change',()=>fn(toggle.checked));return toggle;}
function generating(){const ctx=globalThis.SillyTavern?.getContext?.();return (typeof ctx?.isGenerating==='function'&&ctx.isGenerating())||document.body.classList.contains('generating')||!!document.getElementById('mes_stop')?.offsetParent;}
function renderUpdater(){
 const box=node('div','dapi-update-card');
 const title=row(node('span','dapi-update-icon'),node('div','dapi-update-heading'));title.classList.add('dapi-update-info');title.firstChild.append(icon('refresh'));title.lastChild.append(node('strong','','墨钥'),node('span','dapi-muted','版本 '+APP_VERSION));
 const status=node('div','dapi-update-status');status.setAttribute('role','status');
 const action=button('检查并更新','refresh',()=>handleUpdate(),'dapi-primary dapi-update-action');
 const draw=()=>{status.textContent=updateState.message;status.dataset.kind=updateState.kind;action.disabled=updateState.checking;action.replaceChildren(icon(updateState.checking?'spinner':updateState.ready?'refresh':'download'),node('span','',updateState.checking?'请稍候':updateState.ready?'刷新启用':'检查并更新'));action.setAttribute('aria-label',updateState.ready?'刷新启用':'检查并更新');};
 const top=row(title,action);top.classList.add('dapi-update-top');box.append(top,status,node('p','dapi-fine','仅更新官方 Git 安装，不修改其他插件或密钥库。'));
 currentUpdateDraw=draw;draw();
 async function handleUpdate(){
  if(updateState.checking)return;
  if(updateState.ready){if(generating())return notice('请等待当前回复生成完成后再刷新',true);await saveQueue;if(confirm('刷新页面启用新版？本地配置将保留。'))location.reload();return;}
  if(generating())return notice('请等待当前回复生成结束再检查更新',true);
  updateState={kind:'pending',message:'正在检查 GitHub…',checking:true,ready:false};draw();
  try{
   const info=await checkExtensionUpdate();
   if(info.upToDate){
    const version=await diskVersion();const needsReload=!!version&&version!==APP_VERSION;
    updateState={kind:'success',message:needsReload?'已下载 v'+version+'，刷新后启用':'当前已是最新版本 · '+info.commit,checking:false,ready:needsReload};
   }else{
    updateState.message='发现更新，等待确认';draw();
    if(!opened||screen!=='settings'){updateState={kind:'idle',message:'发现新版本，返回设置再次检查即可更新',checking:false,ready:false};return;}
    if(generating()||!confirm('发现墨钥的新版本。是否更新？不会删除密钥库或其他扩展。')){updateState={kind:'idle',message:'已取消更新',checking:false,ready:false};draw();return;}
    updateState.message='正在下载并更新…';draw();
    const result=await updateExtension(info);const version=await diskVersion();
    updateState=result.upToDate&&version===APP_VERSION?{kind:'success',message:'当前已是最新版本 · '+result.commit,checking:false,ready:false}:{kind:'success',message:version?'已下载 v'+version+' · '+result.commit:'更新已完成 · '+result.commit,checking:false,ready:true};
   }
  }catch(e){updateState={kind:'error',message:e.message||'检查或更新失败，请使用酒馆管理扩展重试',checking:false,ready:false};}
  finally{draw();if(currentUpdateDraw!==draw)currentUpdateDraw?.();}
 }
 return box;
}
function renderSettings(){
 body.append(section('设置','墨钥 '+APP_VERSION),renderUpdater(),node('div','dapi-group-label','外观与交互'));
 const box=node('div','dapi-settings');
 const themes=select([['auto','跟随系统'],['light','日间'],['dark','夜间']],prefs.theme);themes.addEventListener('change',()=>{setPrefs({theme:themes.value});render();});
 const floating=switchControl('悬浮入口',prefs.floating,v=>setPrefs({floating:v}));
 const quickSwitch=switchControl('输入框快捷按钮',prefs.quick,v=>setPrefs({quick:v}));
 const navSwitch=switchControl('移动端点当前页导航关窗',prefs.mobileNavClose,v=>setPrefs({mobileNavClose:v}));
 box.append(setting('外观','浅色 / 石墨深灰',themes,'moon'),setting('移动端点当前页导航关窗','再次点击当前导航即可收起；怕误触可关闭',navSwitch,'hand'),setting('悬浮入口','隐藏后仍可由魔棒打开',floating,'target'),setting('输入框快捷按钮','点 API 输入框附近的小钥匙',quickSwitch,'key'),setting('手动填入','给其他插件选择地址或密钥',button('选择','target',()=>startPick(),'dapi-small'),'clipboard'));
 body.append(box,node('div','dapi-group-label','本地存储与备份'));
 const backup=node('div','dapi-settings');backup.append(setting('导出备份','普通 JSON，含明文密钥',button('导出','download',exportBackup,'dapi-small'),'download'),setting('导出加密备份','可选，仅备份文件需要密码',button('加密导出','lock',exportEncryptedBackup,'dapi-small'),'lock'),setting('恢复备份','支持旧加密备份，替换前会确认',button('恢复','upload',importBackup,'dapi-small'),'upload'));
 body.append(backup,node('p','dapi-fine','免密码模式：配置和密钥仅保存在当前浏览器，不加密。清除网站数据或换浏览器前请备份。只安装可信扩展，勿分享含密钥的文件。'));
}
async function importLegacy(){
 await run(async()=>{
  const old=globalThis.SillyTavern?.getContext?.().extensionSettings?.apiVault?.profiles;
  if(!Array.isArray(old)||!old.length)throw Error('未找到旧版通用钥匙 API 管理器配置');
  if(!confirm('将旧管理器中已有的配置及可用密钥复制到墨钥本地存档？不会修改原管理器，也不会请求显示酒馆隐藏的密钥。'))return;
  const result=importLegacyRows(old),next=structuredClone(data);
  const sig=p=>JSON.stringify([p.name,p.source,p.mode,p.url,p.model,p.note,p.keys.map(k=>[k.label,k.value])]);
  const seen=new Set(next.profiles.map(sig));let count=0;
  for(const p of result.profiles){if(next.profiles.length>=300)break;const signature=sig(p);if(!seen.has(signature)){seen.add(signature);next.profiles.push(p);count++;}}
  await commit(next);screen='list';render();notice('导入 '+count+' 项；无法识别来源的配置保留为手动，跳过 '+result.skipped+' 项');
 });
}
function downloadBackup(content,filename){
 const a=node('a');const object=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}));a.href=object;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(object),1000);notice('已导出备份');
}
function backupData(){
 if(!data)throw Error('没有可导出的存档');
 const snapshot=structuredClone(data);
 snapshot.profiles.forEach(p=>p.keys.forEach(k=>k.nativeId=''));
 return snapshot;
}
async function exportBackup(){
 await saveQueue.catch(()=>{});
 if(!confirm('普通备份包含明文 API 密钥，请勿分享。确定导出？'))return;
 downloadBackup(localEnvelope(backupData()),'墨钥-本地备份.json');
}
async function exportEncryptedBackup(){
 await saveQueue.catch(()=>{});
 if(!globalThis.crypto?.subtle)throw Error('加密备份需要 HTTPS 或 localhost，可选择普通备份');
 const pass=prompt('设置此备份文件的密码（至少 8 位，不影响日常免密码使用）');
 if(pass===null)return;if(pass.length<8)throw Error('备份密码至少 8 位');
 if(prompt('再次输入备份密码')!==pass)throw Error('两次密码不一致或已取消');
 const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pass,salt);
 downloadBackup(await seal(backupData(),key,salt),'墨钥-加密备份.json');
}
function importBackup(){
 const picker=node('input');picker.type='file';picker.accept='.json,application/json';picker.addEventListener('change',()=>run(async()=>{
  const file=picker.files[0];if(!file)return;if(file.size>32e6)throw Error('备份过大');
  const result=await readBackup(await file.text(),()=>prompt('请输入原加密备份密码'));
  if(!result)return;
  if((localGet(storeKey)!==null||data?.profiles.length||vaultState?.kind==='error')&&!confirm('确认替换当前本地存档？建议先备份。恢复的数据将免密码保存。'))return;
  result.profiles.forEach(p=>p.keys.forEach(k=>k.nativeId=''));
  const raw=JSON.stringify(localEnvelope(result));localSet(storeKey,raw);
  data=result;vaultState={kind:'local',raw};screen='list';search='';activeProfile='';failedProfile='';expandedProfile='';testProfile='';render();notice('备份已恢复，以后无需密码');
 }).catch(e=>notice(e.message||'无法读取备份',true)));picker.click();
}
let preferredFill='';
function startPick(profileId=''){if(!data)return;preferredFill=profileId;picking=true;opened=false;edit=null;body.replaceChildren();syncVisibility();bar.hidden=false;bar.replaceChildren(icon('target'),node('span','','点击要填入的 API 地址或密钥输入框'),iconButton('取消选择','close',cancelPick));}
function cancelPick(){picking=false;bar.hidden=true;pickTarget=null;show();}
function handlePick(e){if(!picking)return;const target=e.target,info=candidate(target);if(!info)return;e.preventDefault();e.stopImmediatePropagation();picking=false;bar.hidden=true;pickTarget={target,...info};opened=true;screen='fill';syncVisibility();render();animateIn();}
function renderFill(){
 if(!pickTarget){screen='list';render();return;}
 body.append(section('填入输入框',pickTarget.kind==='key'?'密钥':'地址'),node('p','dapi-fine','将写入：'+pickTarget.label+'。确认目标插件可信后再填入。'));
 const profiles=data.profiles.filter(p=>pickTarget.kind==='url'?p.url:p.keys.length);
 if(preferredFill)profiles.sort((a,b)=>Number(b.id===preferredFill)-Number(a.id===preferredFill));
 if(!profiles.length)body.append(node('p','dapi-muted','没有可用内容'));
 for(const p of profiles){
  const c=node('div','dapi-card');c.append(node('h3','',p.name));
  if(pickTarget.kind==='url')c.append(button(p.url,'target',()=>performFill(p.url),'dapi-primary'));
  else for(const k of p.keys)c.append(button(k.label+' · '+mask(k.value),'key',()=>performFill(k.value),'dapi-primary'));
  body.append(c);
 }
 body.append(button('取消','arrow',()=>{pickTarget=null;screen='list';render();}));
}
function performFill(value){if(!pickTarget)return;fillInput(pickTarget.target,value);pickTarget=null;close(false);notice('已填入指定输入框');}
function installMenu(){
 const target=q('#extensionsMenu');if(!target||q('#dapi-menu-item'))return;
 menu=node('div','list-group-item flex-container flexGap5');menu.id='dapi-menu-item';menu.tabIndex=0;menu.setAttribute('role','button');menu.append(icon('key'),node('span','','墨钥 · API 管理器'));menu.addEventListener('click',toggle);menu.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});target.append(menu);const b=q('#extensionsMenuButton');if(b)b.style.display='flex';
}
async function init(){
 if(q('#dapi-root'))return;
 try{const mod=await import('../../../user.js');const handle=mod.getCurrentUserHandle?.();if(handle)storeKey=NS+'-'+handle,settingsKey=storeKey+'-prefs';}catch{}
 try{const saved=JSON.parse(localGet(settingsKey)||'{}');prefs={theme:['auto','light','dark'].includes(saved.theme)?saved.theme:'auto',floating:saved.floating!==false,quick:saved.quick!==false,mobileNavClose:saved.mobileNavClose!==false};}catch{}
 loadVault();screen=data?'list':'locked';
 root=node('div');root.id='dapi-root';
 panel=node('section','dapi-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','墨钥 API 管理器');header=node('header','dapi-header');body=node('main','dapi-body');footer=node('footer','dapi-footer');panel.append(header,body,footer);
 launcher=iconButton('打开墨钥 API 管理器','key',toggle,'dapi-launcher');bar=node('div','dapi-pickbar');bar.hidden=true;toast=node('div','dapi-toast');toast.setAttribute('role','status');toast.hidden=true;
 quick=iconButton('填入此 API 输入框','key',()=>{if(!data){show();notice('请先完成旧数据迁移或恢复存档，再点输入框');return;}if(!quickTarget?.target.isConnected)throw Error('输入框已失效');pickTarget=quickTarget;opened=true;screen='fill';syncVisibility();render();animateIn();},'dapi-quick');quick.hidden=true;quick.addEventListener('pointerdown',e=>e.preventDefault());
 root.append(panel,launcher,bar,toast,quick);document.body.append(root);theme();syncVisibility();installMenu();
 matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{theme();if(opened)render();});
 // No permanent observer: this is a bounded retry for the asynchronous wand menu.
 let tries=0;const timer=setInterval(()=>{installMenu();if(q('#dapi-menu-item')||++tries>20)clearInterval(timer);},350);
 const ctx=globalThis.SillyTavern?.getContext?.();
 for(const t of ['ONLINE_STATUS_CHANGED','CHATCOMPLETION_SOURCE_CHANGED','MAIN_API_CHANGED','SECRET_ROTATED','SECRET_WRITTEN','SECRET_DELETED']){const event=ctx?.eventTypes?.[t];if(event)ctx.eventSource?.on?.(event,scheduleReconcile);}
 document.addEventListener('click',handlePick,true);
 document.addEventListener('focusin',e=>{if(!prefs.quick||opened||picking)return;const info=candidate(e.target);if(!info){if(!quick.contains(e.target))quick.hidden=true;return;}const rect=e.target.getBoundingClientRect();quickTarget={target:e.target,...info};quick.style.left=Math.max(4,Math.min(innerWidth-42,rect.right-38))+'px';quick.style.top=Math.max(4,Math.min(innerHeight-42,rect.top-39))+'px';quick.hidden=false;});
 document.addEventListener('focusout',e=>{if(e.target===quickTarget?.target&&e.relatedTarget!==quick&&!quick.contains(e.relatedTarget))quick.hidden=true;});
 window.addEventListener('resize',()=>quick.hidden=true,{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking){e.preventDefault();cancelPick();}else if(e.key==='Escape'&&opened){e.preventDefault();close();}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
