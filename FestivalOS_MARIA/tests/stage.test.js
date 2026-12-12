import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {DEFAULT_SPEC,OPTIONS} from '../packages/contracts/avatar-options.js';
import {score,camera,BPM} from '../apps/avatar-studio/js/stage/score.js';
import {joint} from '../apps/avatar-studio/js/stage/engine.js';
import {costume,performer} from '../apps/avatar-studio/js/stage/performer.js';
import {arena} from '../apps/avatar-studio/js/stage/arena.js';
import {soundtrack} from '../apps/avatar-studio/js/stage/audio.js';

test('timeline, beat drop and reduced motion',()=>{
 assert.deepEqual([0,2,4,6,8,12,16,25].map(t=>score(t).state),
 ['IDLE','WALK_IN','TRANSFORMATION','AWAKENING','BUILDUP','BEAT_DROP','DANCE_LOOP','FINAL_POSE']);
 assert.equal(score(12).beat,24);assert.equal(score(12).drop,1);
 assert.equal(score(12,true).drop,0);
 assert.deepEqual(camera(score(12),'CINEMA',true,1),camera(score(17),'CINEMA',true,1));
});
test('joint transforms preserve length and inherit parent rotation',()=>{
 const p=joint(null,1,2,3,0,0,Math.PI/2);
 assert.deepEqual(joint(p,0,-.5,0).slice(12,15),[1.5,2,3]);
});
test('eight costumes are distinct and stable, animation changes joint positions',()=>{
 function pose(style,t){
  const out=[];
  performer((m,...rest)=>out.push([m.slice(12,15),...rest]),costume({...DEFAULT_SPEC,...style,styleId:style.id}),score(t));
  return JSON.stringify(out);
 }
 assert.equal(new Set(OPTIONS.styles.map(s=>pose(s,16))).size,8);
 assert.equal(pose(OPTIONS.styles[0],14),pose(OPTIONS.styles[0],14));
 assert.notEqual(pose(OPTIONS.styles[0],14),pose(OPTIONS.styles[0],14.25));
});
test('all stage draws are finite and nondegenerate across 301 frames',()=>{
 const c=costume(DEFAULT_SPEC);let calls=0;
 const g={begin(){},draw(m,x,y,z,color,light=0){
  assert.ok(m.every(Number.isFinite)&&color.every(Number.isFinite)&&Number.isFinite(light));
  assert.ok(x>0&&y>0&&z>0);calls++;
 }};
 for(let i=0;i<=300;i++){
  const s=score(i/10);arena(g,c,s,camera(s,'CINEMA',false,.65),i%2,false);
 }
 assert.ok(calls>90000);
});
test('Web Audio scheduler starts bass on beat 24 and supports mute and transport',async()=>{
 const notes=[],param={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(v){this.value=v}};
 class Context{
  currentTime=0;
  createGain(){return {gain:param,connect(){}}}
  createOscillator(){return {frequency:param,connect(){},start(t){notes.push([this.type,t])},stop(){}}}
  resume(){return 'play'} suspend(){return 'pause'} close(){return 'close'}
 }
 globalThis.window={AudioContext:Context};
 try{
  const a=soundtrack();assert.ok(notes.some(([type,t])=>type==='sine'&&t===.06+24*60/BPM));
  a.mute(true);assert.equal(param.value,0);a.mute(false);assert.ok(param.value>0);
  assert.equal(a.pause(),'pause');assert.equal(a.resume(),'play');assert.equal(a.close(),'close');
 }finally{delete globalThis.window}
});
test('standalone app offline flow using simulated DOM, clock and 2D context',async()=>{
 const html=readFileSync(new URL('../AVATAR_DEMO_STANDALONE.html',import.meta.url),'utf8');
 const js=html.split('<script>')[1].split('</script>')[0];
 const store=new Map(),elements=new Map(),events={},listeners={},downloads=[];
 let now=0,tick,ellipses=0;
 const ctx={fillRect(){},beginPath(){},ellipse(){ellipses++},fill(){},stroke(){}};
 function element(id){
  if(!elements.has(id))elements.set(id,{style:{},clientWidth:390,clientHeight:440,
   classList:{toggle(){},add(){},remove(){},contains(){return false}},
   addEventListener(type,fn){events[id+type]=fn},querySelectorAll(){return []},
   querySelector:q=>element(q.replace(/^#/,'')),getContext:k=>k==='2d'?ctx:null,
   scrollIntoView(){},replaceChildren(){},click(){if(this.download)downloads.push(this.download)},remove(){},
   async requestFullscreen(){doc.fullscreenElement=this}});
  return elements.get(id);
 }
 const doc={getElementById:element,querySelector:element,querySelectorAll:()=>[],body:{appendChild(){}},
  addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener(){},createElement:element};
 const env={document:doc,console,URL,Blob,location:{protocol:'file:'},window:{},devicePixelRatio:1,
  localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},matchMedia:()=>({matches:false}),
  performance:{now:()=>now},requestAnimationFrame:fn=>{tick=fn},cancelAnimationFrame(){},
  ResizeObserver:class{observe(){}disconnect(){}},setTimeout(){},clearTimeout(){}};
 vm.runInNewContext(js,env);
 const click=dataset=>listeners.click({target:{closest:()=>({dataset})}});
 element('randomBtn').onclick();click({style:'punk'});await element('saveBtn').onclick();
 assert.match(store.get('festivalos-maria-avatar-v1'),/punk/);
 click({view:'premium'});await events.premiumGenerateBtnclick();
 assert.match(element('premiumLiveMessage').textContent,/DEMO OFFLINE/);
 events.premiumStageBtnclick();assert.ok(ellipses>0);
 assert.match(element('renderer').textContent,/FALLBACK/);
 const look=element('lookShow');look.onclick({currentTarget:look});assert.match(look.textContent,/CHROME/);
 look.onclick({currentTarget:look});assert.match(look.textContent,/FANTASY/);
 const play=element('playShow');play.onclick();now=12000;tick(now);
 assert.equal(element('phase').textContent,'BEAT DROP');
 play.onclick();assert.match(play.textContent,/RESUME/);now+=2000;play.onclick();tick(now);
 assert.equal(element('progress').value,12);
 const cam=element('camShow');cam.onclick({currentTarget:cam});assert.match(cam.textContent,/FULL BODY/);
 await element('fullShow').onclick();assert.equal(doc.fullscreenElement,element('concert'));
 now+=18000;tick(now);assert.equal(element('phase').textContent,'FINAL POSE');
 element('replayShow').onclick();tick(now);assert.equal(element('progress').value,0);
 element('stageExport').onclick();assert.match(downloads[0],/AvatarSpec.json/);
 element('consent').checked=true;await element('submitBtn').onclick();
 assert.match(element('takeoverStatus').innerHTML,/SUBMITTED/);
 click({view:'moderator'});const [row]=JSON.parse(store.get('festivalos-maria-subs'));
 await click({moderate:'approved',id:row.submissionId});
 assert.match(store.get('festivalos-maria-subs'),/approved/);
});

test('porcelain face has finite normals and index range suitable for WebGL',async()=>{
 const {faceMesh}=await import('../apps/avatar-studio/js/stage/portrait.js');
 const {vertices,indices}=faceMesh();
 assert.ok(vertices.every(Number.isFinite));
 assert.ok(indices.length>50000&&indices.every(i=>i<vertices.length/6&&i<65536));
});
test('both looks animate every style through reveal and drop',()=>{
 for(const fantasy of [true,false])for(const style of OPTIONS.styles){
  const c=costume({...DEFAULT_SPEC,...style,styleId:style.id},fantasy);
  for(const t of [5,7.8,9,12.35,15,28]){
   const shapes=[];
   performer((m,x,y,z,color,light,type)=>{assert.ok(m.every(Number.isFinite));shapes.push(type)},c,score(t));
   assert.equal(shapes.includes('face'),fantasy);
  }
 }
});
test('glass disperses on drop and respects reduced motion',async()=>{
 const {scatter}=await import('../apps/avatar-studio/js/stage/crystal.js');
 const count=(t,quiet)=>{let n=0;scatter(()=>n++,score(t),false,quiet);return n};
 assert.equal(count(11.9,false),0);assert.ok(count(12.1,false)>120);assert.equal(count(12.1,true),0);assert.equal(count(15,false),0);
});
