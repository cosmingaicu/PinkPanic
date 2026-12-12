import {BPM} from './score.js';
// Schedule a short original sequence directly against the audio clock.
export function soundtrack(duration=30){
 const A=window.AudioContext||window.webkitAudioContext;
 if(!A)return null;
 const ctx=new A(),master=ctx.createGain();
 master.gain.value=.45;master.connect(ctx.destination);
 function voice(at,hz,duration,level,type,end=hz){
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type=type;osc.frequency.setValueAtTime(hz,at);
  osc.frequency.exponentialRampToValueAtTime(end,at+duration*.76);
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(level,at+.008);
  gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
  osc.connect(gain);gain.connect(master);osc.start(at);osc.stop(at+duration);
 }
 const start=ctx.currentTime+.06;
 // Inharmonic glass overtones answer the two hand contacts.
 for(const contact of [6.8,7.48,12]){
  for(const ratio of [1,1.49,2.71,3.83,5.16]){
   const f=contact===12?392:523.25;
   voice(start+contact+.007*ratio,f*ratio,1.9/Math.sqrt(ratio),.065/ratio,'sine',f*ratio*.997);
  }
 }
 const beats=Math.ceil(duration*BPM/60);
 for(let i=0;i<beats;i++){
  const at=start+i*60/BPM,root=55*2**([0,-2,-5,-7][Math.floor(i/4)%4]/12);
  if(i%4===0)for(const m of [2,3,4.76])voice(at,root*m,1.96,.084,'triangle');
  if(i>=8&&i<beats-8)voice(at,155,.32,i<24?.24:.68,'sine',39);
  if(i>=16&&i<24)for(let k=0;k<4;k++)voice(at+k*.125,240+i*11,.09,.035,'square',95);
  if(i===16)voice(at,60,4,.09,'sawtooth',1220);
  if(i>=24&&i<beats-6){
   voice(at+.21,root,.28,.33,'triangle');
   voice(at+.25,6500,.06,.044,'triangle',2900);
   if(i%2)voice(at,347,.15,.11,'triangle',101);
   for(let j=0;j<2;j++)voice(at+j*.25,root*[8,6,9,12,8,6,4,6][(i*2+j)%8],.245,.071,'triangle');
  }
 }
 return {time:()=>Math.max(0,ctx.currentTime-start),resume:()=>ctx.resume(),pause:()=>ctx.suspend(),close:()=>ctx.close(),
  mute:on=>master.gain.setTargetAtTime(on?0:.45,ctx.currentTime,.01)};
}
