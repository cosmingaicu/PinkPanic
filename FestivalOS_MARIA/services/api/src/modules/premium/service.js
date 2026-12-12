/** FestivalOS / Maria: premium avatar generation orchestration.
 * No purchases, checkout, or artificial premium entitlement.
 * Image generation + Meshy calls are OPTIONAL, credential-gated server integrations.
 * Humanoid rigs are never marked Unity validated automatically.
 */
import {randomUUID} from 'node:crypto';
import {ApiError} from '../avatars/service.js';
import {validateAvatarSpec,appearanceKey} from '../../../../../packages/contracts/avatar-spec.js';
import {OPTIONS} from '../../../../../packages/contracts/avatar-options.js';

const now=()=>new Date().toISOString();
const id=()=>`pr-${randomUUID().replace(/-/g,'').slice(0,16)}`;
const PNG_MAGIC=Buffer.from('89504e470d0a1a0a','hex');
function requireThat(value,status,message){if(!value)throw new ApiError(status,message);}
export function parseReferencePng(value){
 requireThat(typeof value==='string' && value.startsWith('data:image/png;base64,'),422,'Referința avatarului trebuie să fie un PNG data URL');
 const s=value.slice('data:image/png;base64,'.length);
 requireThat(s.length>100 && s.length<=4_300_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(s),422,'Referință PNG invalidă sau prea mare');
 const b=Buffer.from(s,'base64');
 requireThat(b.length>=70 && b.length<=3_000_000 && b.subarray(0,8).equals(PNG_MAGIC),422,'Referința nu este PNG valid sau depășește 3 MB');
 return b;
}
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:' && u.hostname.endsWith('.meshy.ai')?u.toString():null;}catch{return null;}}
function publicJob(job){
 if(!job)return null;
 const {jobId,avatarId,cinematicStyleId,status,mode,createdAt,updatedAt,error,assetReady,meshStatus,meshTaskId,rigTaskId,modelGlbUrl,modelFbxUrl,riggedGlbUrl,riggedFbxUrl,meshError,progress,rigProvider}=job;
 return {appearanceKey:appearanceKey(job.avatarSnapshot),jobId,avatarId,cinematicStyleId,status,mode,createdAt,updatedAt,progress:progress||0,error:error||null,assetUrl:assetReady?`/api/premium/assets/${jobId}`:null,meshStatus:meshStatus||'not_requested',meshTaskId:meshTaskId||null,rigTaskId:rigTaskId||null,modelGlbUrl:safeUrl(modelGlbUrl),modelFbxUrl:safeUrl(modelFbxUrl),riggedGlbUrl:safeUrl(riggedGlbUrl),riggedFbxUrl:safeUrl(riggedFbxUrl),meshError:meshError||null,rigProvider:rigProvider||null,unityStatus:'awaiting_miruna_validation'};
}
export function createPremiumService({repository,imageProvider=null,meshProvider=null,storeImage,loadImage}={}){
 const running=new Map(), refreshing=new Map();
 const ensureStore=s=>{s.premiumJobs??=[];return s;};
 async function ownAvatar(avatarId,userId){const s=await repository.read();const a=s.avatars.find(a=>a.avatarId===avatarId);requireThat(a,404,'Avatarul nu există. Salvează avatarul mai întâi.');requireThat(a.userId===userId,403,'Avatarul nu îți aparține');return a;}
 async function ownJob(jobId,userId){const s=await repository.read();const j=(s.premiumJobs||[]).find(x=>x.jobId===jobId);requireThat(j,404,'Generare Premium inexistentă');requireThat(j.userId===userId,403,'Nu ai acces la acest avatar');return j;}
 async function update(jobId,change){return repository.update(s=>{ensureStore(s);const j=s.premiumJobs.find(x=>x.jobId===jobId);if(!j)return null;Object.assign(j,change,{updatedAt:now()});return j;});}
 async function backgroundImage(jobId,avatarId,userId,reference){
  try{
   await update(jobId,{status:'generating_image',progress:15});
   if(!imageProvider){await update(jobId,{status:'image_ready',progress:100,mode:'DEMO_PRESET',assetReady:false});return;}
   const spec=(await ownJob(jobId,userId)).avatarSnapshot;
   const result=await imageProvider.generate({referencePng:reference,spec});
   await storeImage(jobId,result.buffer);
   await update(jobId,{status:'image_ready',progress:100,mode:result.mode||'AI_IMAGE_EDIT',assetReady:true,model:result.model||null});
  }catch(e){await update(jobId,{status:'failed',error:String(e.message||e).slice(0,240)});}
  finally{running.delete(jobId);}
 }
 async function pollMesh(jobId){
  if(refreshing.has(jobId))return refreshing.get(jobId);
  const work=(async()=>{
   let j=(await repository.read()).premiumJobs?.find(x=>x.jobId===jobId);
   if(!j||!meshProvider||!['mesh_processing','rig_processing'].includes(j.meshStatus))return j;
   try{
    const stage=j.meshStatus;
    const task=await meshProvider.getTask(stage==='mesh_processing'?j.meshTaskId:j.rigTaskId);
    if(['FAILED','CANCELED','EXPIRED'].includes(task.status))return update(jobId,{meshStatus:'failed',meshError:task.task_error?.message||`Generarea 3D: ${task.status}`});
    if(task.status!=='SUCCEEDED')return j;
    if(stage==='mesh_processing'){
     const urls=task.output?.model_urls||{};
     if(!urls.glb && !urls.fbx)return update(jobId,{meshStatus:'failed',meshError:'Meshy a terminat fără GLB/FBX'});
     j=await update(jobId,{meshStatus:'mesh_ready',modelGlbUrl:urls.glb||null,modelFbxUrl:urls.fbx||null});
     // Auto-rig can fail. The unrigged mesh remains available in that case.
     try{
      const rig=await meshProvider.startRigging(j.meshTaskId);
      return update(jobId,{meshStatus:'rig_processing',rigTaskId:rig.id});
     }catch(e){return update(jobId,{meshStatus:'mesh_ready',meshError:'Rigging nu a pornit: '+String(e.message).slice(0,160)});}
    }
    const output=task.output||{};
    if(!output.rigged_character_glb_url && !output.rigged_character_fbx_url)return update(jobId,{meshStatus:'mesh_ready',meshError:'Rigging terminat fără fișiere GLB/FBX'});
    return update(jobId,{meshStatus:'rig_ready_unverified',riggedGlbUrl:output.rigged_character_glb_url||null,riggedFbxUrl:output.rigged_character_fbx_url||null,rigProvider:'meshy-mixamo'});
   }catch(e){return update(jobId,{meshStatus:'failed',meshError:String(e.message||e).slice(0,200)});}
  })();
  refreshing.set(jobId,work);
  try{return await work;}finally{refreshing.delete(jobId);}
 }
 return {
  config(){return {paymentRequired:false,imageMode:imageProvider?'OPENAI_IMAGE_EDIT':'DEMO_PRESET',meshMode:meshProvider?'MESHY_V2_READY':'NOT_CONFIGURED',unityValidationRequired:true,project:'FestivalOS MARIA'};},
  async status(avatarId,userId){await ownAvatar(avatarId,userId);const s=await repository.read();const jobs=(s.premiumJobs||[]).filter(j=>j.avatarId===avatarId&&j.userId===userId);return {latestJob:publicJob(jobs.at(-1)),config:this.config()};},
  async generate({avatarId,cinematicStyleId,referenceImageDataUrl,avatarSpec,promptParams},userId){
   const a=await ownAvatar(avatarId,userId);
   requireThat(validateAvatarSpec(a).valid,422,'AvatarSpec nu este valid');
   requireThat(OPTIONS.cinematic.some(c=>c.id===cinematicStyleId),422,'Stil cinematic invalid');
   requireThat(a.cinematicStyleId===cinematicStyleId,409,'Salvează stilul cinematic ales înainte de generare');
   // The server snapshot remains authoritative, even if the user edits during a job.
   if(avatarSpec!==undefined){
    requireThat(validateAvatarSpec(avatarSpec).valid,422,'AvatarSpec invalid');
    requireThat(avatarSpec.avatarId===avatarId&&appearanceKey(avatarSpec)===appearanceKey(a),409,'Avatar modificat. Salvează și reîncearcă.');
   }
   if(promptParams!==undefined)requireThat(promptParams&&['styleId','accentColor','secondaryColor'].every(k=>promptParams[k]===a[k]),409,'Parametrii nu corespund avatarului salvat.');
   const png=parseReferencePng(referenceImageDataUrl);
   const job=await repository.update(s=>{
    ensureStore(s);
    const active=s.premiumJobs.some(j=>j.avatarId===avatarId&&j.userId===userId&&['queued','generating_image'].includes(j.status));
    requireThat(!active,409,'Există deja o generare în desfășurare.');
    const j={jobId:id(),avatarId,userId,avatarSnapshot:structuredClone(a),cinematicStyleId,status:'queued',progress:0,mode:imageProvider?'AI_IMAGE_EDIT':'DEMO_PRESET',assetReady:false,meshStatus:'not_requested',createdAt:now(),updatedAt:now()};
    s.premiumJobs.push(j);return j;
   });
   const task=backgroundImage(job.jobId,avatarId,userId,png);running.set(job.jobId,task);
   return publicJob(job);
  },
  async getJob(jobId,userId){let j=await ownJob(jobId,userId);if(['mesh_processing','rig_processing'].includes(j.meshStatus))j=await pollMesh(jobId);return publicJob(j);},
  async image(jobId,userId){const j=await ownJob(jobId,userId);requireThat(j.status==='image_ready'&&j.assetReady,404,'Portret AI indisponibil. Demo-ul folosește un preset.');return loadImage(jobId);},
  async buildMesh(jobId,userId,confirmed){
   requireThat(confirmed===true,422,'Confirmă utilizarea creditelor API pentru generarea 3D');
   requireThat(meshProvider,503,'MESHY_API_KEY nu este configurată în backend');
   const job=await ownJob(jobId,userId);
   requireThat(job.status==='image_ready'&&job.assetReady&&job.mode==='AI_IMAGE_EDIT',409,'Generarea 3D necesită un portret AI real');
   requireThat(job.meshStatus==='not_requested',409,'Există deja o generare 3D pentru acest job');
   await repository.update(s=>{ensureStore(s);const j=s.premiumJobs.find(x=>x.jobId===jobId);requireThat(j.meshStatus==='not_requested',409,'Cererea 3D este deja trimisă');j.meshStatus='mesh_starting';j.updatedAt=now();});
   try{const task=await meshProvider.startMesh(await loadImage(jobId));return publicJob(await update(jobId,{meshStatus:'mesh_processing',meshTaskId:task.id}));}
   catch(e){await update(jobId,{meshStatus:'failed',meshError:String(e.message).slice(0,200)});throw e;}
  },
  async handoff(jobId,userId){
   const j=await ownJob(jobId,userId);
   const a=j.avatarSnapshot||await ownAvatar(j.avatarId,userId);
   return {schemaVersion:1,project:'FestivalOS',module:'MARIA',avatarId:a.avatarId,nickname:a.nickname,avatarSpec:a,premium:{jobId,mode:j.mode,status:j.status,cinematicStyleId:j.cinematicStyleId,portraitGenerated:Boolean(j.assetReady),portraitPath:j.assetReady?'premium-reference.png':null},rig:{requiredRigFamily:'festival-humanoid-v1',meshStatus:j.meshStatus,meshTaskId:j.meshTaskId||null,rigTaskId:j.rigTaskId||null,modelGlbUrl:safeUrl(j.modelGlbUrl),modelFbxUrl:safeUrl(j.modelFbxUrl),riggedGlbUrl:safeUrl(j.riggedGlbUrl),riggedFbxUrl:safeUrl(j.riggedFbxUrl),unityHumanoidValidated:false,retargetingStatus:'PENDING_MIRUNA_VALIDATION'},show:{owner:'Miruna',readyForDance:false,status:'NOT_IMPORTED_IN_UNITY'},note:'Doar imaginile sau fișierele 3D generate efectiv sunt livrate; un rig Meshy necesită test real în Unity. Linkurile providerului expiră.'};
  }
 };
}
