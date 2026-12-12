// The bundled asset uses uncompressed, tightly packed glTF 2.0 accessors.
export function readAtlas(buffer){
 const view=new DataView(buffer);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2)throw Error('ATLAS GLB invalid');
 const len=view.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,len)));
 const names=doc.skins[0].joints.map(i=>doc.nodes[i].name.split(':').pop());
 function array(i){
  const a=doc.accessors[i],b=doc.bufferViews[a.bufferView];
  const Type={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[a.componentType];
  if(!Type||b.byteStride)throw Error('Format ATLAS incompatibil');
  return new Type(buffer,28+len+(b.byteOffset||0)+(a.byteOffset||0),a.count*({VEC3:3,VEC4:4,SCALAR:1}[a.type]));
 }
 const parts=[];
 for(const mesh of doc.meshes)for(const p of mesh.primitives){
  const a=p.attributes;
  parts.push({name:mesh.name,material:parseInt(doc.materials[p.material].name,10),
   position:array(a.POSITION),normal:array(a.NORMAL),joint:array(a.JOINTS_0),weight:array(a.WEIGHTS_0),indices:array(p.indices)});
 }
 return {names,parts,buffer};
}
function normalizedBone(name){return name.split(':').pop().replace(/^mixamorig_?/i,'')}
export function readMotion(data,names){
 if(data.format!=='ATLAS1'||!Array.isArray(data.frames)||!Array.isArray(data.names)||!Number.isFinite(data.fps)||data.fps<1||data.fps>120||data.frames.length<2||data.frames.length>data.fps*180+1)throw Error('Clip invalid. Folosește exportul ATLAS1 din Unity sau Blender.');
 const source=data.names.map(normalizedBone);
 const map=names.map(n=>source.indexOf(n));
 if(map.some((idx,i)=>idx<0&&!names[i].endsWith('End')&&!names[i].endsWith('4')))throw Error('Oase lipsă. Folosește rig-ul Atlas_YBot cu degetele active.');
 const frames=data.frames.map(row=>{
  if(!Array.isArray(row)||row.length!==source.length*7||!row.every(Number.isFinite))throw Error('Cadru invalid');
  const out=new Float32Array(names.length*7);
  map.forEach((j,i)=>{
   if(j<0){out[i*7+3]=1;return}
   const a=j*7,q=Math.hypot(...row.slice(a,a+4));
   if(q<.97||q>1.03||row.slice(a+4,a+7).some(x=>Math.abs(x)>100))throw Error('Transformare incompatibilă');
   out.set(row.slice(a,a+7),i*7);
  });
  return out;
 });
 return {frames,fps:data.fps,duration:(frames.length-1)/data.fps};
}
export function sampleMotion(clip,time){
 const f=Math.min(clip.frames.length-1,Math.max(0,time*clip.fps)),i=Math.floor(f);
 return blendMotion(clip.frames[i],clip.frames[Math.min(i+1,clip.frames.length-1)],f-i);
}
export function blendMotion(a,b,u){
 const out=new Float32Array(a.length);
 for(let i=0;i<a.length;i+=7){
  const flip=a[i]*b[i]+a[i+1]*b[i+1]+a[i+2]*b[i+2]+a[i+3]*b[i+3]<0?-1:1;
  for(let k=0;k<7;k++)out[i+k]=a[i+k]*(1-u)+b[i+k]*u*(k<4?flip:1);
  const length=Math.hypot(out[i],out[i+1],out[i+2],out[i+3]);
  for(let k=0;k<4;k++)out[i+k]/=length;
 }
 return out;
}
let atlasPromise;
export function loadAtlas(){
 if(!atlasPromise)atlasPromise=(async()=>{
  let model,idle;
  if(typeof atlasInline!=='undefined'){
   const raw=atob(atlasInline.glb),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   model=bytes.buffer;idle=atlasInline.idle;
  }else{
   const [glb,pose]=await Promise.all([fetch('/assets/Atlas.glb'),fetch('/assets/idle.json')]);
   if(!glb.ok||!pose.ok)throw Error('Lipsesc fișierele ATLAS');
   model=await glb.arrayBuffer();idle=await pose.json();
  }
  const asset=readAtlas(model);
  asset.idle=readMotion(idle,asset.names);
  return asset;
 })().catch(error=>{atlasPromise=null;throw error});
 return atlasPromise;
}

export function stagePose(asset,clip,seconds,preview=false){
 const idle=sampleMotion(asset.idle,seconds%asset.idle.duration);
 if(!clip||preview||seconds<=12)return idle;
 const t=seconds-12;
 const pose=sampleMotion(clip,Math.min(t,clip.duration));
 return t>=.35?pose:blendMotion(idle,pose,t/.35);
}

// Keep the rig and bind matrices intact. Only edit glTF material factors.
export function atlasPalette(c){
 const chalk=c.shell.map((q,i)=>.54+.25*q+.15*c.skin[i]);
 return [null,chalk,[.047,.062,.083],c.trim,[.16,.19,.23],[.04,.029,.035],[.57,.48,.48],c.b,c.hair.map(q=>.53+.31*q)];
}
export function exportAtlas(buffer,c){
 const view=new DataView(buffer),n=view.getUint32(12,true);
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
 const colors=atlasPalette(c);
 // Match the static fit used by the stage vertex shader.
 const source=buffer.slice(0),seen=new Set();
 const ramp=(a,b,x)=>{const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)};
 for(const mesh of doc.meshes)for(const primitive of mesh.primitives){
  const id=primitive.attributes.POSITION;
  if(seen.has(id))continue;
  seen.add(id);
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];
  const vertices=new Float32Array(source,28+n+(v.byteOffset||0)+(a.byteOffset||0),a.count*3);
  a.min=[Infinity,Infinity,Infinity];a.max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<vertices.length;i+=3){
   const x=Math.abs(vertices[i]),y=vertices[i+1],z=vertices[i+2];
   const face=ramp(1.553,1.58,y)*(1-ramp(1.68,1.72,y));
   vertices[i]*=(1+face*c.traits[2]*.074)*(1+(c.width-1)*.52*(1-ramp(1.43,1.58,y))*(1-ramp(.18,.37,x))*ramp(.75,.99,y));
   vertices[i+1]+=.003*c.traits[1]*Math.exp(-Math.abs(y-1.611)*114)*ramp(.067,.093,z)*ramp(.002,.021,x)
    +.0027*c.traits[0]*Math.exp(-Math.abs(y-1.668)*100)*ramp(.047,.068,z)*ramp(.026,.052,x);
   for(let j=0;j<3;j++){a.min[j]=Math.min(a.min[j],vertices[i+j]);a.max[j]=Math.max(a.max[j],vertices[i+j])}
  }
 }
 for(const m of doc.materials){
  const k=parseInt(m.name,10);
  const p=m.pbrMetallicRoughness??={};
  p.baseColorFactor=[...colors[k].map(x=>x**2.2),1];
  p.metallicFactor=[2,3,4,7].includes(k)?.84:.045;
  p.roughnessFactor=p.metallicFactor>.5?.24:.46;
 }
 const json=new TextEncoder().encode(JSON.stringify(doc)),size=(json.length+3)&~3;
 const output=new Uint8Array(buffer.byteLength+size-n);
 output.set(new Uint8Array(buffer,0,20));output.fill(32,20,20+size);output.set(json,20);
 output.set(new Uint8Array(source,20+n),20+size);
 const header=new DataView(output.buffer);
 header.setUint32(8,output.length,true);header.setUint32(12,size,true);
 return output.buffer;
}
