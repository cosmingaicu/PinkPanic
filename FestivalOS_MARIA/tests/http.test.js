import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createAvatarService} from '../services/api/src/modules/avatars/service.js';
import {createMemoryRepository} from '../services/api/src/modules/avatars/repository.js';
import {handleAvatarRoutes} from '../services/api/src/modules/avatars/routes.js';
import {makeAvatarSpec} from '../packages/contracts/avatar-spec.js';

test('real HTTP routes: create → cinematic → submit → moderator approve',async()=>{
 const events=[],service=createAvatarService({repository:createMemoryRepository(),publishEvent:e=>events.push(e)});
 const srv=http.createServer(async(req,res)=>{if(!await handleAvatarRoutes(req,res,{service,auth:async r=>({userId:r.headers['x-demo-user']||'u1',role:r.headers['x-demo-role']==='moderator'?'moderator':'participant'})})){res.writeHead(404);res.end();}});
 await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${srv.address().port}`;
 const call=async(path,method='GET',body,role='participant',user='u1')=>{const r=await fetch(url+path,{method,headers:{'Content-Type':'application/json','X-Demo-User':user,'X-Demo-Role':role},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 try{
  const created=await call('/api/avatars','POST',makeAvatarSpec());assert.equal(created.status,201);
  const id=created.data.avatarId;
  assert.equal((await call(`/api/avatars/${id}`)).status,200);
  assert.equal((await call(`/api/avatars/${id}`,'GET',null,'participant','other')).status,403);
  const cine=await call(`/api/avatars/${id}/cinematic`,'POST',{cinematicStyleId:'neon-empress'});assert.equal(cine.status,201);assert.equal(cine.data.mode,'DEMO_PRESET');
  const bad=await call('/api/submissions','POST',{avatarId:id,festivalId:'hackstage-demo',consentToDisplay:false});assert.equal(bad.status,422);
  const submitted=await call('/api/submissions','POST',{avatarId:id,festivalId:'hackstage-demo',consentToDisplay:true});assert.equal(submitted.status,201);
  const sid=submitted.data.submissionId;
  assert.equal((await call(`/api/submissions/${sid}`,'PATCH',{status:'approved'})).status,403);
  const approved=await call(`/api/submissions/${sid}`,'PATCH',{status:'approved'},'moderator');assert.equal(approved.status,200);assert.equal(approved.data.status,'approved');
  assert.equal((await call('/api/submissions?status=approved','GET',null,'moderator')).data.length,1);
  assert.ok(events.some(e=>e.type==='avatar.submitted'));
  assert.ok(events.some(e=>e.type==='avatar.approved'));
 }finally{await new Promise(r=>srv.close(r));}
});
