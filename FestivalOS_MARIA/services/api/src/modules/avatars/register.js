import {createAvatarService} from './service.js';
import {handleAvatarRoutes} from './routes.js';

// Matches Ana's ModuleContext. This module owns only its named collection.
export function createSharedRepository(db){
 const records=db.collection('maria.avatar-studio');
 let chain=Promise.resolve();
 const read=async()=>structuredClone(records.get('state')||{avatars:[],jobs:[],submissions:[]});
 const update=fn=>{
  const work=chain.then(async()=>{
   const state=await read();
   const result=await fn(state);
   records.set('state',state);
   return structuredClone(result);
  });
  chain=work.catch(()=>{});
  return work;
 };
 return {read,update};
}

export function registerModule({router,db,eventBus}){
 const repository=createSharedRepository(db);
 const accounts=db.collection('accounts');
 const service=createAvatarService({repository,publishEvent:event=>eventBus.publish({
  type:event.type,payload:event.payload,simulated:false
 })});
 router.use(async(req,res,next)=>{
  if(!/^\/api\/(avatars|submissions|cinematic-jobs)(\/|$)/.test(req.url))return next();
  // Ana's express.json has already consumed the incoming body.
  const input={
   url:req.url,method:req.method,
   async *[Symbol.asyncIterator](){
    if(req.body!==undefined)yield Buffer.from(JSON.stringify(req.body));
   }
  };
  try{
   const handled=await handleAvatarRoutes(input,res,{service,auth:async()=>{
    // FestivalOS mobile accounts authenticate with x-account-token.
    const token=String(req.headers['x-account-token']||'');
    if(token){
     const account=accounts.list().find(item=>item?.tokens?.includes(token));
     if(!account)return null;
     return {userId:account.crewId,role:'participant'};
    }
    if(!req.user)return null;
    return {userId:req.user.id,role:['operator','show-director'].includes(req.user.role)?'moderator':'participant'};
   }});
   if(!handled)next();
  }catch(error){next(error)}
 });
 return {repository,service};
}

