const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../public/model.js'),Client=require('../public/backend-client.js');
const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8'),source=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
for(const modern of [false,true])test('page initializes with '+(modern?'durable PostgreSQL':'legacy')+' contracts and all controls exist',async()=>{
 const nodes=new Map(),handlers=new Map(),classList={add(){},remove(){},toggle(){}};
 function node(id){let content='';return{id,value:id==='importKind'?'traffic':'',checked:id==='livePreview',hidden:false,style:{setProperty(){}},classList,nextElementSibling:{},addEventListener(type,fn){handlers.set(id+':'+type,fn);},setAttribute(){},querySelector(){return node('child');},closest(){return node('parent');},reportValidity:()=>true,textContent:'',get innerHTML(){return content;},set innerHTML(value){content=value;for(const [,key]of value.matchAll(/id="([^"]+)"/g))if(!nodes.has(key))nodes.set(key,node(key));}};}
 for(const [,id]of html.matchAll(/id="([^"]+)"/g))nodes.set(id,node(id));nodes.get('dataImports').hidden=true;
 const state={revision:1,draft:M.defaultInput(),baseline:null,scenarios:[]},projectId='00000000-0000-4000-8000-000000000001';
 let validReview=false,commitCount=0;const importId='11111111-1111-4111-8111-111111111111';
 const review=()=>({id:importId,kind:'traffic',filename:'traffic.csv',status:validReview?'review':'rejected',expectedRevision:state.revision,rowCount:1,errors:validReview?[]:[{row:2,message:'Invalid volume'}],warnings:[],preview:[{segmentId:'r1',volume:1200}],sourceChecksum:'source-hash',metadata:{source:'<img src=x>',sourceDate:'2026-10-21',valueStatus:'assumed'}});
 const fetcher=async(path,options)=>{let data,status=200;if(path==='/api/v1/health')data=modern?{ok:true,projectId,storage:'PostgreSQL/PostGIS',capabilities:{durableJobs:true,reviewedImports:true}}:{error:'Not found'};else if(path.endsWith('/commit')){const body=JSON.parse(options.body);assert.equal(body.confirm,'COMMIT IMPORT');assert.equal(body.expectedRevision,state.revision);assert.equal(validReview,true);data={...review(),status:'committed'};state.revision++;state.draft.elements[0].volume=1200;commitCount++;}else if(path.endsWith('/imports'))data=options.method==='POST'?review():[];else if(path==='/api/v1/projects/'+projectId)data={state};else if(path==='/api/health')data={ok:true,storage:'test'};else if(path==='/api/project')data=state;else throw Error('Unexpected request: '+path);if(path==='/api/v1/health'&&!modern)status=404;return{ok:status<400,status,headers:{get:()=> 'application/json'},json:async()=>structuredClone(data)};};
 class BoundClient extends Client{constructor(options){super({...options,fetch:fetcher,storage:{getItem:()=>null,setItem(){},removeItem(){}}});}}
 class City{constructor(){this.metric='dBA';this.mode='scenario';}setData(){}reset(){}}
 class FormData{*[Symbol.iterator](){}}
 const context={document:{getElementById:id=>nodes.get(id)||null,querySelectorAll:()=>[],querySelector:()=>node('query'),addEventListener(){}},QuietModel:M,QuietBackendClient:BoundClient,QuietCity:City,structuredClone,console,AbortController,FormData,requestAnimationFrame:fn=>fn(),setTimeout:(fn,ms)=>{if(ms===0)queueMicrotask(fn);return 1;},clearTimeout(){},location:{protocol:'http:'},fetch:fetcher};
 vm.createContext(context);vm.runInContext(source,context);await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(nodes.get('errorBanner').textContent,'');assert.equal(nodes.get('receiverTitle').textContent,'Grid receiver G0');assert.equal(nodes.get('dataImports').hidden,!modern);assert.match(nodes.get('connection').textContent,/Backend connected/);
 assert.doesNotMatch(html,/<option value="weather">/);assert.ok(nodes.get('cancelJob'));assert.ok(nodes.get('commitImport'));
 if(modern){
  nodes.get('importFile').files=[{name:'traffic.csv',size:120,text:async()=> 'test CSV'}];
  for(const id of ['importSource','importLicence','importMethod'])nodes.get(id).value='Test fixture';
  await nodes.get('importForm').onsubmit({preventDefault(){}});assert.equal(commitCount,0);assert.equal(nodes.get('commitImport').disabled,true);assert.match(nodes.get('importReview').innerHTML,/Invalid volume/);
  validReview=true;await nodes.get('importForm').onsubmit({preventDefault(){}});assert.equal(nodes.get('commitImport').disabled,false);assert.equal(commitCount,0,'review alone cannot apply data');assert.ok(!nodes.get('importReview').innerHTML.includes('<img src=x>'));
  handlers.get('importForm:input')();assert.equal(nodes.get('commitImport').disabled,true,'changing source form invalidates its old review');
  await nodes.get('importForm').onsubmit({preventDefault(){}});await nodes.get('commitImport').onclick();assert.equal(commitCount,1);assert.equal(state.draft.elements[0].volume,1200);assert.match(nodes.get('importStatus').textContent,/committed/);
 }
});
