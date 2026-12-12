import {OPTION_BY_ID} from '../../../packages/contracts/avatar-options.js';
const xmlEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function skin(spec){return OPTION_BY_ID.skin.get(spec.skinToneId)?.hex||'#DFAD8D';}
function eyes(spec){return OPTION_BY_ID.eyes.get(spec.eyeColorId)?.hex||'#32F313';}
function sh(spec,id){return spec.accessoryIds?.includes(id);}
/** 100% vector and local. 2D original avatar, NOT a skinned Unity mesh. */
export function renderAvatarSvg(spec,{cinematic=false,scope='p',showName=false}={}){
 const s=xmlEsc(scope.replace(/[^a-zA-Z0-9]/g,''));const accent=spec.accentColor;const secondary=spec.secondaryColor;const face=skin(spec),eye=eyes(spec),hc=spec.hairColor;
 const armor=spec.outfitId==='outfit-armor',tech=spec.outfitId==='outfit-techwear',leather=spec.outfitId==='outfit-leather',raver=spec.outfitId==='outfit-raver';
 const px=spec.bodyPresetId==='body-athletic'?1.1:spec.bodyPresetId==='body-slim'?.87:1;
 const shape=spec.faceShapeId==='face-angular'?'M156 173 Q154 122 210 119 Q269 121 265 177 L263 229 L242 270 L210 280 L178 269 L156 230Z':spec.faceShapeId==='face-oval'?'M155 174 Q152 118 210 119 Q267 119 266 173 Q268 264 210 283 Q155 265 155 174Z':'M157 175 Q153 120 210 119 Q267 121 264 174 Q270 252 241 274 Q210 288 179 274 Q151 252 157 175Z';
 const outlines=`stroke="#201329" stroke-width="2" stroke-linejoin="round"`;
 const backHair=(spec.hairId==='hair-long'||spec.hairId==='hair-ponytail')?`<path d="M153 167 Q128 120 161 103 Q188 77 236 99 Q276 112 273 175 L283 369 Q261 402 244 369 L168 369 Q148 404 131 373 Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`:'';
 let hair='';
 switch(spec.hairId){
  case 'hair-short':hair=`<path d="M153 173 Q141 133 169 111 Q213 89 250 111 Q275 128 267 171 L245 148 Q208 157 185 144 Q175 164 155 174 Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-long':hair=`<path d="M150 177 Q136 132 167 104 Q220 83 255 118 Q275 142 267 190 Q241 148 204 148 Q175 165 150 177Z" fill="${hc}" stroke="${accent}" stroke-width="2"/><path d="M153 166 Q141 247 128 359 M262 165 Q276 264 281 361" fill="none" stroke="${secondary}" stroke-width="7" opacity=".55"/>`;break;
  case 'hair-buzz':hair=`<path d="M158 156 Q151 114 207 113 Q260 112 263 155" fill="none" stroke="${hc}" stroke-width="17" stroke-linecap="round"/>`;break;
  case 'hair-mohawk':hair=`<path d="M164 151 L160 117 L176 127 L184 80 L199 111 L213 67 L224 109 L242 87 L243 146 Q204 134 164 151Z" fill="${hc}" stroke="${accent}" stroke-width="3"/>`;break;
  case 'hair-spiky':hair=`<path d="M150 174 L141 132 L161 138 L155 101 L185 119 L202 84 L220 117 L243 95 L244 134 L274 126 L265 173 Q215 146 182 150Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-buns':hair=`<circle cx="154" cy="125" r="30" fill="${hc}" stroke="${accent}" stroke-width="3"/><circle cx="266" cy="125" r="30" fill="${hc}" stroke="${accent}" stroke-width="3"/><path d="M155 170 Q146 119 209 114 Q273 119 265 170 Q219 144 180 153Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-curly':hair=`${[155,174,197,221,242,259].map((x,i)=>`<circle cx="${x}" cy="${[147,123,115,117,129,151][i]}" r="${[19,23,25,24,22,18][i]}" fill="${hc}" stroke="${accent}" stroke-width="2"/>`).join('')}`;break;
  case 'hair-ponytail':hair=`<path d="M149 175 Q143 113 190 104 Q244 96 264 144 L243 145 Q212 149 186 136 Q165 159 149 175Z" fill="${hc}" stroke="${accent}" stroke-width="2"/><path d="M253 114 Q307 111 311 175 Q327 251 280 306 Q299 259 277 216 Q283 173 253 114Z" fill="${hc}" stroke="${accent}" stroke-width="3"/>`;break;
 }
 const horns=sh(spec,'horns')?`<path d="M163 133 Q119 95 137 70 Q140 95 177 116 M253 133 Q298 95 280 70 Q278 101 241 116" fill="${secondary}" stroke="${accent}" stroke-width="3"/>`:'';
 const antenna=sh(spec,'antenna')?`<path d="M182 127 Q166 86 166 57 M239 128 Q256 86 255 57" fill="none" stroke="${accent}" stroke-width="5"/><circle cx="166" cy="57" r="9" fill="${secondary}"/><circle cx="255" cy="57" r="9" fill="${secondary}"/>`:'';
 const halo=sh(spec,'halo')?`<ellipse cx="210" cy="88" rx="99" ry="20" fill="none" stroke="${accent}" stroke-width="9" opacity=".8" filter="url(#${s}glow)"/><ellipse cx="210" cy="88" rx="99" ry="20" fill="none" stroke="#fff" stroke-width="2"/>`:'';
 const outfit=armor?`<path d="M118 327 L164 310 L210 340 L256 310 L303 327 L282 443 L210 462 L139 443Z" fill="url(#${s}metal)" stroke="${accent}" stroke-width="4"/><path d="M166 312 L210 411 L254 312 M140 365 L182 394 L210 462 L237 394 L281 365" stroke="${secondary}" stroke-width="3" fill="none"/><circle cx="210" cy="376" r="18" fill="${accent}" filter="url(#${s}glow)"/><circle cx="210" cy="376" r="8" fill="#efffe8"/>`:tech?`<path d="M116 325 L169 307 L209 346 L254 307 L307 325 L281 458 L138 458Z" fill="#191e29" stroke="${accent}" stroke-width="3"/><path d="M116 352 L173 373 M307 352 L250 373 M162 308 L210 427 L259 308 M150 421 H269" stroke="${accent}" stroke-width="4" fill="none"/><path d="M155 349 H180 M240 349 H267" stroke="${secondary}" stroke-width="6"/>`:leather?`<path d="M116 326 L168 307 L208 348 L256 307 L306 326 L283 458 L136 458Z" fill="#201923" stroke="${accent}" stroke-width="3"/><path d="M162 307 L192 368 L173 459 L139 330 M256 307 L226 368 L245 459 L280 329" stroke="${secondary}" stroke-width="5" fill="none"/><path d="M208 351 L208 458" stroke="#bfc6dc" stroke-width="3"/>${[380,406,432].map(y=>`<circle cx="222" cy="${y}" r="3" fill="${accent}"/>`).join('')}`:raver?`<path d="M116 325 L164 307 L210 340 L255 307 L307 325 L283 459 L135 459Z" fill="url(#${s}jacket)" stroke="${accent}" stroke-width="3"/><path d="M170 314 L210 386 L250 314 M133 376 H286 M210 389 V458" stroke="#fef6ff" opacity=".7" stroke-width="3" fill="none"/>`:`<path d="M120 328 Q160 303 177 315 L209 331 L243 315 Q273 308 300 328 L285 456 L133 456Z" fill="#303042" stroke="${accent}" stroke-width="3"/><path d="M177 314 Q209 350 243 314" fill="none" stroke="${accent}" stroke-width="5"/><path d="M206 365 V426 M218 365 V426" stroke="#c6b9d1" stroke-width="3"/>`;
 const eyeShapes=spec.eyeShapeId==='eye-closed'?`<path d="M168 194 Q182 199 194 194 M226 194 Q239 199 252 194" fill="none" stroke="#342235" stroke-width="5" stroke-linecap="round"/>`:`<ellipse cx="183" cy="195" rx="${spec.eyeShapeId==='eye-sharp'?18:15}" ry="${spec.eyeShapeId==='eye-sharp'?9:12}" fill="#fff7f2"/><ellipse cx="238" cy="195" rx="${spec.eyeShapeId==='eye-sharp'?18:15}" ry="${spec.eyeShapeId==='eye-sharp'?9:12}" fill="#fff7f2"/><circle cx="183" cy="195" r="8" fill="${eye}"/><circle cx="238" cy="195" r="8" fill="${eye}"/><circle cx="185" cy="192" r="3" fill="#fff"/><circle cx="240" cy="192" r="3" fill="#fff"/>`;
 const mouth=spec.expressionId==='expr-smile'?`<path d="M191 251 Q209 267 229 251" fill="none" stroke="#82464b" stroke-width="4" stroke-linecap="round"/>`:spec.expressionId==='expr-cool'?`<path d="M193 252 Q210 254 227 252" fill="none" stroke="#7a4346" stroke-width="4" stroke-linecap="round"/>`:`<path d="M193 256 H227" fill="none" stroke="#7a4346" stroke-width="4" stroke-linecap="round"/>`;
 const faceGear=sh(spec,'visor')?`<path d="M154 177 Q207 161 266 177 L259 216 Q206 230 160 216Z" fill="#1a2030" fill-opacity=".87" stroke="${accent}" stroke-width="4"/><path d="M170 194 H252" stroke="${accent}" stroke-width="2"/>`:sh(spec,'glasses')?`<rect x="161" y="181" width="40" height="30" rx="11" fill="#1f1b29" fill-opacity=".35" stroke="#292330" stroke-width="5"/><rect x="220" y="181" width="40" height="30" rx="11" fill="#1f1b29" fill-opacity=".35" stroke="#292330" stroke-width="5"/><path d="M201 188 H220" stroke="#292330" stroke-width="5"/>`:'';
 const mask=sh(spec,'mask')?`<path d="M171 229 L209 236 L248 229 L239 265 Q209 281 181 264Z" fill="#191722" stroke="${accent}" stroke-width="3"/><path d="M191 248 H229" stroke="${secondary}" stroke-width="2"/>`:'';
 const earring=sh(spec,'earring')?`<circle cx="151" cy="233" r="8" fill="none" stroke="${accent}" stroke-width="4"/><circle cx="269" cy="233" r="8" fill="none" stroke="${accent}" stroke-width="4"/>`:'';
 const scene=cinematic?`<ellipse cx="210" cy="247" rx="171" ry="209" fill="none" stroke="${accent}" stroke-width="2" opacity=".3"/><ellipse cx="210" cy="245" rx="145" ry="183" fill="none" stroke="${secondary}" stroke-width="3" opacity=".3" transform="rotate(26 210 245)"/><path d="M68 470 Q13 268 88 118 M343 470 Q422 259 327 111" fill="none" stroke="${accent}" stroke-width="7" opacity=".55" filter="url(#${s}glow)"/>`:'';
 const sparkles=cinematic?Array.from({length:16},(_,i)=>{const a=i*2.399,x=210+Math.cos(a)*(140+i%3*19),y=240+Math.sin(a)*(180+i%2*14);return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${2+(i%3)}" fill="${i%2?accent:secondary}" opacity=".8"/>`;}).join(''):'';
 return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Avatar ${xmlEsc(spec.nickname)}" viewBox="0 0 420 535" preserveAspectRatio="xMidYMid meet"><defs>
  <linearGradient id="${s}metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b6c1d9"/><stop offset=".38" stop-color="#28283f"/><stop offset=".7" stop-color="#4d5171"/><stop offset="1" stop-color="#191723"/></linearGradient>
  <linearGradient id="${s}jacket" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${accent}"/><stop offset=".6" stop-color="#33213f"/><stop offset="1" stop-color="${secondary}"/></linearGradient>
  <linearGradient id="${s}skin" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="${face}"/><stop offset=".7" stop-color="${face}"/><stop offset="1" stop-color="#7d4d55"/></linearGradient>
  <filter id="${s}glow"><feGaussianBlur stdDeviation="6" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
 </defs>
 ${cinematic?scene:''}
 ${cinematic?`<ellipse cx="210" cy="502" rx="155" ry="20" fill="${accent}" opacity=".28" filter="url(#${s}glow)"/>`:''}
 ${halo}${horns}${antenna}${backHair}
 <ellipse cx="210" cy="472" rx="112" ry="23" fill="#111119" opacity=".5"/>
 <g transform="translate(${210-210*px} 0) scale(${px} 1)">
   <path d="M103 340 Q112 318 169 310 L210 329 L250 310 Q312 317 319 340 L334 473 L86 473Z" fill="#211b2c" stroke="${accent}" stroke-width="3"/>
   <path d="M169 284 L169 331 Q210 356 251 331 L251 284Z" fill="url(#${s}skin)" stroke="#a56a67" stroke-width="2"/>
   ${outfit}
 </g>
 <ellipse cx="158" cy="204" rx="12" ry="21" fill="${face}"/><ellipse cx="263" cy="204" rx="12" ry="21" fill="${face}"/>
 <path d="${shape}" fill="url(#${s}skin)" ${outlines}/>
 ${eyeShapes}
 <path d="M166 177 Q182 169 194 177 M228 177 Q242 169 254 177" fill="none" stroke="#4b2b35" stroke-width="4" stroke-linecap="round"/>
 <path d="M210 206 L204 232 Q210 236 216 232" fill="none" stroke="#935f61" stroke-width="2.5" stroke-linecap="round"/>
 ${mouth}${hair}${earring}${faceGear}${mask}
 ${spec.styleId==='robo'||spec.styleId==='cyber'?`<path d="M155 228 L167 233 M265 228 L253 233" stroke="${accent}" stroke-width="4"/><path d="M189 275 L211 286 L233 275" stroke="${accent}" stroke-width="2" fill="none"/>`:''}
 ${sparkles}
 ${cinematic?`<path d="M102 405 Q55 328 102 232 M319 405 Q357 314 317 229" fill="none" stroke="${secondary}" stroke-width="3" opacity=".7" filter="url(#${s}glow)"/>`:''}
 ${showName?`<rect x="106" y="480" width="208" height="38" rx="11" fill="#100c17" stroke="${accent}" stroke-width="2"/><text x="210" y="505" font-family="Arial,sans-serif" text-anchor="middle" font-size="17" font-weight="800" fill="#f7f4ff">${xmlEsc(spec.nickname.slice(0,14).toUpperCase())}</text>`:''}
 </svg>`;
}
export async function svgToPng(svgText,width=1000,height=1280,transparent=false){
 const blob=new Blob([svgText],{type:'image/svg+xml;charset=utf-8'});const url=URL.createObjectURL(blob);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Nu am putut genera PNG-ul'));img.src=url;});
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!transparent){ctx.fillStyle='#15101e';ctx.fillRect(0,0,width,height);}const match=svgText.match(/viewBox=[\"']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)[\"']/i);const originalWidth=Number(match?.[1])||420,originalHeight=Number(match?.[2])||535;const fit=Math.min(width/originalWidth,height/originalHeight);const w=originalWidth*fit,h=originalHeight*fit;ctx.drawImage(img,(width-w)/2,(height-h)/2,w,h);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw Error('PNG failed');return png;
 }finally{URL.revokeObjectURL(url);}
}
