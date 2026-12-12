import {scatter} from './crystal.js';
import {joint as J} from './engine.js';
import {performer} from './performer.js';
export function arena(g,c,s,view,eco,quiet){
 const {a,b}=c,{t,pulse,drop,power}=s;
 const clock=quiet?t*.12:t;
 const dark=[.105,.09,.157],silver=[.38,.36,.48],pink=[1,.154,.53];
 const glow=.95+pulse*.34+drop*.34,draw=g.draw;
 g.begin(view,a,b,t,s.energy);
 draw(J(null,0,1.52,-8),35,35,.08,b,c.fantasy?-3:-2);
 const portal=J(null,0,1.52,-3.9,Math.PI/2);
 if(!c.fantasy||(!s.preview&&(t<6||t>=12))||view.distance>3.1){
 draw(J(null,0,-.52,0),24,.39,24,dark,-1);
 draw(J(null,0,-.27,0),2.52,.27,2.52,dark,-1,'plate');
 for(let i=0;i<8;i++){
  const r=i===0?.85:1.41+i*.38;
  draw(J(null,0,-.012-r*.024,0),r,.45,r,i%3===0?a:b,i%3===0?glow:.55,'ring');
 }
 }
 if(!c.fantasy||t>=12&&!s.preview)for(let i=0;i<7;i++){
  const r=1.74+i*.266+(i===0?drop*.38:0);
  draw(J(portal,0,-i*.18,0,i%2*.16*Math.sin(clock),0,i%3*.093),r,r,r,i%3===0?a:b,i%2?glow:.42,'ring');
 }
 if(!c.fantasy||t>=12&&!s.preview)for(let i=0;i<48;i++){
  const spoke=J(portal,0,0,0,0,i*Math.PI/24+clock*.12);
  const height=i%4===0?.61:.24+.115*Math.sin(clock*4+i);
  draw(J(spoke,0,0,2.47),.106,.277,height,silver,0,'plate');
  draw(J(spoke,0,.286,2.47),.019,.02,height*.93,i%4===0?a:b,glow);
 }
 if(!c.fantasy||t>=12&&!s.preview)for(const d of [-1,1])for(let i=0;i<12;i++){
  const x=d*(3.52+i*.87),y=2.8+1.79*Math.cos(i*.86+clock*.45),z=-6+i*.44;
  const tower=J(null,x,y-1,z,0,0,-d*.23);
  draw(tower,.57,y+1,.75,dark,0,'plate');
  draw(J(tower,0,0,.74),.031,y,.038,i%2?b:pink,glow);
  const laser=J(null,d*(2.45+i*.38),.02,-2.36-i*.25,.26*Math.sin(clock*.7+i*.1),0,d*(.86*Math.cos(clock*.67+i*.13)+.18));
  draw(J(laser,0,6,0),.009+drop*.009,6,.009,i%3?b:a,glow);
  if(i<6)draw(J(null,d*(1.9+i*.65),-.119,1,1.57),.014,15,.013,b,.94);
 }
 for(let i=0;i<(eco?70:210);i++){
  const phase=i*2.39996+clock*.19,r=1.57+(i*73%109)*.059+drop*2;
  const y=(i*.713+clock*(.32+i%5*.08))%7;
  draw(J(null,r*Math.sin(phase),y,r*Math.cos(phase)-3),.012,.013+drop*.08,.012,i%3?a:c.fantasy?b:pink,glow,'shard');
 }
 if(!c.atlas&&s.intro>0)performer(draw,c,s,eco,quiet);
 if(c.fantasy)scatter(draw,s,eco,quiet);
 if(!s.preview&&t<6){
  const r=.045+.55*(1-power)*s.intro;
  draw(J(null,0,1.45,0),r,r,r,a,Math.min(14,1.8/s.energy));
  for(let i=0;i<12;i++){
   const k=.08+.088*i*s.intro;
   draw(J(null,0,1.45,0,i*.16+clock,i*.27),k,k,k,b,1.4,'ring');
  }
 }
}
