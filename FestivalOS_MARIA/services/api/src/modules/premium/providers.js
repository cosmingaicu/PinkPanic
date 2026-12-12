/**
 * Maria-owned providers. No API key is ever sent to the browser.
 * External paid calls run ONLY when the relevant server-side key exists.
 * Tested locally with injected mock fetch; live paid provider calls require real credentials.
 */
import {ApiError} from '../avatars/service.js';

const OPENAI_URL='https://api.openai.com/v1/images/edits';
const MESHY_API='https://api.meshy.ai/openapi/v2';

function providerError(name,response,payload){
 const text=typeof payload?.error?.message==='string'?payload.error.message:
  typeof payload?.message==='string'?payload.message:`HTTP ${response.status}`;
 throw new ApiError(502,`${name}: ${text.slice(0,200)}`);
}

export function makePremiumPrompt(spec){
 // Only server-validated AvatarSpec options enter the prompt. No user-authored free-form instructions.
 const styles={street:'urban streetwear',robo:'refined synthetic android',punk:'industrial techno punk',cyber:'cybernetic futuristic',raver:'neon rave', 'dark-angel':'dark ethereal techno',samurai:'futuristic chrome samurai',alien:'extraterrestrial biometal'};
 const transformations={'cyber-angel':'angelic chrome energy', 'chrome-warrior':'monumental liquid metal armor', 'dark-oracle':'obsidian biomechanical oracle', 'neon-empress':'iridescent neon sovereign'};
 return [
  'Use the attached ORIGINAL SOCIAL-CARTOON AVATAR IMAGE as the character identity reference.',
  'Transform the same recognizable individual into an ORIGINAL breathtaking sci-fi concert humanoid.',
  `Style: ${transformations[spec.cinematicStyleId]||'chrome futuristic'}, base character: ${styles[spec.styleId]||'festival humanoid'}.`,
  `Preserve visible identity: face silhouette, haircut ID ${spec.hairId}, skin tone ID ${spec.skinToneId}, body type ID ${spec.bodyPresetId}, and distinctive outfit silhouette ID ${spec.outfitId}.`,
  `Use electric primary accent ${spec.accentColor} and secondary accent ${spec.secondaryColor}, luminous circuitry, ultra-detailed chrome and matte biometal armor, subtle black glass, and cinematic rim light.`,
  `Make a lifelike adult human face with distinct eyelids, natural skin texture and expressive eyes. Match eye color ${spec.eyeColorId}, shape ${spec.eyeShapeId}, expression ${spec.expressionId}, hairstyle ${spec.hairId} in ${spec.hairColor}, accessories ${spec.accessoryIds.join(', ')||'none'}. Keep facial features visible, with stylized cybernetics around the temples and collar.`,
  'Full-body FRONT VIEW, character alone, arms clearly separated from torso in a clean T-POSE, both hands visible, legs separated, both feet fully visible, symmetrical neutral stance.',
  'Anatomically coherent biped: one head, two arms, two legs, clear shoulders, elbows, wrists, hips, knees, ankles. NO extra limbs, no floating weapon, no attached giant wings, no face mask concealing identity.',
  'Premium AAA-quality character concept render with sharp materials on simple dark background, centered and fully inside canvas, no scene or crowd, no text, no logos.',
  'This is a RIGGING REFERENCE IMAGE. Prioritize readable body structure and beautiful surfaces; do NOT draw a skeleton or bone annotations.',
  'Use an original aesthetic, never reproduce an existing artist, branded character, or production stage.'
 ].join('\n');
}

export function createOpenAIImageProvider({apiKey,model='gpt-image-2.6-sunburst',fetchImpl=fetch}={}){
 if(!apiKey)return null;
 return {
  name:'OPENAI_IMAGE_EDIT',
  async generate({referencePng,spec}){
   const form=new FormData();
   form.set('model',model);
   form.set('prompt',makePremiumPrompt(spec));
   form.set('size','1024x1536');
   form.set('quality','high');
   form.set('image',new Blob([referencePng],{type:'image/png'}),'basic-avatar.png');
   let response;
   try{response=await fetchImpl(OPENAI_URL,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`},body:form,signal:AbortSignal.timeout(180000)});}
   catch(e){throw new ApiError(502,`OpenAI nu a răspuns: ${e.message}`);}
   let data;try{data=await response.json();}catch{throw new ApiError(502,'Răspuns OpenAI invalid');}
   if(!response.ok)providerError('OpenAI',response,data);
   const b64=data?.data?.[0]?.b64_json;
   if(!b64)throw new ApiError(502,'API-ul de imagini nu a returnat fișierul PNG.');
   const buffer=Buffer.from(b64,'base64');
   if(buffer.length<8 || !buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))
    throw new ApiError(502,'API-ul de imagini nu a returnat un PNG valid.');
   if(buffer.length>16*1024*1024)throw new ApiError(502,'Imaginea AI depășește limita locală de 16 MB.');
   return {buffer,model,mode:'AI_IMAGE_EDIT'};
  }
 };
}

export function createMeshyProvider({apiKey,fetchImpl=fetch}={}){
 if(!apiKey)return null;
 async function request(endpoint,{method='GET',body}={}){
  let response;
  try{response=await fetchImpl(`${MESHY_API}${endpoint}`,{method,headers:{Authorization:`Bearer ${apiKey}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});}
  catch(e){throw new ApiError(502,`Meshy nu a răspuns: ${e.message}`);}
  let data;try{data=await response.json();}catch{throw new ApiError(502,'Răspuns Meshy invalid');}
  if(!response.ok)providerError('Meshy',response,data);
  return data;
 }
 return {
  async startMesh(imagePng){
   const imageDataUri='data:image/png;base64,'+imagePng.toString('base64');
   const task=await request('/image-to-3d',{method:'POST',body:{image_url:imageDataUri,ai_model:'meshy-7.5',should_texture:true,texture_model:'meshy-7',pose_mode:'t-pose',should_remesh:true,target_polycount:30000,target_formats:['glb','fbx']}});
   if(!task?.id)throw new ApiError(502,'Meshy nu a trimis identificatorul taskului 3D');
   return task;
  },
  async startRigging(meshTaskId){
   const task=await request('/rigging',{method:'POST',body:{input_task_id:meshTaskId,height_meters:1.75,skeleton_template:'mixamo'}});
   if(!task?.id)throw new ApiError(502,'Meshy nu a trimis identificatorul taskului rig');
   return task;
  },
  getTask(id){if(!/^[a-zA-Z0-9-]{12,90}$/.test(id))throw new ApiError(422,'ID Meshy invalid');return request('/tasks/'+encodeURIComponent(id));}
 };
}
