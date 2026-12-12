export const BPM=120;
export function fade(t,a,b){
 const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);
}
export function score(t,quiet=false,preview=false){
 const beat=t*BPM/60, wave=Math.PI*beat;
 const state=preview?'IDLE':t<2?'IDLE':t<4?'WALK_IN':t<6?'TRANSFORMATION':t<8?'AWAKENING':t<12?'BUILDUP':t<16?'BEAT_DROP':t<25?'DANCE_LOOP':'FINAL_POSE';
 const intro=preview?1:fade(t,2,4),finish=preview?0:fade(t,25,26.5);
 const dance=preview?0:fade(t,11.5,12.35)*(1-finish);
 const step=preview?0:fade(t,2,2.4)*(1-fade(t,3.55,4));
 const sway=Math.sin(wave),pulse=quiet?.18:Math.exp(-5*(beat%1));
 const reach=preview?0:fade(t,6,11.9)*(1-fade(t,12,12.45));
 const power=preview?1:fade(t,4,6);
 const stride=step+.68*dance;
 const groove=dance*(quiet?.55:1);
 return {t,state,beat,preview,intro,finish,dance,power,pulse,reach,stride,sway,groove,
  lean:.13*groove*sway+.08*finish,
  twist:.38*groove*Math.cos(wave)+.12*step*sway-.32*finish+.085*Math.sin(2*t),
  bob:.014*Math.sin(3*t)-.105*groove*(.5+.5*Math.cos(wave*2))-.065*reach,
  energy:preview?1:.035+.965*fade(t,0,5),
  drop:quiet||preview?0:fade(t,11.8,12)*(1-fade(t,12,13.4))};
}
export function camera(s,mode,quiet,aspect,fantasy=false){
 const {t,drop,preview}=s;
 let yaw=.14,pitch=.04,distance=3.36,target=1.28;
 if(mode==='ARENA'){distance=6.9;pitch=.21;yaw=-.24}
 else if(mode==='ORBIT'&&!quiet)yaw=t*.46;
 else if(mode==='CINEMA'&&!quiet){
  if(preview)yaw=.39*Math.sin(.63*t);
  else if(t<4){distance=9-1.1*t;yaw=.35-.09*t}
  else if(t<8){yaw=-.94+fade(t,4,8)*1.25;distance=4.6-2.95*fade(t,4,7.8);target+=.64*fade(t,4,7.8)}
  else if(t<12){yaw=.31*(1-fade(t,8,12));distance=1.65+2*fade(t,8,11);target+=.64*(1-fade(t,8,11))}
  else if(t<25){yaw=.54*Math.sin((t-12)*.87);distance+=2.9*drop+2.4*fade(t,17,19)*(1-fade(t,19,21));pitch=-.09+.13*Math.cos(t*1.6)}
  else {distance+=1.3*fade(t,25,30);yaw=.28*(1-fade(t,25,30))}
 }
 if(fantasy&&mode==='CINEMA'&&!quiet&&!preview&&t>=6&&t<12){
  const approach=fade(t,6,7.8);
  const close=fade(t,8,11.98);
  yaw=yaw*(1-approach)+approach*(.12-.18*close);
  pitch=.04-.108*approach;
  target=target*(1-approach)+(1.86+.096*close)*approach;
  distance=distance*(1-approach)+approach*(1.93-.29*close);
 }
 return {yaw,pitch,distance:distance*Math.max(1,.89/aspect),target};
}
