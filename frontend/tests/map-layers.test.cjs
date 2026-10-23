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
  moveLayer(){throw finished;}
 }});
 // Stop before creating DOM markers, after all map layers have been installed.
 assert.throws(()=>city.install(),error=>error===finished);
 assert.deepEqual(errors,[]);
 for(const id of ['roads-casing','noise-cells','road-targets'])assert.ok(style.getLayer(id),id+' must exist');
 assert.ok(style._order.indexOf('noise-cells')<style._order.indexOf('roads-casing'));
});
