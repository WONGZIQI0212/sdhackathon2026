const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const maplibre=require('../public/vendor/maplibre-gl.js');

test('map layers pass the bundled MapLibre validator and preserve insertion order',()=>{
 const errors=[],sources={},style=Object.create(maplibre.Style.prototype);
 // Use the real layer parser and validator without requiring a WebGL canvas.
 Object.assign(style,{_loaded:true,_layers:{},_order:[],_removedLayers:{},sourceCaches:{},
  serialize(){return {version:8,sources,layers:[]};},
  fire(event){if(event.error)errors.push(event.error.message);},_validateLayer(){},_updateLayer(){}});
 const context={window:{}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/city.js'),'utf8'),context);
 const city=Object.create(context.window.QuietCity.prototype),finished=Error('layers installed');
 Object.assign(city,{heatmapOpacity:.8,G:{collection:()=>({type:'FeatureCollection',features:[]})},map:{
  addSource(id,source){sources[id]=source;},
  addLayer(layer,before){style.addLayer(layer,before);},
  getLayer(id){return style.getLayer(id);},
  moveLayer(){throw finished;}
 }});
 // Stop before creating DOM markers, after all map layers have been installed.
 assert.throws(()=>city.install(),error=>error===finished);
 assert.deepEqual(errors,[]);
 for(const id of ['roads-casing','noise-cells','road-targets'])assert.ok(style.getLayer(id),id+' must exist');
 assert.ok(style._order.indexOf('noise-cells')<style._order.indexOf('roads-casing'));
});

function cityHarness(){
 const status={textContent:''},context={window:{},document:{getElementById:()=>status},console:{error(){}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/city.js'),'utf8'),context);
 const city=Object.create(context.window.QuietCity.prototype);return {city,status};
}
test('rejected required layer stops installation before dependent layers and never reports ready',()=>{
 const {city,status}=cityHarness(),added=[];let draws=0;
 Object.assign(city,{G:{collection:()=>({type:'FeatureCollection',features:[]})},map:{addSource(){},
  addLayer(layer){added.push(layer.id);if(layer.id==='roads-casing')city.installError='Invalid road width expression';},
  getLayer(id){return id!=='roads-casing';}},draw(){draws++;}});
 city.initialize();assert.equal(city.ready,false);assert.equal(city.initializing,false);assert.equal(draws,0);
 assert.match(status.textContent,/Map initialization failed: Invalid road width expression/);
 assert.equal(added.includes('noise-cells'),false);
});
test('successful installation draws before reporting readiness and drawing failures remain failed',()=>{
 const {city,status}=cityHarness();let draws=0;
 Object.assign(city,{details:{},install(){assert.equal(this.ready,false);},draw(){assert.equal(this.ready,true);assert.equal(status.textContent,'');draws++;}});
 city.initialize();assert.equal(draws,1);assert.equal(city.ready,true);assert.match(status.textContent,/Detailed 3D ready/);
 city.draw=()=>{throw Error('Missing source');};city.initialize();assert.equal(city.ready,false);assert.match(status.textContent,/Missing source/);
});
