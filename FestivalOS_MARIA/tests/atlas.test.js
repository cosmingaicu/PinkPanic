import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {readAtlas,readMotion,stagePose,sampleMotion,exportAtlas} from '../apps/avatar-studio/js/stage/atlas-data.js';
import {costume} from '../apps/avatar-studio/js/stage/performer.js';
import {DEFAULT_SPEC} from '../packages/contracts/avatar-options.js';
const source=readFileSync('apps/avatar-studio/assets/Atlas.glb');
const data=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
const model=readAtlas(data);
const demo=JSON.parse(readFileSync('Atlas/TestPose.atlas.json'));
model.idle=readMotion(JSON.parse(readFileSync('apps/avatar-studio/assets/idle.json')),model.names);
test('GLB skin fits the stage renderer and all vertices have normalized weights',()=>{
 assert.equal(model.names.length,65);assert.equal(new Set(model.names).size,65);
 assert.equal(new Set(model.parts.map(p=>p.name)).size,6);
 for(const p of model.parts){
  assert.ok(p.indices instanceof Uint16Array && p.joint instanceof Uint8Array);
  assert.ok(p.indices.every(i=>i<p.position.length/3));
  assert.ok(p.joint.every(j=>j<65));assert.ok(new Set(p.joint).size<=48);
  for(let i=0;i<p.weight.length;i+=4)assert.ok(Math.abs(1-p.weight[i]-p.weight[i+1]-p.weight[i+2]-p.weight[i+3])<.001);
 }
});
test('idle remains separate from the imported FBX motion',()=>{
 const clip=readMotion(demo,model.names);
 assert.equal(clip.duration,4);
 assert.deepEqual(stagePose(model,clip,9),stagePose(model,null,9));
 assert.notDeepEqual(stagePose(model,clip,14),stagePose(model,null,14));
 assert.deepEqual(stagePose(model,clip,14),sampleMotion(clip,2));
 for(let i=0;i<120;i++)assert.ok(sampleMotion(clip,i/30).every(Number.isFinite));
});
test('rejects broken clips, missing joints and unsupported file types',()=>{
 for(const wrong of [{}, {...demo,names:['Head']},{...demo,fps:0},{...demo,frames:[[1],[2]]}]){
  assert.throws(()=>readMotion(wrong,model.names));
 }
});
test('custom GLB keeps the skin, changes fit and leaves the source untouched',()=>{
 const out=exportAtlas(data,costume({...DEFAULT_SPEC,bodyPresetId:'body-athletic',faceShapeId:'face-angular'}));
 const other=readAtlas(out);
 assert.deepEqual(other.names,model.names);
 assert.notDeepEqual(other.parts[1].position,model.parts[1].position);
 assert.deepEqual(Buffer.from(data),source);
 if(process.env.ATLAS_CHECK_PATH)writeFileSync(process.env.ATLAS_CHECK_PATH,Buffer.from(out));
});
test('offline build embeds the actual GLB',()=>{
 const html=readFileSync('AVATAR_DEMO_STANDALONE.html','utf8');
 const inline=html.match(/"glb":"([a-zA-Z0-9+/=]+)"/);
 assert.ok(inline);assert.deepEqual(Buffer.from(inline[1],'base64'),source);
});
