/** Build a no-dependencies, offline-openable HTML variant from the real app. */
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
async function read(p){return readFile(path.join(root,p),'utf8');}
async function moduleSource(p){
 const s=await read(p);
 return s.replace(/^import\s+.*?\s+from\s+['"][^'"]+['"];?\s*$/gm,'').replace(/\bexport\s+(?=(?:const|let|function|async\s+function|class)\b)/g,'');
}
const opts=await moduleSource('packages/contracts/avatar-options.js');
const spec=await moduleSource('packages/contracts/avatar-spec.js');
const svg=await moduleSource('apps/avatar-studio/js/avatar-svg.js');
const takeover=await moduleSource('apps/avatar-studio/js/takeover-show.js');
const stage=(await Promise.all(['atlas-data','atlas-render','portrait','engine','score','crystal','identity','performer','arena','audio','fallback','player'].map(name=>moduleSource('apps/avatar-studio/js/stage/'+name+'.js')))).join('\n');
const inline={glb:(await readFile(path.join(root,'apps/avatar-studio/assets/Atlas.glb'))).toString('base64'),idle:JSON.parse(await read('apps/avatar-studio/assets/idle.json'))};
const premium=await moduleSource('apps/avatar-studio/js/premium.js');
const app=await moduleSource('apps/avatar-studio/js/app.js');
const js=`/* OFFLINE DEMO bundled from the actual Maria source files. */\n`+
 `const __options=(()=>{${opts}\nreturn {OPTIONS,OPTION_BY_ID,DEFAULT_SPEC};})();\nconst {OPTIONS,OPTION_BY_ID,DEFAULT_SPEC}=__options;\n`+
 `const __contract=(()=>{${spec}\nreturn {validateAvatarSpec,normalizeAvatarSpec,appearanceKey};})();\nconst {validateAvatarSpec,normalizeAvatarSpec,appearanceKey}=__contract;\n`+
 `const __svg=(()=>{${svg}\nreturn {renderAvatarSvg,svgToPng};})();\nconst {renderAvatarSvg,svgToPng}=__svg;\n`+
 `const __show=(()=>{${takeover}\nreturn {renderTakeoverShow,renderPremiumBeingSvg};})();\nconst {renderTakeoverShow,renderPremiumBeingSvg}=__show;\n`+
 `const {mountStage,fantasyPortrait,atlasPortrait}=(()=>{const J=joint;const atlasInline=${JSON.stringify(inline)};\n${stage}\nreturn {mountStage,fantasyPortrait,atlasPortrait};})();\n`+
 `const __premium=(()=>{${premium}\nreturn {initPremiumStudio};})();\nconst {initPremiumStudio}=__premium;\n`+
 `(function(){${app}\n})();`;
let html=await read('apps/avatar-studio/index.html');
const css=await read('apps/avatar-studio/css/styles.css');
html=html.replace('<link rel="stylesheet" href="/css/styles.css"/>',`<style>\n${css}\n</style>`);
html=html.replace('<script type="module" src="/js/app.js"></script>',()=>`<script>\n${js}\n</script>`);
await writeFile(path.join(root,'AVATAR_DEMO_STANDALONE.html'),html);
console.log(`Created AVATAR_DEMO_STANDALONE.html (${Math.round(Buffer.byteLength(html)/1024)} KB)`);
