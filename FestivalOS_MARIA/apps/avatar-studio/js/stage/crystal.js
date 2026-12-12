import {joint as J} from './engine.js';
import {fade} from './score.js';

// Branches grow in the plane just in front of each palm. Keep the centre clear.
export function fracture(draw,palm,d,s,eco,quiet){
 const time=s.preview?9.5:s.t;
 if(time<6||time>12.01)return;
 const grow=s.preview?.84:fade(time,6.1+(d+1)*.34,9.85);
 if(!grow)return;
 const ink=[.51,.85,.96],x0=palm[12],y0=palm[13],z=palm[14]+.047;
 const arc=(x,y,X,Y,r)=>{
  const length=Math.hypot(X-x,Y-y);
  if(length>.0002)draw(J(null,(x+X)/2,(y+Y)/2,z,0,0,Math.atan2(y-Y,x-X)+Math.PI/2),r,length*.515,r,ink,.88+.21*s.pulse,'shard');
 };
 for(let i=0;i<(eco?4:8);i++){
  let x=x0,y=y0;
  const direction=-1.52+i*(eco?1.03:.461);
  for(let k=0;k<6;k++){
   const h=i*39.4+k*6.28*.73+d*2.7;
   const length=(.18+.094*Math.sin(h))*Math.max(0,Math.min(1,grow*6-k));
   if(!length)break;
   const angle=direction+.37*Math.cos(h*.71);
   const X=x+d*length*Math.cos(angle),Y=y+length*Math.sin(angle);
   arc(x,y,X,Y,.0018-k*.00019);
   if(k%2===1&&!eco)arc(x,y,x+d*length*.77*Math.cos(angle+.89),y+length*.77*Math.sin(angle+.89),.00082);
   x=X;y=Y;
  }
 }
 if(!quiet&&!s.preview){
  const ring=.09+.26*((time*.84)%1);
  draw(J(null,x0,y0,z,Math.PI/2),ring,.05,ring,ink,.87,'ring');
 }
}

export function scatter(draw,s,eco,quiet){
 if(s.preview||quiet||s.t<12||s.t>14.8)return;
 const dt=s.t-12;
 for(let i=0;i<(eco?56:164);i++){
  const d=i%2?1:-1,k=i*2.39996,scale=(.013+(i%9)*.006)*(1-fade(dt,1.05,2.81));
  const x=d*(.37+(dt+.08)*(.7+Math.abs(Math.cos(k))*2.2));
  const y=1.97+Math.sin(k)*(.3+dt*1.72)-dt*dt*.69;
  const z=.42+dt*Math.cos(k*3)*1.78;
  draw(J(null,x,y,z,k+dt*3,dt*4+k*.2,k-dt),scale,scale*2.25,scale*.21,[.49,.79,.91],0,'shard');
 }
}
