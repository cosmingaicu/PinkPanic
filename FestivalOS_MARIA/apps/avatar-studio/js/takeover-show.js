/**
 * FestivalOS / Maria: original scenic TAKEOVER browser preview.
 * It is NOT a Unity show or a production/live status.
 * Miruna owns Unity rig, choreography, and stage show playback.
 */
import {renderAvatarSvg} from './avatar-svg.js';

const STYLES = `
.takeover-hero.fos-stage-mode .takeover-name{display:none}.takeover-hero.fos-stage-mode .takeover-art{height:550px}.fos-show{--sc:#32f313;--sc2:#a04dff;isolation:isolate;position:relative;width:100%;height:100%;min-height:510px;overflow:hidden;background:radial-gradient(ellipse at 50% 34%,#27213a 0%,#0d0b1a 53%,#040409 100%);font-family:inherit;color:#fff}
.fos-show *{box-sizing:border-box}
.fos-nebula{position:absolute;inset:-25%;background:radial-gradient(ellipse at 54% 37%,color-mix(in srgb,var(--sc2),transparent 79%),transparent 44%),radial-gradient(ellipse at 38% 58%,color-mix(in srgb,var(--sc),transparent 90%),transparent 40%);animation:fos-drift 12s ease-in-out infinite alternate;pointer-events:none}
.fos-horizon{position:absolute;left:-30%;right:-30%;bottom:18%;height:27%;border-top:1px solid color-mix(in srgb,var(--sc),transparent 63%);background:repeating-linear-gradient(90deg,transparent 0 13%,color-mix(in srgb,var(--sc),transparent 82%) 13.1%,transparent 13.3%),repeating-linear-gradient(0deg,transparent 0 23%,color-mix(in srgb,var(--sc2),transparent 84%) 23.2%,transparent 23.5%);transform:perspective(310px) rotateX(68deg);transform-origin:center top;opacity:.5}
.fos-portal{position:absolute;width:480px;height:560px;left:50%;top:38%;transform:translate(-50%,-50%);border-radius:50%;border:1px solid color-mix(in srgb,var(--sc2),transparent 36%);box-shadow:0 0 22px color-mix(in srgb,var(--sc2),transparent 75%),inset 0 0 48px color-mix(in srgb,var(--sc),transparent 89%);animation:fos-pulse 4.5s ease-in-out infinite}
.fos-portal:before,.fos-portal:after{content:'';position:absolute;border-radius:50%;inset:30px 66px;border:1px dashed color-mix(in srgb,var(--sc),transparent 46%);animation:fos-spin 26s linear infinite}
.fos-portal:after{inset:67px 100px;border:2px solid color-mix(in srgb,var(--sc2),transparent 66%);animation-direction:reverse;animation-duration:18s}
.fos-beams{position:absolute;inset:0;pointer-events:none}
.fos-beam{position:absolute;bottom:15%;width:7px;height:110%;transform-origin:bottom center;background:linear-gradient(to top,color-mix(in srgb,var(--sc),transparent 25%),transparent 77%);filter:blur(4px);opacity:.28;mix-blend-mode:screen;animation:fos-beam 4s ease-in-out infinite alternate}
.fos-beam:nth-child(1){left:16%;transform:rotate(-30deg)}.fos-beam:nth-child(2){left:26%;transform:rotate(-16deg);animation-delay:-2s;background:linear-gradient(to top,var(--sc2),transparent 80%)}.fos-beam:nth-child(3){right:16%;transform:rotate(30deg);animation-delay:-1s}.fos-beam:nth-child(4){right:26%;transform:rotate(16deg);animation-delay:-3s;background:linear-gradient(to top,var(--sc2),transparent 80%)}
.fos-particles{position:absolute;inset:0;pointer-events:none}.fos-particle{position:absolute;left:var(--x);top:var(--y);width:var(--sz);height:var(--sz);border-radius:50%;background:var(--sc);box-shadow:0 0 10px var(--sc);opacity:var(--o);animation:fos-float var(--dur) ease-in-out infinite alternate;animation-delay:var(--delay)}
.fos-being{position:absolute;left:50%;bottom:12%;width:min(92%,460px);height:92%;transform:translateX(-50%) translateY(3%) scale(.91);opacity:.95;transition:opacity 1.1s,transform 1.1s;filter:drop-shadow(0 0 22px color-mix(in srgb,var(--sc2),transparent 65%));z-index:2;animation:fos-breathe 4s ease-in-out infinite alternate}
.fos-being svg{height:100%;width:100%;overflow:visible}
.fos-avatar-source{position:absolute;left:5%;top:19%;width:102px;height:132px;border:1px solid color-mix(in srgb,var(--sc),transparent 36%);border-radius:14px;background:#0e0b1be6;z-index:5;box-shadow:0 0 25px #0009;transition:all 1s;overflow:hidden}
.fos-avatar-source svg{width:100%;height:100%}.fos-source-tag{position:absolute;left:5%;top:13%;font:800 9px system-ui;letter-spacing:1.9px;color:var(--sc);z-index:5;transition:opacity .5s}
.fos-deck{position:absolute;left:-8%;right:-8%;bottom:-10%;height:28%;z-index:4;border-top:1px solid color-mix(in srgb,var(--sc),transparent 48%);background:linear-gradient(180deg,#100f20ee 0%,#030309 86%);transform:perspective(600px) rotateX(30deg);box-shadow:0 -16px 75px #05040e}
.fos-deck:before{content:'';position:absolute;left:20%;right:20%;top:0;height:18px;background:var(--sc);filter:blur(23px);opacity:.56}
.fos-crowd{position:absolute;bottom:0;left:-2%;right:-2%;height:21%;z-index:6;display:flex;align-items:end;justify-content:space-between;pointer-events:none}
.fos-person{display:block;width:6%;height:var(--h);border-radius:50% 50% 5% 5%;background:#030408;box-shadow:0 0 0 1px #141123;position:relative;transform:rotate(var(--rot))}
.fos-person:before{content:'';position:absolute;top:-21%;left:28%;height:30%;width:44%;border-radius:50%;background:#030408}
.fos-header{position:absolute;z-index:8;top:15px;left:16px;right:16px;display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:none}
.fos-chip{padding:7px 10px;border:1px solid #ffffff3d;border-radius:99px;background:#090914aa;backdrop-filter:blur(8px);font-size:9px;font-weight:800;letter-spacing:1.1px}.fos-chip strong{color:var(--sc)}
.fos-label{position:absolute;z-index:8;bottom:94px;left:20px;right:20px;text-align:center;text-shadow:0 2px 24px #000;font-weight:900;letter-spacing:4px;font-size:clamp(20px,3vw,34px);line-height:1.2}.fos-label span{display:block;font-size:9px;font-weight:800;letter-spacing:3px;color:var(--sc);margin-bottom:5px}
.fos-caption{position:absolute;z-index:9;bottom:35px;left:0;right:0;text-align:center;font-size:10px;font-weight:700;letter-spacing:1.25px;color:#d9d4e5;pointer-events:none}
.fos-play{position:absolute;z-index:10;bottom:51px;left:50%;transform:translateX(-50%);white-space:nowrap;display:flex;align-items:center;gap:8px;justify-content:center;padding:11px 16px;border:1px solid var(--sc);border-radius:8px;background:#101316ed;color:var(--sc);font-size:11px;font-weight:900;letter-spacing:.9px;box-shadow:0 0 20px color-mix(in srgb,var(--sc),transparent 81%);cursor:pointer}
.fos-play:focus-visible{outline:2px solid #fff;outline-offset:3px}.fos-play:hover{background:var(--sc);color:#070707}.fos-play:disabled{opacity:.55;cursor:default}
.fos-flash{position:absolute;inset:0;z-index:5;background:radial-gradient(circle at 50% 45%,#fff 0%,var(--sc) 30%,transparent 72%);opacity:0;pointer-events:none}
.fos-show.phase-source .fos-being{opacity:0;transform:translateX(-50%) translateY(15%) scale(.5)}
.fos-show.phase-source .fos-avatar-source{left:50%;top:47%;width:280px;height:330px;transform:translate(-50%,-50%);border-color:var(--sc);box-shadow:0 0 40px color-mix(in srgb,var(--sc),transparent 72%)}
.fos-show.phase-morph .fos-avatar-source{opacity:0;transform:translate(-50%,-50%) scale(1.6);filter:blur(10px)}
.fos-show.phase-morph .fos-being{opacity:.8;transform:translateX(-50%) translateY(0) scale(.91)}
.fos-show.phase-reveal .fos-being,.fos-show.phase-drop .fos-being,.fos-show.phase-finale .fos-being{opacity:1;transform:translateX(-50%) translateY(0) scale(1.07)}
.fos-show.phase-reveal .fos-avatar-source,.fos-show.phase-drop .fos-avatar-source,.fos-show.phase-finale .fos-avatar-source{opacity:0}
.fos-show.phase-drop .fos-flash{animation:fos-impact .9s ease-out 1}
.fos-show.phase-drop .fos-being{filter:drop-shadow(0 0 42px var(--sc));animation:fos-drop .48s ease-in-out infinite alternate}
.fos-show.phase-drop .fos-portal{box-shadow:0 0 120px color-mix(in srgb,var(--sc),transparent 30%),inset 0 0 72px color-mix(in srgb,var(--sc2),transparent 45%)}
.fos-show.phase-finale .fos-being{animation:fos-breathe 3s ease-in-out infinite alternate}
@keyframes fos-drift{to{transform:translate(5%,3%) rotate(9deg)}}@keyframes fos-spin{to{transform:rotate(360deg)}}@keyframes fos-pulse{50%{opacity:.56;transform:translate(-50%,-50%) scale(1.04)}}@keyframes fos-breathe{to{translate:0 -9px}}@keyframes fos-beam{to{opacity:.8;filter:blur(2px)}}@keyframes fos-float{to{transform:translate(15px,-35px);opacity:.9}}@keyframes fos-impact{0%{opacity:0}18%{opacity:.85}50%{opacity:0}67%{opacity:.32}100%{opacity:0}}@keyframes fos-drop{to{translate:0 -13px;scale:1.02}}
@media(max-width:720px){.fos-show{min-height:510px}.fos-avatar-source{width:79px;height:104px}.fos-portal{width:340px;height:490px}.fos-being{width:100%}.fos-label{font-size:23px;bottom:93px}.fos-header{top:12px;left:9px;right:9px}.fos-chip{font-size:8px;padding:6px}.fos-show.phase-source .fos-avatar-source{width:245px;height:300px}}
@media(prefers-reduced-motion:reduce){.fos-show *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`;

function cleanNickname(value){return String(value||'NOVA').replace(/[<>&"']/g,'').slice(0,14).toUpperCase();}
function validHex(value,fallback){return /^#[0-9a-f]{6}$/i.test(value||'')?value:fallback;}

// Original holographic humanoid; same color identity as AvatarSpec, NOT an exported Unity 3D mesh.
function stageBeingSvg(spec){
  const accent=validHex(spec.accentColor,'#32f313');
  const secondary=validHex(spec.secondaryColor,'#a04dff');
  const skin=({'skin-porcelain':'#f4d6ba','skin-warm':'#dfad8d','skin-olive':'#b97d60','skin-deep':'#79503d','skin-cyber':'#9bdfd4'})[spec.skinToneId]||'#bba3a0';
  const accessoryIds=new Set(spec.accessoryIds||[]);
  const hair={
    'hair-mohawk':`<path d="M251 72 L257 20 L269 45 L278 11 L286 58 L303 73" fill="${secondary}" stroke="${accent}" stroke-width="4"/>`,
    'hair-spiky':`<path d="M227 92 L230 46 L248 68 L259 24 L278 57 L297 38 L313 91" fill="${secondary}" stroke="${accent}" stroke-width="3"/>`,
    'hair-buns':`<circle cx="208" cy="97" r="24" fill="#1e1b30" stroke="${accent}" stroke-width="5"/><circle cx="331" cy="97" r="24" fill="#1e1b30" stroke="${accent}" stroke-width="5"/>`,
    'hair-long':`<path d="M224 121 Q196 205 208 280 M318 121 Q341 202 331 281" fill="none" stroke="${secondary}" stroke-width="13"/>`,
    'hair-curly':`<path d="M220 107 Q210 74 240 72 Q242 49 270 62 Q291 45 306 72 Q339 77 320 110" fill="none" stroke="${secondary}" stroke-width="14" stroke-linecap="round"/>`,
    'hair-ponytail':`<path d="M319 106 Q380 105 371 174 Q362 215 396 246" fill="none" stroke="${accent}" stroke-width="13"/>`,
    'hair-short':`<path d="M235 92 Q270 56 309 92" fill="none" stroke="${secondary}" stroke-width="11"/>`
  }[spec.hairId]||'';
  const ornaments=[
    accessoryIds.has('halo')?`<ellipse cx="270" cy="52" rx="85" ry="17" fill="none" stroke="${accent}" stroke-width="7"/>`:null,
    accessoryIds.has('horns')?`<path d="M225 92 L189 23 L246 73 M315 92 L350 23 L294 73" fill="${secondary}" stroke="${accent}" stroke-width="3"/>`:null,
    accessoryIds.has('antenna')?`<path d="M270 65 L270 13" stroke="${accent}" stroke-width="5"/><circle cx="270" cy="13" r="9" fill="${secondary}"/>`:null,
    accessoryIds.has('mask')?`<path d="M239 166 L270 178 L302 166 L293 202 L270 210 L247 200Z" fill="#090c19" stroke="${accent}" stroke-width="3"/>`:null,
    accessoryIds.has('visor')?`<rect x="226" y="114" width="88" height="50" rx="19" fill="#070a15" fill-opacity=".75" stroke="${accent}" stroke-width="5"/>`:null
  ].filter(Boolean).join('');
  return `<svg viewBox="0 0 540 690" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Avatarul tău transformat într-un android scenic futurist">
  <defs>
   <linearGradient id="fos-chrome" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="#e1e9fa"/><stop offset=".22" stop-color="#626d8a"/><stop offset=".42" stop-color="#0c1128"/><stop offset=".67" stop-color="#c6d1e6"/><stop offset=".87" stop-color="#2c344b"/><stop offset="1" stop-color="#080b1b"/></linearGradient>
   <linearGradient id="fos-steel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8792ab"/><stop offset=".42" stop-color="#0b1021"/><stop offset="1" stop-color="#454d65"/></linearGradient>
   <radialGradient id="fos-core"><stop stop-color="#fff"/><stop offset=".24" stop-color="${accent}"/><stop offset=".55" stop-color="${secondary}"/><stop offset="1" stop-color="#090716"/></radialGradient>
   <filter id="fos-neonglow"><feGaussianBlur stdDeviation="8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g stroke="${secondary}" stroke-opacity=".32" fill="none"><ellipse cx="270" cy="340" rx="208" ry="279" stroke-width="2"/><ellipse cx="270" cy="340" rx="175" ry="245" stroke-dasharray="6 17" stroke-width="3"/></g>
  <!-- articulated wing struts -->
  <g fill="none" stroke="url(#fos-chrome)" stroke-linecap="round"><path d="M195 237 Q102 145 38 55 M185 262 Q79 217 5 163 M345 237 Q430 139 504 55 M357 262 Q461 205 535 160" stroke-width="15"/><path d="M178 270 Q62 304 25 391 M362 270 Q470 304 513 391" stroke-width="8"/></g>
  <g stroke="${accent}" fill="none" stroke-width="3" opacity=".8" filter="url(#fos-neonglow)"><path d="M195 237 Q105 148 45 63 M345 237 Q431 142 498 61"/><path d="M183 260 Q77 221 15 168 M359 260 Q457 208 525 165"/></g>
  <!-- legs -->
  <g fill="url(#fos-steel)" stroke="#a8b1ce" stroke-width="3"><path d="M221 459 L266 473 L257 638 L234 670 L212 653 L192 495Z"/><path d="M319 459 L275 473 L283 638 L305 670 L328 653 L348 495Z"/></g>
  <g fill="none" stroke="${accent}" stroke-width="3" opacity=".8"><path d="M218 516 L230 573 L230 628"/><path d="M324 516 L311 573 L311 628"/></g>
  <!-- arms -->
  <g fill="url(#fos-chrome)" stroke="#66718a" stroke-width="3"><path d="M175 233 L114 250 L84 343 L120 360 L164 294Z"/><path d="M365 233 L426 250 L456 343 L420 360 L376 294Z"/><path d="M84 343 L120 360 L85 432 L65 422 L52 409Z"/><path d="M456 343 L420 360 L455 432 L475 422 L488 409Z"/></g>
  <g fill="url(#fos-steel)" stroke="#9ca8c5" stroke-width="2"><path d="M53 405 L82 425 L74 449 L45 452 L35 437Z"/><path d="M487 405 L458 425 L466 449 L495 452 L505 437Z"/></g>
  <!-- torso -->
  <path d="M210 219 L173 231 L145 266 L156 341 L188 393 L199 472 L271 495 L342 472 L352 392 L384 341 L395 266 L367 231 L330 219Z" fill="url(#fos-chrome)" stroke="#9cabc7" stroke-width="4"/>
  <path d="M177 271 L227 304 L267 311 L313 304 L364 271 L344 362 L320 399 L273 424 L217 399 L193 362Z" fill="#070d1d" stroke="#7582a7" stroke-width="2"/>
  <path d="M201 280 L259 325 L259 403 L215 381Z M339 280 L281 325 L281 403 L325 381Z" fill="url(#fos-steel)" stroke="${secondary}" stroke-width="2"/>
  <path d="M178 277 L230 303 M362 277 L310 303 M205 430 L270 460 L336 430" fill="none" stroke="${accent}" stroke-width="3" opacity=".84"/>
  <circle cx="270" cy="354" r="47" fill="#050914" stroke="${accent}" stroke-width="3"/><circle cx="270" cy="354" r="35" fill="url(#fos-core)" opacity=".9" filter="url(#fos-neonglow)"/><circle cx="270" cy="354" r="12" fill="#fff" opacity=".9"/>
  <!-- collar + head/face -->
  ${hair}
  <path d="M234 218 L235 188 L305 188 L306 218 L270 247Z" fill="url(#fos-steel)" stroke="#b4bfd9" stroke-width="3"/>
  <path d="M225 95 Q240 65 270 59 Q317 60 329 107 L326 170 Q316 210 270 224 Q224 211 215 170 L212 125Z" fill="url(#fos-chrome)" stroke="#b9c9e8" stroke-width="4"/>
  <path d="M230 110 Q249 99 270 102 Q299 100 314 112 L305 161 Q288 176 270 178 Q251 175 235 162Z" fill="#0a1021" stroke="#8795b6" stroke-width="2"/>
  <path d="M230 133 L256 126 L265 139 L238 143Z M310 133 L284 126 L275 139 L302 143Z" fill="${accent}" filter="url(#fos-neonglow)"/>
  <path d="M267 151 L270 163 L273 151 M247 185 Q270 195 293 185" stroke="${skin}" stroke-width="3" opacity=".72" fill="none"/>
  <path d="M235 74 Q270 42 310 78" fill="none" stroke="${secondary}" stroke-width="9" opacity=".85"/>
  <path d="M232 183 Q270 217 308 183" fill="none" stroke="${accent}" stroke-width="3" opacity=".8"/>
  ${ornaments}
  </svg>`;
}

function buildParticles(){return Array.from({length:42},(_,i)=>{
 const x=(i*67+11)%100,y=(i*41+5)%94;
 return `<i class="fos-particle" style="--x:${x}%;--y:${y}%;--sz:${i%5===0?3:2}px;--o:${.18+(i%6)*.1};--dur:${3+i%5}s;--delay:-${i%7}s"></i>`;
}).join('');}
function buildCrowd(){return Array.from({length:18},(_,i)=>`<i class="fos-person" style="--h:${23+i*17%48}%;--rot:${i%2?7:-9}deg"></i>`).join('');}

/** Draws a purely local procedural preview of the same AvatarSpec. */
export function renderTakeoverShow(root,spec,{status='not submitted'}={}){
 if(!root)return;
 if(root._fosCleanup)root._fosCleanup();
 root.closest('.takeover-hero')?.classList.add('fos-stage-mode');
 if(!document.getElementById('fos-show-style')){
   const style=document.createElement('style');style.id='fos-show-style';style.textContent=STYLES;document.head.appendChild(style);
 }
 const name=cleanNickname(spec.nickname);
 const color=validHex(spec.accentColor,'#32f313');
 const second=validHex(spec.secondaryColor,'#a04dff');
 const scope='stage-source';
 root.innerHTML=`<div class="fos-show phase-idle" style="--sc:${color};--sc2:${second}">
  <div class="fos-nebula"></div><div class="fos-horizon"></div><div class="fos-portal"></div>
  <div class="fos-beams"><i class="fos-beam"></i><i class="fos-beam"></i><i class="fos-beam"></i><i class="fos-beam"></i></div>
  <div class="fos-particles">${buildParticles()}</div>
  <div class="fos-being">${stageBeingSvg(spec)}</div>
  <span class="fos-source-tag">YOUR ORIGINAL AVATAR</span>
  <div class="fos-avatar-source">${renderAvatarSvg(spec,{scope,cinematic:false})}</div>
  <div class="fos-deck"></div><div class="fos-crowd">${buildCrowd()}</div>
  <div class="fos-flash"></div>
  <div class="fos-header"><span class="fos-chip"><strong>✳ FESTIVALOS</strong> / TAKEOVER</span><span class="fos-chip">${String(status).toUpperCase().replace(/[^A-Z ]/g,'')} · PREVIEW ONLY</span></div>
  <div class="fos-label"><span class="fos-chapter">YOUR ALTER EGO AWAKENS</span><strong class="fos-name"></strong></div>
  <button type="button" class="fos-play" aria-label="Rulează demonstrația scenică">▶ PLAY STAGE PREVIEW</button>
  <div class="fos-caption">LOCAL CGI-STYLE DEMO · NOT A LIVE UNITY SHOW</div>
 </div>`;
 const scene=root.querySelector('.fos-show'),play=root.querySelector('.fos-play'),chapter=root.querySelector('.fos-chapter');
 root.querySelector('.fos-name').textContent=name;
 let timers=[];
 const phase=(name,label,delay)=>timers.push(setTimeout(()=>{
  scene.className='fos-show phase-'+name;chapter.textContent=label;
 },delay));
 play.onclick=()=>{
  if(play.disabled)return;
  play.disabled=true;play.textContent='✦ SHOW IN PROGRESS';
  scene.className='fos-show phase-source';chapter.textContent='01 / SOURCE IDENTITY';
  phase('morph','02 / DIGITAL TRANSCENDENCE',1700);
  phase('reveal','03 / THE GIANT AWAKENS',3600);
  phase('drop','04 / BEAT DROP · STAGE IMPACT',5500);
  phase('finale','05 / THE CROWD BECOMES THE SHOW',7500);
  timers.push(setTimeout(()=>{
   scene.className='fos-show phase-idle';chapter.textContent='YOUR ALTER EGO AWAKENS';
   play.disabled=false;play.textContent='↻ REPLAY STAGE PREVIEW';
  },10300));
 };
 root._fosCleanup=()=>{for(const t of timers)clearTimeout(t);timers=[];};
}

/** Concept reference for Premium. Original vector art; NOT a rigged 3D model. */
export function renderPremiumBeingSvg(spec){return stageBeingSvg(spec);}
