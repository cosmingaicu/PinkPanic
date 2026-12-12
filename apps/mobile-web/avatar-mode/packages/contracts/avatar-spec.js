import {OPTIONS, OPTION_BY_ID, DEFAULT_SPEC} from './avatar-options.js';
export const HEX_PATTERN=/^#[0-9a-f]{6}$/i;
export const AVATAR_FIELD_CATEGORIES={styleId:'styles',gender:'gender',variant:'variants',bodyPresetId:'body',faceShapeId:'face',jawShapeId:'jaw',eyebrowId:'eyebrows',skinToneId:'skin',eyeColorId:'eyes',eyeShapeId:'eyeShape',hairId:'hair',outfitId:'outfit',presetId:'presets',expressionId:'expression',cinematicStyleId:'cinematic'};
export function validateAvatarSpec(input){
  const errors=[];
  if(input?.schemaVersion===1)input={gender:'male',variant:'ATLAS',jawShapeId:'jaw-natural',eyebrowId:'brow-natural',presetId:'porcelain-gold',...input};
  if(input && Object.hasOwn(input,'details')&&!validDetails(input.details))errors.push('Invalid details');
  if(!input || typeof input!=='object' || Array.isArray(input))return {valid:false,errors:['Spec trebuie sa fie obiect JSON']};
  if(![1,2].includes(input.schemaVersion))errors.push('schemaVersion trebuie sa fie 1 sau 2');
  if(input.rigFamily!=='festival-humanoid-v1')errors.push('rigFamily incompatibil cu Unity');
  if(typeof input.nickname!=='string'||input.nickname.trim().length<2||input.nickname.trim().length>14)errors.push('nickname: 2–14 caractere');
  for(const [field,cat] of Object.entries(AVATAR_FIELD_CATEGORIES))if(!OPTION_BY_ID[cat].has(input[field]))errors.push(`${field}: optiune necunoscuta`);
  for(const color of ['hairColor','accentColor','secondaryColor'])if(typeof input[color]!=='string'||!HEX_PATTERN.test(input[color]||''))errors.push(`${color}: culoare #RRGGBB invalida`);
  if(!Array.isArray(input.accessoryIds)||input.accessoryIds.length>3||new Set(input.accessoryIds).size!==input.accessoryIds.length||!input.accessoryIds.every(id=>OPTION_BY_ID.accessory.has(id)))errors.push('accessoryIds: max 3 accesorii unice valide');
  if(input.avatarId!=null&&typeof input.avatarId!=='string')errors.push('avatarId invalid');
  if(input.userId!=null&&typeof input.userId!=='string')errors.push('userId invalid');
  if(input.portraitUrl!=null&&typeof input.portraitUrl!=='string')errors.push('portraitUrl invalid');
  if(input.variant&&((input.variant==='ATLAS'&&input.gender==='female')||(input.variant==='LYRA'&&input.gender==='male')))errors.push('variant si gender sunt incompatibile');
  for(const field of ['metallic','emissionIntensity','humanBiomechanicalRatio'])if(input[field]!=null&&(!Number.isFinite(input[field])||input[field]<0||input[field]>1))errors.push(`${field}: valoare invalida`);
  if(input.blendShapes!=null&&typeof input.blendShapes!=='object')errors.push('blendShapes invalid');
  if(input.materials!=null&&typeof input.materials!=='object')errors.push('materials invalid');
  return {valid:errors.length===0,errors};
}
export function normalizeAvatarSpec(partial={}){
 const result={...DEFAULT_SPEC,...partial};
 result.nickname=String(result.nickname||'').trim().slice(0,14);
 result.accessoryIds=Array.isArray(result.accessoryIds)?[...new Set(result.accessoryIds)].slice(0,3):[];
 result.schemaVersion=Number(result.schemaVersion)||2;
 if(result.variant==='LYRA')result.gender='female';
 if(result.variant==='ATLAS')result.gender='male';
 result.model=result.variant==='LYRA'?'Lyra.glb':'Atlas.glb';
 result.blendShapes={...DEFAULT_SPEC.blendShapes,...(result.blendShapes||{})};
 result.materials={...DEFAULT_SPEC.materials,...(result.materials||{})};
 return result;
}
export function makeAvatarSpec(id='') {return {...DEFAULT_SPEC, avatarId:id, accessoryIds:[]};}
export const CINEMATIC_STYLES=OPTIONS.cinematic;

// Visual identity excludes database IDs, timestamps and generated asset URLs.
export function appearanceKey(spec){
 if(!spec)return null;
 return JSON.stringify([...Object.keys(AVATAR_FIELD_CATEGORIES).map(k=>spec[k]),
  detailsFor(spec),spec.hairColor,spec.accentColor,spec.secondaryColor,[...spec.accessoryIds].sort()]);
}
export const choices={
 "background": [
  "dusk",
  "candy",
  "lagoon",
  "midnight"
 ],
 "width": [
  "normal",
  "narrow",
  "wide"
 ],
 "chin": [
  "round",
  "pointed",
  "broad"
 ],
 "cheeks": [
  "natural",
  "full"
 ],
 "freckles": [
  "off",
  "on"
 ],
 "mark": [
  "off",
  "on"
 ],
 "eyeSize": [
  "normal",
  "small",
  "large"
 ],
 "spacing": [
  "normal",
  "close",
  "wide"
 ],
 "lashes": [
  "off",
  "on"
 ],
 "gaze": [
  "center",
  "left",
  "right"
 ],
 "thickness": [
  "normal",
  "fine",
  "bold"
 ],
 "position": [
  "normal",
  "high",
  "low"
 ],
 "nose": [
  "button",
  "straight",
  "upturned"
 ],
 "noseWidth": [
  "normal",
  "slim",
  "wide"
 ],
 "noseSize": [
  "normal",
  "small",
  "large"
 ],
 "mouth": [
  "classic",
  "bow",
  "open"
 ],
 "lips": [
  "normal",
  "fine",
  "full"
 ],
 "lights": [
  "off",
  "on"
 ],
 "beard": [
  "off",
  "full",
  "goatee"
 ],
 "mustache": [
  "off",
  "on"
 ],
 "stubble": [
  "off",
  "on"
 ],
 "shadow": [
  "off",
  "on"
 ],
 "liner": [
  "off",
  "on"
 ],
 "blush": [
  "off",
  "on"
 ],
 "tint": [
  "off",
  "on"
 ],
 "intensity": [
  "medium",
  "light",
  "strong"
 ],
 "shoulders": [
  "normal",
  "narrow",
  "broad"
 ],
 "neck": [
  "normal",
  "slim",
  "wide"
 ],
 "aura": [
  "off",
  "on"
 ],
 "stickers": [
  "off",
  "stars",
  "hearts"
 ],
 "frame": [
  "off",
  "on"
 ]
};
export const colors={"browColor": "#442538", "lipColor": "#ad505e", "facialColor": "#382637", "outfitColor": "#35304b", "makeupColor": "#ff569d"};
const defaults={...Object.fromEntries(Object.entries(choices).map(([k,v])=>[k,v[0]])),...colors};
export function validDetails(d){
 return !!d && typeof d==='object' && !Array.isArray(d) && Object.entries(d).every(([k,v])=>
  Object.hasOwn(choices,k)?choices[k].includes(v):Object.hasOwn(colors,k)&&typeof v==='string'&&HEX_PATTERN.test(v));
}
export function detailsFor(spec){
 return Object.fromEntries(Object.keys(defaults).map(k=>[k,spec.details?.[k]??defaults[k]]));
}
export function portable(input){
 const check=validateAvatarSpec(input);
 if(!check.valid)throw Error(check.errors.join(' · '));
 const spec=normalizeAvatarSpec(input);
 const keys=['schemaVersion','rigFamily','avatarId','nickname',...Object.keys(AVATAR_FIELD_CATEGORIES),
 'hairColor','accentColor','secondaryColor','accessoryIds','metallic','emissionIntensity','humanBiomechanicalRatio','model'];
 const result=Object.fromEntries(keys.map(k=>[k,spec[k]]));
 for(const key of ['materials','blendShapes']){
  result[key]=Object.fromEntries(Object.keys(DEFAULT_SPEC[key]).map(k=>{
   const value=spec[key][k];
   if(key==='materials'?typeof value!=='string'||!HEX_PATTERN.test(value):!Number.isFinite(value))throw Error('Invalid '+key);
   return [k,value];
  }));
 }
 return {...result,details:detailsFor(spec)};
}

export function stylistPatch(patch){
 const allowed=['hairId','hairColor','outfitId','accessoryIds','accentColor','secondaryColor','eyeColorId','details'];
 if(!patch||!Object.keys(patch).length||Object.keys(patch).some(k=>!allowed.includes(k))||
    !validateAvatarSpec({...DEFAULT_SPEC,...patch}).valid)throw Error('Invalid stylist response');
 return patch;
}
