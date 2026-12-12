/** Tiny ZIP writer (STORE method) for downloadable Unity handoff. No npm dependencies. */
const table=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data){let c=0xffffffff;for(const byte of data)c=table[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function zipFiles(files){
 const records=[],central=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const data=Buffer.isBuffer(value)?value:Buffer.from(String(value));
  const filename=Buffer.from(name,'utf8'),crc=crc32(data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
  records.push(local,filename,data);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x0800,8);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);central.push(c,filename);
  offset+=local.length+filename.length+data.length;
 }
 const cd=Buffer.concat(central);const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...records,cd,end]);
}
export function makeHandoffZip({manifest,portrait=null,assets={}}){
 const files={'manifest.json':JSON.stringify(manifest,null,2),'avatar-spec.json':JSON.stringify(manifest.avatarSpec,null,2),'README_FOR_MIRUNA.txt':`FESTIVALOS / UNITY HANDOFF\n\nAvatar: ${manifest.nickname}\nRig family: festival-humanoid-v1\nImage: ${portrait?'premium-reference.png is included':'NOT GENERATED - demo preset only'}\n3D model: ${Object.keys(assets).length?'Generated files included':'NOT INCLUDED: check manifest.rig provider URLs, which expire'}\n\n1. Import an available 3D GLB/FBX into Unity.\n2. Inspect geometry, UV/materials, skinning, hierarchy and Humanoid Avatar configuration.\n3. Compare with Miruna's validated festival-humanoid-v1 rig.\n4. Test animation retargeting on Miruna's choreography.\n5. Set Unity readiness ONLY after real validation.\n\nA cinematic PNG is not a rigged 3D model.\n`};
 if(portrait)files['premium-reference.png']=portrait;
 for(const [name,bytes] of Object.entries(assets))files[name]=bytes;
 return zipFiles(files);
}

/** Try to include real Meshy GLBs in the handoff. Signed URLs may be expired.
 * Strict hostname allowlist, no redirects and bounded download (80 MB total).
 * If download fails, the ZIP still contains truthful manifest URLs for Miruna.
 */
export async function fetchProviderAssets(manifest,{fetchImpl=fetch,maxBytes=80*1024*1024}={}){
 const candidates=[['rigged-model.glb',manifest?.rig?.riggedGlbUrl],['model-unrigged.glb',manifest?.rig?.modelGlbUrl]];
 const files={};let remaining=maxBytes;
 for(const [name,link] of candidates){
  if(!link||remaining<=0)continue;
  try{
   const u=new URL(link);
   if(u.protocol!=='https:'||!u.hostname.endsWith('.meshy.ai'))continue;
   const response=await fetchImpl(u.href,{redirect:'error',signal:AbortSignal.timeout(45000)});
   if(!response.ok||!response.body)continue;
   const size=Number(response.headers.get('content-length'));
   if(Number.isFinite(size)&&size>remaining)continue;
   const chunks=[];let total=0;
   for await (const chunk of response.body){
    const bytes=Buffer.from(chunk);total+=bytes.length;
    if(total>remaining){chunks.length=0;break;}
    chunks.push(bytes);
   }
   if(chunks.length&&total<=remaining){files[name]=Buffer.concat(chunks);remaining-=total;}
  }catch{ /* Signed URL expires; keep manifest and external link. */ }
 }
 return files;
}
