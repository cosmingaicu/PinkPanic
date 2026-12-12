import test from 'node:test';
import assert from 'node:assert/strict';
import {registerModule,createSharedRepository} from '../services/api/src/modules/avatars/register.js';
import {DEFAULT_SPEC} from '../packages/contracts/avatar-options.js';
function database(){
 const rows=new Map();
 return {collection:name=>{
  assert.equal(name,'maria.avatar-studio');
  return {get:id=>rows.has(id)?structuredClone(rows.get(id)):undefined,set:(id,value)=>rows.set(id,structuredClone(value))};
 }};
}
test('shared repository persists across adapters, serializes writes and rolls back failed updates',async()=>{
 const db=database(),repo=createSharedRepository(db);
 await Promise.all(Array.from({length:12},(_,i)=>repo.update(async s=>{await Promise.resolve();s.avatars.push({avatarId:String(i)})})));
 await assert.rejects(repo.update(s=>{s.avatars=[];throw Error('abort')}));
 assert.equal((await createSharedRepository(db).read()).avatars.length,12);
});
test('Ana context supports parsed JSON, authenticated ownership and moderator roles',async()=>{
 let handler;const events=[],db=database();
 registerModule({router:{use:fn=>handler=fn},db,eventBus:{publish:e=>events.push(e)}});
 async function call(url,method='GET',body,user){
  let status,result;
  const res={writeHead:s=>status=s,end:value=>result=value};
  await handler({url,method,body,user,headers:{'x-demo-role':'moderator'}},res,()=>{status=404});
  return {status,data:JSON.parse(result||'null')};
 }
 assert.equal((await call('/api/avatars','POST',DEFAULT_SPEC)).status,401);
 const participant={id:'alice',role:'participant'};
 const a=await call('/api/avatars','POST',DEFAULT_SPEC,participant);
 assert.equal(a.status,201);
 assert.equal(a.data.userId,'alice');
 assert.equal((await call('/api/avatars/'+a.data.avatarId,'GET',undefined,{id:'bob',role:'participant'})).status,403);
 const sub=await call('/api/submissions','POST',{avatarId:a.data.avatarId,festivalId:'demo',consentToDisplay:true},participant);
 assert.equal(sub.status,201);
 assert.equal((await call('/api/submissions/'+sub.data.submissionId,'PATCH',{status:'approved'},participant)).status,403);
 assert.equal((await call('/api/submissions/'+sub.data.submissionId,'PATCH',{status:'approved'},{id:'op',role:'operator'})).status,200);
 assert.equal(events.at(-1).type,'avatar.approved');
 assert.equal(events.at(-1).simulated,false);
});

