import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateAvatarSpec,normalizeAvatarSpec} from '../packages/contracts/avatar-spec.js';
for(let i=1;i<=3;i++)test(`fixture ${i} is Unity-compatible`,async()=>{
 const data=JSON.parse(await readFile(new URL(`../packages/contracts/fixtures/avatar_${i}.json`,import.meta.url)));
 assert.equal(validateAvatarSpec(data).valid,true);
 assert.equal(data.rigFamily,'festival-humanoid-v1');
});
test('reject unknown unity asset ids',()=>{const spec=normalizeAvatarSpec({hairId:'giant-wings-freeform'});assert.equal(validateAvatarSpec(spec).valid,false);});
test('reject invalid colors and too many accessories',()=>{const spec=normalizeAvatarSpec({accentColor:'red',accessoryIds:['visor','mask','halo','glasses']});assert.equal(validateAvatarSpec(spec).valid,false);});
