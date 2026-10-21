const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/model.js'),G=require('../public/map-geometry.js');

test('custom mitigation survives validation and movement without inventing acoustic effects',()=>{
 const input=M.defaultInput(),receiver={x:500,y:495,z:1.5},before=M.evaluate(input,receiver);
 input.elements.push({...M.defaults('custom',500,430),id:'custom',name:'Proposed earth berm',length:45,width:12,height:4,cost:3500});
 const validated=M.validate(input),custom=validated.elements.at(-1);
 assert.equal(custom.name,'Proposed earth berm');assert.equal(custom.shape,'box');assert.equal(custom.length,45);
 assert.deepEqual(M.evaluate(validated,receiver),before);
 const moved=G.moveElement(validated,'custom',{x:540,y:440});assert.equal(moved.elements.at(-1).width,12);assert.equal(custom.x,500);
 assert.match(M.describe(custom),/acoustic effect pending/);
 custom.shape='unsupported';assert.throws(()=>M.validate(validated),/Custom geometry/);
});

test('custom box and cylinder have distinct selectable 3D geometry and honor disabled state',()=>{
 const input=M.defaultInput(),receiver={type:'grid',grid:'g0'};
 input.elements.push({...M.defaults('custom',500,500),id:'custom',length:45,width:12,height:4});
 let geometry=G.scene({draft:input,receiver}).interventions.features.find(f=>f.id==='custom');
 assert.equal(geometry.geometry.coordinates[0].length,5);assert.equal(geometry.properties.height,4);assert.equal(geometry.properties.elementId,'custom');
 input.elements.at(-1).shape='cylinder';geometry=G.scene({draft:M.validate(input),receiver}).interventions.features.find(f=>f.id==='custom');
 assert.equal(geometry.geometry.coordinates[0].length,33);
 input.elements.at(-1).enabled=false;assert.ok(!G.scene({draft:input,receiver}).interventions.features.some(f=>f.id==='custom'));
});

test('playground footprint and visual tree canopy persist independently of existing acoustic inputs',()=>{
 const input=M.defaultInput(),point={x:500,y:495,z:1.5};
 input.elements.push({...M.defaults('playground',500,500),id:'playground'},{...M.defaults('tree',500,430),id:'tree'});
 const before=M.evaluate(input,point),scene=()=>G.scene({draft:input,receiver:{type:'grid',grid:'g0'}});
 const original=scene().interventions.features.find(f=>f.id==='playground').geometry;
 Object.assign(input.elements.at(-2),{footprintLength:70,footprintWidth:25});input.elements.at(-1).canopyDiameter=12;
 const validated=M.validate(input);assert.equal(validated.elements.at(-2).footprintWidth,25);assert.equal(validated.elements.at(-1).canopyDiameter,12);
 assert.notDeepEqual(scene().interventions.features.find(f=>f.id==='playground').geometry,original);
 assert.deepEqual(M.evaluate(input,point),before);
 input.elements.at(-1).canopyDiameter=0;assert.throws(()=>M.validate(input),/canopy diameter/);
});

test('backend draft storage retains custom geometry for a reopened project',async()=>{
 const {api}=await import('../../backend/lib/service.mjs');let state=null;
 const storage={kind:'memory',async read(){return state?structuredClone(state):null;},async write(value){state=structuredClone(value);}};
 const input=M.defaultInput();input.elements.push({...M.defaults('custom',450,500),id:'custom',shape:'cylinder',width:14,height:5});
 const response=await api(new Request('http://localhost/api/draft',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({input})}),storage);
 assert.equal(response.status,200);const reopened=await(await api(new Request('http://localhost/api/project'),storage)).json();
 assert.equal(reopened.draft.elements.at(-1).shape,'cylinder');assert.equal(reopened.draft.elements.at(-1).width,14);
});
