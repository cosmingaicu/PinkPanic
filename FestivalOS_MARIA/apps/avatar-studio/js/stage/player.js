import {sampleMotion,loadAtlas,readMotion,stagePose,exportAtlas} from './atlas-data.js';
import {atlasRenderer} from './atlas-render.js';
let importedMotion=null;
import {engine} from './engine.js';
import {fallback} from './fallback.js';
import {score,camera,fade,BPM} from './score.js';
import {costume} from './performer.js';
import {arena} from './arena.js';
import {soundtrack} from './audio.js';
export function mountStage(root,spec,identity){
 root.innerHTML=`<div class="fos-screen">
 <canvas aria-label="FestivalOS • scena animată"></canvas><div class="fos-haze"></div>
 <div class="fos-id"></div><strong class="fos-brand">FESTIVAL<span>OS</span></strong>
 <div class="fos-hud"><span id="performerName"></span><span id="renderer"></span></div>
 <div class="fos-hud bottom"><span id="phase"></span><span id="stamp"></span></div>
 </div><progress max="30" value="0" aria-label="Durata spectacolului"></progress>
 <div class="fos-deck"><button id="playShow">▶ PLAY SHOW</button><button id="replayShow">↻ REPLAY SHOW</button>
 <button id="muteShow">MUTE</button><button id="camShow">CAMERA · CINEMA</button>
 <button id="lookShow">LOOK · ATLAS</button><button id="fullShow">FULLSCREEN</button><label><input id="calmShow" type="checkbox"> REDUCED MOTION</label></div>
 <div class="atlas-tools"><button id="clipChoose">↑ IMPORT UNITY CLIP</button><input id="clipFile" hidden type="file" accept=".json">
 <button id="clipPreview" disabled>▶ PREVIEW CLIP</button><button id="clipRemove" disabled>CLEAR CLIP</button><button id="atlasDownload">↓ ATLAS GLB</button>
 <span role="status" id="clipMessage">ATLAS · Se încarcă modelul…</span></div>`;
 const q=selector=>root.querySelector(selector);
 let canvas=q('canvas'),g;
 try{g=engine(canvas)}catch(error){console.warn(error.message);const copy=canvas.cloneNode();canvas.replaceWith(copy);canvas=copy}
 const webgl=!!g;
 if(!g)g=fallback(canvas);
 const c=costume(spec),holo=q('.fos-id'),screen=q('.fos-screen'),brand=q('.fos-brand'),play=q('#playShow');
 holo.innerHTML=identity;
 q('#performerName').textContent=spec.nickname.toUpperCase()+' / '+spec.styleId.toUpperCase();
 let clipOnly=false;
 let atlas=null,asset=null,look=webgl?'ATLAS':'FANTASY';
 const clipStatus=q('#clipMessage');
 function updateClip(){
  q('#clipPreview').disabled=!importedMotion;
  q('#clipRemove').disabled=!importedMotion;
  clipStatus.textContent=importedMotion?'Clip · '+importedMotion.duration.toFixed(1)+' s · intră la 00:12':'ATLAS · Mișcare de repaus · fără coregrafie';
 }
 q('#clipChoose').disabled=true;
 if(webgl)play.disabled=q('#replayShow').disabled=true;
 q('#atlasDownload').onclick=async()=>{
  try{
   const model=await loadAtlas();
   const url=URL.createObjectURL(new Blob([exportAtlas(model.buffer,c)],{type:'model/gltf-binary'}));
   const link=document.createElement('a');link.href=url;link.download='Atlas_'+spec.cinematicStyleId+'.glb';link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }catch(e){clipStatus.textContent=e.message}
 };
 q('#clipChoose').onclick=()=>q('#clipFile').click();
 q('#clipFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
   if(file.size>48000000)throw Error('Fișier prea mare. Maximum 48 MB.');
   const motion=readMotion(JSON.parse(await file.text()),asset.names);
   if(disposed)return;
   resetView();importedMotion=motion;look='ATLAS';Object.assign(c,costume(spec,true));
   q('#lookShow').textContent='LOOK · ATLAS';updateClip();paint();
  }catch(error){clipStatus.textContent='Import nereușit · '+error.message}
  finally{e.target.value=''}
 };
 function resetView(){
  audio?.close();audio=null;clipOnly=false;preview=true;t=0;offset=performance.now();
  paused=false;play.textContent='▶ PLAY SHOW';cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
 }
 q('#clipRemove').onclick=()=>{importedMotion=null;resetView();updateClip();paint()};
 q('#clipPreview').onclick=()=>{
  if(!importedMotion)return;
  audio?.close();audio=null;preview=false;clipOnly=true;t=0;mode=1;
  q('#camShow').textContent='CAMERA · FULL BODY';
  look='ATLAS';q('#lookShow').textContent='LOOK · ATLAS';Object.assign(c,costume(spec,true));resumeClock();
 };
 function duration(){return clipOnly?importedMotion.duration:Math.max(30,15+(importedMotion?.duration||0))}
 
 const modes=['CINEMA','FULL BODY','ARENA','ORBIT'];
 let mode=0,muted=false,audio=null,preview=true,paused=false,t=0,offset=performance.now(),raf,disposed=false;
 let last=offset,frames=0,fps=0,eco=!webgl,slow=0;
 const calm=q('#calmShow');calm.checked=matchMedia('(prefers-reduced-motion: reduce)').matches;
 function paint(){
  const quiet=calm.checked,s=score(clipOnly?15+t%8:t,quiet,preview);
  const scale=Math.min(eco?.85:1.5,devicePixelRatio,(eco?760:1480)/screen.clientWidth);
  const w=Math.max(1,Math.round(screen.clientWidth*scale)),h=Math.max(1,Math.round(screen.clientHeight*scale));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  q('.fos-haze').style.background=c.fantasy?'radial-gradient(ellipse at 50% 45%,transparent 35%,#011e3277 78%,#010608 100%)':'';
  const view=camera(s,modes[mode],quiet,w/h,c.fantasy);
  if(c.fantasy&&preview&&mode===0){
   view.yaw=quiet?0:.12*Math.sin(t*.52);view.target=1.84;
   view.pitch=.02;view.distance=Math.max(1.86,2.05*h/w);
  }
  c.atlas=look==='ATLAS';
  if(c.atlas&&mode===0&&!clipOnly&&(preview||(!quiet&&t>=7.8&&t<12))){
   view.target=2.01;view.distance=Math.max(1.37,1.58*h/w);view.pitch=.016;
  }
  if(c.atlas&&mode===1)view.distance=Math.max(3.8,3.54*h/w);
  arena(g,c,s,view,eco,quiet);g.end?.();
  if(c.atlas&&atlas&&(preview||clipOnly||t>3.1)){
   const pose=clipOnly?sampleMotion(importedMotion,t):stagePose(asset,importedMotion,t,preview);
   atlas.render(view,pose,c,preview||clipOnly?1:fade(t,3.1,6),s.energy);
  }
  holo.style.opacity=preview||clipOnly?0:fade(t,1.8,2.4)*(1-fade(t,3.8,4.7));
  brand.style.opacity=preview||clipOnly?0:fade(t,duration()-3,duration()-1);
  q('.fos-haze').style.opacity=s.energy*(.36+.19*s.pulse+.37*s.drop);
  q('#phase').textContent=preview?'ALTER EGO  /  PREVIEW':s.state.replaceAll('_',' ');
  if(c.atlas&&!preview&&t>=13)q('#phase').textContent=importedMotion?(t-12<importedMotion.duration?'UNITY CLIP':'FINAL POSE'):'ATLAS • IDLE';
  if(clipOnly)q('#phase').textContent='CLIP PREVIEW';
  q('progress').max=duration();
  q('#stamp').textContent=BPM+' BPM  •  '+(preview?'READY':t.toFixed(1)+' / '+duration().toFixed(1)+' s');
  q('#renderer').textContent=(webgl?'WEBGL • '+look:'CANVAS 2D • FALLBACK')+(fps?' / '+fps+' FPS':'')+(eco?' ECO':'');
  q('progress').value=preview?0:t;
 }
 function tick(now){
  if(disposed||paused)return;
  t=Math.max(0,audio?audio.time():(now-offset)/1000);
  if(!preview&&t>=duration()){
   t=duration();paused=true;audio?.close();audio=null;play.textContent='▶ PLAY SHOW';
  }
  frames++;
  if(now-last>1200){
   fps=Math.round(frames*1000/(now-last));frames=0;last=now;
   slow=fps<26?slow+1:0;if(slow>=2)eco=true;
  }
  paint();if(!paused)raf=requestAnimationFrame(tick);
 }
 function resumeClock(){
  offset=performance.now()-t*1000;last=performance.now();frames=0;
  audio?.resume().catch(()=>{audio?.close();audio=null});
  paused=false;play.textContent='Ⅱ PAUSE';cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
 }
 function restart(){
  clipOnly=false;
  audio?.close();audio=null;
  try{audio=soundtrack(duration());audio?.mute(muted)}catch(e){console.warn(e.message)}
  if(!audio)q('#muteShow').textContent='NO AUDIO';
  preview=false;t=0;resumeClock();
 }
 play.onclick=()=>{
  if(preview||t>=duration())return restart();
  if(paused)return resumeClock();
  paused=true;cancelAnimationFrame(raf);audio?.pause();play.textContent='▶ RESUME';
 };
 q('#replayShow').onclick=restart;
 q('#muteShow').onclick=e=>{muted=!muted;audio?.mute(muted);e.currentTarget.textContent=muted?'UNMUTE':'MUTE'};
 q('#lookShow').onclick=e=>{
  if(clipOnly)resetView();
  look=look==='ATLAS'?'FANTASY':look==='FANTASY'?'CHROME':atlas?'ATLAS':'FANTASY';
  Object.assign(c,costume(spec,look!=='CHROME'));
  e.currentTarget.textContent='LOOK · '+look;
  paint();
 };
 q('#camShow').onclick=e=>{mode=(mode+1)%(calm.checked?3:4);e.currentTarget.textContent='CAMERA · '+modes[mode];paint()};
 calm.onchange=()=>{if(calm.checked&&mode===3){mode=1;q('#camShow').textContent='CAMERA · FULL BODY'}paint()};
 q('#fullShow').onclick=async()=>{
  if(root.classList.contains('expanded'))root.classList.remove('expanded');
  else if(document.fullscreenElement)await document.exitFullscreen();
  else try{await root.requestFullscreen()}catch{root.classList.add('expanded')}
  resize();
 };
 function resize(){
  q('#fullShow').textContent=document.fullscreenElement||root.classList.contains('expanded')?'EXIT FULLSCREEN':'FULLSCREEN';
  if(paused)paint();
 }
 function hidden(){if(document.hidden&&!preview&&!paused)play.click()}
 document.addEventListener('visibilitychange',hidden);
 document.addEventListener('fullscreenchange',resize);
 const observer=new ResizeObserver(resize);observer.observe(screen);
 if(webgl)loadAtlas().then(model=>{
  if(disposed)return;
  play.disabled=q('#replayShow').disabled=false;asset=model;atlas=atlasRenderer(g.gl,asset);q('#clipChoose').disabled=false;
  updateClip();paint();
 }).catch(e=>{
  if(disposed)return;
  play.disabled=q('#replayShow').disabled=false;look='FANTASY';q('#lookShow').textContent='LOOK · FANTASY';clipStatus.textContent='ATLAS indisponibil · '+e.message;paint();
 });
 else{q('#lookShow').textContent='LOOK · FANTASY';clipStatus.textContent='ATLAS necesită WebGL. Modul 2D este activ.'}
 paint();raf=requestAnimationFrame(tick);
 return ()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();audio?.close();atlas?.dispose();g.dispose();
  document.removeEventListener('visibilitychange',hidden);document.removeEventListener('fullscreenchange',resize);
  root.classList.remove('expanded');root.replaceChildren()};
}

// Reuse one offscreen WebGL context for the Premium still and its PNG export.
let still;
export function fantasyPortrait(spec){
 if(still===false)return null;
 try{
  if(!still){
   const canvas=document.createElement('canvas');
   canvas.width=720;canvas.height=900;
   const renderer=engine(canvas);
   if(!renderer){still=false;return null}
   still={canvas,renderer};
  }
  const key=JSON.stringify(spec);
  if(still.key!==key){
   const view={yaw:.035,pitch:.012,target:1.97,distance:1.59};
   arena(still.renderer,costume(spec),score(0,false,true),view,false,false);
   still.png=still.canvas.toDataURL('image/png');still.key=key;
  }
  return still.png;
 }catch{still?.renderer?.dispose();still=false;return null}
}

// Capture the same skinned character used on stage for a local portrait.
export async function atlasPortrait(spec){
 const asset=await loadAtlas();
 if(!still)fantasyPortrait(spec);
 if(!still)throw Error('ATLAS necesită WebGL.');
 const key=JSON.stringify(spec);
 if(still.atlasKey!==key){
  const c=costume(spec);c.atlas=true;
  const view={yaw:.09,pitch:.014,target:1.955,distance:1.67};
  still.atlas??=atlasRenderer(still.renderer.gl,asset);
  arena(still.renderer,c,score(0,false,true),view,false,false);
  still.atlas.render(view,asset.idle.frames[0],c,1,1);
  still.atlasPNG=still.canvas.toDataURL('image/png');still.atlasKey=key;
 }
 return still.atlasPNG;
}
