// Upgrade only this Git-installed extension through SillyTavern's own extension API.
// No GitHub token, third-party service, auto-updater, or arbitrary shell command is involved.
export const APP_VERSION='0.2.2';
export const APP_REPO='https://github.com/niko531135-del/st-dot-api';
function canonicalRemote(remote){
 const raw=String(remote??'').trim();
 if(/^git@github\.com:[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:\.git)?$/i.test(raw))return 'https://github.com/'+raw.split(':')[1].replace(/\.git$/i,'').toLowerCase();
 try {
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.hostname!=='github.com'||u.port||u.username||u.password||u.search||u.hash)return '';
  if(!/^\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/?$/.test(u.pathname))return '';
  return 'https://github.com'+u.pathname.replace(/\/$/,'').replace(/\.git$/i,'').toLowerCase();
 }catch{return '';}
}
export function installedFolder(moduleUrl=import.meta.url){
 const parts=new URL(moduleUrl).pathname.split('/');
 const name=decodeURIComponent(parts.at(-2)||'');
 if(!/^[A-Za-z0-9._-]+$/.test(name)||name==='.'||name==='..'||parts.at(-3)!=='third-party')throw Error('无法确定墨钥安装目录，请使用酒馆管理扩展更新');
 return name;
}
async function api(path,body,{ctx,fetchImpl,timeout=45000}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const options={method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal};
  if(body!==undefined){options.headers=ctx.getRequestHeaders();options.body=JSON.stringify(body);}
  const res=await fetchImpl('/api/extensions/'+path,options);
  if(!res.ok){
   if(res.status===403)throw Error('当前酒馆账户无此扩展的更新权限（HTTP 403）');
   if(res.status===404)throw Error('酒馆未找到扩展或更新接口（HTTP 404）');
   throw Error('酒馆更新接口返回 HTTP '+res.status+'；请检查 Git、网络或本地文件是否被修改');
  }
  return await res.json();
 }catch(e){
  if(controller.signal.aborted)throw Error(path==='update'?'更新请求超时，结果尚未确认。请先重新检查版本，不要重复提交。':'检查更新超时，请检查酒馆网络');
  throw e;
 }finally{clearTimeout(timer);}
}
function getOptions(opts={}){
 const ctx=opts.ctx??globalThis.SillyTavern?.getContext?.();
 if(!ctx?.getRequestHeaders)throw Error('未连接酒馆扩展管理接口');
 return {ctx,fetchImpl:opts.fetchImpl??fetch,timeout:opts.timeout??45000};
}
export async function checkExtensionUpdate(opts={}){
 const options=getOptions(opts),extensionName=installedFolder(opts.moduleUrl),expected='third-party/'+extensionName;
 const items=await api('discover',undefined,options);
 if(!Array.isArray(items))throw Error('酒馆返回的扩展信息无效');
 const matches=items.filter(x=>x?.name===expected&&['local','global'].includes(x.type));
 if(matches.length!==1)throw Error(matches.length?'检测到重复的墨钥安装，请在酒馆管理扩展中处理后更新':'未找到墨钥安装记录；请使用酒馆管理扩展更新');
 const target={extensionName,global:matches[0].type==='global'};
 const info=await api('version',target,options);
 if(!info?.remoteUrl||!info.currentCommitHash)throw Error('当前墨钥不是 Git 仓库安装；请通过酒馆安装扩展导入官方链接');
 if(canonicalRemote(info.remoteUrl)!==APP_REPO.toLowerCase())throw Error('安装来源不是墨钥官方仓库；为安全起见停止自动更新');
 if(info.currentBranchName!=='main')throw Error('当前不是 main 分支；请在酒馆管理扩展中确认要更新的分支');
 if(typeof info.isUpToDate!=='boolean')throw Error('酒馆未返回版本检查结果');
 return {target,upToDate:info.isUpToDate,commit:String(info.currentCommitHash).slice(0,8)};
}
export async function updateExtension(checked,opts={}){
 if(!checked?.target||checked.upToDate!==false)throw Error('请先检查更新');
 // Check identity again in case the installation changed between check and confirmation.
 const fresh=await checkExtensionUpdate(opts);
 if(fresh.target.extensionName!==checked.target.extensionName||fresh.target.global!==checked.target.global)throw Error('安装位置已变更，请重新检查');
 if(fresh.upToDate)return {upToDate:true,commit:fresh.commit};
 const result=await api('update',fresh.target,getOptions(opts));
 if(typeof result?.isUpToDate!=='boolean'||!result.shortCommitHash)throw Error('更新结果无法确认，请使用酒馆管理扩展核对版本');
 if(result.remoteUrl&&canonicalRemote(result.remoteUrl)!==APP_REPO.toLowerCase())throw Error('更新来源校验失败，请不要刷新，先检查安装来源');
 return {upToDate:result.isUpToDate,commit:String(result.shortCommitHash).slice(0,8)};
}
export async function diskVersion({moduleUrl=import.meta.url,fetchImpl=fetch}={}){
 try{
  const res=await fetchImpl(new URL('manifest.json',moduleUrl).href,{credentials:'same-origin',cache:'no-store'});
  if(!res.ok)return '';
  const manifest=await res.json();
  return typeof manifest.version==='string'?manifest.version:'';
 }catch{return '';}
}
export function isMobileNav(){
 return (matchMedia('(max-width: 600px)').matches||matchMedia('(pointer: coarse)').matches);
}
export function shouldCloseCurrentNav({mobile,enabled,current,manager}){
 return current&&(mobile?enabled:manager);
}
