import {readFile, writeFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
/** Dev-only file repository. Ana supplies DB adapter implementing read() and write(). */
export function createJsonRepository(filePath){
 let chain=Promise.resolve();
 async function read(){ try {return JSON.parse(await readFile(filePath,'utf8'));}catch(e){if(e.code==='ENOENT')return {avatars:[],jobs:[],submissions:[]}; throw e;} }
 async function write(state){await mkdir(path.dirname(filePath),{recursive:true});await writeFile(filePath,JSON.stringify(state,null,2));}
 async function update(fn){ const work=chain.then(async()=>{const state=await read();const result=await fn(state);await write(state);return result;}); chain=work.catch(()=>{});return work; }
 return {read, update};
}
export function createMemoryRepository(){let state={avatars:[],jobs:[],submissions:[]}; return {read:async()=>structuredClone(state),update:async fn=>{const result=await fn(state);return result;}};}
