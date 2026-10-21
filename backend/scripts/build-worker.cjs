const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const model=read('frontend/public/elmina.js')+'\n'+read('frontend/public/model.js'),service=read('backend/lib/service.mjs').replace(/^import .*;\r?\n/gm,'').replaceAll('export const ','const ').replaceAll('export async function ','async function ');
const assets={};for(const f of ['index.html','style.css','mvp.css','receiver-pin.svg','app.js','report.js','backend-client.js','elmina.js','model.js','map-geometry.js','city.js','neighborhood-3d.js','vendor/three.min.js','vendor/THREE-LICENSE.txt','vendor/maplibre-gl.js','vendor/maplibre-gl.css','vendor/MAPLIBRE-LICENSE.txt'])assets['/'+f]=read('frontend/public/'+f);
const worker=`${model}\n${service}\nconst ASSETS=${JSON.stringify(assets)};
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&origin!==url.origin)return new Response('Origin rejected',{status:403});
 if(url.pathname.startsWith('/api/')){
 if(!env.DB)return new Response(JSON.stringify({error:'D1 database binding is unavailable'}),{status:503,headers:{'content-type':'application/json'}});
 const length=Number(request.headers.get('content-length')||0);if(length>5000000)return new Response('Request too large',{status:413});
 if(!['GET','HEAD','DELETE'].includes(request.method)){const text=await request.text();if(text.length>5000000)return new Response('Request too large',{status:413});request=new Request(request,{body:text});}
 const storage={kind:'Cloudflare D1',async read(){const row=await env.DB.prepare('SELECT payload FROM studies WHERE id = ?').bind('main').first();return row?JSON.parse(row.payload):null;},async write(project,previousRevision){const result=await env.DB.prepare('INSERT INTO studies (id,payload,revision) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, revision=excluded.revision WHERE studies.revision = ?').bind('main',JSON.stringify(project),project.revision,previousRevision).run();if(result.meta.changes===0){const error=Error('Study was changed by another request. Reload and retry.');error.status=409;throw error;}}};
 return api(request,storage);
 }
 const file=url.pathname==='/'?'/index.html':url.pathname,content=ASSETS[file];if(content===undefined)return new Response('Not found',{status:404});
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 return new Response(request.method==='HEAD'?null:content,{headers:{'content-type':file.endsWith('.html')?'text/html;charset=utf-8':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'application/javascript','x-content-type-options':'nosniff','cache-control':'no-cache'}});
}};`;
fs.mkdirSync(path.join(root,'backend/dist/server'),{recursive:true});fs.mkdirSync(path.join(root,'backend/dist/.openai'),{recursive:true});fs.writeFileSync(path.join(root,'backend/dist/server/index.js'),worker);fs.copyFileSync(path.join(root,'.openai/hosting.json'),path.join(root,'backend/dist/.openai/hosting.json'));console.log('Worker bundle built: '+Buffer.byteLength(worker)+' bytes; all UI assets embedded; D1 persistence declared.');
