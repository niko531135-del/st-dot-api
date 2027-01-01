export const VERSION = 1;
export const SOURCES = {
 custom: { label:'自定义（兼容 OpenAI）',key:'api_key_custom',model:'custom_model',modelInput:'custom_model_id',endpoint:'custom' },
 openai: { label:'OpenAI',key:'api_key_openai',model:'openai_model',modelInput:'model_openai_select',proxy:true },
 makersuite: { label:'Google AI Studio',key:'api_key_makersuite',model:'google_model',modelInput:'model_google_select',proxy:true },
 claude: { label:'Claude',key:'api_key_claude',model:'claude_model',modelInput:'model_claude_select',proxy:true },
 openrouter: { label:'OpenRouter',key:'api_key_openrouter',model:'openrouter_model',modelInput:'model_openrouter_select' },
 deepseek: { label:'DeepSeek',key:'api_key_deepseek',model:'deepseek_model',modelInput:'model_deepseek_select',proxy:true },
 groq: { label:'Groq',key:'api_key_groq',model:'groq_model',modelInput:'model_groq_select' },
 mistralai: { label:'Mistral AI',key:'api_key_mistralai',model:'mistralai_model',modelInput:'model_mistralai_select',proxy:true },
 xai: { label:'xAI (Grok)',key:'api_key_xai',model:'xai_model',modelInput:'model_xai_select',proxy:true },
 siliconflow: { label:'硅基流动',key:'api_key_siliconflow',model:'siliconflow_model',modelInput:'model_siliconflow_select' },
 manual: {label:'仅保存 / 第三方插件'}
};
const encoder = new TextEncoder(), decoder = new TextDecoder();
const b64 = bytes => { let out=''; for(let i=0;i<bytes.length;i+=8192) out+=String.fromCharCode(...bytes.slice(i,i+8192)); return btoa(out); };
const unb64 = str => Uint8Array.from(atob(str),c=>c.charCodeAt(0));
export const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
export function validateUrl(value, required=false) {
 const s=String(value||'').trim();
 if(!s){if(required)throw Error('请填写 API 地址');return '';}
 let u;try{u=new URL(s);}catch{throw Error('请输入完整的 http:// 或 https:// 地址');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('地址仅支持 HTTP(S)，不能包含账号密码、查询参数或锚点');
 return s.replace(/\/+$/,'');
}
const str=(v,max=500)=>String(v??'').trim().slice(0,max);
export function cleanProfile(input) {
 if(!input||typeof input!=='object') throw Error('配置格式不正确');
 const source=str(input.source); if(!Object.hasOwn(SOURCES,source)) throw Error('未知 API 来源');
 const mode=source==='custom'?'custom':source==='manual'?'manual':input.mode==='proxy'&&SOURCES[source].proxy?'proxy':'direct';
 const name=str(input.name,100); if(!name) throw Error('请填写配置名称');
 const url=mode==='direct'?'':validateUrl(input.url,mode==='proxy'||mode==='custom');
 const model=str(input.model);
 const keys=(Array.isArray(input.keys)?input.keys:[]).slice(0,100).map(k=>{
  const value=str(k.value,16000); if(!value) throw Error('密钥不能为空');
  return {id:/^[a-f0-9]{32}$/.test(k.id)?k.id:id(),label:str(k.label,100)||'未命名密钥',value,nativeId:str(k.nativeId,100)};
 });
 return {id:/^[a-f0-9]{32}$/.test(input.id)?input.id:id(),name,source,mode,url,model,note:str(input.note,500),keys,selected:keys.find(k=>k.id===input.selected)?.id||keys[0]?.id||''};
}
export function cleanData(d){if(!d||!Array.isArray(d.profiles)||d.profiles.length>300)throw Error('备份格式不正确');const profiles=d.profiles.map(cleanProfile);if(new Set(profiles.map(p=>p.id)).size!==profiles.length)throw Error('配置 ID 重复');return {profiles};}
export async function derive(pass,salt){
 if(!crypto?.subtle)throw Error('当前页面不是安全环境，请使用 HTTPS 或 localhost');
 const material=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(data,key,salt){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('st-dot-api-v1')},key,encoder.encode(JSON.stringify(data)));
 return {format:'st-dot-api',version:VERSION,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))};
}
export function validateEnvelope(e){
 if(!e||e.format!=='st-dot-api'||e.version!==VERSION||typeof e.salt!=='string'||typeof e.iv!=='string'||typeof e.ciphertext!=='string'||e.ciphertext.length>8e6)throw Error('不是有效的墨钥加密备份');
 if(unb64(e.salt).length!==16||unb64(e.iv).length!==12||unb64(e.ciphertext).length<16)throw Error('加密备份格式损坏');
 return e;
}
export async function openEnvelope(e,pass){
 validateEnvelope(e); const salt=unb64(e.salt),key=await derive(pass,salt); let bytes;
 try{bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:encoder.encode('st-dot-api-v1')},key,unb64(e.ciphertext));}catch{throw Error('主密码错误或备份已损坏');}
 return {key,salt,data:cleanData(JSON.parse(decoder.decode(bytes)))};
}
export function mask(value){return value?'•••• '+value.slice(-4):'无密钥';}

// Import only the explicitly requested old vault records, never arbitrary extension settings.
export function importLegacyRows(rows){
 if(!Array.isArray(rows))throw Error('没有找到原管理器的配置');
 const result=[];let skipped=0,manual=0;
 for(const raw of rows.slice(0,300)){
  try{
   const declared=String(raw.apiSource||'');
   const direct=Object.hasOwn(SOURCES,declared)&&declared!=='manual'&&(!raw.apiMode||raw.apiMode==='cc');
   const source=direct?declared:'manual';
   const mode=source==='custom'?'custom':source==='manual'?'manual':raw.url&&SOURCES[source].proxy?'proxy':'direct';
   const original=Array.isArray(raw.keyRing)&&raw.keyRing.length?raw.keyRing:[{value:raw.key,note:''}];
   const entries=original.map((k,i)=>({i,id:id(),label:String(k.note||'密钥 '+(i+1)),value:String(k.value||'')})).filter(k=>k.value&&!/[•●]{2,}|\*{4,}/.test(k.value));
   const p=cleanProfile({name:raw.name||'旧配置',source,mode,url:raw.url||'',model:raw.model||'',note:raw.note||'',keys:entries,selected:entries.find(k=>k.i===raw.keyIndex)?.id});
   if(source==='manual')manual++;
   result.push(p);
  }catch{skipped++;}
 }
 return {profiles:result,skipped,manual};
}

// New API and common connection JSON. Only explicitly supplied fields are read.
// No automatic clipboard read or network call happens during parsing.
export function parseConnectionInfo(text) {
 const raw=String(text??'').trim();
 if(!raw||raw.length>64000)throw Error('请粘贴连接信息 JSON（不超过 64 KB）');
 let obj;
 try{obj=JSON.parse(raw);}catch{throw Error('连接信息不是有效 JSON，请复制站点的完整连接信息');}
 if(!obj||Array.isArray(obj)||typeof obj!=='object')throw Error('连接信息应为一个 JSON 对象');
 if(obj._type&&obj._type!=='newapi_channel_conn')throw Error('暂不支持此连接信息类型');
 const read=(names,label)=>{
  const vals=names.filter(k=>Object.hasOwn(obj,k)).map(k=>{if(typeof obj[k]!=='string')throw Error(label+'格式错误');return obj[k].trim();}).filter(Boolean);
  if(new Set(vals).size>1)throw Error(label+'不唯一，请手动确认');
  return vals[0]||'';
 };
 let url=validateUrl(read(['url','baseURL','baseUrl','base_url','endpoint'],'地址'),true);
 const key=read(['key','apiKey','api_key'],'密钥');
 if(!key||key.length>16000||/[\s\u0000-\u001f\u007f]/.test(key))throw Error('未找到有效密钥，请手动确认');
 const parsed=new URL(url);
 // Full request URLs are commonly copied accidentally. Keep any user-defined prefix.
 url=url.replace(/\/(?:chat\/completions|models)\/?$/i,'');
 if(new URL(url).pathname==='/')url=url.replace(/\/+$/,'')+'/v1';
 else if(obj._type==='newapi_channel_conn'&&!/\/v\d+(?:beta\d*)?$/i.test(new URL(url).pathname))url=url.replace(/\/+$/,'')+'/v1';
 return {id:id(),name:str(typeof obj.name==='string'?obj.name:parsed.hostname,100)||parsed.hostname,source:'custom',mode:'custom',url,model:str(typeof obj.model==='string'?obj.model:'',500),note:'',keys:[{id:id(),label:'导入密钥',value:key,nativeId:''}],selected:''};
}
