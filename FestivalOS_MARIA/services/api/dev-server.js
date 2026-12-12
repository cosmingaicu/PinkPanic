import http from 'node:http';
import {readFile,stat,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEnvFile} from 'node:process';
import {createPremiumService} from './src/modules/premium/service.js';
import {createOpenAIImageProvider,createMeshyProvider} from './src/modules/premium/providers.js';
import {handlePremiumRoutes} from './src/modules/premium/routes.js';
import {createJsonRepository} from './src/modules/avatars/repository.js';
import {createAvatarService} from './src/modules/avatars/service.js';
import {handleAvatarRoutes} from './src/modules/avatars/routes.js';
/** ONLY local P0 demo harness. Ana replaces this with the central FestivalOS server. */
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const webDir=path.join(root,'apps','avatar-studio');
try{loadEnvFile(path.join(root,'.env'));}catch(e){if(e.code!=='ENOENT')throw e;}
const demoAuth=async req=>({userId:req.headers['x-demo-user']||'demo-maria',role:req.headers['x-demo-role']==='moderator'?'moderator':'participant'});
const repository=createJsonRepository(path.join(root,'services','api','.data','maria-demo.json'));
const premiumAssets=path.join(root,'services','api','.data','premium');
const imagePath=id=>path.join(premiumAssets,`${id}.png`);
const premium=createPremiumService({repository,imageProvider:createOpenAIImageProvider({apiKey:process.env.OPENAI_API_KEY,model:process.env.OPENAI_IMAGE_MODEL||'gpt-image-2.6-sunburst'}),meshProvider:createMeshyProvider({apiKey:process.env.MESHY_API_KEY}),storeImage:async(id,buffer)=>{await mkdir(premiumAssets,{recursive:true});await writeFile(imagePath(id),buffer);},loadImage:id=>readFile(imagePath(id))});
const listeners=new Set();
function broadcast(event){for(const client of listeners){try{client.write(`data: ${JSON.stringify(event)}\n\n`);}catch{listeners.delete(client);}}}
const service=createAvatarService({repository,publishEvent:broadcast});
const mime={'.glb':'model/gltf-binary','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/api/health'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,service:'maria-avatar-demo',simulated:true,premium:{image:!!process.env.OPENAI_API_KEY,mesh:!!process.env.MESHY_API_KEY}}));return;}
  if(req.method==='GET'&&url.pathname==='/api/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write('retry: 3000\n\n');listeners.add(res);req.on('close',()=>listeners.delete(res));return;
  }
  const premiumHandled=await handlePremiumRoutes(req,res,{premium,auth:demoAuth});if(premiumHandled)return;
  const handled=await handleAvatarRoutes(req,res,{service,auth:demoAuth});
  if(handled)return;
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  let filepath;
  if(url.pathname==='/packages/contracts/avatar-options.js'||url.pathname==='/packages/contracts/avatar-spec.js')filepath=path.join(root,url.pathname);
  else filepath=path.join(webDir,decodeURIComponent(['/','/index.html'].includes(url.pathname)?'/studio.html':url.pathname));
  const allowed=filepath.startsWith(webDir+path.sep)||filepath.startsWith(path.join(root,'packages','contracts')+path.sep);
  if(!allowed||filepath.includes('\0')){res.writeHead(403);res.end();return;}
  const info=await stat(filepath);if(!info.isFile())throw new Error('not a file');
  res.writeHead(200,{'Content-Type':mime[path.extname(filepath)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(await readFile(filepath));
 }catch(err){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Fisier inexistent / Not found');}
});
const port=Number(process.env.PORT)||4173;
server.listen(port,'0.0.0.0',()=>console.log(`PINKPANIC → http://localhost:${port}`));
