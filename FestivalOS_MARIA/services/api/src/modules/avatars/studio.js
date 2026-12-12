import {portable,stylistPatch,choices,colors} from '../../../../../packages/contracts/avatar-spec.js';
import {OPTIONS} from '../../../../../packages/contracts/avatar-options.js';
import {ApiError} from './service.js';

export function approvedFiles(rows){
 const files={}, avatars=[], seen=new Set();
 const ordered=rows.filter(r=>r.status==='approved').sort((a,b)=>
  String(a.submittedAt||a.createdAt).localeCompare(String(b.submittedAt||b.createdAt))||
  a.sequenceNumber-b.sequenceNumber||String(a.submissionId).localeCompare(String(b.submissionId)));
 for(const row of ordered){
  if(!row.avatarId||seen.has(row.avatarId))continue;
  const snapshot=row.avatarSnapshot||row.avatar;
  if(snapshot?.avatarId!==row.avatarId)continue;
  let profile;
  try{profile=portable(snapshot)}catch{continue}
  const path=`avatars/avatar-${String(avatars.length+1).padStart(3,'0')}.json`;
  files[path]=JSON.stringify(profile,null,2);
  avatars.push({path,avatarId:row.avatarId});
  seen.add(row.avatarId);
  if(avatars.length===10)break;
 }
 files['manifest.json']=JSON.stringify({count:avatars.length,order:'submittedAt ASC',avatars},null,2);
 return files;
}

export async function suggest({prompt},key=process.env.OPENAI_API_KEY,request=fetch){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>500)throw new ApiError(422,'Invalid prompt');
 const unavailable='AI Stylist requires a configured backend and internet connection.';
 if(!key)throw new ApiError(503,unavailable);
 const ids=k=>OPTIONS[k].map(o=>o.id);
 const catalog={hairId:ids('hair'),outfitId:ids('outfit'),eyeColorId:ids('eyes'),accessoryIds:ids('accessory'),
  hairColor:'#RRGGBB',accentColor:'#RRGGBB',secondaryColor:'#RRGGBB',details:{...choices,...colors}};
 try{
  const response=await request('https://api.openai.com/v1/chat/completions',{
   method:'POST',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model:process.env.STYLIST_MODEL||'gpt-4o-mini',response_format:{type:'json_object'},
    messages:[{role:'system',content:'Return only requested changes as JSON. Pick one ID per field except accessoryIds (array, max 3). Halo uses accentColor. Jacket uses outfit-leather and details.outfitColor. Colors are hex. Catalog '+JSON.stringify(catalog)},{role:'user',content:prompt}]})
  });
  if(!response.ok)throw Error();
  return stylistPatch(JSON.parse((await response.json()).choices[0].message.content));
 }catch{throw new ApiError(502,unavailable+' No valid suggestion received.')}
}
