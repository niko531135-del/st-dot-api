import {validateUrl} from './core.js';
export function probeTarget(profile){
 if(profile.source==='custom'||profile.source==='manual')return validateUrl(profile.url,true);
 if(profile.source==='openai')return profile.mode==='proxy'?validateUrl(profile.url,true):'https://api.openai.com/v1';
 throw Error('独立测试目前支持 OpenAI 兼容站点；此来源请勾选后使用酒馆原生测试');
}
const statusHint=code=>({400:'请求参数不被接受',401:'密钥无效或未通过认证',403:'访问权限不足或被站点拒绝',404:'接口路径不正确或模型不存在',408:'请求超时',429:'频率限制或额度不足',500:'站点内部错误',502:'上游服务异常',503:'站点暂不可用',504:'上游响应超时'}[code]||'接口返回错误');
function safeMessage(value,key){
 let str=typeof value==='string'?value:'';
 if(key)str=str.split(key).join('[已隐藏]');
 return str.replace(/(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]{8,}/g,'[已隐藏]').replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi,'Bearer [已隐藏]').replace(/[\r\n\t]+/g,' ').slice(0,180);
}
export class ProbeError extends Error{constructor(message,code=0){super(message);this.code=code;}}
const keyValue=k=>{const s=String(k?.value??'').trim();if(!s||s.length>16000||/[\s\u0000-\u001f\u007f]/.test(s))throw new ProbeError('请选择有效的密钥');return s;};
async function requestJson(url,options,fetchImpl,timeout){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const r=await fetchImpl(url,{...options,signal:controller.signal});
  if(!r.ok)throw new ProbeError('HTTP '+r.status+' · '+statusHint(r.status),r.status);
  const type=r.headers?.get?.('content-type')||'';
  if(type.includes('text/html'))throw new ProbeError('接口返回网页而不是 API JSON，请检查 Base URL');
  // Bound data retained in the client to avoid unbounded model lists or malformed gateway pages.
  const length=Number(r.headers?.get?.('content-length')||0);
  if(length>4*1024*1024)throw new ProbeError('测试返回数据过大');
  const raw=await r.text();if(raw.length>4*1024*1024)throw new ProbeError('测试返回数据过大');
  try{return JSON.parse(raw);}catch{throw new ProbeError('接口没有返回有效 JSON，请检查地址');}
 }catch(e){
  if(e instanceof ProbeError)throw e;
  if(controller.signal.aborted||e?.name==='AbortError')throw new ProbeError('测试超时，请检查网络或站点状态');
  throw new ProbeError('网络、跨域（CORS）或浏览器安全策略拦截了请求');
 }finally{clearTimeout(timer);}
}
const stOptions=(ctx,body)=>({method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify(body),credentials:'same-origin',cache:'no-store'});
const remoteOptions=(key,body)=>({method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
function parseModels(data,key){
 if(data?.error)throw new ProbeError(safeMessage(data.error?.message||data.error,key)||'站点返回连接错误，酒馆未提供上游状态码');
 if(!Array.isArray(data?.data))throw new ProbeError('响应不是 OpenAI 兼容的模型列表');
 return [...new Set(data.data.map(x=>typeof x?.id==='string'?x.id.trim().slice(0,500):'').filter(Boolean))].slice(0,2000);
}
export async function probeModels(profile,credential,{ctx=globalThis.SillyTavern?.getContext?.(),fetchImpl=fetch,timeout=18000}={}){
 const base=probeTarget(profile),key=keyValue(credential),start=performance.now();
 let serverError=null;
 // ST's built-in status route accepts a per-request reverse-proxy URL and password.
 // It does not write settings or switch the active secret, and avoids browser CORS.
 if(ctx?.getRequestHeaders){
  try{
   const response=await requestJson('/api/backends/chat-completions/status',stOptions(ctx,{chat_completion_source:'openai',reverse_proxy:base,proxy_password:key}),fetchImpl,timeout);
   return {models:parseModels(response,key),ms:Math.round(performance.now()-start),via:'server'};
  }catch(e){serverError=e;}
 }
 // A model-list read may be retried directly for a more specific HTTP code.
 // No automatic fallback/retry is ever performed for a billable generation.
 try{
  const response=await requestJson(base+'/models',remoteOptions(key),fetchImpl,timeout);
  return {models:parseModels(response,key),ms:Math.round(performance.now()-start),via:'browser'};
 }catch(e){
  if(e.code)throw e;
  if(serverError)throw new ProbeError(serverError.message+'；浏览器直连也未能验证（可能是跨域限制）',serverError.code);
  throw e;
 }
}
export async function probeGenerate(profile,credential,model,{ctx=globalThis.SillyTavern?.getContext?.(),fetchImpl=fetch,via='server',timeout=30000}={}){
 const base=probeTarget(profile),key=keyValue(credential),chosen=String(model??'').trim();
 if(!chosen||chosen.length>500)throw new ProbeError('请先填写或选择一个模型 ID');
 const start=performance.now(),body={model:chosen,messages:[{role:'user',content:'Reply only: OK'}],max_tokens:32,stream:false};
 const useServer=via!=='browser'&&ctx?.getRequestHeaders;
 const response=useServer
  ?await requestJson('/api/backends/chat-completions/generate',stOptions(ctx,{...body,chat_completion_source:'openai',reverse_proxy:base,proxy_password:key}),fetchImpl,timeout)
  :await requestJson(base+'/chat/completions',remoteOptions(key,body),fetchImpl,timeout);
 if(response?.error||response?.quota_error){
  const msg=safeMessage(response?.error?.message||response?.error,key);
  throw new ProbeError(response.quota_error?'额度不足或被限流（可能 HTTP 429）':(msg||'上游拒绝生成请求，酒馆未提供具体 HTTP 状态码'));
 }
 const ch=response?.choices?.[0],content=ch?.message?.content??ch?.text;
 if(!ch)throw new ProbeError('生成响应中没有 choices，可能不是聊天补全接口');
 const text=typeof content==='string'?content.trim():'';
 return {ms:Math.round(performance.now()-start),text:safeMessage(text,key),hasText:Boolean(text),finish:String(ch.finish_reason||'').slice(0,60),via:useServer?'server':'browser'};
}
