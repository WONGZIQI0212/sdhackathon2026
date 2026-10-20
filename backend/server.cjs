const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),port=Number(process.env.PORT||8787),dataDir=process.env.QUIETSENSE_DATA_DIR||path.join(root,'data'),dataFile=path.join(dataDir,'project.json');
fs.mkdirSync(dataDir,{recursive:true});
const storage={kind:'atomic JSON file',async read(){if(!fs.existsSync(dataFile))return null;return JSON.parse(fs.readFileSync(dataFile,'utf8'));},async write(data){const tmp=dataFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,dataFile);}};
let queue=Promise.resolve();
async function createServer(){const {api}=await import('./lib/service.mjs');return http.createServer(async(req,res)=>{
 const actualPort=req.socket.localPort,base=`http://127.0.0.1:${actualPort}`,url=new URL(req.url,base);res.setHeader('X-Content-Type-Options','nosniff');
 if(req.headers.origin&&req.headers.origin!==base&&req.headers.origin!==`http://localhost:${actualPort}`){res.writeHead(403).end('Origin rejected');return;}
 if(url.pathname.startsWith('/api/')){
 const chunks=[];let bodyBytes=0,tooLarge=false;for await(const chunk of req){bodyBytes+=chunk.length;if(bodyBytes>5000000){tooLarge=true;break;}chunks.push(chunk);}if(tooLarge){res.writeHead(413).end('Request too large');return;}const body=Buffer.concat(chunks).toString('utf8');
 const run=async()=>{try{const request=new Request(url,{method:req.method,headers:{'content-type':'application/json',...(req.headers.accept?{accept:req.headers.accept}:{})},...(['GET','HEAD','DELETE'].includes(req.method)?{}:{body:body||'{}'})});const result=await api(request,storage);res.writeHead(result.status,Object.fromEntries(result.headers));if(result.body){for await(const chunk of result.body)res.write(chunk);}res.end();}catch(err){res.writeHead(500,{'content-type':'application/json'}).end(JSON.stringify({error:'Server request failed'}));}};
 queue=queue.then(run,run);return;
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 let decoded;try{decoded=decodeURIComponent(url.pathname);}catch{res.writeHead(400).end();return;}
 const f=path.resolve(root,'frontend','public','.'+(decoded==='/'?'/index.html':decoded)),assets=path.join(root,'frontend','public')+path.sep;
 if(!f.startsWith(assets)){res.writeHead(403).end();return;}
 fs.readFile(f,(error,data)=>{if(error){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream','cache-control':'no-cache'});res.end(req.method==='HEAD'?undefined:data);});
});}
async function startServer(preferredPort=port){
 if(!Number.isInteger(preferredPort)||preferredPort<1||preferredPort>65525)throw Error('PORT must be an integer between 1 and 65525.');
 for(let attempt=0;attempt<10;attempt++){
 const server=await createServer();
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(preferredPort+attempt,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});return server;}
 catch(error){if(error.code!=='EADDRINUSE')throw error;console.log(`Port ${preferredPort+attempt} is occupied. Trying the next port…`);}
 }
 throw Error('No free port found. Close an earlier QuietSense terminal or choose a different PORT.');
}
if(require.main===module)startServer().then(server=>{const url='http://127.0.0.1:'+server.address().port;console.log(`\nQuietSense ready: ${url}\nBackend storage: ${dataFile}\nKeep this window OPEN while using the website.\nOpen the address above in Chrome or Edge. Press Ctrl+C to stop.`);if(process.argv.includes('--open')&&process.platform==='win32')require('node:child_process').exec('start "" "'+url+'"',{windowsHide:true});}).catch(err=>{console.error('QuietSense could not start: '+err.message);process.exitCode=1;});
module.exports={createServer,startServer};
