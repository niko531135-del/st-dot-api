import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanProfile,derive,seal} from '../core.js';
import {localEnvelope,readVault,migrateVault,readBackup} from '../storage.js';
const fixture={profiles:[cleanProfile({name:'迁移测试',source:'custom',url:'https://example.test/v1',model:'model-only',keys:[{label:'一号',value:'test-only-key',nativeId:'native-test'},{label:'二号',value:'test-only-two'}]})]};
const pass='only test password';
const encrypted=async()=>{const salt=crypto.getRandomValues(new Uint8Array(16));return JSON.stringify(await seal(fixture,await derive(pass,salt),salt));};
const fakeStorage=(raw,fail=false)=>({raw,getItem(){return this.raw;},setItem(k,value){if(fail)throw Error('quota');this.raw=value;}});
test('first launch and subsequent refresh require no password',()=>{
 assert.deepEqual(readVault(null),{kind:'empty',data:{profiles:[]}});
 assert.deepEqual(readVault(JSON.stringify(localEnvelope(fixture))),{kind:'local',data:fixture});
 assert.throws(()=>readVault('invalid'));
 assert.throws(()=>readVault(JSON.stringify({...localEnvelope(fixture),version:999})));
});
test('migration preserves profiles, all keys and native IDs, refresh reads directly',async()=>{
 const raw=await encrypted(),storage=fakeStorage(raw);
 assert.equal(readVault(raw).kind,'encrypted');
 assert.deepEqual(await migrateVault(storage,'test',raw,pass),fixture);
 assert.deepEqual(readVault(storage.raw).data,fixture);
 assert.equal(readVault(storage.raw).kind,'local');
});
test('incorrect password or storage/quota failure cannot overwrite encrypted data',async()=>{
 const raw=await encrypted(),storage=fakeStorage(raw);
 await assert.rejects(migrateVault(storage,'test',raw,'incorrect'));
 assert.equal(storage.raw,raw);
 const broken=fakeStorage(raw,true);
 await assert.rejects(migrateVault(broken,'test',raw,pass));
 assert.equal(broken.raw,raw);
 const changed=fakeStorage('newer data');
 await assert.rejects(migrateVault(changed,'test',raw,pass));
 assert.equal(changed.raw,'newer data');
});
test('ordinary and legacy encrypted backup restore, cancellation preserves existing data',async()=>{
 assert.deepEqual(await readBackup(JSON.stringify(localEnvelope(fixture)),()=>{throw Error('must not prompt');}),fixture);
 const raw=await encrypted();
 assert.equal(await readBackup(raw,()=>null),null);
 assert.deepEqual(await readBackup(raw,()=>pass),fixture);
 await assert.rejects(readBackup(raw,()=> 'wrong'));
});
