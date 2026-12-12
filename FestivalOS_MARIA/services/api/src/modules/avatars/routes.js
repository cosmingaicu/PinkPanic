import {ApiError} from './service.js';
import {approvedFiles,suggest} from './studio.js';
import {zipFiles} from '../premium/zip.js';
const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'same-origin'});res.end(JSON.stringify(obj));};
async function readJson(req){const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>50_000)throw new ApiError(413,'Cerere prea mare');chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw new ApiError(400,'JSON invalid');}}
/**
 * Mount this handler from Ana's HTTP server; returns true if the request was handled.
 * `auth(req)` must be supplied by Ana in production, not browser-supplied role headers.
 */
export async function handleAvatarRoutes(req,res,{service,auth}){
 const u=new URL(req.url,'http://localhost');const p=u.pathname;const method=req.method;
 if(!p.startsWith('/api/avatars')&&!p.startsWith('/api/submissions')&&!p.startsWith('/api/cinematic-jobs'))return false;
 try {
  const identity=await auth(req);if(!identity?.userId)throw new ApiError(401,'Autentificare necesara');
  const userId=identity.userId;const moderator=identity.role==='moderator';
  if(method==='POST'&&p==='/api/avatars/stylist'){
   json(res,200,await suggest(await readJson(req)));return true;
  }
  if(method==='GET'&&p==='/api/submissions/approved.zip'){
   const files=approvedFiles(await service.listSubmissions({moderator,userId}));
   const zip=zipFiles(files);
   res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','X-Avatar-Count':Object.keys(files).length-1});
   res.end(zip);return true;
  }
  if(method==='GET'&&p==='/api/avatars/options'){json(res,200,service.options());return true;}
  if(method==='GET'&&p==='/api/avatars'){json(res,200,await service.listOwn(userId));return true;}
  if(method==='POST'&&p==='/api/avatars'){json(res,201,await service.createAvatar(await readJson(req),userId));return true;}
  const m=p.match(/^\/api\/avatars\/([^/]+)(?:\/(cinematic))?$/);
  if(m){
   if(method==='GET'&&!m[2]){json(res,200,await service.getAvatar(m[1],userId,moderator));return true;}
   if(method==='PATCH'&&!m[2]){json(res,200,await service.updateAvatar(m[1],await readJson(req),userId));return true;}
   if(method==='POST'&&m[2]){json(res,201,await service.cinematic(m[1],await readJson(req),userId));return true;}
  }
  if(method==='GET'&&p==='/api/submissions'){json(res,200,moderator?await service.listSubmissions({status:u.searchParams.get('status')||'',moderator,userId}):await service.ownSubmissions(userId));return true;}
  if(method==='POST'&&p==='/api/submissions'){json(res,201,await service.submit(await readJson(req),userId));return true;}
  if(method==='POST'&&p==='/api/submissions/approve-first-10'){json(res,200,await service.approveFirst10(moderator));return true;}
  if(method==='POST'&&p==='/api/submissions/select-next-10'){json(res,200,await service.selectNext10(moderator));return true;}
  const live=p.match(/^\/api\/submissions\/batch\/([^/]+)\/live$/);
  if(live&&method==='POST'){json(res,200,await service.goLive(live[1],moderator));return true;}
  const finish=p.match(/^\/api\/submissions\/batch\/([^/]+)\/finish$/);
  if(finish&&method==='POST'){json(res,200,await service.finishShow(finish[1],moderator));return true;}
  const batch=p.match(/^\/api\/submissions\/batch\/([^/]+)$/);
  if(batch){
   if(method==='GET'){json(res,200,await service.getBatch(batch[1],moderator));return true;}
  }
  const batchZip=p.match(/^\/api\/submissions\/batch\/([^/]+)\/zip$/);
  if(batchZip){
   if(method==='GET'){const batchData=await service.getBatch(batchZip[1],moderator);const files={'manifest.json':JSON.stringify({format:'FESTIVALOS_STAGE_BATCH_MANIFEST_1',batchId:batchData.batchId,count:batchData.count,unityImport:'stage_batch.json',createdAt:new Date().toISOString()},null,2),'stage_batch.json':JSON.stringify(batchData,null,2)};batchData.avatars.forEach((item,i)=>{const name=item.profile?.nickname||'AVATAR';files[`${String(i+1).padStart(2,'0')}_${name.replace(/[^a-z0-9_-]/gi,'_').toUpperCase()}_${item.profile?.variant||'ATLAS'}.json`]=JSON.stringify(item.profile,null,2);});res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="FestivalOS_Batch_${batchData.batchId}.zip"`,'Cache-Control':'no-store'});res.end(zipFiles(files));return true;}
  }
  const s=p.match(/^\/api\/submissions\/([^/]+)$/);
  if(s){if(method==='GET'){json(res,200,await service.getSubmission(s[1],userId,moderator));return true;}if(method==='PATCH'){json(res,200,await service.moderate(s[1],await readJson(req),moderator));return true;}}
  const j=p.match(/^\/api\/cinematic-jobs\/([^/]+)$/);
  if(j&&method==='GET'){json(res,200,await service.getJob(j[1],userId));return true;}
  json(res,404,{error:'Ruta API nu exista'});return true;
 }catch(err){json(res,err.status||500,{error:err.status?err.message:'Eroare interna',code:err.status||500});return true;}
}
