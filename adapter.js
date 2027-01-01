import {SOURCES,validateUrl} from './core.js';
const el=id=>document.getElementById(id);
const getCtx=()=>globalThis.SillyTavern?.getContext?.();
const trigger=(node,type)=>{if(globalThis.jQuery) globalThis.jQuery(node).trigger(type);else node.dispatchEvent(new Event(type,{bubbles:true}));};
const set=(id,value)=>{const n=el(id);if(n){n.value=value;return n;}return null;};
export function currentProfile(){
 const ctx=getCtx(),s=ctx?.chatCompletionSettings;
 if(!s||ctx.mainApi!=='openai') throw Error('请先在酒馆选中聊天补全连接');
 const source=s.chat_completion_source;
 if(!Object.hasOwn(SOURCES,source)||source==='manual') throw Error('此连接来源暂不支持读取，可手动创建');
 const cfg=SOURCES[source],mode=source==='custom'?'custom':cfg.proxy&&s.reverse_proxy?'proxy':'direct';
 return {source,mode,name:cfg.label,url:mode==='custom'?s.custom_url:mode==='proxy'?s.reverse_proxy:'',model:s[cfg.model]||'',note:'',keys:[],selected:''};
}
async function api(path,body){
 const ctx=getCtx();if(!ctx?.getRequestHeaders)throw Error('酒馆连接接口不可用');
 const r=await fetch('/api/secrets/'+path,{method:'POST',headers:ctx.getRequestHeaders(),body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw Error('酒馆密钥操作失败（HTTP '+r.status+'）');
 return r.status===204?null:r.json();
}
export async function applyProfile(profile,key,{beforeConnect=async()=>{}}={}){
 const cfg=SOURCES[profile.source],ctx=getCtx(),s=ctx?.chatCompletionSettings;
 if(!cfg?.key||!s||!el('main_api')||!el('chat_completion_source')||!el('api_button_openai'))throw Error('此版本 / 来源不支持自动连接，请使用手动填入');
 if((typeof ctx.isGenerating==='function'&&ctx.isGenerating())||document.body.classList.contains('generating')||document.getElementById('mes_stop')?.offsetParent)throw Error('请等待当前回复生成结束');
 if(ctx.customProviders?.active?.())throw Error('请先在酒馆切换到手动连接配置，再使用墨钥');
 const source=el('chat_completion_source');
 if(!Array.from(source.options).some(o=>o.value===profile.source))throw Error('当前酒馆没有此来源');
 if(profile.mode!=='proxy'&&!key?.value)throw Error('请选择密钥后再连接，避免误用原有密钥');
 const url=validateUrl(profile.url,profile.mode==='proxy'||profile.mode==='custom');
 if(url && new URL(url).protocol==='http:' && !confirm('此地址是 HTTP，密钥可能明文传输。仅在可信网络中继续。'))throw Error('已取消');
 // Use native key store, never fetch a key from the remote API here.
 // Importing these official ST exports refreshes masked display after writing/rotating.
 let native;
 if(profile.mode!=='proxy'){
  try {native=await import('../../../secrets.js');}catch{throw Error('此版本酒馆密钥接口不兼容，请使用手动填入');}
  if(typeof native.readSecretState!=='function')throw Error('酒馆密钥接口不兼容');
  const states=await api('read');const entries=states[cfg.key];
  if(key.nativeId&&Array.isArray(entries)&&entries.some(x=>x.id===key.nativeId)){
   if(!entries.find(x=>x.id===key.nativeId)?.active)await api('rotate',{key:cfg.key,id:key.nativeId});
  }else{
   const saved=await api('write',{key:cfg.key,value:key.value,label:'墨钥 · '+profile.name+' / '+key.label});
   if(!saved?.id)throw Error('酒馆未返回密钥 ID，已停止连接');
   key.nativeId=saved.id;
  }
  await native.readSecretState();
 }
 // Set all endpoint and credential fields before the source change can reconnect.
 if(profile.mode==='custom')s.custom_url=url;
 s.reverse_proxy=profile.mode==='proxy'?url:'';
 s.proxy_password=profile.mode==='proxy'?(key?.value||''):'';
 if(profile.model)s[cfg.model]=profile.model;
 if(profile.mode==='custom')set('custom_api_url_text',s.custom_url);set('openai_reverse_proxy',s.reverse_proxy);set('openai_proxy_access_key',s.proxy_password);
 const keyField=el(cfg.key);if(keyField)keyField.value='';
 // Select model only if offered. Custom model is a plain text field.
 if(profile.model){
  const model=el(cfg.modelInput);
  if(model?.tagName==='SELECT'&&!Array.from(model.options).some(o=>o.value===profile.model)){
   const option=document.createElement('option');option.value=profile.model;option.textContent=profile.model;model.append(option);
  }
  set(cfg.modelInput,profile.model);
 }
 s.chat_completion_source=profile.source;
 source.value=profile.source;
 ctx.saveSettingsDebounced?.();
 await beforeConnect();
 if(el('main_api').value!=='openai'){
  set('main_api','openai');trigger(el('main_api'),'change');
 }
 trigger(source,'change'); // ST performs its normal native connection check.
 return '已提交酒馆连接；实际连通状态以酒馆连接面板为准';
}
export function candidate(input){
 if(!(input instanceof HTMLInputElement)||input.disabled||input.readOnly||input.closest('#dapi-root')||!['text','url','password','search'].includes(input.type))return null;
 const label=[input.id,input.name,input.placeholder,input.getAttribute('aria-label'),...(Array.from(input.labels||[]).map(x=>x.innerText))].filter(Boolean).join(' ');
 if(/(api.?key|access.?key|proxy.?password|secret.?key|token|密钥|代理密码)/i.test(label)||input.type==='password'&&/api|proxy|provider/i.test(label))return {label:label.slice(0,120)||'密钥',kind:'key'};
 if(/(api.?url|base.?url|endpoint|reverse.?proxy|server.?url|接口地址|反向代理|端点|api.?地址)/i.test(label))return {label:label.slice(0,120)||'地址',kind:'url'};
 return null;
}
export function fillInput(input,value){
 const c=candidate(input);if(!input.isConnected||!c)throw Error('输入框已失效，请重新选择');
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 setter.call(input,value);trigger(input,'input');trigger(input,'change');
}
