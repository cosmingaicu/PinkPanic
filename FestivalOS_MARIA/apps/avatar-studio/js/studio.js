import {OPTIONS,DEFAULT_SPEC} from '../packages/contracts/avatar-options.js';
import {portable,choices,colors,AVATAR_FIELD_CATEGORIES as fields,stylistPatch} from '../packages/contracts/avatar-spec.js';
import {portrait} from '../apps/avatar-studio/js/portrait-v4.js';
import {svgToPng} from '../apps/avatar-studio/js/studio/png.js';
import {tabs,title,palette} from '../apps/avatar-studio/js/studio/catalog.js';

const $=id=>document.getElementById(id), output=document.querySelector('output'), dialog=document.querySelector('dialog');
const localPage=location.pathname.startsWith('/avatar-mode/');
const hostedAvatar=/\/avatar-mode\/apps\/avatar-studio\//.test(location.pathname);
const embeddedAvatar=new URLSearchParams(location.search).has('embed');
const assetRoot=hostedAvatar?'../../../../':location.pathname.startsWith('/maria/')?'/maria/':'';
$('backToFestival').hidden=!(localPage||location.pathname.startsWith('/maria/'));
if(hostedAvatar)$('backToFestival').hidden=embeddedAvatar;
if(hostedAvatar&&!embeddedAvatar)$('backToFestival').href='../../';
if(localPage){
 $('moderator').hidden=true;$('submit').hidden=true;$('consent').closest('label').hidden=true;
 document.querySelector('.intro p').textContent='Personalizează avatarul și salvează look-uri pe acest dispozitiv. Exportă imaginea sau configurația.';
}
const draft='pinkpanic.draft', library='pinkpanic.looks', saved='pinkpanic.saved';
let timeout;
function tell(message){
 (dialog.open?dialog:document.body).append(output);
 output.textContent=message;
 clearTimeout(timeout);timeout=setTimeout(()=>output.textContent='',4500);
}
function action(button,fn){
 button.onclick=async()=>{
  if(button.disabled)return;
  const keyboard=button.matches(':focus-visible');
  const label=button.title;
  button.disabled=true;
  try{await fn()}catch(error){tell(error.message)}
  finally{
   button.disabled=false;historyButtons();
   if(keyboard&&!button.isConnected&&!dialog.open)
    [...$('panel').querySelectorAll('button')].find(b=>b.title===label)?.focus({preventScroll:true});
  }
 };
}
function add(parent,label,fn,selected,title=label){
 const b=document.createElement('button');
 b.textContent=label;b.title=title;
 if(selected!==undefined)b.setAttribute('aria-pressed',selected);
 action(b,fn);parent.append(b);return b;
}
function block(parent,tag,text='',cls=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e;
}
function read(key,fallback){
 try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
}
function write(key,value){localStorage.setItem(key,JSON.stringify(value))}
const fresh=()=>portable(DEFAULT_SPEC);
let spec=fresh(),tab='Styles',past=[],future=[],looks=read(library,[]);
if(!Array.isArray(looks))looks=[];
looks=looks.filter(look=>{
 try{return typeof look.name==='string'&&!!portable(look.data)}catch{return false}
});
try{const raw=read(draft,read('festivalos-maria-avatar-v1',spec));
 spec=portable({...raw,nickname:'NOVA'});
 if(typeof raw.nickname==='string')spec.nickname=raw.nickname.slice(0,14)}catch{tell('Invalid draft. Using defaults.')}
function historyButtons(){
 $('undo').disabled=!past.length;$('redo').disabled=!future.length;
}
function draw(){
 $('avatarDrawing').innerHTML=portrait(spec);
 historyButtons();
 try{write(draft,spec)}catch{tell('Browser storage unavailable. Export JSON to keep your changes.')}
}
function refresh(){
 draw();$('nickname').value=spec.nickname;panel();
}
function change(patch,replace=false){
 const next=replace?patch:{...spec,...patch,details:{...spec.details,...patch.details}};
 if(JSON.stringify(next)===JSON.stringify(spec))return;
 past.push(spec);if(past.length>100)past.shift();future=[];
 spec=next;refresh();
}
function travel(from,to){if(from.length){to.push(spec);spec=from.pop();refresh()}}
action($('undo'),()=>travel(past,future));
action($('redo'),()=>travel(future,past));
let typing=false;
$('nickname').oninput=e=>{
 if(!typing){past.push(spec);future=[];typing=true}
 spec={...spec,nickname:e.target.value};draw();
};
$('nickname').onblur=()=>typing=false;
action($('reset'),()=>{if(confirm('Start a new avatar?'))change(fresh(),true)});
const pick=list=>list[Math.floor(Math.random()*list.length)];

action($('random'),()=>change(Object.fromEntries(['hairId','faceShapeId','outfitId','expressionId','eyeColorId','eyebrowId','skinToneId'].map(k=>[k,pick(OPTIONS[fields[k]]).id]).concat([['hairColor',pick(palette)],['accentColor',pick(palette)]]))));
function preset(p,i){
 const {hairId,outfitId,accessoryIds}=p;
 return {...spec,styleId:p.id,hairId,outfitId,accessoryIds,accentColor:p.accent,hairColor:palette[i],
  secondaryColor:palette[(i+5)%8],skinToneId:i===7?'skin-cyber':spec.skinToneId==='skin-cyber'?'skin-warm':spec.skinToneId,
  eyeShapeId:[2,5,6].includes(i)?'eye-sharp':'eye-friendly',expressionId:i%2?'expr-cool':'expr-smile',
  details:{...spec.details,background:['dusk','midnight','candy','lagoon'][i%4],outfitColor:palette[(i+2)%8],
   liner:[2,4,5].includes(i)?'on':'off',blush:i===4?'on':'off',aura:i>4?'on':'off'}};
}
const nav=document.querySelector('nav');
for(const t of Object.keys(tabs).filter(t=>!localPage||t!=='AI Stylist'))add(nav,t,()=>{tab=t;panel()});
function panel(){
 for(const b of nav.children)b.setAttribute('aria-pressed',b.textContent===tab);
 const root=$('panel');root.replaceChildren();
 if(tab==='Coafuri')block(root,'p','Coafuri feminine · scurte și lungi');

 if(tab==='Looks')return showLooks(root);
 if(tab==='AI Stylist')return stylist(root);
 if(tab==='Styles'){
  const grid=block(root,'div','','grid');
  OPTIONS.styles.forEach((p,i)=>{
   const next=preset(p,i);
   const b=add(grid,p.label,()=>change(next,true),p.id===spec.styleId,p.desc);
   b.insertAdjacentHTML('afterbegin',portrait(next,'preset'+i));
  });
 }
 for(const k of tabs[tab].split(' ')){
  block(root,'h3',title(k));
  const row=block(root,'div','','row'),value=spec[k]??spec.details[k];
  const set=v=>change(k==='gender'?{gender:v,variant:v==='female'?'LYRA':'ATLAS',model:v==='female'?'Lyra.glb':'Atlas.glb',hairId:v==='female'?'hair-bob':'hair-short',eyebrowId:v==='female'?'brow-soft':'brow-natural'}:k in spec?{[k]:v}:{details:{[k]:v}});
  const previewCard=(b,next,id)=>{
   row.classList.add('variants');
   b.insertAdjacentHTML('afterbegin',portrait(next,'option'+k+String(id).replace(/[^a-z0-9]/gi,'')));
   b.firstChild.setAttribute('aria-hidden','true');
  };
  const swatch=(color,label,fn,selected)=>{
   const b=add(row,'',fn,selected,label);b.setAttribute('aria-label',label);
   previewCard(b,k in spec?{...spec,[k]:color}:{...spec,details:{...spec.details,[k]:color}},color);
  };
  if(k in colors||k.endsWith('Color')&&!(k in fields)){
   for(const c of palette)swatch(c,c,()=>set(c),c===value.toLowerCase());
   const input=block(row,'input');input.type='color';input.value=value;input.title='Custom '+title(k);
   input.onchange=()=>set(input.value);
  }else if(k==='accessoryIds'){
   for(const {id,label} of OPTIONS.accessory){const b=add(row,label,()=>{
    const a=value.filter(x=>x!==id&&!(['visor','glasses','sunglasses'].includes(id)&&['visor','glasses','sunglasses'].includes(x)));
    if(!value.includes(id))a.push(id);
    if(a.length>3)return tell('Remove an accessory first.');
    set(a);
   },value.includes(id));previewCard(b,{...spec,accessoryIds:[id]},id);}
  }else{
   const options=k==='gender'?[{id:'male',label:'Băiat'},{id:'female',label:'Fată'}]:
   (OPTIONS[fields[k]]||choices[k].map(id=>({id,label:title(id)}))).filter(o=>tab!=='Coafuri'||k!=='hairId'||['hair-pixie','hair-bob','hair-long','hair-wave','hair-buns','hair-curly','hair-ponytail'].includes(o.id));
   const compare=true;
   if(compare)row.classList.add('variants');
   for(const {id,label,hex} of options){
    if(compare){
     const preview=k==='gender'?{...spec,gender:id,hairId:id==='female'?'hair-bob':'hair-short',eyebrowId:id==='female'?'brow-soft':'brow-natural'}:k in spec?{...spec,[k]:id}:{...spec,details:{...spec.details,[k]:id}};
     const b=add(row,label,()=>set(id),id===value);
     const svg=portrait(preview,'sample'+k+id.replaceAll('-',''));
     b.insertAdjacentHTML('afterbegin',svg);
     b.firstChild.setAttribute('aria-hidden','true');
    }else if(hex)swatch(hex,label,()=>set(id),id===value);
    else add(row,label,()=>set(id),id===value);
   }
  }
 }
}
function storeLooks(next){write(library,next);looks=next;tab='Looks';panel()}
action($('keep'),()=>{
 const data=portable(spec);
 const name=prompt('Look name',data.nickname);
 if(name?.trim())storeLooks([{name:name.trim(),data},...looks]);
});
function showLooks(root){
 const search=block(root,'input');search.placeholder='Search looks';
 const results=block(root,'div');
 search.oninput=()=>{
  results.replaceChildren();
  looks.forEach((look,i)=>{
   if(!look.name.toLowerCase().includes(search.value.toLowerCase()))return;
   const card=block(results,'div','','card row');
   card.insertAdjacentHTML('afterbegin',portrait(look.data,'look'+i));
   block(card,'b',look.name);
   const update=patch=>storeLooks(looks.map((l,j)=>j===i?{...l,...patch}:l));
   add(card,'Wear',()=>change({...portable(look.data),avatarId:''},true));
   add(card,look.favorite?'★ Favorite':'☆ Favorite',()=>update({favorite:!look.favorite}),!!look.favorite);
   add(card,'Duplicate',()=>storeLooks([{...look,name:look.name+' copy'},...looks]));
   add(card,'Rename',()=>{const name=prompt('Rename look',look.name);if(name?.trim())update({name:name.trim()})});
   add(card,'Delete',()=>{if(confirm('Delete '+look.name+'?'))storeLooks(looks.filter((_,j)=>i!==j))});
  });
  if(!results.children.length)results.textContent=looks.length?'No matching looks.':'Save your first look to see it here.';
 };
 search.oninput();
}
async function api(url,method='GET',body,mod=false){
 const shared=location.pathname.startsWith('/maria/');
 let auth=null;
 if(hostedAvatar){try{auth=JSON.parse(localStorage.getItem('festivalos.account.v1')||'null')}catch{}}
 else if(shared)auth=await globalThis.PINKPANIC_AUTH?.();
 if((hostedAvatar||shared)&&!auth?.token)throw new TypeError('Intră în contul FestivalOS pentru a salva avatarul pe server.');
 const headers={'Content-Type':'application/json',...(hostedAvatar?{'X-Account-Token':auth.token}:shared?{Authorization:'Bearer '+auth.token,...(auth.userId?{'X-User-Id':auth.userId}:{})}:{'X-Demo-User':'demo-maria','X-Demo-Role':mod?'moderator':'participant'})};
 const r=await fetch((hostedAvatar?'/api/':assetRoot+'/api/')+url,{method,headers,body:JSON.stringify(body)});
 if(!r.ok)throw Error((await r.json()).error||'API unavailable');
 return url.endsWith('.zip')?r:r.json();
}
async function save(){
 const before=spec,data=portable(spec);
 tell('Saving…');
 let result;
 try{
  result=portable(data.avatarId?await api('avatars/'+encodeURIComponent(data.avatarId),'PATCH',data):await api('avatars','POST',data));
 }catch(e){
  if(hostedAvatar)throw e;
  if(!(e instanceof TypeError))throw e;
  write(saved,data);tell('Offline · saved in this browser only');return;
 }
 write(saved,result);
 if(hostedAvatar){
  const session=JSON.parse(localStorage.getItem('festivalos.account.v1')||'null');
  const response=await fetch('/api/crew/account',{method:'PUT',headers:{'Content-Type':'application/json','X-Account-Token':session.token},body:JSON.stringify({profile:{name:data.nickname,avatarSpec:result}})});
  if(!response.ok)throw Error('Avatarul a fost salvat, dar profilul nu s-a putut sincroniza. Reîncearcă salvarea.');
  parent.postMessage({type:'pinkpanic-avatar-saved',avatar:result},location.origin);
 }
 if(spec!==before)throw Error('Earlier version saved. Save your latest changes again.');

 spec=result;refresh();tell('Avatar saved');return result;
}
action($('save'),save);
action($('submit'),async()=>{
 if(!$('consent').checked)return tell('Consent is required before submission.');
 const data=await save();
 if(!data)return;
 const sub=await api('submissions','POST',{avatarId:data.avatarId,festivalId:'hackstage-demo',consentToDisplay:true});
 $('consent').checked=false;tell('Submitted · '+sub.status);
});
const modal=$('modal');
function open(label){
 modal.replaceChildren();block(modal,'h2',label);
 if(!dialog.open)dialog.showModal();
}
$('close').onclick=()=>dialog.close();
action($('load'),async()=>{
 open('Saved avatars');
 const local=read(saved,null);
 function entry(data,i){
  const profile=portable(data);
  const card=block(modal,'div','','card row');
  card.insertAdjacentHTML('afterbegin',portrait(profile,'saved'+i));
  block(card,'b',profile.nickname+' · '+(i==='local'?'Browser':profile.avatarId));
  add(card,'Load avatar',()=>{change(profile,true);dialog.close()});
  add(card,'Load as copy',()=>{change({...profile,avatarId:''},true);dialog.close()});
 }
 if(local)entry(local,'local');
 const state=block(modal,'p','Loading…');
 try{
  const list=await api('avatars');
  if(!state.isConnected)return;
  state.textContent=list.length?'':'No avatars on the server.';
  list.reverse().forEach(entry);
 }catch{state.textContent='Server unavailable.'}
});
function download(blob,suffix,data=spec){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download='PINKPANIC-'+(data.nickname.replace(/[^a-z0-9_-]+/gi,'-')||'avatar')+suffix;
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);tell('Download started · '+a.download);
}
action($('json'),()=>download(new Blob([JSON.stringify(portable(spec),null,2)],{type:'application/json'}),'.json'));
for(const transparent of [false,true])action($(transparent?'clearPng':'png'),async()=>{
 const data=portable(spec);
 const image=await svgToPng(portrait(data,'export',transparent),1260,1605,transparent);
 download(image,transparent?'-transparent.png':'.png',data);
});
$('upload').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file)return;
 try{
  if(file.size>50000)throw Error('File too large');
  const data=portable(JSON.parse(await file.text()));
  change({...data,avatarId:''},true);tell('Imported as a new avatar');
 }catch(err){tell('Invalid JSON · '+err.message.split(' · ')[0])}
};
function stylist(root){
 const input=block(root,'input');input.placeholder='Short brunette hair, violet halo and black jacket';input.maxLength=500;
 const status=block(root,'p','Requires a configured AI backend and internet connection.');
 add(root,'Apply suggestion',async()=>{
  status.textContent='Styling…';
  try{
   const patch=stylistPatch(await api('avatars/stylist','POST',{prompt:input.value}));
   if(root.contains(input)){change(patch);tell('Styling applied')}
  }catch(e){status.textContent=e instanceof TypeError?'AI Stylist requires a configured backend and internet connection.':e.message}
 });
}
async function moderate(filter='all'){
 open('Moderation');
 const select=block(modal,'select');select.title='Status';
 for(const status of ['all','pending','submitted','approved','rejected','selected','live','completed'])select.add(new Option(status,status));
 select.value=filter;select.onchange=()=>moderate(select.value).catch(e=>tell(e.message));
 add(modal,'Export first 10 approved · ZIP',async()=>{
  const r=await api('submissions/approved.zip','GET',undefined,true);
  download(await r.blob(),'-approved.zip',{nickname:r.headers.get('X-Avatar-Count')+'-avatars'});
 });
 const state=block(modal,'p','Loading submissions…');
 let list;
 try{list=await api('submissions','GET',undefined,true)}catch(e){state.textContent=e.message;return}
 if(!state.isConnected)return;
 const rows=list.filter(r=>filter==='all'||r.status===filter);
 state.textContent=rows.length?rows.length+' submissions':'No matching submissions.';
 rows.forEach((r,i)=>{
  const card=block(modal,'div','','card row');
  try{card.insertAdjacentHTML('afterbegin',portrait(portable(r.avatarSnapshot||r.avatar),'mod'+i))}catch{block(card,'b','Invalid avatar');return}
  block(card,'div',[r.nickname,r.status,r.submissionId,r.submittedAt,r.festivalId].join(' · '));
  if(['pending','submitted'].includes(r.status))for(const status of ['approved','rejected'])add(card,status==='approved'?'Approve':'Reject',async()=>{
   if(status==='rejected'&&!confirm('Reject submission?'))return;
   await api('submissions/'+encodeURIComponent(r.submissionId),'PATCH',{status},true);
   await moderate(filter);
  });
 });
}
action($('moderator'),()=>moderate());
refresh();
