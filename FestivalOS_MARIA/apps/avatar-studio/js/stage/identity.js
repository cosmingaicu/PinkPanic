import {OPTION_BY_ID} from '../../../../packages/contracts/avatar-options.js';
import {joint as J} from './engine.js';

export function faceIdentity(spec){
 const color=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
 const tone=(group,id)=>color(OPTION_BY_ID[group].get(id).hex);
 const skin=tone('skin',spec.skinToneId),iris=tone('eyes',spec.eyeColorId);
 const jaw={'face-soft':0,'face-angular':1,'face-oval':-1}[spec.faceShapeId];
 const shape={'eye-friendly':0,'eye-sharp':1,'eye-closed':-1}[spec.eyeShapeId];
 const smile={'expr-smile':1,'expr-cool':0,'expr-serious':-1}[spec.expressionId];
 const form=spec.cinematicStyleId;
 const palette={
  'cyber-angel':[[.88,.94,1],[.96,.72,.44],[.45,.82,1]],
  'chrome-warrior':[[.5,.57,.67],[.91,.96,1],[.29,.43,.65]],
  'dark-oracle':[[.095,.07,.155],[.64,.42,.9],[.31,.07,.55]],
  'neon-empress':[[.54,.18,.39],[1,.68,.28],[1,.14,.53]]
 }[form];
 return {skin,iris,traits:[shape,smile,jaw],shell:palette[0],trim:palette[1],sky:palette[2]};
}

// Hair shells and individual swept locks follow the head transform.
export function coiffure(draw,c,head,t){
 const cut=c.cut;
 const lock=(x,y,z,rx,ry,rz,a=0,b=0,r=0)=>draw(J(head,x,y,z,a,b,r),rx,ry,rz,c.hair,-6);
 const buzz=cut==='hair-buzz',long=cut==='hair-long',curly=cut==='hair-curly';
 lock(0,.091,-.057,.171,buzz?.145:.168,.173,-.31);
 for(const d of [-1,1]){
  lock(d*.142,.049,-.038,.036,.105,.119,-.24);
  if(cut==='hair-buns')lock(d*.156,.187,-.045,.099,.098,.101);
  if(long){
   for(let i=0;i<8;i++){
    const angle=i*.31;
    lock(d*(.17+.019*Math.sin(angle)),-.101,.065-.032*i,.037,.302+.041*Math.cos(i),.053,-.14+.09*Math.sin(t+i*.34),0,d*(.13+.054*Math.cos(t+i)));
   }
  }
  if(curly)for(let i=0;i<9;i++)lock(d*(.149+.023*Math.sin(i*1.76)),.12-.018*i,.084-.027*i,.057,.063,.072);
 }
 if(cut==='hair-ponytail'){
  lock(0,.185,-.169,.077,.081,.082);
  for(let i=-3;i<=3;i++)lock(i*.016,-.05,-.265,.034,.268,.048,.36,.07*i,.055*i+.11*Math.sin(t));
 }
 if(cut==='hair-mohawk'){
  for(let i=0;i<10;i++)lock(0,.211-.014*i,.109-i*.033,.045,.147,.037,-.42-.085*i);
 }else if(!buzz){
  for(let i=-13;i<=13;i++){
   const k=i/13,x=k*.145,y=.172-.054*k*k,z=.087-.069*k*k;
   if(curly)lock(x,y+.028*Math.sin(i*4),z,.055,.083,.061);
   else if(cut==='hair-spiky')lock(x,y+.055,z,.034,.125+.033*Math.cos(i*13),.04,-.61,0,-k*.84);
   else lock(x,y+(long?.012:0)+.012*Math.sin(5*k),z,.046,.09+.013*Math.cos(k*5),.059,-.94,0,long?-.75*Math.sign(i):-.72);
  }
 }
}

export function regalia(draw,c,head,chest){
 const {form,trim,aura,jewel,suit}=c;
 if(form==='cyber-angel')draw(J(head,0,.068,-.252,1.57),.309,.145,.309,trim,1.16,'ring');
 for(const d of [-1,1]){
  if(form==='neon-empress'){
   for(let i=0;i<5;i++){
    const p=J(head,d*(.023+i*.034),.21,.145-i*.021,-.11,0,-d*(.13+i*.11));
    draw(p,.013,.105+.06*Math.cos(i*1.44),.017,trim);
    draw(J(p,0,.106+.06*Math.cos(i*1.44),0),.012,.025,.013,jewel,1.27);
   }
  }else if(form==='dark-oracle'){
   for(let i=0;i<9;i++){
    const a=.12+i*.31,p=J(head,d*.324*Math.sin(a),.324*Math.cos(a),-.21,0,0,-d*a);
    draw(p,.015,.11+.053*Math.cos(i*2),.016,trim);
    draw(J(p,0,.137,0),.009,.017,.008,aura,1.5);
   }
  }else if(form==='chrome-warrior'){
   draw(J(head,d*.149,-.049,.054,0,d*.45,-d*.29),.032,.13,.048,trim,0,'plate');
  }
  const styles={'outfit-hoodie':[.139,.152,.19],'outfit-armor':[.164,.096,.136],'outfit-raver':[.097,.084,.144],'outfit-leather':[.089,.135,.117],'outfit-techwear':[.099,.102,.164]};
  const [x,y,z]=styles[suit];
  const collar=J(chest,d*.259,.129,-.049,0,0,-d*.51);
  draw(collar,x,y,z,suit==='outfit-leather'?[.064,.05,.077]:c.shell,0,'plate');
  draw(J(collar,0,.033,z*.88),x*.77,.012,.014,jewel,1.02);
  if(suit==='outfit-hoodie')draw(J(chest,d*.128,.217,-.129,0,0,d*.22),.129,.129,.15,c.aura,0,'plate');
 }
}
