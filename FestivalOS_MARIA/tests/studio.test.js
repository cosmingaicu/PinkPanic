import test from 'node:test';
import assert from 'node:assert/strict';
import {OPTIONS,DEFAULT_SPEC} from '../packages/contracts/avatar-options.js';
import {portable,choices,stylistPatch,validateAvatarSpec} from '../packages/contracts/avatar-spec.js';
import {portrait} from '../apps/avatar-studio/js/portrait-v4.js';
import {approvedFiles,suggest} from '../services/api/src/modules/avatars/studio.js';
import {createAvatarService} from '../services/api/src/modules/avatars/service.js';
import {createMemoryRepository} from '../services/api/src/modules/avatars/repository.js';
import {handleAvatarRoutes} from '../services/api/src/modules/avatars/routes.js';
import http from 'node:http';

const base=portable(DEFAULT_SPEC);
for(const [field,cat] of Object.entries({hairId:'hair',outfitId:'outfit',faceShapeId:'face',jawShapeId:'jaw',
 eyebrowId:'eyebrows',eyeShapeId:'eyeShape',bodyPresetId:'body',expressionId:'expression',accessoryIds:'accessory'})){
 test('distinct SVG for '+field,()=>{
  const results=OPTIONS[cat].map(({id})=>portrait({...base,[field]:cat==='accessory'?[id]:id}));
  assert.equal(new Set(results).size,results.length);
  assert.ok(results.every(svg=>!/undefined|NaN/.test(svg)));
 });
}
test('all detail switches affect rendering with relevant layers enabled',()=>{
 for(const [k,values] of Object.entries(choices)){
  const images=values.map(v=>portrait({...base,details:{blush:'on',[k]:v}}));
  assert.equal(new Set(images).size,values.length,k);
 }
});
test('portable spec is stable, private and rejects invalid imports',()=>{
 assert.deepEqual(portable({...base,userId:'private',token:'secret'}),base);
 for(const details of [null,{unknown:true},{width:'massive'},{lipColor:'red'}])
  assert.throws(()=>portable({...base,details}));
 assert.throws(()=>portable({...base,accessoryIds:['halo','halo']}));
});
test('stylist accepts only catalog changes and fails closed offline',async()=>{
 const patch={hairId:'hair-short',hairColor:'#573428',accessoryIds:['halo'],accentColor:'#a04dff',outfitId:'outfit-leather',details:{outfitColor:'#000000'}};
 const mock=async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(patch)}}]})});
 assert.deepEqual(await suggest({prompt:'brunette, violet halo, black jacket'},'test',mock),patch);
 await assert.rejects(suggest({prompt:'hair'},''),/configured/);
 for(const p of [{hairId:'bad'},{userId:'other'},{details:{sql:'x'}},{accessoryIds:['fake']}])assert.throws(()=>stylistPatch(p));
});
test('approved ZIP route enforces moderator role, stable order, count and snapshot validation',async t=>{
 const service=createAvatarService({repository:createMemoryRepository()});
 for(let i=0;i<14;i++){
  const a=await service.createAvatar({...base,nickname:'N'+i},'test');
  const sub=await service.submit({avatarId:a.avatarId,consentToDisplay:true,festivalId:'demo'},'test');
  if(i)await service.moderate(sub.submissionId,{status:i===1?'rejected':'approved'},true);
 }
 const rows=await service.listSubmissions({moderator:true});
 const files=approvedFiles([rows[2],...rows.slice(0,5).reverse(),{...rows[6],avatarSnapshot:{}}]);
 assert.equal(JSON.parse(files['manifest.json']).count,3);
 assert.equal(JSON.parse(files['avatars/avatar-001.json']).nickname,'N2');
 for(const [name,body] of Object.entries(files))if(name.startsWith('avatars/'))assert.ok(validateAvatarSpec(JSON.parse(body)).valid);
 const server=http.createServer((req,res)=>handleAvatarRoutes(req,res,{service,auth:()=>({userId:'test',role:req.headers.role})}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/submissions/approved.zip';
 assert.equal((await fetch(url)).status,403);
 const response=await fetch(url,{headers:{role:'moderator'}});
 assert.equal(response.headers.get('x-avatar-count'),'10');
 const zip=Buffer.from(await response.arrayBuffer());
 assert.equal(zip.readUInt32LE(0),0x04034b50);
 assert.ok(zip.includes('avatars/avatar-010.json')&&!zip.includes('avatars/avatar-011.json'));
});
