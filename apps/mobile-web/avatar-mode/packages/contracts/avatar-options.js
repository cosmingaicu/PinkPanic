/** Shared Maria ↔ Miruna catalog. IDs are PROVISIONAL until approved by Unity asset owner. */
export const OPTIONS = Object.freeze({
  variants: [
    {id:'ATLAS',label:'MALE — ATLAS',gender:'male',model:'Atlas.glb'},
    {id:'LYRA',label:'FEMALE — LYRA',gender:'female',model:'Lyra.glb'}
  ],
  gender: [{id:'male',label:'Male'},{id:'female',label:'Female'}],
  jaw: [{id:'jaw-natural',label:'Natural'},{id:'jaw-fine',label:'Fine'},{id:'jaw-strong',label:'Strong'},{id:'jaw-square',label:'Square'}],
  eyebrows: [{id:'brow-natural',label:'Natural'},{id:'brow-soft',label:'Soft'},{id:'brow-angular',label:'Angular'}],
  presets: [
    {id:'porcelain-gold',label:'PORCELAIN GOLD',stone:'#E6E1D6',rhodium:'#17191D',trim:'#E3B04B',graphite:'#24272C',iris:'#78C7FA'},
    {id:'arctic-cyan',label:'ARCTIC CYAN',stone:'#D9DFE5',rhodium:'#10151B',trim:'#71F8F3',graphite:'#202833',iris:'#78C7FA'},
    {id:'dark-oracle',label:'DARK ORACLE',stone:'#4A4654',rhodium:'#090A0D',trim:'#A855F7',graphite:'#17141C',iris:'#B96FFF'},
    {id:'rose-chrome',label:'ROSE CHROME',stone:'#F2D9DE',rhodium:'#151215',trim:'#F3A3B7',graphite:'#33262B',iris:'#FFB2C5'}
  ],
  metal: [{id:'metal-low',label:'Satin',value:0.35},{id:'metal-mid',label:'Polished',value:0.65},{id:'metal-high',label:'Mirror',value:0.82}],
  emission: [{id:'emission-low',label:'Low',value:0.25},{id:'emission-mid',label:'Medium',value:0.65},{id:'emission-high',label:'High',value:1}],
  styles: [
    {id:'street',label:'STREET',desc:'Festival streetwear',accent:'#32F313',hairId:'hair-short',outfitId:'outfit-hoodie',accessoryIds:[]},
    {id:'robo',label:'ROBO',desc:'Chrome machine',accent:'#71F8F3',hairId:'hair-buzz',outfitId:'outfit-armor',accessoryIds:['visor']},
    {id:'punk',label:'PUNK',desc:'Rebel energy',accent:'#FF319F',hairId:'hair-mohawk',outfitId:'outfit-leather',accessoryIds:['earring']},
    {id:'cyber',label:'CYBER',desc:'Digital future',accent:'#A04DFF',hairId:'hair-spiky',outfitId:'outfit-techwear',accessoryIds:['visor']},
    {id:'raver',label:'RAVER',desc:'All-night glow',accent:'#FF319F',hairId:'hair-buns',outfitId:'outfit-raver',accessoryIds:['glasses']},
    {id:'dark-angel',label:'DARK ANGEL',desc:'Celestial noir',accent:'#A04DFF',hairId:'hair-long',outfitId:'outfit-armor',accessoryIds:['halo']},
    {id:'samurai',label:'CHROME SAMURAI',desc:'Neon discipline',accent:'#32F313',hairId:'hair-ponytail',outfitId:'outfit-armor',accessoryIds:['mask']},
    {id:'alien',label:'ALIEN',desc:'Out of this world',accent:'#71F8F3',hairId:'hair-buzz',outfitId:'outfit-techwear',accessoryIds:['antenna']}
  ],
  body: [{id:'body-standard',label:'Standard'},{id:'body-athletic',label:'Athletic'},{id:'body-slim',label:'Slim'}],
  face: [{id:'face-soft',label:'Soft'},{id:'face-oval',label:'Oval'},{id:'face-angular',label:'Angular'}],
  skin: [{id:'skin-porcelain',label:'Porcelain',hex:'#F4D6BA'},{id:'skin-warm',label:'Warm',hex:'#DFAD8D'},{id:'skin-olive',label:'Olive',hex:'#B97D60'},{id:'skin-deep',label:'Deep',hex:'#79503D'},{id:'skin-cyber',label:'Cyber mint',hex:'#9BDFD4'}],
  eyes: [{id:'eye-brown',label:'Brown',hex:'#6D3E34'},{id:'eye-blue',label:'Ice blue',hex:'#78C7FA'},{id:'eye-green',label:'Neon green',hex:'#32F313'},{id:'eye-violet',label:'Violet',hex:'#BB7BFF'},{id:'eye-pink',label:'Hot pink',hex:'#FF319F'}],
  eyeShape: [{id:'eye-friendly',label:'Friendly'},{id:'eye-sharp',label:'Sharp'},{id:'eye-closed',label:'Calm'}],
  hair: [{id:'hair-pixie',label:'Pixie scurt'},{id:'hair-bob',label:'Bob cu breton'},{id:'hair-wave',label:'Wavy bob'},{id:'hair-none',label:'No hair'},{id:'hair-short',label:'Short'},{id:'hair-long',label:'Long'},{id:'hair-buzz',label:'Buzzcut'},{id:'hair-mohawk',label:'Mohawk'},{id:'hair-spiky',label:'Spiky'},{id:'hair-buns',label:'Space buns'},{id:'hair-curly',label:'Curly'},{id:'hair-ponytail',label:'Ponytail'}],
  outfit: [{id:'outfit-hoodie',label:'Oversized hoodie'},{id:'outfit-leather',label:'Punk leather'},{id:'outfit-armor',label:'Chrome armor'},{id:'outfit-techwear',label:'Techwear'},{id:'outfit-raver',label:'Rave jacket'}],
  accessory: [{'id': 'headphones', 'label': 'Headphones'}, {'id': 'piercing', 'label': 'Piercing'}, {'id': 'sunglasses', 'label': 'Sunglasses'}, {'id': 'cap', 'label': 'Cap'},{id:'glasses',label:'Glasses'},{id:'visor',label:'Cyber visor'},{id:'mask',label:'Face mask'},{id:'halo',label:'Neon halo'},{id:'earring',label:'Earring'},{id:'antenna',label:'Antenna'},{id:'horns',label:'Neo horns'}],
  expression: [{id:'expr-smile',label:'Happy'},{id:'expr-cool',label:'Cool'},{id:'expr-serious',label:'Serious'}],
  cinematic: [
    {id:'cyber-angel',label:'CYBER ANGEL',subtitle:'Celestial power',color:'#A04DFF'},
    {id:'chrome-warrior',label:'CHROME WARRIOR',subtitle:'Stage-ready chrome',color:'#32F313'},
    {id:'dark-oracle',label:'DARK ORACLE',subtitle:'Mystic blacklight',color:'#FF319F'},
    {id:'neon-empress',label:'NEON EMPRESS',subtitle:'Electric royalty',color:'#71F8F3'}
  ]
});
export const OPTION_BY_ID = Object.fromEntries(Object.entries(OPTIONS).map(([k,arr])=>[k,new Map(arr.map(x=>[x.id,x]))]));
export const DEFAULT_SPEC = Object.freeze({schemaVersion:2,rigFamily:'festival-humanoid-v1',avatarId:'',userId:'demo-maria',nickname:'NOVA',gender:'male',variant:'ATLAS',model:'Atlas.glb',styleId:'street',bodyPresetId:'body-standard',faceShapeId:'face-soft',jawShapeId:'jaw-natural',eyebrowId:'brow-natural',skinToneId:'skin-warm',eyeColorId:'eye-green',eyeShapeId:'eye-friendly',hairId:'hair-short',hairColor:'#2C2540',outfitId:'outfit-hoodie',presetId:'porcelain-gold',accessoryIds:[],expressionId:'expr-smile',accentColor:'#32F313',secondaryColor:'#A04DFF',cinematicStyleId:'cyber-angel',metallic:0.82,emissionIntensity:0.65,humanBiomechanicalRatio:0.55,blendShapes:{Atlas:100,Lyra:0,JawFine:0,JawWide:0,Smile:0,Sharp:0,Athletic:0,Slim:0},materials:{stone:'#E6E1D6',rhodium:'#17191D',trim:'#E3B04B',graphite:'#24272C',hair:'#2C2540',iris:'#78C7FA'},portraitUrl:null});
