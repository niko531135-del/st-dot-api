import {cleanData,openEnvelope,validateEnvelope} from './core.js';

// Same storage key as the encrypted v0.2.x vault. A single successful setItem
// replaces the old envelope atomically; no data is deleted before migration.
export function localEnvelope(data){
 return {format:'st-dot-api-local',version:1,data:cleanData(data)};
}
export function readVault(raw){
 if(raw===null)return {kind:'empty',data:{profiles:[]}};
 const obj=JSON.parse(raw);
 if(obj?.format==='st-dot-api-local'){
  if(obj.version!==1)throw Error('本地存档版本不受支持');
  return {kind:'local',data:cleanData(obj.data)};
 }
 if(obj?.format==='st-dot-api')return {kind:'encrypted',envelope:validateEnvelope(obj)};
 throw Error('无法识别本地存档');
}
export async function migrateVault(storage,key,raw,password){
 const previous=readVault(raw);
 if(previous.kind!=='encrypted')throw Error('没有待迁移的旧加密库');
 const {data}=await openEnvelope(previous.envelope,password);
 const next=JSON.stringify(localEnvelope(data));
 if(storage.getItem(key)!==raw)throw Error('本地存档已变化，请刷新后重试');
 storage.setItem(key,next);
 return data;
}
export async function readBackup(text,requestPassword){
 const parsed=readVault(text);
 if(parsed.kind==='local')return parsed.data;
 if(parsed.kind==='encrypted'){
  const pass=await requestPassword();
  if(pass===null)return null;
  return (await openEnvelope(parsed.envelope,pass)).data;
 }
 throw Error('备份文件格式不正确');
}
