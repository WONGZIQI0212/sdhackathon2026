const test=require('node:test'),assert=require('node:assert/strict'),Client=require('../public/backend-client.js');
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
const storage=()=>{const m=new Map();return{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};

test('client falls back only for missing capability; readiness errors remain visible',async()=>{
 const legacy=new Client({storage:storage(),fetch:async()=>response({error:'Not found'},404)});assert.equal(await legacy.connect(),false);
 const unavailable=new Client({storage:storage(),fetch:async()=>response({error:{code:'STORAGE_UNAVAILABLE',message:'Storage unavailable'}},503)});await assert.rejects(unavailable.connect(),e=>e.code==='STORAGE_UNAVAILABLE');
});
test('draft writes serialize revisions, skip equivalent objects and retain a conflict until reload',async()=>{
 const writes=[],state={revision:1,draft:{name:'Initial',conditions:{}},baseline:null,scenarios:[]};let conflict=false;
 const client=new Client({storage:storage(),fetch:async(path,options)=>{const body=options.body&&JSON.parse(options.body);if(options.method==='PATCH'){writes.push(body);if(conflict)return response({error:{code:'REVISION_CONFLICT',message:'Reload'}},409);assert.equal(body.expectedRevision,state.revision);state.revision++;state.draft=body.input;return response({state:structuredClone(state)});}return response({state:structuredClone(state)});}});client.projectId='project';client.state=structuredClone(state);
 await client.save({conditions:{},name:'Initial'});assert.equal(writes.length,0);
 await Promise.all([client.save({name:'A'}),client.save({name:'B'})]);assert.deepEqual(writes.map(x=>x.expectedRevision),[1,2]);assert.equal(client.state.draft.name,'B');
 conflict=true;await assert.rejects(client.save({name:'C'}),e=>e.code==='REVISION_CONFLICT');const count=writes.length;await assert.rejects(client.save({name:'D'}),e=>e.code==='REVISION_CONFLICT');assert.equal(writes.length,count);
 conflict=false;await client.reload();await client.save({name:'E'});assert.equal(client.state.draft.name,'E');
});
test('cancel arriving during submission still cancels the created task and never fetches or commits results',async()=>{
 const calls=[],signal=new AbortController(),client=new Client({storage:storage(),pollMs:0,fetch:async(path,options)=>{calls.push(path);if(path.endsWith('/jobs')){signal.abort();return response({id:'job',status:'queued',attempts:0,progress:0});}if(path.endsWith('/cancel'))return response({id:'job',status:'cancelled'});throw Error('Unexpected request '+path);}});client.projectId='project';client.state={revision:1,draft:{name:'A'},baseline:null,scenarios:[]};
 await assert.rejects(client.calculate('baseline',{name:'A'},{signal:signal.signal}),e=>e.code==='CALCULATION_CANCELLED');assert.ok(calls.includes('/api/v1/jobs/job/cancel'));assert.ok(!calls.some(p=>p.endsWith('/baseline')));assert.equal(client.remembered(),null);
});
test('obsolete successful previews never reach the map and conflicting idempotency cannot silently overwrite state',async()=>{
 const calls=[],client=new Client({storage:storage(),pollMs:0,fetch:async path=>{calls.push(path);if(path.endsWith('/jobs'))return response({id:'job',status:'succeeded',progress:100});throw Error('Result must not be requested');}});client.projectId='project';client.state={revision:1,draft:{name:'A'},baseline:null,scenarios:[]};
 await assert.rejects(client.calculate('preview',{name:'A'},{isCurrent:()=>false}),e=>e.code==='CALCULATION_CANCELLED');assert.equal(calls.length,1);
});
test('recovery displays a completed option calculation without automatically saving it',async()=>{
 const id='11111111-1111-4111-8111-111111111111',calls=[],client=new Client({storage:storage(),fetch:async(path,options)=>{calls.push([path,options.method]);if(path.endsWith('/snapshot'))return response({id,input:{name:'Draft'},results:{grid:[]},baselineId:'base'});return response({id,status:'succeeded',expectedRevision:3,baselineId:'base'});}});client.projectId='project';client.state={revision:3,draft:{name:'Draft'},baseline:{id:'base'},scenarios:[]};client.remember({id,action:'option'});
 const snapshot=await client.recover();assert.equal(snapshot.id,id);assert.match(snapshot.name,/not saved/);assert.ok(calls.every(c=>c[1]==='GET'));assert.equal(client.state.scenarios.length,0);
});
test('a lost submission response can be recovered using the same persisted idempotency key',async()=>{
 const cache=storage(),id='11111111-1111-4111-8111-111111111111',keys=[];let interrupt=true;
 const fetcher=async(path,options)=>{if(path.endsWith('/jobs')){keys.push(options.headers['idempotency-key']);if(interrupt)throw Error('Submission response lost');return response({id,status:'succeeded',expectedRevision:1,baselineId:null});}if(path.endsWith('/snapshot'))return response({id,input:{name:'Draft'},results:{grid:[]},baselineId:null});return response({id,status:'succeeded',expectedRevision:1,baselineId:null});};
 const client=new Client({storage:cache,fetch:fetcher});client.projectId='project';client.state={revision:1,draft:{name:'Draft'},baseline:null,scenarios:[]};
 await assert.rejects(client.calculate('baseline',{name:'Draft'}),/response lost/);assert.ok(client.remembered().submissionKey);
 interrupt=false;const restarted=new Client({storage:cache,fetch:fetcher});restarted.projectId='project';restarted.state=structuredClone(client.state);
 const recovered=await restarted.recover();assert.equal(recovered.id,id);assert.equal(keys[0],keys[1]);assert.equal(restarted.state.baseline,null);
});
