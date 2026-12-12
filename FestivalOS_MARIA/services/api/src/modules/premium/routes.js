import {ApiError} from '../avatars/service.js';
import {makeHandoffZip,fetchProviderAssets} from './zip.js';
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
async function readJson(req){const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>4_500_000)throw new ApiError(413,'Cerere prea mare (maxim 4.5 MB)');chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw new ApiError(400,'JSON invalid');}}
export async function handlePremiumRoutes(req,res,{premium,auth}){
 const url=new URL(req.url,'http://localhost');const p=url.pathname,method=req.method;
 if(!p.startsWith('/api/premium'))return false;
 try{
  const user=await auth(req);if(!user?.userId)throw new ApiError(401,'Autentificare necesară');const userId=user.userId;
  if(method==='GET'&&p==='/api/premium/config'){json(res,200,premium.config());return true;}
  if(method==='GET'&&p==='/api/premium/status'){json(res,200,await premium.status(url.searchParams.get('avatarId')||'',userId));return true;}
  if(method==='POST'&&p==='/api/premium/generate'){json(res,202,await premium.generate(await readJson(req),userId));return true;}
  const m=p.match(/^\/api\/premium\/jobs\/(pr-[0-9a-f]{16})(?:\/(mesh|handoff|bundle))?$/);
  if(m){
   if(method==='GET'&&!m[2]){json(res,200,await premium.getJob(m[1],userId));return true;}
   if(method==='POST'&&m[2]==='mesh'){const b=await readJson(req);json(res,202,await premium.buildMesh(m[1],userId,b.confirmApiCredits));return true;}
   if(method==='GET'&&m[2]==='handoff'){json(res,200,await premium.handoff(m[1],userId));return true;}
   if(method==='GET'&&m[2]==='bundle'){
    const manifest=await premium.handoff(m[1],userId);
    let portrait=null;try{portrait=await premium.image(m[1],userId);}catch(e){if(e.status!==404)throw e;}
    const assets=await fetchProviderAssets(manifest);
    const zip=makeHandoffZip({manifest,portrait,assets});
    res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="FestivalOS_${m[1]}_Miruna.zip"`,'Content-Length':zip.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(zip);return true;
   }
  }
  const asset=p.match(/^\/api\/premium\/assets\/(pr-[0-9a-f]{16})$/);
  if(method==='GET'&&asset){const png=await premium.image(asset[1],userId);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','Content-Length':png.length,'X-Content-Type-Options':'nosniff'});res.end(png);return true;}
  json(res,404,{error:'Ruta Premium nu există'});return true;
 }catch(e){json(res,e.status||500,{error:e.status?e.message:'Eroare internă Premium',code:e.status||500});return true;}
}
