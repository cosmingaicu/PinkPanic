import {appearanceKey} from '/packages/contracts/avatar-spec.js';
import {atlasPortrait,fantasyPortrait} from './stage/player.js';
/** FestivalOS MARIA — Premium Alter Ego studio.
 * Explicitly separates a live provider image, a deterministic visual demo,
 * and a Unity rig that Miruna still needs to validate.
 */
import {OPTIONS,OPTION_BY_ID} from '/packages/contracts/avatar-options.js';
import {renderPremiumBeingSvg} from './takeover-show.js';

const $=id=>document.getElementById(id);
const styleLabels={'cyber-angel':'CYBER ANGEL','chrome-warrior':'CHROME WARRIOR','dark-oracle':'DARK ORACLE','neon-empress':'NEON EMPRESS'};
const niceMesh={not_requested:'Not started',mesh_starting:'Sending 3D request…',mesh_processing:'3D model generating…',mesh_ready:'3D mesh ready / rig unavailable',rig_processing:'Rigging humanoid skeleton…',rig_ready_unverified:'Rigged model ready / Unity review required',failed:'3D pipeline failed'};
const safeLink=url=>{try{const u=new URL(url);return u.protocol==='https:'&&u.hostname.endsWith('.meshy.ai')?u.href:null;}catch{return null;}};
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function blobAsDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Nu am putut citi referința PNG'));reader.readAsDataURL(blob);});}

export function initPremiumStudio({getSpec,save,api,isOnline,renderAvatarSvg,svgToPng,download,onStyleChange,navigate,toast}){
 let job=null,config={imageMode:'DEMO_PRESET',meshMode:'NOT_CONFIGURED'},busy=false,pollTimer=null,initialized=false;
 const info=(message,error=false)=>{const e=$('premiumLiveMessage');e.textContent=message;e.classList.toggle('premium-error',error);};
 const current=()=>getSpec();
 let renderVersion=0,localPNG=null;
 function showAtlas(spec,version){
  atlasPortrait(spec).then(src=>{
   if(version!==renderVersion)return;
   localPNG=src;
   const img=document.createElement('img');img.src=src;img.alt='ATLAS • marmură și metal';img.className='premium-generated-image';
   $('premiumAfterArt').replaceChildren(img);
   $('premiumAvatarMode').textContent='ATLAS / LOCAL 3D';
   $('premiumRenderLabel').textContent='CINEMATIC DEMO / ATLAS';
  }).catch(()=>{ /* The local Fantasy preview remains available. */ });
 }
 function stageRender(){
  const version=++renderVersion;localPNG=null;
  const spec=current();
  if(job&&(job.avatarId!==spec.avatarId||job.appearanceKey!==appearanceKey(spec))){
   stopPolling();job=null;
  }
  $('premiumBeforeArt').innerHTML=renderAvatarSvg(spec,{scope:'premiumBasic',showName:false});
  $('premiumIdentityLabel').innerHTML=`<b>${escapeHtml(spec.nickname.toUpperCase())}</b><small>${escapeHtml(OPTION_BY_ID.styles.get(spec.styleId)?.label||'STREET')} / AVATARSPEC V1</small>`;
  $('premiumAvatarName').textContent=spec.nickname.toUpperCase();
  $('premiumStyleChoices').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b.dataset.premiumStyle===spec.cinematicStyleId));
  const real=job?.status==='image_ready' && job?.assetUrl && job?.avatarId===spec.avatarId && job?.cinematicStyleId===spec.cinematicStyleId;
  if(real){
   $('premiumAfterArt').innerHTML='';
   const image=document.createElement('img');image.src=job.assetUrl;image.alt='Portret Premium AI generat pentru '+spec.nickname;image.className='premium-generated-image';image.loading='lazy';
   image.onerror=()=>{if(!image.isConnected)return;info('Imaginea generată nu mai este disponibilă; reîncearcă generarea.',true);$('premiumAfterArt').innerHTML=renderPremiumBeingSvg(spec);};
   $('premiumAfterArt').append(image);
   $('premiumAvatarMode').textContent='REAL AI IMAGE / NOT A 3D RIG';
   $('premiumRenderLabel').textContent='AI GENERATED IMAGE';
  }else{
   const png=fantasyPortrait(spec);
   if(png){
    const figure=document.createElement('img');figure.src=png;
    figure.alt='Fantasy • portret randat local';figure.className='premium-generated-image';
    $('premiumAfterArt').replaceChildren(figure);
   }else $('premiumAfterArt').innerHTML=renderAvatarSvg(spec,{scope:'premiumFallback',cinematic:true});
   $('premiumAvatarMode').textContent='CINEMATIC DEMO / NOT AI';
   $('premiumRenderLabel').textContent='CINEMATIC DEMO / NOT AI';
   if(initialized&&$('premiumView').classList.contains('active'))showAtlas(spec,version);
  }
  $('premiumAccessText').textContent=spec.avatarId?'SAVED / '+spec.nickname:'Save the basic avatar first';
  $('premiumImageText').textContent=job?({queued:'Queued',generating_image:'Generating AI image…',image_ready:job.mode==='DEMO_PRESET'?'Demo preset ready':'Real AI portrait ready',failed:'Failed: '+(job.error||'unknown')})[job.status]||job.status:'Not started';
  $('premiumMeshText').textContent=job?niceMesh[job.meshStatus]||job.meshStatus:(config.meshMode==='MESHY_V2_READY'?'Ready to configure':'Needs Meshy API');
  $('premiumStepImage').classList.toggle('premium-done',job?.status==='image_ready');
  $('premiumStepMesh').classList.toggle('premium-done',job?.meshStatus==='rig_ready_unverified');
  $('premiumStepAccess').classList.toggle('premium-done',Boolean(spec.avatarId));
  const ready3d=Boolean(job?.assetUrl && job?.mode==='AI_IMAGE_EDIT' && config.meshMode==='MESHY_V2_READY');
  const requested=Boolean(job && job.meshStatus!=='not_requested');
  $('premiumMeshBtn').disabled=busy||!ready3d||requested;
  $('premiumMeshBtn').title=!job?.assetUrl?'Generează mai întâi o imagine AI reală':config.meshMode!=='MESHY_V2_READY'?'Configurează MESHY_API_KEY pe server':requested?'Generarea 3D a fost deja solicitată':'Pornește generarea modelului și rigging (consumă credite API)';
  $('premiumGenerateBtn').disabled=busy||job?.status==='generating_image'||job?.status==='queued';
  $('premiumDownloadPortraitBtn').textContent=real?'↓ DOWNLOAD AI PORTRAIT':'↓ DOWNLOAD DEMO CONCEPT PNG';
  $('premiumHandoffBtn').textContent=job&&isOnline()?'↓ EXPORT ASSETS ZIP':'↓ EXPORT AVATARSPEC JSON';
  const links=[['MODEL GLB',job?.modelGlbUrl],['MODEL FBX',job?.modelFbxUrl],['RIGGED GLB',job?.riggedGlbUrl],['RIGGED FBX',job?.riggedFbxUrl]].filter(([_,url])=>safeLink(url));
  $('premiumModelLinks').innerHTML=links.map(([label,url])=>`<a href="${escapeHtml(safeLink(url))}" target="_blank" rel="noopener noreferrer" download>${escapeHtml(label)} ↓ <span style="color:#aaa;font-weight:400">(provider link, expires)</span></a>`).join('');
 }
 function stopPolling(){if(pollTimer)clearTimeout(pollTimer);pollTimer=null;}
 async function getJob(){if(!job||!isOnline())return;try{const id=job.jobId;const result=await api('/api/premium/jobs/'+id);if(job?.jobId!==id)return;job=result;stageRender();if(!job)return;
   if(job.status==='failed'){info(job.error||'Generarea AI a eșuat.',true);return;}
   if(job.meshStatus==='failed'){info(job.meshError||'Procesul 3D a eșuat.',true);return;}
   if(['mesh_processing','rig_processing','mesh_starting'].includes(job.meshStatus)){info(niceMesh[job.meshStatus]||'Generare în curs');pollTimer=setTimeout(getJob,3300);return;}
   if(['queued','generating_image'].includes(job.status)){info('AI-ul generează imaginea ta premium. Apelul poate dura câteva zeci de secunde.');pollTimer=setTimeout(getJob,2000);return;}
   if(job.meshStatus==='rig_ready_unverified')info('Rig-ul a fost generat! Descarcă GLB/FBX și cere Mirunei testul Unity Humanoid.');
   else if(job.meshStatus==='mesh_ready')info('Mesh 3D generat; rigging necesită verificare sau o nouă încercare.');
   else if(job.mode==='DEMO_PRESET')info('DEMO PRESET complet. Pentru portret AI real, configurează OPENAI_API_KEY în .env.');
   else info('Portret Premium AI generat! Poți să-l descarci sau să pornești generarea 3D.');
  }catch(e){info('Nu pot citi progresul: '+e.message,true);}}
 async function load(){stopPolling();stageRender();if(!isOnline()){info('MOD DEMO OFFLINE — preview-ul cinematic funcționează local. AI-ul real necesită server, internet și cheie API.');return;}
  try{config=await api('/api/premium/config');if(current().avatarId){const state=await api('/api/premium/status?avatarId='+encodeURIComponent(current().avatarId));job=state.latestJob?.appearanceKey===appearanceKey(current())?state.latestJob:null;}else job=null;stageRender();
   if(job && (['queued','generating_image'].includes(job.status)||['mesh_processing','rig_processing'].includes(job.meshStatus))){getJob();return;}
   info(config.imageMode==='DEMO_PRESET'?'API local activ / DEMO PRESET. Pune OPENAI_API_KEY în .env pentru AI real.':'AI API CONNECTED / Salvează avatarul, apoi apasă GENERATE.');
  }catch(e){info('Premium API: '+e.message,true);}}
 async function generate(){if(busy)return;busy=true;stopPolling();stageRender();try{
   const saved=await save();if(!saved)throw Error('Nu am putut salva avatarul.');
   const spec=current();
   if(!isOnline()){job=null;stageRender();info('CINEMATIC DEMO OFFLINE: efectul vizual nu a folosit AI.');toast('Cinematic DEMO disponibil offline.');return;}
   const png=await svgToPng(renderAvatarSvg(spec,{scope:'premiumReference',showName:false}));
   if(!png)throw Error('Browserul nu a putut exporta PNG-ul de referință.');
   info(config.imageMode==='DEMO_PRESET'?'Se creează DEMO PRESET pe server…':'Imaginea basic a fost transmisă serverului. Așteptăm AI-ul…');
   job=await api('/api/premium/generate','POST',{avatarId:spec.avatarId,avatarSpec:spec,promptParams:{styleId:spec.styleId,accentColor:spec.accentColor,secondaryColor:spec.secondaryColor},cinematicStyleId:spec.cinematicStyleId,referenceImageDataUrl:await blobAsDataURL(png)});
   stageRender();getJob();
  }catch(e){info('GENERATE: '+e.message,true);toast('Premium: '+e.message,true);}
  finally{busy=false;stageRender();}}
 async function mesh(){if(busy||!job||!job.assetUrl||config.meshMode!=='MESHY_V2_READY')return;
  if(!confirm('Generarea 3D și rigging-ul consumă credite Meshy API. Pornești procesul?'))return;
  busy=true;stageRender();try{job=await api('/api/premium/jobs/'+job.jobId+'/mesh','POST',{confirmApiCredits:true});info('Generarea 3D a pornit la provider. Nu închide proiectul; poți reveni pentru status.');stageRender();getJob();}
  catch(e){info('MESH 3D: '+e.message,true);}finally{busy=false;stageRender();}}
 async function portrait(){try{const spec=current();let blob;
   if(job?.assetUrl&&job?.status==='image_ready'){const response=await fetch(job.assetUrl);if(!response.ok)throw Error('Imaginea AI nu a fost găsită');blob=await response.blob();}
   else {const png=localPNG||fantasyPortrait(spec);blob=png?await (await fetch(png)).blob():await svgToPng(renderAvatarSvg(spec,{scope:'premiumExport',cinematic:true}));if(!blob)throw Error('PNG indisponibil');}
   download(`FestivalOS_${spec.nickname.replace(/[^\w-]/g,'_')}_${job?.assetUrl?'PREMIUM_AI':'DEMO_CONCEPT'}.png`,blob);
   toast('Imaginea a fost descărcată.');
  }catch(e){toast(e.message,true);}}
 async function handoff(){try{
   if(job&&isOnline()){
    const response=await fetch('/api/premium/jobs/'+job.jobId+'/bundle');
    if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.error||'Nu se poate exporta pachetul');}
    download(`FestivalOS_${current().nickname.replace(/[^\w-]/g,'_')}_MIRUNA.zip`,await response.blob());
    toast('Pachetul ZIP a fost exportat.');
   }else{
    const spec=current(),manifest={schemaVersion:1,avatarSpec:spec,rigFamily:'festival-humanoid-v1',premiumImageGenerated:false,model3dGenerated:false,unityValidated:false,note:'Export local: date basic și referință cinematic DEMO, fără fișier rigged.'};
    download('FestivalOS_'+spec.nickname+'_MIRUNA_DEMO.json',new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));
    toast('AvatarSpec exportat. Nu include rig 3D.');
   }
  }catch(e){toast('Export: '+e.message,true);}}
 function setStyle(style){onStyleChange({cinematicStyleId:style});job=null;stageRender();info('Stil aplicat local. Generează din nou pentru un portret AI.');}
 function buildButtons(){
  $('premiumStyleChoices').innerHTML=OPTIONS.cinematic.map(s=>`<button type="button" class="premium-style-choice" data-premium-style="${escapeHtml(s.id)}"><span class="premium-style-dot" style="background:${escapeHtml(s.color)}"></span>${escapeHtml(styleLabels[s.id]||s.label)}</button>`).join('');
  $('premiumStyleChoices').addEventListener('click',e=>{const b=e.target.closest('button[data-premium-style]');if(b)setStyle(b.dataset.premiumStyle);});
  $('premiumGenerateBtn').addEventListener('click',generate);$('premiumMeshBtn').addEventListener('click',mesh);
  $('premiumDownloadPortraitBtn').addEventListener('click',portrait);$('premiumHandoffBtn').addEventListener('click',handoff);
  $('premiumStageBtn').addEventListener('click',()=>navigate('takeover'));
 }
 buildButtons();stageRender();initialized=true;
 return {load,refreshPreview(){if(initialized)stageRender();},afterSave(){if(initialized)stageRender();}};
}
