import {faceMesh} from './portrait.js';
// Column-major rigid transforms. Local y is the long axis of a limb.
export function joint(p,x=0,y=0,z=0,a=0,b=0,c=0){
 const A=Math.cos(a),B=Math.cos(b),C=Math.cos(c),u=Math.sin(a),v=Math.sin(b),w=Math.sin(c);
 const m=[C*B,w*B,-v,0,C*v*u-w*A,w*v*u+C*A,B*u,0,C*v*A+w*u,w*v*A-C*u,B*A,0,x,y,z,1];
 if(!p)return m;
 for(let i=0;i<16;i+=4){
  const [l,h,d]=m.slice(i,i+3);
  for(let k=0;k<3;k++)m[i+k]=p[k]*l+p[k+4]*h+p[k+8]*d+(i===12?p[k+12]:0);
 }
 return m;
}
function geometry(type){
 if(type==='shard')return {
  vertices:[-.74,-1,0,0,0,1, 1,-.38,0,0,0,1, -.02,1,0,0,0,1, 0,-.2,.9,.42,-.33,.81],
  indices:[0,1,2,0,1,3,1,2,3,2,0,3]
 };
 if(type==='face')return faceMesh();
 const vertices=[],indices=[],ring=type==='ring', n=ring?96:type==='plate'?8:18, rows=ring?8:12;
 for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
  const t=i/n*Math.PI*2,f=j/rows,h=f*Math.PI,r=Math.sin(h),x=Math.cos(t),z=Math.sin(t);
  if(ring){
   const q=Math.cos(2*h),s=Math.sin(2*h);
   vertices.push(x*(1+.013*q),s*.013,z*(1+.013*q),x*q,s,z*q);
  }else{
   const radius=type==='plate'?Math.pow(r,.45)*(.72+.45*f):r;
   vertices.push(x*radius,-Math.cos(h),z*radius,x*r,-Math.cos(h),z*r);
  }
  const k=j*(n+1)+i;
  if(i<n&&j<rows)indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
 }
 return {vertices,indices};
}
const vertex=`
attribute vec3 pos,normal;
uniform mat4 frame;
uniform vec3 size,eye,right,up,forward;
uniform vec2 lens;
uniform float light;
varying vec3 N,P,local;
uniform vec3 traits,iris,hairTint;
varying float depth;
void main(){
 local=pos;
 vec3 sculpt=pos;
 if(light< -4.5 && light> -5.5)sculpt.x*=1.+traits.z*.24*max(0.,-pos.y);
 P=(frame*vec4(sculpt*size,1.)).xyz;
 N=mat3(frame)*(normal/size);
 vec3 d=P-eye;
 depth=dot(d,forward);
 gl_Position=vec4(vec2(dot(d,right),dot(d,up))*lens,depth*1.001-.1,depth);
}`;
const fragment=`
precision highp float;
varying vec3 N,P,local;
uniform vec3 traits,iris,hairTint;
varying float depth;
uniform vec3 eye,tint,accent,secondary;
uniform float light,time,energy;
float hash(vec2 p){return fract(sin(dot(p,vec2(71.37,153.16)))*4375.87);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void main(){
 vec3 n=normalize(N),v=normalize(eye-P),r=reflect(-v,n);
 float edge=pow(1.-abs(clamp(dot(n,v),-1.,1.)),3.);
 float sky=smoothstep(.03,.12,r.y)*(.24+.65*smoothstep(.55,1.,r.y));
 float strip=pow(max(0.,1.-abs(r.y+.24)*6.),3.)+pow(max(0.,1.-abs(r.x-.42)*5.),4.);
 float key=pow(max(0.,dot(r,normalize(vec3(-.6,.65,.5)))),13.);
 vec3 env=vec3(.07,.08,.15)+vec3(.8,.87,1.)*(sky+strip*1.45+key*2.);
 env+=secondary*max(0.,-r.x)*.74+accent*max(0.,r.x)*.55;
 vec3 color=tint*env+edge*(mix(secondary,accent,.5+.5*n.x)*.62+vec3(.25));
 if(light>0.)color=tint*light+vec3(.36)*max(0.,light-1.);
 if(light<0. && light> -1.5){
  float radius=length(P.xz);
  float reflection=pow(max(0.,cos(atan(P.z,P.x)*20.+sin(radius*15.)*.37)),6.);
  color=vec3(.022,.016,.047)+secondary*(.11+.19*reflection)*smoothstep(.2,2.,radius)
    +accent*.105*pow(max(0.,cos(radius*9.-time*2.)),9.);
 }
 if(light< -1.5 && light> -2.5){
  vec2 q=P.xy-vec2(0.,1.52);
  float r=length(q),theta=atan(q.y,q.x);
  float rays=pow(abs(sin(theta*32.+sin(theta*13.)*4.+time*.17)),12.);
  float arc=exp(-abs(r-2.78)*1.8);
  float mist=exp(-r*.31)*(.37+.14*sin(theta*5.+r-time*.66));
  color=secondary*(arc*.77+mist)+accent*(.13*mist+arc*rays*.38)+vec3(.08,.065,.16)*arc;
 }
 if(light< -2.5 && light> -3.5){
  vec2 p=P.xy*vec2(.48,.69)+vec2(.09*time,.04*time);
  float fog=noise(p)*.5+noise(p*2.7)*.28+noise(p*6.8)*.16+noise(p*15.)*.08;
  float aura=exp(-length((P.xy-vec2(0.,2.))*vec2(.15,.23)));
  vec2 pane=P.xy*1.41+vec2(.1*noise(p*6.),.1*noise(p*5.));
  vec2 cell=floor(pane);float first=9.,second=9.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   vec2 tile=cell+vec2(float(i),float(j));
   vec2 shift=vec2(hash(tile),hash(tile+7.13));
   float dist=length(tile+shift-pane);
   second=min(second,max(first,dist));first=min(first,dist);
  }
  float cracks=(1.-smoothstep(.0,.024,second-first))*smoothstep(.29,.64,noise(p*.74+2.));
  color=mix(vec3(.002,.021,.044),vec3(.32,.74,.91),smoothstep(.21,.91,fog)*aura*1.6)+aura*vec3(.02,.13,.18)+vec3(.19,.36,.44)*cracks;
 }
 if(light< -3.5){
  float diffuse=max(0.,dot(n,normalize(vec3(-.6,.7,.53))));
  color=tint*(vec3(.36,.46,.54)+diffuse*vec3(.67,.63,.58))+vec3(.23,.71,.88)*edge;
  color+=vec3(.24,.38,.47)*pow(max(0.,r.y),9.);
 }
 if(light< -5.5){
  float strands=.88+.085*sin(local.x*120.+local.z*15.)+.04*sin(local.x*218.);
  float sheen=pow(max(0.,1.-abs(n.y-.58)),6.);
  color=tint*strands*(.49+.66*max(0.,dot(n,normalize(vec3(-.5,.9,.43)))))+vec3(.11,.12,.17)*sheen+edge*secondary*.37;
 }else if(light< -4.5){
  float key=max(0.,dot(n,normalize(vec3(-.56,.74,.72))));
  float bounce=max(0.,dot(n,normalize(vec3(.8,-.4,.4))));
  color=tint*(vec3(.54,.47,.46)+key*.67+bounce*vec3(.11,.19,.3));
  color+=edge*vec3(.13,.41,.53)+vec3(.12,.104,.091)*pow(max(0.,dot(r,normalize(vec3(-.35,.71,.67)))),16.);
  if(local.z>.35){
   float x=abs(local.x),y=local.y;
   float smile=traits.y;
   float socket=exp(-pow(abs((x-.39)/.32),2.)-pow(abs(y/.17),2.));
   color*=1.-.25*socket;
   float blush=exp(-pow(abs((x-.53)/.27),2.)-pow(abs((y+.235)/.147),2.));
   color=mix(color,color*vec3(1.13,.77,.77),blush*.72);
   float lipX=x/.298;
   float seam=-.449+.027*smile*lipX*lipX+.009*cos(lipX*5.);
   float lipY=y-seam;
   float lipH=(lipY>0.?.044+.014*sin(lipX*7.):.061)*max(0.,1.-lipX*lipX);
   if(lipX<1.){
    vec3 lip=color*vec3(1.04,.61,.66);
    lip+=.12*exp(-abs(lipY+.03)*95.)*(1.-lipX);
    color=mix(color,lip,1.-smoothstep(lipH,lipH+.009,abs(lipY)));
    color=mix(color,vec3(.16,.049,.061),1.-smoothstep(.004,.012,abs(lipY)));
   }
   vec2 nostril=vec2((x-.087)/.048,(y+.279)/.017);
   color*=1.-.66*(1.-smoothstep(.38,1.3,length(nostril)));
   float u=(x-.39)/.214;
   float sharp=max(0.,traits.x);
   float line=-.018+(.021+sharp*.039)*u;
   float blink=traits.x<-.5?0.:smoothstep(.0,.11,abs(mod(time+1.3,4.27)-2.1));
   float width=max(0.,1.-u*u);
   float top=line+(.068-.021*sharp)*width*blink;
   float bottom=line-.038*width*blink;
   if(abs(u)<1.07){
    float lid=1.-smoothstep(.005,.017,abs(y-top));
    float pupilX=(x-.389)*.76;
    float pupilY=y+.007;
    float dist=length(vec2(pupilX,pupilY));
    if(y<top&&y>bottom){
     color=vec3(.86,.82,.79)*(.78+.18*width);
     vec3 irisCol=iris*(.41+.31*sin(atan(pupilY,pupilX)*28.)*.24+.42*smoothstep(-.037,.043,-pupilY));
     irisCol=mix(irisCol,vec3(.046,.036,.047),smoothstep(.042,.056,dist));
     color=mix(irisCol,color,smoothstep(.055,.058,dist));
     color=mix(vec3(.023,.017,.024),color,smoothstep(.022,.028,dist));
     color+=vec3(.94)*(1.-smoothstep(.006,.014,length(vec2(pupilX+.017*sign(local.x),pupilY-.016))));
    }
    color=mix(color,vec3(.065,.037,.048),lid*.98);
    color*=1.-.19*(1.-smoothstep(.001,.01,abs(y-bottom)));
   }
   float fold=line+.041+width*.084;
   color*=1.-.19*(1.-smoothstep(.0,.018,abs(y-fold)))*width;
   float brow=.139+.037*cos((x-.47)*7.)+.017*(1.-smile)*u;
   float thickness=.008+.023*(1.-smoothstep(.21,.68,x));
   if(x>.146&&x<.691)color=mix(color,hairTint*.51+.026,1.-smoothstep(thickness*.49,thickness,abs(y-brow)));
   color+=.021*(hash(floor(local.xy*350.))-.5);
  }
 }
 if(light>0.)color=mix(color,tint,0.19);
 color=mix(color,vec3(.037,.017,.073),smoothstep(6.,36.,depth)*.85);
 gl_FragColor=vec4(color*energy,1.);
}`;
export function engine(canvas){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:true});
 if(!gl)return null;
 const program=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,src);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const positions=[],faces=[],meshes={};
 for(const name of ['orb','plate','ring','face','shard']){
  const {vertices,indices}=geometry(name);
  meshes[name]=[indices.length,faces.length*2];
  faces.push(...indices.map(i=>i+positions.length/6));positions.push(...vertices);
 }
 function buffer(target,data){
  const id=gl.createBuffer();gl.bindBuffer(target,id);gl.bufferData(target,data,gl.STATIC_DRAW);return id;
 }
 const vb=buffer(gl.ARRAY_BUFFER,new Float32Array(positions)),ib=buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(faces));
 function bindScene(){
 gl.useProgram(program);
 gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
 for(const [i,name] of ['pos','normal'].entries()){
  const a=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12);
 }
 }
 const U={};
 for(const key of 'size frame eye right up forward lens accent secondary time light tint energy traits iris hairTint'.split(' '))U[key]=gl.getUniformLocation(program,key);
 gl.enable(gl.DEPTH_TEST);
 function begin({yaw,pitch,distance,target},accent,secondary,time,energy){
  bindScene();gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.016,.01,.036,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const x=Math.sin(yaw),z=Math.cos(yaw),h=Math.sin(pitch),k=Math.cos(pitch);
  gl.uniform3f(U.eye,x*k*distance,target+h*distance,z*k*distance);
  gl.uniform3f(U.forward,-x*k,-h,-z*k);gl.uniform3f(U.right,z,0,-x);gl.uniform3f(U.up,-x*h,k,-z*h);
  gl.uniform2f(U.lens,2.25*canvas.height/canvas.width,2.25);
  gl.uniform3fv(U.accent,accent);gl.uniform3fv(U.secondary,secondary);
  gl.uniform1f(U.time,time);gl.uniform1f(U.energy,energy);
 }
 function draw(frame,x,y,z,tint,light=0,type='orb',identity){
  if(identity){gl.uniform3fv(U.traits,identity.traits);gl.uniform3fv(U.iris,identity.iris);gl.uniform3fv(U.hairTint,identity.hair)}
  gl.uniformMatrix4fv(U.frame,false,frame);gl.uniform3f(U.size,x,y,z);
  gl.uniform3fv(U.tint,tint);gl.uniform1f(U.light,light);
  const [count,offset]=meshes[type];gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,offset);
 }
 return {gl,begin,draw,dispose(){gl.deleteBuffer(vb);gl.deleteBuffer(ib);gl.useProgram(null);gl.deleteProgram(program)}};
}
