import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createMemoryRepository} from '../services/api/src/modules/avatars/repository.js';
import {createAvatarService} from '../services/api/src/modules/avatars/service.js';
import {makeAvatarSpec} from '../packages/contracts/avatar-spec.js';
import {parseReferencePng,createPremiumService} from '../services/api/src/modules/premium/service.js';
import {makePremiumPrompt,createOpenAIImageProvider,createMeshyProvider} from '../services/api/src/modules/premium/providers.js';
import {makeHandoffZip} from '../services/api/src/modules/premium/zip.js';
import {handlePremiumRoutes} from '../services/api/src/modules/premium/routes.js';
import http from 'node:http';
const img=await readFile(new URL('./fixtures/test-reference.png',import.meta.url));
const reference='data:image/png;base64,'+img.toString('base64');
async function setup({imageProvider=null,meshProvider=null}={}){
 const repository=createMemoryRepository();const avatar=await createAvatarService({repository}).createAvatar(makeAvatarSpec(),'u1');
 const files=new Map();const premium=createPremiumService({repository,imageProvider,meshProvider,storeImage:async(id,b)=>files.set(id,b),loadImage:async id=>files.get(id)});
 return {repository,avatar,premium,files};
}
const tick=async()=>new Promise(r=>setTimeout(r,20));
async function completed(premium,jobId){let j;for(let i=0;i<30;i++){j=await premium.getJob(jobId,'u1');if(!['queued','generating_image'].includes(j.status))return j;await tick();}throw Error('Image job did not finish');}
const request=(a,referenceImageDataUrl=reference)=>({avatarId:a.avatarId,cinematicStyleId:a.cinematicStyleId,referenceImageDataUrl});

test('PNG reference verifies signature, length and size limits',()=>{
 assert.equal(parseReferencePng(reference).length,img.length);
 assert.throws(()=>parseReferencePng('data:image/png;base64,'+Buffer.from('bad file').toString('base64')),e=>e.status===422);
 assert.throws(()=>parseReferencePng('data:image/jpeg;base64,'+img.toString('base64')),e=>e.status===422);
});
test('no payment gate: offline provider generates labeled demo preset',async()=>{
 const {avatar,premium}=await setup();
 assert.equal(premium.config().paymentRequired,false);
 assert.equal(premium.config().imageMode,'DEMO_PRESET');
 const j=await premium.generate(request(avatar),'u1');
 const finished=await completed(premium,j.jobId);
 assert.equal(finished.mode,'DEMO_PRESET');assert.equal(finished.status,'image_ready');assert.equal(finished.assetUrl,null);
 const manifest=await premium.handoff(j.jobId,'u1');
 assert.equal(manifest.rig.unityHumanoidValidated,false);
 assert.equal(manifest.premium.portraitGenerated,false);
 const zip=makeHandoffZip({manifest});assert.equal(zip.readUInt32LE(0),0x04034b50);assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);
});
test('real image provider injection saves a real PNG and protects user ownership',async()=>{
 const {avatar,premium}=await setup({imageProvider:{generate:async({referencePng,spec})=>{assert.equal(spec.avatarId,avatar.avatarId);assert.ok(referencePng.equals(img));return {buffer:img,mode:'AI_IMAGE_EDIT',model:'test-image'}}}});
 const j=await premium.generate(request(avatar),'u1');
 const ready=await completed(premium,j.jobId);
 assert.equal(ready.assetUrl,`/api/premium/assets/${j.jobId}`);
 assert.equal(ready.status,'image_ready');
 assert.ok((await premium.image(j.jobId,'u1')).equals(img));
 await assert.rejects(premium.image(j.jobId,'other'),e=>e.status===403);
 await assert.rejects(premium.generate(request(avatar),'other'),e=>e.status===403);
 const manifest=await premium.handoff(j.jobId,'u1');
 assert.equal(manifest.premium.portraitPath,'premium-reference.png');
 const zip=makeHandoffZip({manifest,portrait:img});assert.ok(zip.includes(Buffer.from('premium-reference.png')));
});
test('duplicate concurrent generation rejected, retry after completion allowed',async()=>{
 let release;let count=0;
 const {avatar,premium}=await setup({imageProvider:{generate:async()=>{count++;await new Promise(r=>release=r);return {buffer:img};}}});
 const j=await premium.generate(request(avatar),'u1');
 await assert.rejects(premium.generate(request(avatar),'u1'),e=>e.status===409);
 await tick();assert.equal(count,1);release();await completed(premium,j.jobId);
 const second=await premium.generate(request(avatar),'u1');assert.notEqual(second.jobId,j.jobId);
 await tick();release();await completed(premium,second.jobId);
});
test('3D generation and rigging stay unverified by Unity',async()=>{
 const tasks=[];
 const meshProvider={startMesh:async()=>({id:'m-1234567890123456'}),startRigging:async()=>({id:'r-1234567890123456'}),getTask:async id=>{
  tasks.push(id);return id.startsWith('m-')?{status:'SUCCEEDED',output:{model_urls:{glb:'https://assets.meshy.ai/demo/unrigged.glb'}}}:{status:'SUCCEEDED',output:{rigged_character_glb_url:'https://assets.meshy.ai/demo/rigged.glb'}};
 }};
 const {avatar,premium}=await setup({imageProvider:{generate:async()=>({buffer:img,mode:'AI_IMAGE_EDIT'})},meshProvider});
 const j=await premium.generate(request(avatar),'u1');await completed(premium,j.jobId);
 await assert.rejects(premium.buildMesh(j.jobId,'u1',false),e=>e.status===422);
 let result=await premium.buildMesh(j.jobId,'u1',true);assert.equal(result.meshStatus,'mesh_processing');
 result=await premium.getJob(j.jobId,'u1');assert.equal(result.meshStatus,'rig_processing');
 result=await premium.getJob(j.jobId,'u1');assert.equal(result.meshStatus,'rig_ready_unverified');
 assert.equal(result.unityStatus,'awaiting_miruna_validation');
 assert.equal((await premium.handoff(j.jobId,'u1')).show.readyForDance,false);
 assert.deepEqual(tasks,['m-1234567890123456','r-1234567890123456']);
});
test('provider adapters use actual OpenAI edit form and Meshy v2 endpoints',async()=>{
 let openaiCalled=false,meshyCalled=0;
 const imageProvider=createOpenAIImageProvider({apiKey:'local-unit-test-key',model:'gpt-image-2.6-sunburst',fetchImpl:async(url,params)=>{
  assert.equal(url,'https://api.openai.com/v1/images/edits');assert.equal(params.headers.Authorization,'Bearer local-unit-test-key');
  assert.equal(params.body.get('model'),'gpt-image-2.6-sunburst');assert.ok(params.body.get('prompt').includes('T-POSE'));
  assert.equal(params.body.get('image').type,'image/png');openaiCalled=true;
  return new Response(JSON.stringify({data:[{b64_json:img.toString('base64')}]}),{status:200,headers:{'Content-Type':'application/json'}});
 }});
 const generated=await imageProvider.generate({referencePng:img,spec:makeAvatarSpec()});assert.ok(generated.buffer.equals(img));assert.equal(openaiCalled,true);
 const mesh=createMeshyProvider({apiKey:'local-mock-key',fetchImpl:async(url,params)=>{
  assert.ok(url.startsWith('https://api.meshy.ai/openapi/v2/'));assert.equal(params.headers.Authorization,'Bearer local-mock-key');meshyCalled++;
  if(url.endsWith('/image-to-3d')){const b=JSON.parse(params.body);assert.equal(b.pose_mode,'t-pose');assert.equal(b.target_formats[0],'glb');return new Response(JSON.stringify({id:'model-1234567890'}),{status:200});}
  if(url.endsWith('/rigging')){const b=JSON.parse(params.body);assert.equal(b.skeleton_template,'mixamo');return new Response(JSON.stringify({id:'rig-1234567890'}),{status:200});}
  return new Response(JSON.stringify({status:'SUCCEEDED',output:{}}),{status:200});
 }});
 await mesh.startMesh(img);await mesh.startRigging('model-1234567890');await mesh.getTask('model-1234567890');assert.equal(meshyCalled,3);
});
test('premium HTTP API: configure, generate, poll, PNG asset, zip bundle and wrong user forbidden',async()=>{
 const {premium,avatar}=await setup({imageProvider:{generate:async()=>({buffer:img,mode:'AI_IMAGE_EDIT'})}});
 const server=http.createServer(async(req,res)=>{if(!await handlePremiumRoutes(req,res,{premium,auth:async r=>({userId:r.headers['x-demo-user']||'u1'})})){res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${server.address().port}`;
 try{
  const conf=await fetch(url+'/api/premium/config');assert.equal((await conf.json()).paymentRequired,false);
  const bad=await fetch(url+'/api/premium/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...request(avatar),cinematicStyleId:'invalid-style'})});assert.equal(bad.status,422);
  const res=await fetch(url+'/api/premium/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request(avatar))});assert.equal(res.status,202);
  const job=await res.json();await completed(premium,job.jobId);
  const png=await fetch(url+'/api/premium/assets/'+job.jobId);assert.equal(png.status,200);assert.equal(png.headers.get('content-type'),'image/png');
  const bundle=await fetch(url+'/api/premium/jobs/'+job.jobId+'/bundle');assert.equal(bundle.status,200);assert.equal(bundle.headers.get('content-type'),'application/zip');
  assert.ok((await bundle.arrayBuffer()).byteLength>200);
  const forbidden=await fetch(url+'/api/premium/jobs/'+job.jobId+'/bundle',{headers:{'X-Demo-User':'other'}});assert.equal(forbidden.status,403);
 }finally{await new Promise(r=>server.close(r));}
});

test('safe model handoff can include a real rigged GLB from allowlisted provider',async()=>{
 const {fetchProviderAssets}=await import('../services/api/src/modules/premium/zip.js');
 const rig=Buffer.from('glTF-DUMMY-UNIT-TEST-ONLY');
 const manifest={rig:{riggedGlbUrl:'https://assets.meshy.ai/mocked/model.glb?signature=unit-test',modelGlbUrl:'https://attacker.example/file.glb'}};
 let calls=0;
 const assets=await fetchProviderAssets(manifest,{fetchImpl:async(url)=>{calls++;assert.ok(url.startsWith('https://assets.meshy.ai/'));return new Response(rig,{status:200});}});
 assert.equal(calls,1);assert.ok(assets['rigged-model.glb'].equals(rig));
 assert.ok(!assets['model-unrigged.glb']);
 const files=makeHandoffZip({manifest:{...manifest,avatarSpec:{nickname:'UNIT-TEST'},nickname:'UNIT-TEST'},assets});
 assert.ok(files.includes(rig));
});

test('premium checks submitted style and palette against server snapshot',async()=>{
 const {avatar,premium}=await setup();
 const {styleId,accentColor,secondaryColor}=avatar;
 const payload={...request(avatar),avatarSpec:avatar,promptParams:{styleId,accentColor,secondaryColor}};
 await assert.rejects(premium.generate({...payload,promptParams:{...payload.promptParams,accentColor:'#ffff00'}},'u1'),e=>e.status===409);
 await assert.rejects(premium.generate({...payload,avatarSpec:{...avatar,hairId:'hair-long'}},'u1'),e=>e.status===409);
 const job=await premium.generate(payload,'u1');
 assert.equal((await completed(premium,job.jobId)).mode,'DEMO_PRESET');
});
