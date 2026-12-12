import {faceIdentity,coiffure,regalia} from './identity.js';
import {fracture} from './crystal.js';
import {joint as J} from './engine.js';
import {fade} from './score.js';
export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)}
export function costume(spec,fantasy=true){
 const id=faceIdentity(spec),accent=rgb(spec.accentColor),secondary=rgb(spec.secondaryColor);
 const mix=(v,w)=>v.map((q,i)=>q*.62+w[i]*.38);
 return {...id,fantasy,a:fantasy?mix(accent,id.sky):accent,b:fantasy?mix(id.sky,secondary):secondary,jewel:rgb(spec.accentColor),aura:rgb(spec.secondaryColor),hair:rgb(spec.hairColor),
  gear:new Set(spec.accessoryIds),width:{'body-athletic':1.16,'body-slim':.87}[spec.bodyPresetId]||1,
  style:spec.styleId,cut:spec.hairId,suit:spec.outfitId,form:spec.cinematicStyleId};
}
export function performer(draw,c,s,eco=false,quiet=false){
 const {a,b,style,cut,gear,width:w,suit,form}=c;
 const {t,beat,sway,power,reach,finish,groove,twist,lean,stride,bob}=s;
 const chrome=[.88,.92,1],ink=[.08,.085,.13],steel=[.39,.42,.55],white=[1,1,1];
 const metal=style==='dark-angel'||form==='dark-oracle'?steel:chrome;
 const armor=suit==='outfit-armor'||form==='chrome-warrior'?1.18:suit==='outfit-raver'?.88:1;
 const heat=1.3+.6*s.pulse;
 const plate=(p,x,y,z,color=metal)=>draw(p,x,y,z,color,0,'plate');
 const hoop=(p,r,color=a)=>draw(p,r,r,r,color,heat,'ring');
 const z=-2.3*(1-s.intro);
 const root=J(null,.13*groove*sway,1.22+bob,z,0,-twist*.42,lean*.45);
 const spine=J(root,0,.115,0,.06+groove*.12,twist*.53,-lean);
 const chest=J(spine,0,.29,0,0,twist,-lean*.48);
 const neck=J(chest,0,.285,0,-.08);
 const head=J(neck,0,.194,0,(s.preview?0:.62*(1-fade(t,6,7.5)))+.09*groove*Math.cos(beat*Math.PI*2),-.55*twist+.14*Math.sin(t*2),lean+(c.fantasy?.125*Math.cos(t*1.35):0));
 draw(root,.245*w,.166,.17,ink);
 if(c.fantasy)oracle(draw,c,s,head,neck,chest,spine,w);
 else {
 draw(spine,.17*w,.29,.135,ink);
 for(let i=0;i<5;i++){
  const r=(.166+.008*i)*w;
  plate(J(spine,0,.053*i,0),r,.036,.145,i%2?steel:ink);
 }
 draw(chest,.32*w,.277,.18,ink);
 plate(neck,.088,.15,.091,steel);
 draw(head,.165,style==='alien'?.261:.211,.18,metal);
 draw(J(head,0,-.01,.066),.166,.149,.153,ink);
 plate(J(head,0,-.112,.105),.108,.097,.097,gear.has('mask')?steel:ink);
 for(let i=0;i<4;i++){
  const y=-.074-i*.017;
  draw(J(head,0,y,.201-i*.002),.064-.008*i,.004,.006,steel);
 }
 for(const d of [-1,1]){
  plate(J(head,d*.12,-.077,.12,0,d*.32,-d*.41),.033,.104,.041,metal);
  draw(J(head,d*.115,.056,.177,0,d*.24,d*.28),.061,.007,.012,chrome);
 }
 }
 const build=.24+.76*power;
 for(const d of [-1,1]){
  const side=d*sway, lift=Math.max(0,side)*stride;
  // Two equal leg segments. Flexion compensates for pelvis displacement.
  const bend=Math.acos(Math.min(1,(1.089+bob-.156*lift)/1.1));
  const hip=J(root,d*.136*w,0,0,-bend-.21*side*stride,0,d*(.093+.07*finish)-lean*.45);
  const knee=J(hip,0,-.55,0,2*bend);
  const ankle=J(knee,0,-.55,0,-bend+.21*side*stride);
  draw(hip,.116,.13,.121,ink);
  draw(J(hip,0,-.257,0),.122,.34,.132,ink);
  plate(J(hip,0,-.235,.024),.128*build,.262,.134*build);
  draw(J(hip,d*.085,-.25,.102),.012,.192,.013,a,heat);
  draw(knee,.097,.104,.104,ink);
  plate(J(knee,0,0,.071),.086,.1,.063,steel);
  draw(J(knee,0,-.28,0),.075,.291,.083,ink);
  plate(J(knee,0,-.224,.018),.099*build,.233,.106*build);
  draw(J(knee,0,-.21,.119),.009,.165,.009,b,heat);
  draw(ankle,.079,.086,.093,steel);
  draw(J(ankle,0,-.055,.065),.103,.083,.194,ink);
  draw(J(ankle,0,-.111,.069),.104,.026,.188,a,1);
  // Alternating reaches, chest sweeps and overhead accents in four-beat phrases.
  const phrase=.5+.5*Math.sin(beat*Math.PI/4);
  const spread=.24+reach*2.39+groove*(.87+.82*side+.72*phrase)+finish*(d>0?2.36:.17);
  let shoulder;
  if(c.fantasy){
   const pose=s.preview?1:fade(t,5,7)*(1-fade(t,12.02,12.55))+finish;
   shoulder=oracleArm(draw,c,s,chest,d,w,pose,spread,side,stride,eco,quiet);
  }else{
  shoulder=J(chest,d*.336*w,.11,0,-.18-.48*groove*(1+side)-.38*side*stride,0,d*spread);
  const elbow=J(shoulder,0,-.398,0,-.33-.96*groove*(1-side*.65)-.24*reach,d*.22);
  const wrist=J(elbow,0,-.365,0,.14,0,d*.12*sway*groove);
  draw(shoulder,.14,.146,.14,ink);
  plate(J(shoulder,0,.026,0),.152*armor*build,.15,.161*build);
  draw(J(shoulder,0,-.219,0),.092,.236,.098,steel);
  plate(J(shoulder,0,-.203,.027),.094*build,.171,.089*build);
  draw(elbow,.086,.089,.09,ink);
  draw(J(elbow,0,-.196,0),.067,.21,.067,ink);
  plate(J(elbow,0,-.152,0),.096*build,.187,.091*build);
  draw(J(elbow,0,-.15,.089),.011,.133,.01,a,heat);
  hoop(J(elbow,0,-.306,0),.081);
  draw(wrist,.059,.084,.063,steel);
  draw(J(wrist,0,-.081,0),.071,.095,.052,ink);
  for(let f=-1;f<=2;f++)draw(J(wrist,(f-.5)*.029,-.161,.018,-.36),.014,.06,.021,metal);
  plate(J(chest,d*.153*w,.066,.083,0,0,-d*.28),.172*w*build,.151,.117*build);
  draw(J(chest,d*.133*w,.027,.198,0,0,d*.34),.108*w,.012,.014,a,heat);
  for(let i=0;i<3;i++)plate(J(chest,d*(.172+i*.02)*w,-.177+i*.057,.058,0,0,-d*.73),.052*build,.113,.067,steel);
  draw(J(head,d*.07,.007,.203,0,d*.31,d*.19),gear.has('visor')?.091:.056,gear.has('glasses')?.036:.014,.021,a,power*2);
  draw(J(head,d*.16,0,0),.032,.073,.06,steel);
  }
  if(gear.has('earring')||style==='raver')hoop(J(head,d*.187,-.065,.017,1.57),.069);
  if(gear.has('horns')||style==='samurai'||gear.has('antenna')){
   const tip=J(head,d*.134,.1,0,0,0,-d*.57);
   draw(J(tip,0,.113,0),gear.has('antenna')?.011:.045,.155,.029,metal);
   draw(J(tip,0,.26,0),.023,.023,.023,a,heat);
  }
  if(cut==='hair-buns')draw(J(head,d*.154,.16,0),.099,.098,.098,c.hair);
  if(cut==='hair-long')draw(J(head,d*.142,-.114,-.115),.086,.294,.098,c.hair);
  if(style==='dark-angel'||style==='cyber'||style==='punk'||form==='neon-empress'){
   const count=style==='dark-angel'?10:style==='punk'?4:6;
   for(let i=0;i<count;i++){
    const blade=J(chest,d*.207,.13,-.166,-.38,0,-d*(.41+i*.167+.09*Math.sin(t)));
    const len=build*(style==='dark-angel'?.77-i*.033:style==='punk'?.21:.414-i*.03);
    draw(J(blade,0,len,0),.052,len,.045,metal);
    draw(J(blade,0,len*1.87,0),.022,len*.18,.023,b,heat);
   }
  }
  if(style==='samurai'||style==='robo')for(let i=0;i<3;i++)plate(J(shoulder,d*.048,-i*.054,0),.17-i*.009,.069,.17,steel);
 }
 if(c.fantasy){
  draw(J(chest,0,.045,.206),.011,.019,.011,c.jewel,1.2);
  for(const d of [-1,1]){
   const pin=J(head,d*.134,.08,-.05,-.28,0,-d*.35);
   const length={'hair-short':.036,'hair-buzz':.019,'hair-ponytail':.118,'hair-long':.093,'hair-buns':.068,'hair-mohawk':.145,'hair-spiky':.12}[cut]||.05;
   draw(pin,.015,length,.014,c.aura,1);
   draw(J(root,d*.209,0,0,0,0,d*.42),.069,.225,.079,suit==='outfit-armor'?metal:steel);
  }
  if(gear.has('halo'))hoop(J(head,0,.08,-.167,1.57),.306,b);
  return;
 }
 plate(J(chest,0,.015,.185),.076,.108,.053,ink);
 draw(J(chest,0,.015,.222),.043,.065,.029,a,heat*power);
 draw(J(chest,0,.018,.25),.011,.044,.009,white,heat*power);
 if(suit==='outfit-hoodie')draw(J(neck,0,-.038,-.079),.244,.143,.212,steel);
 if(gear.has('halo')||style==='raver'||form==='neon-empress')hoop(J(head,0,.297,0,.18),.266,b);
 if(cut==='hair-mohawk'||cut==='hair-spiky'||cut==='hair-curly'){
  for(let i=-3;i<=3;i++)draw(J(head,cut==='hair-mohawk'?0:i*.041,.193,cut==='hair-mohawk'?i*.05:0,-.4,0,-i*.19),.047,cut==='hair-curly'?.061:.131,.054,a,1);
 }else if(cut!=='hair-buzz')draw(J(head,0,.116,-.032),.18,.117,.184,c.hair);
 if(cut==='hair-ponytail')draw(J(head,0,.045,-.265,.61),.086,.221,.095,c.hair);
}

// Porcelain shell on a dark articulated frame. All ornaments inherit joint transforms.
function oracle(draw,c,s,head,neck,chest,spine,w){
 const pearl=c.shell,gold=c.trim,obsidian=[.049,.067,.088],silver=[.68,.78,.85];
 const {a,b,gear}=c;
 const shell=(p,x,y,z)=>draw(p,x,y,z,pearl,-4);
 const line=(p,x,y,z,color=gold)=>draw(p,x,y,z,color);
 const jaw=c.traits[2];
 draw(head,.163+jaw*.009,c.style==='alien'?.253:jaw===-1?.236:.216,.182,c.skin,-5,'face',c);
 coiffure(draw,c,head,s.t);
 regalia(draw,c,head,chest);
 line(neck,.052,.147,.05,obsidian);
 for(let i=0;i<5;i++){
  const y=.023*i-.037;
  line(J(neck,0,y,0),.076,.012,.08,i%2?obsidian:silver);
 }
 shell(J(spine,0,.095,.043),.149*w,.255,.119);
 shell(J(chest,0,.012,.014),.286*w,.221,.159);
 for(const d of [-1,1]){
  const eye=J(head,d*.064,-.002,.154,0,d*.37,d*.139);
  line(J(head,d*.144,.008,.075,0,d*.45,-d*.14),.01,.102,.018,silver);
  line(J(head,d*.157,-.012,0),.023,.054,.049,obsidian);
  draw(J(head,d*.18,-.009,0,0,0,1.57),.04,.04,.04,gold,1,'ring');
  if(gear.has('earring'))line(J(head,d*.156,-.087,.009),.004,.055,.005,gold);
  if(gear.has('earring'))draw(J(head,d*.156,-.148,.009),.008,.02,.008,b,1.36);
  for(let i=0;i<3;i++){
   line(J(neck,d*(.049+.014*i),-.015,.042,0,0,-d*.109),.009,.12,.011,i===1?gold:silver);
   line(J(chest,d*(.134+.034*i)*w,.143-i*.016,.105,0,0,d*.43),.145,.014,.023,i===1?gold:silver);
  }
  for(let j=0;j<5;j++){
   const vertebra=J(chest,d*(.045+.006*j),.164-.025*j,.145+j*.009,0,0,-d*.52);
   line(vertebra,.008,.033,.014,j%2?obsidian:silver);
   line(J(vertebra,.013*d,0,.005),.003,.023,.009,gold);
  }
  for(let i=0;i<6;i++){
   const rib=J(chest,d*(.077+.015*i)*w,-.119+i*.042,.155-i*.003,0,d*.32,d*(.86-.045*i));
   line(rib,.113,.015,.022,i%2?gold:obsidian);
   line(J(rib,0,.003,.017),.106,.006,.009,silver);
   draw(J(rib,.054*d,0,.029),.008,.009,.009,a,1.14);
   line(J(spine,d*(.095+i*.008)*w,.014+i*.032,.136,0,0,d*.64),.006,.056,.006,i%2?silver:gold);
   line(J(spine,d*(.138+i*.006)*w,.038*i,.034,0,0,-d*.46),.018,.071,.047,i%2?obsidian:gold);
  }
  for(let j=0;j<3;j++){
   const petal=J(chest,d*(.204+j*.035)*w,.142,-.006,-.19,0,-d*(.66+j*.22));
   line(petal,.036,.146,.069,obsidian);
   line(J(petal,0,.014,.056),.026,.129,.026,j===1?gold:silver);
  }
  if(gear.has('glasses')||gear.has('visor'))draw(J(eye,0,0,.014,1.57),.044,.04,.028,gold,1,'ring');
 }
 for(let i=0;i<4;i++)line(J(chest,0,.09-.043*i,.181),.028-i*.004,.032,.018,i%2?gold:silver);
 if(gear.has('mask'))line(J(head,0,-.106,.174),.076,.049,.028,silver);
}
function oracleArm(draw,c,s,chest,d,w,pose,spread,side,stride,eco,quiet){
 const gold=c.trim,silver=[.71,.81,.88],black=[.045,.051,.073],ice=c.shell;
 const {groove,reach,t}=s;
 const blend=(v,q)=>v+(q-v)*pose;
 const shoulder=J(chest,d*.322*w,.111,0,blend(-.18-.48*groove*(1+side)-.38*side*stride,-.31),0,d*blend(spread,1.05+.12*Math.sin(t+d)));
 const elbow=J(shoulder,0,-.393,0,blend(-.33-.96*groove*(1-side*.65)-.24*reach,-.31),d*.22,d*pose*(2.32+.17*Math.cos(t+d)));
 const wrist=J(elbow,0,-.357,0,.11,0,d*(.15+.16*Math.sin(t)));
 for(const [p,r] of [[shoulder,.093],[elbow,.067],[wrist,.044]]){
  draw(p,r,r,r,black);
  draw(J(p,0,0,r*.57,1.57),r*.78,r*.78,r*.78,gold,1,'ring');
  draw(J(p,0,0,r*.88),r*.29,r*.29,r*.16,silver);
 }
 for(const p of [shoulder,elbow]){
  draw(J(p,0,-.18,0),.049,.192,.051,black);
  for(let i=0;i<5;i++){
   const a=i*1.257;
   draw(J(p,.046*Math.cos(a),-.182,.046*Math.sin(a)),.011,.168,.013,i%2?gold:silver);
  }
  draw(J(p,d*.023,-.163,.031),.059,.13,.051,ice,-4,'plate');
  for(let i=0;i<3;i++)draw(J(p,0,-.288-i*.019,0),.058,.009,.059,i===1?gold:silver);
 }
 draw(J(wrist,0,-.063,0),.073,.085,.035,black);
 for(let i=-2;i<=2;i++){
  const finger=J(wrist,i*.027*d,-.104+.018*Math.abs(i),0,0,0,d*i*(i===-2?.41:.145+.041*Math.sin(t)));
  const len=[.039,.061,.071,.064,.05][i+2];
  draw(J(finger,0,.038,.028),.009,.059,.009,silver);
  draw(J(finger,0,-len*.5,0),.012,len*.59,.014,gold);
  const tip=J(finger,0,-len,0,-.28-.21*Math.sin(t+i));
  draw(tip,.014,.014,.016,black);
  draw(J(tip,0,-len*.53,0),.011,len*.53,.012,ice,-4);
 }
 fracture(draw,J(wrist,0,-.074,.039),d,s,eco,quiet);
 return shoulder;
}
