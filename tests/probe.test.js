import test from 'node:test';
import assert from 'node:assert/strict';
import {parseConnectionInfo} from '../core.js';
import {probeModels,probeGenerate,probeTarget} from '../probe.js';
const key={value:'dummy-test-only'};
const profile={source:'custom',url:'https://example.test/v1'};
const ctx={getRequestHeaders:()=>({'Content-Type':'application/json','X-CSRF-Token':'demo'})};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
test('New API JSON import preserves prefixes and avoids duplicate /v1',()=>{
 for(const [url,expected] of [['https://example.test','https://example.test/v1'],['https://example.test/v1/','https://example.test/v1'],['https://example.test/gateway','https://example.test/gateway/v1'],['https://example.test/v1/chat/completions','https://example.test/v1']]){
  const x=parseConnectionInfo(JSON.stringify({_type:'newapi_channel_conn',url,key:key.value}));
  assert.equal(x.url,expected);assert.equal(x.name,'example.test');assert.equal(x.keys[0].value,key.value);
 }
 assert.throws(()=>parseConnectionInfo('not a JSON'));
 assert.throws(()=>parseConnectionInfo(JSON.stringify({url:'javascript:alert(1)',key:key.value})));
 assert.throws(()=>parseConnectionInfo(JSON.stringify({url:'https://example.test?key=bad',key:key.value})));
 assert.throws(()=>parseConnectionInfo(JSON.stringify({url:'https://example.test',baseURL:'https://wrong.test',key:key.value})));
 assert.throws(()=>probeTarget({source:'makersuite',mode:'direct'}));
});
test('models use ST per-request proxy, not original settings and not native secret write',async()=>{
 const calls=[];
 const result=await probeModels(profile,key,{ctx,fetchImpl:async(url,opt)=>{calls.push([url,JSON.parse(opt.body)]);return json({data:[{id:'demo-model'},{id:'demo-model'},{id:'other'}]});}});
 assert.deepEqual(result.models,['demo-model','other']);assert.equal(result.via,'server');
 assert.deepEqual(calls,[['/api/backends/chat-completions/status',{chat_completion_source:'openai',reverse_proxy:profile.url,proxy_password:key.value}]]);
});
test('model status fallback explains actual HTTP status without extra host',async()=>{
 let calls=0;await assert.rejects(probeModels(profile,key,{ctx,fetchImpl:async(url,opt)=>{
  calls++;if(calls===1)return json({error:true});
  assert.equal(url,profile.url+'/models');assert.equal(opt.headers.Authorization,'Bearer '+key.value);assert.equal(opt.redirect,'error');return json({error:{message:'bad'}},401);
 }}),/HTTP 401/);assert.equal(calls,2);
});
test('generation only sends short test and never retries after failure',async()=>{
 let calls=0;
 const res=await probeGenerate(profile,key,'demo-model',{ctx,fetchImpl:async(url,opt)=>{
  calls++;assert.equal(url,'/api/backends/chat-completions/generate');const body=JSON.parse(opt.body);
  assert.equal(body.proxy_password,key.value);assert.equal(body.messages.length,1);assert.equal(body.messages[0].content,'Reply only: OK');assert.equal(body.max_tokens,32);assert.equal(body.stream,false);
  return json({choices:[{message:{content:'OK'},finish_reason:'stop'}]});
 }});
 assert.equal(res.text,'OK');assert.ok(res.hasText);assert.equal(calls,1);
 calls=0;await assert.rejects(probeGenerate(profile,key,'demo-model',{ctx,fetchImpl:async()=>{calls++;return json({error:{message:'denied '+key.value},quota_error:false});}}),e=>e.message.includes('denied')&&!e.message.includes(key.value));assert.equal(calls,1);
 const empty=await probeGenerate(profile,key,'demo-model',{ctx,fetchImpl:async()=>json({choices:[{message:{content:''},finish_reason:'length'}]})});assert.equal(empty.hasText,false);
});
