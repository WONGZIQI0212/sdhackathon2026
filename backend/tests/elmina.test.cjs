const test=require('node:test'),assert=require('node:assert/strict'),M=require('../../frontend/public/model.js');
const {convert}=require('../../backend/scripts/import-elmina.cjs');
test('Elmina data has real OSM geometry, metric coordinates and explicit assumptions',()=>{
 const input=M.studyInput(),town=input.town;
 assert.equal(input.studyId,'elmina-central-park');
 assert.deepEqual(town.study.bbox,[101.502,3.172,101.522,3.187]);
 assert.ok(town.buildings.length>700);assert.ok(input.elements.length>300);
 assert.ok(town.areas.some(a=>a.name==='Elmina Valley Central Park'));
 assert.equal(town.study.coordinateSystem.units,'metres');
 assert.match(town.study.provenance.trafficStatus,/Assumed/);
 assert.ok(town.buildings.every(b=>b.footprint.length>=3&&b.source.osmId&&b.floorSource));
 assert.ok(input.elements.every(e=>e.path.length>=2&&e.trafficSource));
 assert.deepEqual(M.validate(input),input);
 assert.equal(M.gridPoints(input).length,660);
 const changed=structuredClone(input);changed.town.buildings[0].floors=16;assert.throws(()=>M.validate(changed),/geometry/);
 changed.town=structuredClone(input.town);changed.elements[0].path[0].x=Infinity;assert.throws(()=>M.validate(changed),/Path X/);
});
test('import projects longitude and latitude to east/south metres without inventing floors',()=>{
 const dataset=convert({elements:[{type:'way',id:1,tags:{highway:'residential'},geometry:[{lat:3.179,lon:101.51},{lat:3.18,lon:101.511}]},{type:'way',id:2,tags:{building:'house'},geometry:[{lat:3.179,lon:101.512},{lat:3.179,lon:101.513},{lat:3.18,lon:101.513},{lat:3.179,lon:101.512}]}]},[101.502,3.172,101.522,3.187]);
 assert.ok(dataset.roads[0].path[1].x>dataset.roads[0].path[0].x);
 assert.ok(dataset.roads[0].path[1].y<dataset.roads[0].path[0].y);
 assert.match(dataset.buildings[0].floorSource,/Assumed/);
});
test('finite-line road energy does not multiply when OSM splits a road',()=>{
 const input=M.defaultInput(),road={...M.defaults('road'),id:'line',path:[{x:100,y:350},{x:900,y:350}]};input.elements=[road];
 const p={x:500,y:500,z:4.5},whole=M.evaluate(input,p);
 input.elements=[{...road,id:'left',path:[{x:100,y:350},{x:500,y:350}]},{...road,id:'right',path:[{x:500,y:350},{x:900,y:350}]}];
 const split=M.evaluate(input,p);assert.ok(Math.abs(whole.dBA-split.dBA)<.02);
 for(let k=0;k<6;k++)assert.ok(Math.abs(whole.bands[k]-split.bands[k])<.02);
});
test('Elmina baseline survives edits and export; cross-area scenarios are rejected',async()=>{
 const {api}=await import('../../backend/lib/service.mjs');let state=null;
 const storage={kind:'test',read:async()=>structuredClone(state),write:async p=>{state=structuredClone(p);}};
 const call=async(route,method='GET',body)=>{const response=await api(new Request('http://localhost/api/'+route,{method,...(body?{body:JSON.stringify(body)}:{})}),storage);return {status:response.status,body:await response.json()};};
 const initial=await call('project');assert.equal(initial.body.draft.studyId,'elmina-central-park');
 const input=initial.body.draft,lock=await call('baseline','POST',{input});assert.equal(lock.status,200);
 const baseline=structuredClone(lock.body.baseline);assert.equal(baseline.results.grid.length,660);
 assert.equal(Object.keys(baseline.results.receivers).length,input.town.buildings.reduce((n,b)=>n+b.floors*4,0));
 assert.ok(baseline.results.grid.every(p=>Number.isFinite(p.dBA)&&p.bands.length===6));
 input.elements[0].volume=20;assert.equal((await call('draft','POST',{input})).status,200);
 assert.deepEqual(state.baseline,baseline);
 assert.equal((await call('scenarios','POST',{input:M.defaultInput(),baselineId:baseline.id})).status,400);
 const report=(await call('report')).body;assert.deepEqual(report.baseline.input.town.study,baseline.input.town.study);
 assert.equal((await call('reset','POST',{studyId:'demo',confirm:'no'})).status,400);assert.deepEqual(state.baseline,baseline);
 const switched=await call('open-study','POST',{studyId:'demo'});assert.equal(switched.status,200);assert.equal(switched.body.baseline,null);assert.equal(switched.body.archivedStudies['elmina-central-park'].baseline.id,baseline.id);const returned=await call('open-study','POST',{studyId:'elmina-central-park'});assert.deepEqual(returned.body.baseline,baseline);assert.equal((await call('open-study','POST',{studyId:'unknown'})).status,400);await call('open-study','POST',{studyId:'demo'});const reset=await call('reset','POST',{studyId:'demo',confirm:'NEW STUDY'});assert.equal(reset.status,200);assert.equal(reset.body.baseline,null);assert.equal(reset.body.draft.studyId,undefined);
});
