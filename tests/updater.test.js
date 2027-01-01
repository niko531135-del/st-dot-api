import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_REPO,installedFolder,checkExtensionUpdate,updateExtension,shouldCloseCurrentNav} from '../updater.js';
const moduleUrl='http://localhost:8000/scripts/extensions/third-party/st-dot-api/updater.js';
const ctx={getRequestHeaders:()=>({'Content-Type':'application/json'})};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
const version={currentBranchName:'main',currentCommitHash:'abc0123456789',isUpToDate:false,remoteUrl:APP_REPO+'.git'};
test('current navigation behavior respects mobile preference, desktop list toggles',()=>{
 assert.equal(shouldCloseCurrentNav({mobile:true,enabled:true,current:true,manager:false}),true);
 assert.equal(shouldCloseCurrentNav({mobile:true,enabled:false,current:true,manager:true}),false);
 assert.equal(shouldCloseCurrentNav({mobile:true,enabled:true,current:false,manager:false}),false);
 assert.equal(shouldCloseCurrentNav({mobile:false,enabled:false,current:true,manager:true}),true);
 assert.equal(shouldCloseCurrentNav({mobile:false,enabled:true,current:true,manager:false}),false);
});
test('update targets exact installed extension folder and global/local type',async()=>{
 assert.equal(installedFolder(moduleUrl),'st-dot-api');
 assert.throws(()=>installedFolder('https://example.test/other/core/updater.js'));
 const calls=[];const opts={ctx,moduleUrl,fetchImpl:async(path,options)=>{
  calls.push([path,options.body?JSON.parse(options.body):null]);
  if(path.endsWith('discover'))return json([{name:'third-party/other',type:'global'},{name:'third-party/st-dot-api',type:'local'}]);
  if(path.endsWith('version'))return json(version);
  return json({isUpToDate:false,shortCommitHash:'abcdef0',remoteUrl:APP_REPO});
 }};
 const check=await checkExtensionUpdate(opts);
 assert.deepEqual(check.target,{extensionName:'st-dot-api',global:false});
 const result=await updateExtension(check,opts);
 assert.equal(result.commit,'abcdef0');
 assert.deepEqual(calls.at(-1),['/api/extensions/update',{extensionName:'st-dot-api',global:false}]);
 assert.equal(calls.filter(c=>c[0].endsWith('update')).length,1);
});
test('reject unknown origin, branch, ZIP and ambiguous installation',async()=>{
 async function run(info,items=[{name:'third-party/st-dot-api',type:'global'}]){
  return checkExtensionUpdate({ctx,moduleUrl,fetchImpl:async path=>path.endsWith('discover')?json(items):json(info)});
 }
 await assert.rejects(run({...version,remoteUrl:'https://github.com/other/st-dot-api.git'}),/官方仓库/);
 await assert.rejects(run({...version,remoteUrl:'https://secret@github.com/niko531135-del/st-dot-api'}),/官方仓库/);
 await assert.rejects(run({...version,currentBranchName:'dev'}),/main 分支/);
 await assert.rejects(run({...version,remoteUrl:'',currentCommitHash:''}),/不是 Git 仓库/);
 await assert.rejects(run(version,[{name:'third-party/st-dot-api',type:'local'},{name:'third-party/st-dot-api',type:'global'}]),/重复/);
 assert.equal((await run({...version,remoteUrl:'git@github.com:niko531135-del/st-dot-api.git'})).target.global,true);
});
