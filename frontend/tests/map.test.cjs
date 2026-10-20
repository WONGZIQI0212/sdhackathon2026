const test=require('node:test'),assert=require('node:assert/strict'),M=require('../../frontend/public/model.js'),G=require('../../frontend/public/map-geometry.js');
test('moving a placed element preserves properties and snapshots while changing its acoustic position',()=>{
 const input=M.defaultInput();input.elements.push({...M.defaults('playground',505,495),id:'placed',rotation:25,activity:80,cost:1234});const original=structuredClone(input),p={x:500,y:495,z:1.5},before=M.evaluate(input,p).dBA;
 const moved=G.moveElement(input,'placed',{x:900.14,y:900.26}),element=moved.elements.at(-1);assert.deepEqual(input,original);assert.equal(element.x,900.1);assert.equal(element.y,900.3);assert.equal(element.rotation,25);assert.equal(element.activity,80);assert.equal(element.cost,1234);assert.ok(M.evaluate(moved,p).dBA<before-5);
 assert.throws(()=>G.moveElement(input,'placed',{x:-1,y:500}),/boundary/);assert.throws(()=>G.moveElement(input,'placed',{x:Infinity,y:500}),/boundary/);assert.throws(()=>G.moveElement(input,'missing',{x:500,y:500}),/Select/);
});
test('mapped road geography stays fixed when moving placed objects',()=>{
 const input=M.studyInput();assert.throws(()=>G.moveElement(input,input.elements[0].id,{x:500,y:500}),/Mapped road geometry is fixed/);
});
test('geographic conversion round-trips metric receivers in the Elmina study window',()=>{
 const input=M.studyInput();for(const p of [{x:0,y:0},{x:1000,y:500},{x:2221,y:1668}]){const [lng,lat]=G.lngLat(input,p),q=G.local(input,{lng,lat});assert.ok(Math.abs(q.x-p.x)<1e-7);assert.ok(Math.abs(q.y-p.y)<1e-7);}
 assert.deepEqual(G.lngLat(input,{x:0,y:0}),[101.502,3.187]);
});
test('3D scene preserves OSM footprints and derives heights with disclosed fallbacks',()=>{
 const input=M.studyInput(),b=input.town.buildings[1],receiver={type:'building',building:b.id,floor:2,facade:'east'},scene=G.scene({draft:input,receiver,selectedElement:input.elements[0].id});
 assert.equal(scene.buildings.features.length,785);assert.equal(scene.roads.features.length,379);assert.equal(scene.areas.features.length,19);
 const feature=scene.buildings.features.find(f=>f.id===b.id),ring=feature.geometry.coordinates[0];assert.deepEqual(ring[0],G.lngLat(input,b.footprint[0]));assert.deepEqual(ring.at(-1),ring[0]);
 assert.equal(scene.points.features.length,660);assert.equal(scene.marker.features[0].properties.height,5);
 assert.equal(G.height({floors:2,source:{tags:{height:'12 m'}}}).metres,12);
 assert.equal(G.height({floors:2,source:{tags:{height:'invalid'}}}).metres,6);
 assert.equal(scene.floor.features[0].properties.base,3);
});
test('disabled mitigations are excluded from both 3D geometry and acoustic calculations',()=>{
 const input=M.defaultInput(),p={x:500,y:495,z:1.5},receiver={type:'building',building:'b0',floor:1,facade:'east'},barrier={...M.defaults('barrier',500,430),id:'barrier',length:130,height:3,cost:500,enabled:false};input.elements.push(barrier);
 const disabled=M.evaluate(input,p);assert.ok(!G.scene({draft:input,receiver}).interventions.features.some(f=>f.properties.elementId==='barrier'));
 const validated=M.validate(input);assert.equal(validated.elements.at(-1).enabled,false);
 barrier.enabled=true;assert.ok(M.evaluate(input,p).dBA<disabled.dBA);assert.ok(G.scene({draft:input,receiver}).interventions.features.some(f=>f.properties.elementId==='barrier'));
 const enabledCost=M.calculate(input).cost;barrier.enabled=false;assert.equal(M.calculate(input).cost,enabledCost-500);
 barrier.enabled='false';assert.throws(()=>M.validate(input),/Enabled/);
});
test('bamboo, tree clusters and playground produce visible 3D intervention geometry',()=>{
 const input=M.defaultInput();input.elements.push(...['bamboo','trees','playground'].map((type,i)=>({...M.defaults(type,400+i*100,500),id:'tool'+i})));
 const scene=G.scene({draft:input,receiver:{type:'grid',grid:'g0'}});for(let i=0;i<3;i++)assert.ok(scene.interventions.features.some(f=>f.properties.elementId==='tool'+i));
 assert.ok(scene.interventions.features.every(f=>f.geometry.coordinates[0].every(p=>p.every(Number.isFinite))));
});
