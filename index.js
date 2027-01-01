import {SOURCES,id,cleanProfile,cleanData,derive,seal,openEnvelope,validateEnvelope,mask,importLegacyRows} from './core.js';
import {currentProfile,applyProfile,candidate,fillInput} from './adapter.js';

const NS='dot_api_manager_v1';
const q=(s,base=document)=>base.querySelector(s);
const node=(tag,css,text)=>{const n=document.createElement(tag);if(css)n.className=css;if(text!==undefined)n.textContent=text;return n;};
const I={key:'fa-key',plus:'fa-plus',search:'fa-magnifying-glass',moon:'fa-moon',sun:'fa-sun',settings:'fa-gear',box:'fa-box-archive',lock:'fa-lock',unlock:'fa-lock-open',close:'fa-xmark',edit:'fa-pen',check:'fa-check',eye:'fa-eye',hide:'fa-eye-slash',trash:'fa-trash',copy:'fa-copy',plug:'fa-plug',arrow:'fa-arrow-left',download:'fa-download',upload:'fa-upload',target:'fa-crosshairs',scan:'fa-file-import',swap:'fa-right-left',chevron:'fa-chevron-right',down:'fa-chevron-down',folder:'fa-folder'};
function icon(name){const n=node('i','fa-solid '+I[name]);n.setAttribute('aria-hidden','true');return n;}
function button(label,ico,fn,cls=''){const n=node('button','dapi-btn '+cls);n.type='button';if(ico)n.append(icon(ico));if(label)n.append(node('span','',label));n.setAttribute('aria-label',label||ico);n.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();Promise.resolve().then(fn).catch(err=>notice(err?.message||'操作未完成',true));});return n;}
function iconButton(label,ico,fn,cls=''){const n=button('',ico,fn,'dapi-icon '+cls);n.setAttribute('aria-label',label);n.title=label;return n;}
function field(label,input,tip){const n=node('label','dapi-field');n.append(node('span','dapi-label',label),input);if(tip)n.append(node('small','dapi-muted',tip));return n;}
function textInput(value='',placeholder='',type='text'){const n=node('input','dapi-input');n.type=type;n.value=value;n.placeholder=placeholder;n.autocomplete='off';n.spellcheck=false;return n;}
function select(options,value){const n=node('select','dapi-input');for(const [v,label] of options){const o=node('option','',label);o.value=v;n.append(o);}n.value=value;return n;}
function row(...items){const n=node('div','dapi-row');n.append(...items);return n;}
let root,panel,body,header,footer,bar,launcher,menu,toast,quick,quickTarget,storeKey=NS,settingsKey=NS+'-prefs';
let opened=false,busy=false,screen='list',search='',data=null,key=null,salt=null,sessionOnly=false,edit=null,editOriginal=null,pickTarget=null,picking=false,activeProfile='',expandedProfile='',focusBefore=null,saveQueue=Promise.resolve(),lastNoticeTimer;
let prefs={theme:'auto',floating:true,quick:true};
const localGet=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const localSet=(k,v)=>{try{localStorage.setItem(k,v);}catch{throw Error('浏览器存储不可用或空间不足');}};
function envelope(){const val=localGet(storeKey);if(!val)return null;try{return validateEnvelope(JSON.parse(val));}catch{throw Error('本地加密文件损坏，请从已保存的备份恢复');}}
function notice(msg,error=false){if(!toast)return;toast.textContent=msg;toast.dataset.error=String(error);toast.hidden=false;clearTimeout(lastNoticeTimer);lastNoticeTimer=setTimeout(()=>toast.hidden=true,4500);}
function setPrefs(next){prefs={...prefs,...next};localSet(settingsKey,JSON.stringify(prefs));theme();syncVisibility();}
function theme(){root.dataset.theme=prefs.theme==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):prefs.theme;}
function syncVisibility(){if(quick)quick.hidden=true;panel.hidden=!opened;launcher.hidden=opened||!prefs.floating||picking;launcher.setAttribute('aria-expanded',String(opened));if(menu)menu.classList.toggle('dapi-selected',opened);root.classList.toggle('dapi-open',opened);}
function show(view=screen==='locked'?'list':screen){if(!opened)focusBefore=document.activeElement;opened=true;screen=data?view:'locked';syncVisibility();render();}
function close(){if(busy)return;opened=false;if(screen==='list')expandedProfile='';if(screen==='fill'){screen='list';pickTarget=null;}picking=false;body.replaceChildren();syncVisibility();if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});}
function toggle(){opened?close():show();}
function lock(){if(busy)return;data=null;key=null;salt=null;edit=null;pickTarget=null;quickTarget=null;editOriginal=null;sessionOnly=false;search='';activeProfile='';expandedProfile='';screen='locked';render();}
async function persist(){
 if(sessionOnly)return;
 if(!key||!salt||!data)throw Error('管理器尚未解锁');
 const snapshot=structuredClone(data),k=key,s=salt;
 const task=saveQueue.catch(()=>{}).then(async()=>{const out=await seal(snapshot,k,s);localSet(storeKey,JSON.stringify(out));});
 saveQueue=task;await task;
}
async function commit(next){const previous=data;data=next;try{await persist();}catch(e){data=previous;throw e;}}
async function run(fn){if(busy)return;busy=true;root.classList.add('dapi-busy');try{await fn();}finally{busy=false;root.classList.remove('dapi-busy');}}
function render(){
 if(!opened)return;body.replaceChildren();header.replaceChildren();footer.replaceChildren();
 const title=node('div','dapi-brand');title.append(node('div','dapi-mark'),node('div','dapi-wordmark','墨钥'),node('span','dapi-caption','API 管理器'));
 header.append(title);if(data&&screen!=='list')header.append(iconButton('返回列表','arrow',()=>{if(screen==='edit'&&!confirm('返回列表会丢弃本次未保存改动，确定？'))return;screen='list';edit=null;pickTarget=null;render();}));header.append(iconButton('主题切换',root.dataset.theme==='dark'?'sun':'moon',()=>{setPrefs({theme:root.dataset.theme==='dark'?'light':'dark'});render();}),iconButton('关闭','close',close));
 if(screen==='locked'||!data)renderLocked();
 else if(screen==='edit')renderEdit();
 else if(screen==='settings')renderSettings();
 else if(screen==='fill')renderFill();
 else renderList();
 const nav=(label,ico,fn,sel=false)=>button(label,ico,fn,'dapi-nav'+(sel?' is-current':''));
 footer.append(nav('管理器','key',()=>{close();},screen==='list'||screen==='locked'),nav('新增','plus',()=>data?openEdit():notice('请先解锁'),screen==='edit'),nav('填入','target',()=>data?startPick():notice('请先解锁'),screen==='fill'),nav('设置','settings',()=>{if(!data){notice('请先解锁');return;}screen='settings';render();},screen==='settings'));
}
function renderLocked(){
 let env=null;try{env=envelope();}catch(e){notice(e.message,true);}
 const box=node('div','dapi-lockbox');const emblem=node('div','dapi-lockmark');emblem.append(icon('lock'));box.append(emblem,node('h2','',env?'欢迎回来':'建立你的密钥库'),node('p','dapi-muted',env?'输入主密码以解锁。':'主密码用于加密保存在本浏览器的配置，不会上传。'));
 const pass=textInput('','至少 8 位','password');pass.autocomplete='new-password';box.append(field('主密码',pass));const again=env?null:textInput('','再输入一次','password');if(again){again.autocomplete='new-password';box.append(field('确认主密码',again));}
 const go=button(env?'解锁':'创建密钥库','unlock',()=>run(async()=>{
  const value=pass.value;if(again&&value!==again.value)throw Error('两次密码不一致');pass.value='';if(again)again.value='';
  if(!value||(!env&&value.length<8))throw Error('请输入至少 8 位的主密码');
  if(!globalThis.crypto?.subtle)throw Error('当前页面不能加密，请使用 HTTPS / localhost 或临时模式');
  if(env){const result=await openEnvelope(env,value);data=result.data;key=result.key;salt=result.salt;}
  else{if(localGet(storeKey))throw Error('密钥库已存在或损坏，请先恢复备份');salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(value,salt);data={profiles:[]};try{await persist();}catch(e){data=null;key=null;salt=null;throw e;}}
  sessionOnly=false;screen='list';render();
 }), 'dapi-primary');box.append(go);pass.addEventListener('keydown',e=>{if(e.key==='Enter')go.click();});
 if(!env)box.append(button('仅本次使用（不保存）',null,()=>{data={profiles:[]};sessionOnly=true;screen='list';render();},'dapi-quiet'));
 const restore=button('恢复加密备份','upload',()=>importBackup());box.append(restore,node('p','dapi-fine','忘记主密码无法解密。请妥善保管加密备份。'));
 body.append(box);
}
function section(title,sub){const n=node('div','dapi-section-title');n.append(node('h2','',title));if(sub)n.append(node('span','dapi-muted',sub));return n;}
function renderList(){
 body.append(section('我的 API',data.profiles.length+' 个配置'+(sessionOnly?' · 临时':' · 已解锁')));
 const controls=node('div','dapi-search');controls.append(icon('search'));const input=textInput(search,'搜索名称、地址、模型或备注');controls.append(input);body.append(controls);
 const list=node('div','dapi-list');body.append(list);
 function results(){
  list.replaceChildren();const term=search.toLowerCase();
  const matches=data.profiles.filter(p=>[p.name,p.url,p.model,p.note,SOURCES[p.source]?.label,...p.keys.map(k=>k.label)].join(' ').toLowerCase().includes(term));
  if(!matches.length){const blank=node('div','dapi-empty');blank.append(icon('folder'),node('h3','',term?'没有匹配配置':'还没有 API 配置'),node('p','dapi-muted',term?'试试其他关键词':'添加一个地址，集中管理多把密钥。'),button(term?'清除搜索':'新建配置',term?null:'plus',()=>{if(term){search='';input.value='';results();}else openEdit();},'dapi-primary'));list.append(blank);}
  for(const p of matches)list.append(card(p));
 }
 input.addEventListener('input',()=>{search=input.value;results();});results();
 const actions=node('div','dapi-inline-actions');actions.append(button('读取连接','scan',()=>{const p=currentProfile();openEdit(p);notice('已读取当前地址与模型，密钥需手动补填');}),button('新增配置','plus',()=>openEdit()),button('导入旧库','download',importLegacy));body.append(actions);
}
function redrawList(){
 const top=body.scrollTop;
 render();
 body.scrollTop=top;
}
function card(p){
 const expanded=expandedProfile===p.id;
 const n=node('article','dapi-card dapi-compact-card'+(expanded?' is-expanded':''));
 const head=node('div','dapi-compact-head');
 const toggle=button(p.name,expanded?'down':'chevron',()=>{
  expandedProfile=expanded?'':p.id;redrawList();
 },'dapi-card-toggle');
 toggle.title=p.name;toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-controls','dapi-details-'+p.id);
 head.append(toggle);
 if(p.source!=='manual')head.append(button('连接','plug',()=>run(async()=>{await connect(p.id);redrawList();}),'dapi-primary dapi-compact-connect'));
 else head.append(button('填入','target',()=>startPick(p.id),'dapi-primary dapi-compact-connect'));
 n.append(head);
 // No sensitive detail or key selection DOM is built until the user expands the row.
 if(!expanded)return n;
 const details=node('div','dapi-card-details');details.id='dapi-details-'+p.id;
 const meta=row(node('span','dapi-muted',SOURCES[p.source].label+(p.mode==='proxy'?' · 反向代理':'')),iconButton('编辑 '+p.name,'edit',()=>openEdit(p)));
 meta.classList.add('dapi-detail-meta');details.append(meta);
 if(p.url)details.append(node('div','dapi-endpoint',p.url));
 if(p.model)details.append(node('div','dapi-model',p.model));
 if(p.note)details.append(node('p','dapi-note',p.note));
 const selected=p.keys.find(k=>k.id===p.selected);
 const keyRow=node('div','dapi-keyrow');
 if(p.keys.length){
  const picker=select(p.keys.map(k=>[k.id,k.label+' · '+mask(k.value)]),p.selected);picker.setAttribute('aria-label','选择 '+p.name+' 的密钥');
  picker.addEventListener('change',()=>run(async()=>{const next=structuredClone(data);next.profiles.find(x=>x.id===p.id).selected=picker.value;await commit(next);redrawList();}).catch(e=>{notice(e.message,true);redrawList();}));
  keyRow.append(icon('key'),picker);
 }else keyRow.append(icon('key'),node('span','dapi-muted','未添加密钥'));
 details.append(keyRow);
 const actions=row(button('复制地址','copy',()=>{if(!p.url)throw Error('此配置没有自定义地址');return copy(p.url);},'dapi-small'),button('复制密钥','copy',()=>{if(!selected)throw Error('请先添加密钥');return copy(selected.value);},'dapi-small'));
 if(activeProfile===p.id)actions.append(node('span','dapi-tag','最近提交'));
 details.append(actions);n.append(details);
 return n;
}
async function copy(value){if(!navigator.clipboard?.writeText)throw Error('当前浏览器不允许剪贴板，请使用填入功能');await navigator.clipboard.writeText(value);notice('已复制，剪贴板可能被其他应用读取');}
async function connect(pid){
 const p=data.profiles.find(x=>x.id===pid);if(!p)throw Error('配置不存在');
 const selected=p.keys.find(k=>k.id===p.selected);
 const msg=await applyProfile(p,selected,{beforeConnect:persist});activeProfile=pid;notice(msg);
}
function openEdit(p){
 editOriginal=p?.id&&data.profiles.some(x=>x.id===p.id)?p.id:null;
 edit=p?structuredClone(p):{id:id(),name:'',source:'custom',mode:'custom',url:'',model:'',note:'',keys:[],selected:''};
 edit.id ||= id();screen='edit';render();
}
function renderEdit(){
 body.append(section(editOriginal?'编辑配置':'新增配置','信息仅在解锁后显示'));
 const form=node('div','dapi-form');body.append(form);
 const name=textInput(edit.name,'例如：GG 公益站');const source=select(Object.entries(SOURCES).map(([v,c])=>[v,c.label]),edit.source);
 const mode=select([['direct','官方直连'],['proxy','反向代理']],edit.mode);
 const url=textInput(edit.url,'https://example.com/v1','url'),model=textInput(edit.model,'例如：gemini-2.5-pro'),note=textInput(edit.note,'用途、额度或备注（可选）');
 const bind=(input,prop)=>input.addEventListener('input',()=>edit[prop]=input.value);
 bind(name,'name');bind(url,'url');bind(model,'model');bind(note,'note');
 form.append(field('名称',name),field('来源',source));
 const modeField=field('连接方式',mode),urlField=field('API 地址',url,'按服务商要求填写根地址；不要填写 /chat/completions。');
 form.append(modeField,urlField,field('模型 ID',model),field('备注',note));
 const update=()=>{const cfg=SOURCES[edit.source];modeField.hidden=!cfg.proxy;urlField.hidden=edit.mode==='direct';mode.value=edit.mode;};
 source.addEventListener('change',()=>{edit.source=source.value;edit.mode=source.value==='custom'?'custom':source.value==='manual'?'manual':'direct';edit.model='';model.value='';edit.keys=edit.keys.map(k=>({...k,nativeId:''}));update();});
 mode.addEventListener('change',()=>{edit.mode=mode.value;update();});update();
 const keyTitle=row(section('密钥',edit.keys.length+' 把'),button('添加','plus',()=>{edit.keys.push({id:id(),label:'密钥 '+(edit.keys.length+1),value:'',nativeId:''});if(!edit.selected)edit.selected=edit.keys.at(-1).id;render();},'dapi-small'));form.append(keyTitle);
 if(!edit.keys.length)form.append(node('p','dapi-muted','可添加多把密钥及备注。反向代理的密钥为代理密码。'));
 edit.keys.forEach((k,i)=>{
  const block=node('div','dapi-keyedit');
  const radio=node('input','dapi-radio');radio.type='radio';radio.name='dapi-key-select';radio.checked=edit.selected===k.id;radio.addEventListener('change',()=>edit.selected=k.id);
  const lbl=textInput(k.label,'密钥备注');lbl.setAttribute('aria-label','密钥 '+(i+1)+' 的备注');lbl.addEventListener('input',()=>k.label=lbl.value);
  const secret=textInput(k.value,'输入密钥','password');secret.setAttribute('aria-label','密钥 '+(i+1));secret.addEventListener('input',()=>{k.value=secret.value;k.nativeId='';});
  const eye=iconButton('显示密钥','eye',()=>{secret.type=secret.type==='password'?'text':'password';eye.replaceChildren(icon(secret.type==='text'?'hide':'eye'));});
  block.append(row(radio,lbl,iconButton('移除此密钥','trash',()=>{edit.keys=edit.keys.filter(x=>x!==k);if(edit.selected===k.id)edit.selected=edit.keys[0]?.id||'';render();})),row(secret,eye));form.append(block);
 });
 const buttons=row(button('取消','arrow',()=>{edit=null;screen='list';render();}),button('保存','check',()=>run(async()=>{
  const p=cleanProfile(edit),next=structuredClone(data);const i=next.profiles.findIndex(x=>x.id===p.id);if(i<0)next.profiles.push(p);else next.profiles[i]=p;
  await commit(next);edit=null;screen='list';render();notice('配置已保存');
 }),'dapi-primary'));form.append(buttons);
 if(editOriginal)form.append(button('删除此配置','trash',()=>run(async()=>{if(!confirm('删除此配置及本地密钥？酒馆原生已保存的密钥不会被删除。'))return;await commit({profiles:data.profiles.filter(p=>p.id!==editOriginal)});edit=null;screen='list';render();notice('配置已删除');}),'dapi-danger'));
}
function setting(title,desc,control){const n=node('div','dapi-setting');const info=node('div');info.append(node('strong','',title),node('small','dapi-muted',desc));n.append(info,control);return n;}
function renderSettings(){
 body.append(section('设置','墨钥 0.1.1'));
 const box=node('div','dapi-settings');
 const themes=select([['auto','跟随系统'],['light','日间'],['dark','夜间']],prefs.theme);themes.addEventListener('change',()=>{setPrefs({theme:themes.value});render();});
 const floating=node('input','dapi-switch');floating.type='checkbox';floating.checked=prefs.floating;floating.addEventListener('change',()=>setPrefs({floating:floating.checked}));
 const quickSwitch=node('input','dapi-switch');quickSwitch.type='checkbox';quickSwitch.checked=prefs.quick;quickSwitch.addEventListener('change',()=>setPrefs({quick:quickSwitch.checked}));
 box.append(setting('输入框快捷按钮','点地址或密钥输入框附近的小钥匙',quickSwitch));
 box.append(setting('外观','黑白配色，纯色界面',themes),setting('悬浮入口','隐藏后仍可由魔棒打开',floating));
 body.append(box,section('密钥库','安全与备份'));
 const backup=node('div','dapi-settings');backup.append(setting('导出加密备份','需原主密码恢复',button('导出','download',exportBackup,'dapi-small')),setting('恢复备份','替换本地库前会再次确认',button('恢复','upload',importBackup,'dapi-small')),setting('锁定','清除当前页面中的解锁密钥',button('锁定','lock',lock,'dapi-small')));
 body.append(backup,node('p','dapi-fine','墨钥仅保存加密配置于当前浏览器。酒馆本身会按自身机制保存连接所需的密钥和代理密码。其他酒馆扩展在本页面拥有相同权限；请勿安装不可信扩展。'));
}
async function importLegacy(){
 await run(async()=>{
  const old=globalThis.SillyTavern?.getContext?.().extensionSettings?.apiVault?.profiles;
  if(!Array.isArray(old)||!old.length)throw Error('未找到旧版通用钥匙 API 管理器配置');
  if(!confirm('将旧管理器中已有的配置及可用密钥复制到墨钥加密库？不会修改原管理器，也不会请求显示酒馆隐藏的密钥。'))return;
  const result=importLegacyRows(old),next=structuredClone(data);
  const sig=p=>JSON.stringify([p.name,p.source,p.mode,p.url,p.model,p.note,p.keys.map(k=>[k.label,k.value])]);
  const seen=new Set(next.profiles.map(sig));let count=0;
  for(const p of result.profiles){if(next.profiles.length>=300)break;const signature=sig(p);if(!seen.has(signature)){seen.add(signature);next.profiles.push(p);count++;}}
  await commit(next);screen='list';render();notice('导入 '+count+' 项；无法识别来源的配置保留为手动，跳过 '+result.skipped+' 项');
 });
}
async function exportBackup(){
 if(sessionOnly)throw Error('临时模式没有可导出的加密备份');
 await saveQueue;const env=envelope();if(!env)throw Error('没有存档');
 const a=node('a');const object=URL.createObjectURL(new Blob([JSON.stringify(env,null,2)],{type:'application/json'}));a.href=object;a.download='墨钥-加密备份.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(object),1000);notice('已导出加密备份');
}
function importBackup(){
 const picker=node('input');picker.type='file';picker.accept='.json,application/json';picker.addEventListener('change',()=>run(async()=>{
  const file=picker.files[0];if(!file)return;if(file.size>8e6)throw Error('备份过大');
  const env=validateEnvelope(JSON.parse(await file.text()));
  const pass=prompt('请输入此加密备份的主密码');if(pass===null)return;
  const result=await openEnvelope(env,pass);
  if((localGet(storeKey)||data?.profiles.length)&&!confirm('确认替换本地密钥库？建议先导出现有备份。'))return;
  result.data.profiles.forEach(p=>p.keys.forEach(k=>k.nativeId=''));
  const encrypted=await seal(result.data,result.key,result.salt);localSet(storeKey,JSON.stringify(encrypted));
  data=result.data;key=result.key;salt=result.salt;sessionOnly=false;screen='list';render();notice('备份已恢复');
 }).catch(e=>notice(e.message,true)));picker.click();
}
let preferredFill='';
function startPick(profileId=''){if(!data)return;preferredFill=profileId;picking=true;opened=false;edit=null;body.replaceChildren();syncVisibility();bar.hidden=false;bar.replaceChildren(icon('target'),node('span','','点击要填入的 API 地址或密钥输入框'),iconButton('取消选择','close',cancelPick));}
function cancelPick(){picking=false;bar.hidden=true;pickTarget=null;show();}
function handlePick(e){if(!picking)return;const target=e.target,info=candidate(target);if(!info)return;e.preventDefault();e.stopImmediatePropagation();picking=false;bar.hidden=true;pickTarget={target,...info};opened=true;screen='fill';syncVisibility();render();}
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
function performFill(value){if(!pickTarget)return;fillInput(pickTarget.target,value);pickTarget=null;close();notice('已填入指定输入框');}
function installMenu(){
 const target=q('#extensionsMenu');if(!target||q('#dapi-menu-item'))return;
 menu=node('div','list-group-item flex-container flexGap5');menu.id='dapi-menu-item';menu.tabIndex=0;menu.setAttribute('role','button');menu.append(icon('key'),node('span','','墨钥 · API 管理器'));menu.addEventListener('click',toggle);menu.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});target.append(menu);const b=q('#extensionsMenuButton');if(b)b.style.display='flex';
}
async function init(){
 if(q('#dapi-root'))return;
 try{const mod=await import('../../../user.js');const handle=mod.getCurrentUserHandle?.();if(handle)storeKey=NS+'-'+handle,settingsKey=storeKey+'-prefs';}catch{}
 try{const saved=JSON.parse(localGet(settingsKey)||'{}');prefs={theme:['auto','light','dark'].includes(saved.theme)?saved.theme:'auto',floating:saved.floating!==false,quick:saved.quick!==false};}catch{}
 root=node('div');root.id='dapi-root';
 panel=node('section','dapi-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','墨钥 API 管理器');header=node('header','dapi-header');body=node('main','dapi-body');footer=node('footer','dapi-footer');panel.append(header,body,footer);
 launcher=iconButton('打开墨钥 API 管理器','key',toggle,'dapi-launcher');bar=node('div','dapi-pickbar');bar.hidden=true;toast=node('div','dapi-toast');toast.setAttribute('role','status');toast.hidden=true;
 quick=iconButton('填入此 API 输入框','key',()=>{if(!data){show();notice('请先解锁再点输入框');return;}if(!quickTarget?.target.isConnected)throw Error('输入框已失效');pickTarget=quickTarget;opened=true;screen='fill';syncVisibility();render();},'dapi-quick');quick.hidden=true;quick.addEventListener('pointerdown',e=>e.preventDefault());
 root.append(panel,launcher,bar,toast,quick);document.body.append(root);theme();syncVisibility();installMenu();
 matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{theme();if(opened)render();});
 // No permanent observer: this is a bounded retry for the asynchronous wand menu.
 let tries=0;const timer=setInterval(()=>{installMenu();if(q('#dapi-menu-item')||++tries>20)clearInterval(timer);},350);
 document.addEventListener('click',handlePick,true);
 document.addEventListener('focusin',e=>{if(!prefs.quick||opened||picking)return;const info=candidate(e.target);if(!info){if(!quick.contains(e.target))quick.hidden=true;return;}const rect=e.target.getBoundingClientRect();quickTarget={target:e.target,...info};quick.style.left=Math.max(4,Math.min(innerWidth-42,rect.right-38))+'px';quick.style.top=Math.max(4,Math.min(innerHeight-42,rect.top-39))+'px';quick.hidden=false;});
 document.addEventListener('focusout',e=>{if(e.target===quickTarget?.target&&e.relatedTarget!==quick&&!quick.contains(e.relatedTarget))quick.hidden=true;});
 window.addEventListener('resize',()=>quick.hidden=true,{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking){e.preventDefault();cancelPick();}else if(e.key==='Escape'&&opened){e.preventDefault();close();}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
