import {detailsFor} from '../../../packages/contracts/avatar-spec.js';
import {OPTION_BY_ID} from '../../../packages/contracts/avatar-options.js';
const sh=(spec,id)=>spec.accessoryIds.includes(id);
export function portrait(spec,s='art',transparent=false){
 const d=detailsFor(spec),face=OPTION_BY_ID.skin.get(spec.skinToneId).hex,eye=OPTION_BY_ID.eyes.get(spec.eyeColorId).hex;
 const accent=spec.accentColor,secondary=spec.secondaryColor,hc=spec.hairColor;
 const on=k=>d[k]==='on',gear=id=>sh(spec,id);
 const ink='#28182e',paint=d.makeupColor,fur=d.facialColor;
 const path=(a,c='none',stroke='none',w=1)=>`<path d="${a}" fill="${c}" stroke="${stroke}" stroke-width="${w}"/>`;
 const dot=(x,y,r,c,h=r,opacity=1)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${h}" fill="${c}" opacity="${opacity}"/>`;
 const group=(t,body,opacity=1)=>`<g transform="${t}" opacity="${opacity}">${body}</g>`;
 const mirror=fn=>[-1,1].map(side=>group(`translate(210 0) scale(${side} 1)`,fn(side))).join('');
 const scale=(x,y,k,h,body)=>group(`translate(${x} ${y}) scale(${k} ${h}) translate(${-x} ${-y})`,body);
 const grad=k=>`url(#${s}${k})`;
 const strength={medium:.62,light:.32,strong:.93}[d.intensity];
 const width={normal:1,narrow:.92,wide:1.08}[d.width];
 const angular=spec.faceShapeId==='face-angular', oval=spec.faceShapeId==='face-oval';
 const jaw={'jaw-fine':32,'jaw-natural':39,'jaw-strong':44,'jaw-square':48}[spec.jawShapeId]+(angular?3:oval?-4:0);
 const chin={pointed:9,round:23,broad:28}[d.chin];
 const bottom=(oval?284:angular?277:272)+(d.chin==='pointed'?4:0);
 const cheek=(d.cheeks==='full'?65:56)-(oval?4:0);
 const corner=angular||spec.jawShapeId==='jaw-square';
 const jY=corner?250:246;
 // Align the two cubic tangents at each cheek; square jaws retain a corner.
 const rise=corner?4:10;
 const tangent=corner?7:(cheek-jaw)*rise/(jY-226);
 const outline=`M210 114 C163 114 149 146 154 193
 C156 212 ${210-cheek} 226 ${210-jaw} ${jY}
 C${210-jaw+tangent} ${jY+rise} ${210-chin} ${bottom} 210 ${bottom}
 C${210+chin} ${bottom} ${210+jaw-tangent} ${jY+rise} ${210+jaw} ${jY}
 C${210+cheek} 226 264 212 266 193 C271 146 257 114 210 114Z`;
 const brow={
  'brow-angular':'M-14 3 L4 -4 Q11 -3 17 2 L5 0 L-12 7 Q-15 7 -14 3',
  'brow-natural':'M-14 1 Q6 -7 17 3 Q7 -1 -11 4 Q-16 5 -14 1',
  'brow-soft':'M-14 2 Q1 -9 16 4 Q3 -3 -12 6 Q-15 6 -14 2'
 }[spec.eyebrowId];
 const sharp=spec.eyeShapeId==='eye-sharp',closed=spec.eyeShapeId==='eye-closed';
 const upper=sharp?'M-15 3 Q-4 -5 16 -6':'M-15 3 C-10 -6 5 -10 15 -2';
 const lid=closed?'M-13 1 Q2 8 15 -2':upper;
 const eyes=mirror(side=>{
  const x={normal:25,close:22,wide:28}[d.spacing],y={normal:176,high:171,low:180}[d.position];
  const pupil=side*({center:0,left:-4,right:4}[d.gaze])-1;
  const size={small:.85,normal:1,large:1.13}[d.eyeSize];
  const aperture=upper+' C10 6 -2 9 -15 3Z';
  return group(`translate(${x} ${y}) scale(1 ${{normal:1,fine:.64,bold:1.43}[d.thickness]})`,path(brow,d.browColor))+
   group(`translate(${x} 194) scale(${size})`,
    dot(0,-5,21,grad('socket'),13,.32)+
    (on('shadow')?group('',path(lid,'none',paint,8),strength):'')+
    (closed?'':group('translate(0 -4)',path(upper,'none','#703a38',.9),.43)+
     path(aperture,grad('white'))+
     `<clipPath id="${s}lid${side}">${path(aperture,'black')}</clipPath><g clip-path="url(#${s}lid${side})">`+
     group(`translate(${pupil} -.5)`,dot(0,0,7.3,ink)+dot(0,0,6.3,eye)+dot(0,0,6.4,grad('iris'))+
      dot(0,0,3.8,'#1c1521')+dot(-side*2.7,-2.5,1.9,'white')+dot(side*3,2.4,.85,'white'))+'</g>'+
     group('',path('M4 6 Q11 5 15 -2','none','#793e35',.8),.56))+
    path(lid,'none',ink,on('liner')?3:1.45)+
    (closed?'':path('M7 -5 Q14 -2 18 -5 L13 0Z',ink))+
    (on('lashes')?path('M10 -4 q4 -2 4 -5 M13 -3 q4 -1 6 -5','none',ink,1.65):''));
 });
 const marks=mirror(side=>dot(34,216,22,grad('flush'),15,on('blush')?strength:.31)+
  dot(29,208,16,grad('shine'),7,.16)+
  (on('freckles')?[[13,216],[20,218],[26,213],[31,219],[37,215],[40,222],[26,224],[34,211]].map(([x,y],i)=>dot(x,y+side*(i%3),.65+i%3*.23,'#632d24',.88,.55)).join(''):''))+
  (on('mark')?dot(239,234,1.55,'#51282a'):'');
 const straight=d.nose==='straight',up=d.nose==='upturned';
 const nose=scale(210,222,{normal:1,wide:1.36,slim:.76}[d.noseWidth],{normal:1,large:1.26,small:.76}[d.noseSize],
  group(`translate(210 ${up?218:straight?224:221})`,
   dot(1,2,11,grad('socket'),5,.31)+
   group('',path(straight?'M2 -28 Q3 -8 8 -2 Q7 3 0 4 Q6 0 4 -4Z':'M3 -13 Q3 -6 7 -3 Q10 1 4 2 Q8 -1 4 -4Z','#793932'),.26)+
   dot(-1,-3,5,grad('shine'),3,.42)+dot(-2,-11,2.6,grad('shine'),10,.26)+
   mirror(()=>group('',path(up?'M3 1 Q6 -2 8 1':'M4 2 Q6 1 8 2','none','#6d3029',1.25),.68))+
   group('',path('M-3 3 Q0 5 3 3','none','#893a31',1),.6)));
 const smile={'expr-smile':-4,'expr-cool':-1,'expr-serious':2}[spec.expressionId];
 const open=d.mouth==='open',bow=d.mouth==='bow';
 const seam=`M-18 ${smile} C-11 0 -5 0 0 .5 Q11 1 18 ${smile}`;
 const mouth=group(`translate(210 243) scale(1 ${{normal:1,fine:.64,full:1.35}[d.lips]})`,
  dot(0,10,10,grad('socket'),3,.26)+
  group('',path(`M-18 ${smile} C-9 ${smile+1} -6 ${bow?-6:-3} 0 -2 C6 ${bow?-6:-3} 9 ${smile+1} 18 ${smile} Q0 ${open?20:14} -18 ${smile}`,d.lipColor),.68)+
  (on('tint')?group('',path(seam+' Q0 12 -18 '+smile,paint),strength):'')+
  path(seam+(open?` Q0 16 -18 ${smile}`:''),open?'#fff4e9':'none','#693337',1.2)+
  dot(-2,open?8:4,6,grad('shine'),1.2,.65));
 const beard=(d.beard==='full'?path('M157 211 Q168 261 210 263 Q252 261 263 211 L264 290 H154Z',fur):
 d.beard==='goatee'?path('M195 262 Q210 267 225 262 L220 286 H200Z',fur):'')+
 (on('stubble')?mirror(()=>Array.from({length:42},(_,i)=>dot(2+i%14*3,268+Math.floor(i/14)*4-(i%14)**2*.12,.85,fur,1,.75)).join('')):'')+
 (on('mustache')?mirror(()=>path('M0 234 Q5 226 13 232 Q19 237 24 234 Q21 243 0 236',fur)):'');
  const armor=spec.outfitId==='outfit-armor',tech=spec.outfitId==='outfit-techwear',leather=spec.outfitId==='outfit-leather',raver=spec.outfitId==='outfit-raver';
 const backHair=['hair-long','hair-wave'].includes(spec.hairId)?
  path('M141 184 Q129 89 207 94 Q288 88 279 184 L292 271 Q282 309 236 294 H173 Q126 303 128 270Z',hc):'';
 let hair='';
 switch(spec.hairId){
 case 'hair-pixie':hair=path('M153 191 Q126 121 171 105 Q226 80 265 117 Q279 147 260 184 L253 145 Q233 170 187 160 L215 130 Q184 157 163 161Z',hc);break;
 case 'hair-bob':hair=path('M150 225 Q129 188 142 140 Q154 96 209 98 Q271 99 280 152 L280 235 Q265 245 253 231 L255 162 Q237 164 210 143 Q187 164 164 163 L166 230 Q157 239 150 225Z',hc);break;
  case 'hair-wave':hair=path('M149 215 C161 176 122 149 161 110 C196 77 259 94 271 136 C282 173 258 181 277 226 Q250 204 257 163 Q221 157 203 131 Q196 154 163 166 Q166 203 149 215',hc);break;
  case 'hair-short':hair=`<path d="M153 182 Q137 148 158 121 Q147 121 144 114 Q166 116 188 101 Q211 84 247 97 L237 103 Q280 107 267 181 Q259 150 243 145 Q206 167 177 147 Q162 151 153 182 Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-long':
   hair=path('M147 192 C119 126 163 88 204 94 C278 84 295 165 270 194 Q269 151 207 127 Q184 155 151 166Z',hc)+
    mirror(()=>path('M54 157 C52 240 106 256 73 359 Q75 320 54 272 Q79 335 51 363 C78 303 25 256 54 157',hc));
   break;
  case 'hair-buzz':hair=`<path d="M158 156 Q151 114 207 113 Q260 112 263 155" fill="none" stroke="${hc}" stroke-width="17" stroke-linecap="round"/>`;break;
  case 'hair-mohawk':hair=`<path d="M164 151 L160 117 L176 127 L184 80 L199 111 L213 67 L224 109 L242 87 L243 146 Q204 134 164 151Z" fill="${hc}" stroke="${accent}" stroke-width="3"/>`;break;
  case 'hair-spiky':hair=`<path d="M150 174 L141 132 L161 138 L155 101 L185 119 L202 84 L220 117 L243 95 L244 134 L274 126 L265 173 Q215 146 182 150Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-buns':hair=`<circle cx="154" cy="125" r="30" fill="${hc}" stroke="${accent}" stroke-width="3"/><circle cx="266" cy="125" r="30" fill="${hc}" stroke="${accent}" stroke-width="3"/><path d="M155 170 Q146 119 209 114 Q273 119 265 170 Q219 144 180 153Z" fill="${hc}" stroke="${accent}" stroke-width="2"/>`;break;
  case 'hair-curly':
   hair=path('M154 186 Q129 178 140 151 Q120 130 145 116 Q140 91 169 99 Q188 71 208 91 Q227 73 245 95 Q274 90 272 117 Q299 125 278 149 Q290 168 265 183 L255 153 Q238 163 226 142 Q209 160 194 145 Q174 160 164 151Z',hc)+
    [153,177,201,224,247,266].map((x,i)=>group(`translate(${x} ${[135,118,110,121,117,139][i]})`,
     path('M-10 5 C-20 -17 13 -19 10 -2 Q7 9 -3 2','none','#fff5',3),.55)).join('');
   break;
  case 'hair-ponytail':hair=`<path d="M149 175 Q143 113 190 104 Q244 96 264 144 L243 145 Q212 149 186 136 Q165 159 149 175Z" fill="${hc}" stroke="${accent}" stroke-width="2"/><path d="M253 114 Q307 111 311 175 Q327 251 280 306 Q299 259 277 216 Q283 173 253 114Z" fill="${hc}" stroke="${accent}" stroke-width="3"/>`;break;
 }
 const horns=sh(spec,'horns')?`<path d="M163 133 Q119 95 137 70 Q140 95 177 116 M253 133 Q298 95 280 70 Q278 101 241 116" fill="${secondary}" stroke="${accent}" stroke-width="3"/>`:'';
 const antenna=sh(spec,'antenna')?`<path d="M182 127 Q166 86 166 57 M239 128 Q256 86 255 57" fill="none" stroke="${accent}" stroke-width="5"/><circle cx="166" cy="57" r="9" fill="${secondary}"/><circle cx="255" cy="57" r="9" fill="${secondary}"/>`:'';
 const halo=sh(spec,'halo')?`<ellipse cx="210" cy="88" rx="99" ry="20" fill="none" stroke="${accent}" stroke-width="9" opacity=".8" filter="url(#${s}glow)"/><ellipse cx="210" cy="88" rx="99" ry="20" fill="none" stroke="#fff" stroke-width="2"/>`:'';
 const outfit=armor?`<path d="M118 327 L164 310 L210 340 L256 310 L303 327 L282 443 L210 462 L139 443Z" fill="url(#${s}metal)" stroke="${accent}" stroke-width="4"/><path d="M166 312 L210 411 L254 312 M140 365 L182 394 L210 462 L237 394 L281 365" stroke="${secondary}" stroke-width="3" fill="none"/><circle cx="210" cy="376" r="18" fill="${accent}" filter="url(#${s}glow)"/><circle cx="210" cy="376" r="8" fill="#efffe8"/>`:tech?`<path d="M116 325 L169 307 L209 346 L254 307 L307 325 L281 458 L138 458Z" fill="#191e29" stroke="${accent}" stroke-width="3"/><path d="M116 352 L173 373 M307 352 L250 373 M162 308 L210 427 L259 308 M150 421 H269" stroke="${accent}" stroke-width="4" fill="none"/><path d="M155 349 H180 M240 349 H267" stroke="${secondary}" stroke-width="6"/>`:leather?`<path d="M116 326 L168 307 L208 348 L256 307 L306 326 L283 458 L136 458Z" fill="#201923" stroke="${accent}" stroke-width="3"/><path d="M162 307 L192 368 L173 459 L139 330 M256 307 L226 368 L245 459 L280 329" stroke="${secondary}" stroke-width="5" fill="none"/><path d="M208 351 L208 458" stroke="#bfc6dc" stroke-width="3"/>${[380,406,432].map(y=>`<circle cx="222" cy="${y}" r="3" fill="${accent}"/>`).join('')}`:raver?`<path d="M116 325 L164 307 L210 340 L255 307 L307 325 L283 459 L135 459Z" fill="url(#${s}jacket)" stroke="${accent}" stroke-width="3"/><path d="M170 314 L210 386 L250 314 M133 376 H286 M210 389 V458" stroke="#fef6ff" opacity=".7" stroke-width="3" fill="none"/>`:`<path d="M120 328 Q160 303 177 315 L209 331 L243 315 Q273 308 300 328 L285 456 L133 456Z" fill="#303042" stroke="${accent}" stroke-width="3"/><path d="M177 314 Q209 350 243 314" fill="none" stroke="${accent}" stroke-width="5"/><path d="M190 332 Q184 358 187 379 M230 332 Q236 358 233 379" stroke="#c6b9d1" stroke-width="3"/>`;
 const faceGear=sh(spec,'visor')?`<path d="M154 177 Q207 161 266 177 L259 216 Q206 230 160 216Z" fill="#1a2030" fill-opacity=".87" stroke="${accent}" stroke-width="4"/><path d="M170 194 H252" stroke="${accent}" stroke-width="2"/>`:(gear('glasses')||gear('sunglasses'))?`<rect x="161" y="181" width="40" height="30" rx="11" fill="#1f1b29" fill-opacity="${gear('sunglasses')?.91:.12}" stroke="#292330" stroke-width="5"/><rect x="220" y="181" width="40" height="30" rx="11" fill="#1f1b29" fill-opacity="${gear('sunglasses')?.91:.12}" stroke="#292330" stroke-width="5"/><path d="M201 188 H220" stroke="#292330" stroke-width="5"/>`:'';
 const mask=sh(spec,'mask')?`<path d="M171 229 L209 236 L248 229 L239 265 Q209 281 181 264Z" fill="#191722" stroke="${accent}" stroke-width="3"/><path d="M191 248 H229" stroke="${secondary}" stroke-width="2"/>`:'';
 const earring=sh(spec,'earring')?`<circle cx="151" cy="223" r="8" fill="none" stroke="${accent}" stroke-width="4"/><circle cx="269" cy="223" r="8" fill="none" stroke="${accent}" stroke-width="4"/>`:'';

 const extras=(gear('headphones')?path('M146 201 C123 71 297 71 274 201','none',ink,9)+mirror(()=>dot(64,204,13,ink,25)+dot(66,204,8,accent,20)):'')+
 (gear('cap')?path('M141 153 Q143 88 209 89 Q277 90 279 150 Q300 155 304 165 L253 161 Q200 143 141 153',secondary,ink,2)+dot(210,123,12,accent):'')+
 (gear('piercing')?dot(219,226,3,accent)+dot(218,225,1,'white'):'');
 const bodyScale=({'body-athletic':1.12,'body-slim':.85,'body-standard':1}[spec.bodyPresetId])*({normal:1,narrow:.91,broad:1.1}[d.shoulders]);
 const body=scale(210,310,bodyScale,1,
  path('M82 454 Q78 322 139 311 Q210 284 281 311 Q342 322 338 454',grad('fabric'),ink,3)+
  (spec.outfitId==='outfit-hoodie'?path('M210 346 C83 331 110 259 180 288 L240 288 C310 259 337 331 210 346',grad('fabric'),secondary,4):'')+
  scale(210,300,{normal:1,slim:.79,wide:1.22}[d.neck],1,path('M185 249 L183 301 Q210 357 237 301 L235 249',face)+path('M185 251 L235 251 V274 Q214 292 185 282','#55233755'))+
  outfit.replace(/#191e29|#201923|#303042/g,grad('fabric'))+
  mirror(()=>path('M65 357 Q78 375 75 419','none',secondary,4)));
 const head=mirror(()=>path('M52 194 C70 179 71 206 60 219 Q55 226 51 216',face)+path('M57 202 Q64 190 63 205 Q58 204 58 213','none','#793d3955',2))+
  path(outline,grad('skin'),'#562e3955',1)+`<g clip-path="url(#${s}clip)">${marks+eyes+nose+beard+mouth}</g>`+
  hair.replaceAll(`stroke="${accent}"`,'stroke="#21142366"').replaceAll(`fill="${hc}"`,`fill="${grad('hair')}"`)+
  (on('lights')&&hair?path('M177 130 Q194 111 223 118','none',secondary,5):'')+
  horns+antenna+earring+faceGear+extras+mask+halo;
 const bg={dusk:'#6436af',candy:'#ff539b',lagoon:'#009f9b',midnight:'#242843'}[d.background];
 const sheen='#'+hc.slice(1).match(/../g).map(hex=>Math.min(255,parseInt(hex,16)+36).toString(16)).join(''); 
 const gradient=(id,a,b)=>`<linearGradient id="${s}${id}" x2=".35" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
 const fade=(id,color)=>`<radialGradient id="${s}${id}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
 const decorations=(on('aura')?`<ellipse cx="210" cy="228" rx="165" ry="192" fill="none" stroke="${accent}" stroke-width="8" filter="url(#${s}glow)"/>`:'');
 const front=(on('frame')?`<rect x="7" y="7" width="406" height="521" rx="24" fill="none" stroke="${accent}" stroke-width="8"/>`:'')+
 (d.stickers==='off'?'':mirror(side=>group(`translate(157 ${side===1?116:349})`,path(d.stickers==='stars'?'M0 -27 Q1 -2 19 0 Q1 2 0 27 Q-1 2 -19 0 Q-1 -2 0 -27':'M0 16 C-39 -8 -9 -27 0 -10 C9 -27 39 -8 0 16',accent,'white',2))));
 return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="1070" viewBox="0 0 420 535" role="img" aria-label="PINKPANIC avatar" stroke-linecap="round" stroke-linejoin="round">
 <defs>
 ${gradient('bg',bg,'#130d23')+gradient('metal','#c3d6e9',d.outfitColor)+gradient('fabric',d.outfitColor,'#100d1c')+gradient('jacket',d.outfitColor,secondary)}
 <linearGradient id="${s}hair" x2=".15" y2="1"><stop stop-color="${hc}"/><stop offset=".45" stop-color="${sheen}"/><stop offset=".65" stop-color="${hc}"/></linearGradient>
 ${fade('flush',on('blush')?paint:'#eb5e56')+fade('shine','#fff6da')+fade('socket','#84362c')+gradient('white','#dfcbd1','#fffdf7')}
 <linearGradient id="${s}iris" x2="0" y2="1"><stop stop-color="#1d1424" stop-opacity=".85"/><stop offset="1" stop-color="#241735" stop-opacity=".05"/></linearGradient>
 <radialGradient id="${s}skin" cx=".44" cy=".43" r=".62"><stop offset=".43" stop-color="${face}"/><stop offset="1" stop-color="#${face.slice(1).match(/../g).map((v,i)=>Math.round(parseInt(v,16)*[.88,.69,.68][i]).toString(16).padStart(2,'0')).join('')}"/></radialGradient>
 <clipPath id="${s}clip"><path d="${outline}"/></clipPath>
 <filter id="${s}glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
 </defs>
 ${transparent?'':`<rect width="420" height="535" fill="${grad('bg')}"/>`}
 ${decorations+group('translate(-126 -55) scale(1.6)',scale(210,200,width,1,backHair)+body+scale(210,200,width,1,head))+front}
 </svg>`;
}
