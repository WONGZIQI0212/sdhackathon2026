const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../public/model.js'),G=require('../public/map-geometry.js');

test('arbitrary receivers are bounded coordinates at fixed ground height, not snapped grid points',()=>{
 const input=M.defaultInput(),point=M.pointReceiver(input,512.346,481.987);
 assert.deepEqual(point,{id:'p_512.35_481.99',x:512.35,y:481.99,z:1.5});
 assert.deepEqual(M.receiverPoint(input,point.id),point);
 assert.ok(!M.gridPoints(input).some(p=>p.x===point.x&&p.y===point.y));
 for(const [x,y]of [[-1,1],[1001,1],[1,951],[NaN,1],[Infinity,1]])assert.throws(()=>M.pointReceiver(input,x,y));
 for(const id of ['p_-1_2','p_NaN_2','p_1001_2','p_1_2_3','p_1e2_3','constructor'])assert.equal(M.receiverPoint(input,id),null);
 assert.equal(M.pointReceiver(input,1000,950).z,1.5);
});

test('custom point comparisons use each immutable snapshot input rather than the latest draft',()=>{
 const input=M.defaultInput(),baseline={input:structuredClone(input),results:{modelVersion:M.VERSION,grid:[],receivers:{}}};
 const option=structuredClone(baseline);option.input.conditions.traffic=200;
 const point=M.pointReceiver(input,510,420),before=JSON.stringify([baseline,option]);
 const base=M.snapshotReceiver(baseline,point.id),next=M.snapshotReceiver(option,point.id);
 assert.equal(base.dBA,M.evaluate(baseline.input,point).dBA);
 assert.equal(next.dBA,M.evaluate(option.input,point).dBA);
 assert.ok(next.dBA>base.dBA);assert.equal(base.derived,true);
 assert.equal(JSON.stringify([baseline,option]),before);
 baseline.results.modelVersion='old';assert.equal(M.snapshotReceiver(baseline,point.id),null);
});

test('custom marker and its receiver reading use the same exact coordinates without altering heatmap grid',()=>{
 const input=M.defaultInput(),point=M.pointReceiver(input,510.42,420.63);
 const snapshot={input,results:{modelVersion:M.VERSION,grid:[],receivers:{}}};
 const scene=G.scene({draft:input,active:snapshot,receiver:{type:'grid',grid:point.id}});
 assert.deepEqual(scene.receiverPoint,point);
 assert.equal(scene.reading.dBA,M.evaluate(input,point).dBA);
 assert.equal(scene.points.features.filter(p=>p.properties.selected).length,1);
 assert.equal(scene.points.features.length,M.gridPoints(input).length+1);
 assert.equal(snapshot.results.grid.length,0);
});

test('receiver mode selects exact clicks through elements while grid dots remain selectable',()=>{
 const context={window:{},QuietModel:M,QuietMapGeometry:G,console,document:{getElementById:()=>({textContent:''})}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/city.js'),'utf8'),context);
 const city=Object.create(context.window.QuietCity.prototype),input=M.defaultInput(),picks=[];
 Object.assign(city,{data:{draft:input},scene:{input},ready:true,pickMode:'receiver',grid:true,G,map:{queryRenderedFeatures:()=>[]},onPick:p=>picks.push(p)});
 const click=(x,y)=>{const [lng,lat]=G.lngLat(input,{x,y});city.pick({lngLat:{lng,lat},point:{x,y}});};
 click(512.34,481.98);assert.equal(picks[0].id,'p_512.34_481.98');
 city.map.queryRenderedFeatures=(_,options)=>options.layers[0]==='grid-points'?[{properties:{id:'g3'}}]:[{properties:{elementId:'barrier'}}];
 click(510,480);assert.equal(picks[1].id,'g3');
 city.grid=false;click(510,480);assert.equal(picks[2].id,'p_510.00_480.00');
 click(-10,1);assert.equal(picks.length,3);
 city.pickMode='elements';click(510,480);assert.equal(picks[3].type,'element');
});
