// Project the same joint positions onto a flat canvas, using painter's order.
export function fallback(canvas){
 const ctx=canvas.getContext('2d');
 let queue=[],project,energy;
 function begin({yaw,target,distance},a,b,time,e){
  energy=e;queue=[];
  const w=canvas.width,h=canvas.height,x=Math.sin(yaw),z=Math.cos(yaw);
  ctx.fillStyle='#070412';ctx.fillRect(0,0,w,h);
  project=(u,v,r)=>{
   const depth=distance-u*x-r*z,k=h*1.125/depth;
   return [w/2+k*(u*z-r*x),h/2-k*(v-target),depth,k];
  };
 }
 function draw(m,x,y,z,tint,light,type,identity){
  const [u,v,d,k]=project(...m.slice(12)),[l,h]=project(m[12]+m[4]*y,m[13]+m[5]*y,m[14]+m[6]*y);
  if(d<.3||(light<0&&light> -3.5))return;
  queue.push([d,()=>{
   ctx.fillStyle=ctx.strokeStyle='rgb('+tint.map(q=>Math.min(255,Math.round(q*230*energy*(light>0?light:.89)))).join(',')+')';
   ctx.beginPath();
   if(type==='ring'){
    ctx.ellipse(u,v,x*k,x*k*Math.max(.12,Math.abs(m[6])),0,0,Math.PI*2);ctx.lineWidth=2;ctx.stroke();
   }else{
    ctx.ellipse(u,v,Math.max(x*k,.7),Math.max(Math.hypot(l-u,h-v),.6),Math.atan2(h-v,l-u)-Math.PI/2,0,Math.PI*2);ctx.fill();
   }
   if(type==='face'&&identity){
    const W=x*k,H=y*k;
    for(const side of [-1,1]){
     ctx.beginPath();
     ctx.fillStyle='rgb('+identity.iris.map(q=>Math.round(q*255)).join(',')+')';
     ctx.ellipse(u+side*.4*W,v,W*.16,H*(identity.traits[0]<0?.012:.082),-side*.14*identity.traits[0],0,Math.PI*2);ctx.fill();
     ctx.beginPath();ctx.fillStyle='#24171c';ctx.ellipse(u+side*.4*W,v,W*.062,H*(identity.traits[0]<0?.012:.052),0,0,Math.PI*2);ctx.fill();
     ctx.beginPath();ctx.fillStyle='#8c4146';ctx.ellipse(u+side*.14*W,v+H*.43,W*.15,H*.032,-side*.21*identity.traits[1],0,Math.PI*2);ctx.fill();
    }
   }
  }]);
 }
 return {draw,begin,end(){queue.sort((a,b)=>b[0]-a[0]).forEach(q=>q[1]())},dispose(){queue=[]}};
}
