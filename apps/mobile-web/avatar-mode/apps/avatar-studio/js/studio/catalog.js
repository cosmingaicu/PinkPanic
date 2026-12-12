export const palette=['#211824','#66382e','#ecb676','#f4e3df','#ff319f','#a04dff','#32f313','#57dff7'];
export const tabs={Identitate:'gender',Coafuri:'hairId hairColor lights',Styles:'background',Face:'faceShapeId width jawShapeId chin cheeks skinToneId freckles mark',
 Eyes:'eyeShapeId eyeSize spacing eyeColorId lashes gaze',Brows:'eyebrowId thickness browColor position',
 Nose:'nose noseWidth noseSize',Mouth:'mouth lips lipColor expressionId',Hair:'hairId hairColor lights',
 'Facial hair':'beard mustache stubble facialColor',Makeup:'shadow liner blush tint makeupColor intensity',
 Body:'bodyPresetId shoulders neck',Outfit:'outfitId outfitColor secondaryColor',Accessories:'accessoryIds',
 Effects:'accentColor background aura stickers frame',Looks:'','AI Stylist':''};
export const title=k=>({lights:'Highlights',mark:'Beauty mark',width:'Face width',gaze:'Gaze',accentColor:'Neon accent',accessoryIds:'Accessories · up to 3'}[k]||
 k.replace(/Id$/,'').replace(/[A-Z]/g,l=>' '+l.toLowerCase()).replace(/^./,l=>l.toUpperCase()));
