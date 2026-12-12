import {atlasPalette} from './atlas-data.js';
// Per-primitive palettes keep the shader within WebGL 1 uniform limits.
export const atlasVertex=`
attribute vec3 pos,normal;
attribute vec4 indices,weights;
uniform vec4 rot[48],shift[48];
uniform vec3 eye,right,up,forward;
uniform vec2 lens;
uniform float reveal,build;
uniform vec3 traits;
varying vec3 N,P,original;
vec3 spin(vec3 p,vec4 q){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}
void main(){
 vec3 p=vec3(0.),n=vec3(0.);
 vec3 fitted=pos;
 float face=smoothstep(1.553,1.58,pos.y)*(1.-smoothstep(1.68,1.72,pos.y));
 fitted.x*=1.+face*traits.z*.074;
 float mouth=exp(-abs(pos.y-1.611)*114.)*smoothstep(.067,.093,pos.z);
 fitted.y+=.003*traits.y*mouth*smoothstep(.002,.021,abs(pos.x));
 float lid=exp(-abs(pos.y-1.668)*100.)*smoothstep(.047,.068,pos.z);
 fitted.y+=.0027*traits.x*lid*smoothstep(.026,.052,abs(pos.x));
 fitted.x*=1.+build*(1.-smoothstep(1.43,1.58,pos.y))*(1.-smoothstep(.18,.37,abs(pos.x)))*smoothstep(.75,.99,pos.y);
 for(int i=0;i<4;i++){
  int j=int(indices[i]);
  p+=weights[i]*(spin(fitted,rot[j])+shift[j].xyz);
  n+=weights[i]*spin(normal,rot[j]);
 }
 original=pos;N=n;
 P=p*1.345;
 vec3 d=P-eye;
 float depth=dot(d,forward);
 gl_Position=vec4(vec2(dot(d,right),dot(d,up))*lens,depth*1.001-.1,depth);
}`;
export const atlasFragment=`
precision highp float;
varying vec3 N,P,original;
uniform vec3 eye,base,rim;
uniform float metal,reveal,energy;
float seed(vec3 q){
 q=fract(q*vec3(.1031,.11369,.13787));
 q+=dot(q,q.yzx+19.19);
 return fract((q.x+q.y)*q.z);
}
float grain(vec3 p){
 vec3 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(seed(i),seed(i+vec3(1,0,0)),f.x),mix(seed(i+vec3(0,1,0)),seed(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(seed(i+vec3(0,0,1)),seed(i+vec3(1,0,1)),f.x),mix(seed(i+vec3(0,1,1)),seed(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main(){
 vec3 n=normalize(N),v=normalize(eye-P),r=reflect(-v,n);
 float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
 float vein=grain(original*15.)+.29*grain(original*54.)+.12*grain(original*196.);
 float boundary=reveal*2.15-original.y-.16*vein;
 if(boundary<0.)discard;
 float key=max(0.,dot(n,normalize(vec3(-.72,.92,.44))));
 float fill=max(0.,dot(n,normalize(vec3(.8,.21,-.66))));
 vec3 stone=base*(.29+key*.77+fill*.31)*(.79+.28*vein-.12*exp(-abs(vein-.54)*52.));
 stone+=vec3(.26,.39,.61)*fill*fill+vec3(.078)*pow(max(0.,r.y),8.);
 float band=pow(max(0.,1.-abs(r.y-.42)*3.),6.)+pow(max(0.,1.-abs(r.x+.46)*4.),6.);
 vec3 chrome=base*(.21+.53*key)+vec3(.78,.89,1.)*band;
 vec3 col=mix(stone,chrome,metal)+edge*(vec3(.14,.21,.33)+rim*.35);
 col+=rim*exp(-boundary*62.)*1.6;
 gl_FragColor=vec4(col*energy,1.);
}`;
export function atlasRenderer(gl,asset){
 const program=gl.createProgram(),buffers=[];
 for(const [type,src] of [[gl.VERTEX_SHADER,atlasVertex],[gl.FRAGMENT_SHADER,atlasFragment]]){
  const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
  gl.attachShader(program,sh);gl.deleteShader(sh);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const u={};
 for(const k of 'eye right up forward lens rot shift base rim metal energy reveal build traits'.split(' '))u[k]=gl.getUniformLocation(program,k);
 function buffer(data,target=gl.ARRAY_BUFFER){
  const id=gl.createBuffer();buffers.push(id);gl.bindBuffer(target,id);gl.bufferData(target,data,gl.STATIC_DRAW);return id;
 }
 const loc=['pos','normal','indices','weights'].map(k=>gl.getAttribLocation(program,k));
 const parts=asset.parts.map(p=>{
  const bones=Array.from(new Set(p.joint));if(bones.length>48)throw Error('Paletă prea mare');
  const ids=p.joint.map(i=>bones.indexOf(i));
  return {bones,vb:[buffer(p.position),buffer(p.normal),buffer(ids),buffer(p.weight)],ib:buffer(p.indices,gl.ELEMENT_ARRAY_BUFFER),length:p.indices.length,mat:p.material};
 });
 const R=new Float32Array(192),D=new Float32Array(192);
 function render(view,pose,c,reveal,energy){
  gl.useProgram(program);
  const {yaw,pitch,distance,target}=view,x=Math.sin(yaw),z=Math.cos(yaw),k=Math.cos(pitch),h=Math.sin(pitch);
  gl.uniform3f(u.eye,x*k*distance,target+h*distance,z*k*distance);
  gl.uniform3f(u.right,z,0,-x);gl.uniform3f(u.up,-x*h,k,-z*h);gl.uniform3f(u.forward,-x*k,-h,-z*k);
  gl.uniform2f(u.lens,2.25*gl.canvas.height/gl.canvas.width,2.25);
  gl.uniform1f(u.reveal,reveal);gl.uniform1f(u.energy,energy);gl.uniform1f(u.build,(c.width-1)*.52);
  gl.uniform3fv(u.rim,c.a);gl.uniform3fv(u.traits,c.traits);
  const palette=atlasPalette(c);
  for(const p of parts){
   p.bones.forEach((b,j)=>{
    for(let i=0;i<4;i++)R[j*4+i]=pose[b*7+i];
    for(let i=0;i<3;i++)D[j*4+i]=pose[b*7+4+i];
   });
   gl.uniform4fv(u.rot,R);gl.uniform4fv(u.shift,D);
   gl.uniform3fv(u.base,palette[p.mat]);gl.uniform1f(u.metal,[2,3,4,7].includes(p.mat)?1:0);
   p.vb.forEach((buf,i)=>{
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(loc[i]);
    gl.vertexAttribPointer(loc[i],i<2?3:4,i===2?gl.UNSIGNED_BYTE:gl.FLOAT,false,0,0);
   });
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.ib);gl.drawElements(gl.TRIANGLES,p.length,gl.UNSIGNED_SHORT,0);
  }
  loc.forEach(i=>gl.disableVertexAttribArray(i));
 }
 return {render,dispose(){buffers.forEach(b=>gl.deleteBuffer(b));gl.deleteProgram(program)}};
}
