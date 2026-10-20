'use strict';
class QuietCity{
 constructor(container,onPick,onPlace,onMove){
  this.canvas=container;this.onPick=onPick;this.onPlace=onPlace;this.onMove=onMove;this.movingId=null;this.movePreview=null;this.draggingElement=false;this.grid=false;this.mode='scenario';this.metric='dBA';this.placing=false;this.data=null;this.ready=false;this.pickMode='receiver';this.basemap=false;this.lastStudy=null;this.G=QuietMapGeometry;
  const status=document.getElementById('mapConnection');
  try{this.map=new maplibregl.Map({container,style:{version:8,sources:{street:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}},layers:[{id:'background',type:'background',paint:{'background-color':'#c6cdb3'}},{id:'street',type:'raster',source:'street',paint:{'raster-opacity':.8,'raster-saturation':-.55}}],light:{anchor:'viewport',color:'#ffffff',intensity:.45,position:[1.5,210,45]}},center:[101.512,3.1795],zoom:16,pitch:55,bearing:-25,maxZoom:22,minZoom:12,maxPitch:75,attributionControl:false,renderWorldCopies:false,canvasContextAttributes:{antialias:true}});}catch(error){status.textContent='3D map needs WebGL. Enable hardware acceleration and reload.';container.textContent=status.textContent;return;}
  this.map.addControl(new maplibregl.AttributionControl({compact:false,customAttribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}),'bottom-right');this.map.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-left');
  this.map.on('load',()=>{this.install();this.ready=true;if(status)status.textContent='Detailed 3D ready · scroll to explore';this.draw();});
  this.map.on('error',event=>{if(status)status.textContent=event.sourceId==='street'?'Street tiles unavailable · imported 3D geometry remains available':'Map layer could not load: '+event.error.message;});
  this.map.on('move',()=>{const label=document.getElementById('mapZoom');if(label)label.textContent='Zoom '+this.map.getZoom().toFixed(1);const compass=document.querySelector('.compass span');if(compass)compass.style.transform='rotate('+(-this.map.getBearing())+'deg)';});
  this.map.on('click',e=>this.pick(e));
  this.map.on('mousemove',e=>{const features=this.ready?this.map.queryRenderedFeatures(e.point,{layers:['buildings','interventions','receiver-floor']}):[];this.map.getCanvas().style.cursor=(this.placing||this.movingId)?'crosshair':features.length?'pointer':'grab';});
  this.map.on('dblclick',e=>{if(this.placing)e.preventDefault();});
  new ResizeObserver(()=>this.map.resize()).observe(container);
 }
 install(){
  const map=this.map,empty=this.G.collection([]);
  for(const id of ['areas','roads','buildings','interventions','cells','points','floor','marker'])map.addSource(id,{type:'geojson',data:empty});
  map.addLayer({id:'areas',type:'fill',source:'areas',paint:{'fill-color':['case',['==',['get','kind'],'water'],'#8cbbb8','#99b879'],'fill-opacity':.85}});
  map.addLayer({id:'study-boundary',type:'line',source:'areas',paint:{'line-color':'#6e9266','line-width':1,'line-opacity':.25}});
  const roadWidth=['interpolate',['exponential',2],['zoom'],14,['*',['get','width'],.105],20,['*',['get','width'],6.7]];
  map.addLayer({id:'roads-casing',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#d9d5c7','line-width':['+',roadWidth,6]}});
  map.addLayer({id:'roads',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['case',['get','selected'],'#6a9d9b','#727773'],'line-width':roadWidth}});
  map.addLayer({id:'road-markings',type:'line',source:'roads',minzoom:16.5,layout:{'line-cap':'butt','line-join':'round'},paint:{'line-color':'#f4edd5','line-width':['interpolate',['linear'],['zoom'],16,.5,20,2],'line-dasharray':[4,5],'line-opacity':.8}});
  map.addLayer({id:'noise-cells',type:'fill',source:'cells',paint:{'fill-color':['get','color'],'fill-opacity':['get','opacity']}});
  map.addLayer({id:'grid-points',type:'circle',source:'points',paint:{'circle-radius':['interpolate',['linear'],['zoom'],14,1.5,19,4],'circle-color':'#55736b','circle-opacity':.38}});
  map.addLayer({id:'buildings',type:'fill-extrusion',source:'buildings',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':0,'fill-extrusion-color':['get','color'],'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':true}});
  if(window.QuietNeighborhood3D){try{this.details=new QuietNeighborhood3D(this);map.addLayer(this.details);map.setPaintProperty('buildings','fill-extrusion-opacity',.01);}catch(error){console.warn('Detailed rendering unavailable',error);this.details=null;}}
  map.addLayer({id:'receiver-floor',type:'fill-extrusion',source:'floor',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':'#b7dd68','fill-extrusion-opacity':.85}});
  map.addLayer({id:'interventions',type:'fill-extrusion',source:'interventions',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':['case',['get','selected'],'#cfdf91',['get','color']],'fill-extrusion-opacity':1}});
  map.addLayer({id:'receiver-marker',type:'fill-extrusion',source:'marker',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':['get','color'],'fill-extrusion-opacity':1}});
  map.addLayer({id:'road-targets',type:'line',source:'roads',paint:{'line-color':'#ffffff','line-width':['max',12,roadWidth],'line-opacity':0}});
  const el=document.createElement('div');el.className='receiver-map-label';this.label=new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-12]}).setLngLat([101.512,3.1795]).addTo(map);el.addEventListener('click',event=>{event.stopPropagation();this.focusReceiver();});
  const handle=document.createElement('div');handle.className='element-move-handle';handle.textContent='↔ Drag to move';handle.setAttribute('role','button');handle.setAttribute('aria-label','Drag selected town element to move it');handle.addEventListener('click',e=>e.stopPropagation());this.moveHandle=new maplibregl.Marker({element:handle,draggable:true,anchor:'center'}).setLngLat([101.512,3.1795]).addTo(map);handle.hidden=true;
  this.moveHandle.on('dragstart',()=>{this.draggingElement=true;this.draggedId=this.data.selectedElement;});
  this.moveHandle.on('drag',()=>{const p=this.G.local(this.data.draft,this.moveHandle.getLngLat());try{this.movePreview=this.G.moveElement(this.data.draft,this.draggedId,p);this.draw();}catch{this.movePreview=null;}});
  this.moveHandle.on('dragend',()=>{const p=this.G.local(this.data.draft,this.moveHandle.getLngLat());this.draggingElement=false;this.movePreview=null;this.onMove?.(this.draggedId,p);this.draw();});
 }
 get pitch(){return this.map?this.map.getPitch()*Math.PI/180:.95;}
 set pitch(value){this.map?.easeTo({pitch:value*180/Math.PI,duration:300});}
 zoomBy(delta){this.map?.zoomTo(this.map.getZoom()+Math.sign(delta)*.75,{duration:250});}
 reset(){if(!this.map||!this.data)return;const input=this.data.draft,b=QuietModel.extents(input);this.map.fitBounds([this.G.lngLat(input,{x:0,y:b.height}),this.G.lngLat(input,{x:b.width,y:0})],{padding:65,pitch:50,bearing:-20,duration:500});}
 setData(data){this.data=data;this.draw();}
 focusReceiver(){if(!this.scene?.receiverPoint)return;this.map.easeTo({center:this.G.lngLat(this.scene.input,this.scene.receiverPoint),zoom:Math.max(19.5,this.map.getZoom()),pitch:60,duration:600});}
 focusBuilding(id){const b=this.data?.draft.town.buildings.find(b=>b.id===id);if(b)this.map.easeTo({center:this.G.lngLat(this.data.draft,{x:b.x+b.w/2,y:b.y+b.d/2}),zoom:Math.max(19,this.map.getZoom()),pitch:60,duration:450});}
 neighborhoodView(){if(!this.map||!this.data)return;const input=this.data.draft,b=QuietModel.extents(input);this.map.easeTo({center:this.G.lngLat(input,{x:b.width*.60,y:b.height*.69}),zoom:18.0,pitch:58,bearing:-32,duration:650});}
 toggleDetails(){if(!this.details)return;this.details.setEnabled(!this.details.enabled);this.map.setPaintProperty('buildings','fill-extrusion-opacity',this.details.enabled?.01:1);document.getElementById('detailView').setAttribute('aria-pressed',this.details.enabled);}
 toggleBasemap(){this.basemap=!this.basemap;this.draw();}
 cancelMove(){this.movingId=null;this.movePreview=null;document.getElementById('elementMoveHint').hidden=true;this.map?.getCanvas().style.setProperty('cursor','grab');}
 startMove(id){const e=this.data?.draft.elements.find(e=>e.id===id);if(!e||e.path||this.mode==='baseline')return;this.movingId=id;this.placing=false;document.getElementById('elementMoveHint').hidden=false;this.map.getCanvas().style.cursor='crosshair';this.map.easeTo({center:this.G.lngLat(this.data.draft,e),zoom:Math.max(18,this.map.getZoom()),duration:350});}
 pick(e){if(!this.data||!this.ready)return;const input=this.scene.input,p=this.G.local(input,e.lngLat),bounds=QuietModel.extents(input);
  const inBounds=p.x>=0&&p.y>=0&&p.x<=bounds.width&&p.y<=bounds.height;
  if(this.movingId){if(inBounds){const id=this.movingId;this.cancelMove();this.onMove?.(id,p);}else document.getElementById('mapConnection').textContent='Move the element inside the study window.';return;}
  if(this.placing){if(inBounds)this.onPlace(p);else document.getElementById('mapConnection').textContent='Place interventions inside the imported study window.';return;}
  const intervention=this.map.queryRenderedFeatures(e.point,{layers:['interventions']})[0];if(intervention){this.onPick({type:'element',id:intervention.properties.elementId});return;}
  if(this.pickMode==='elements'){const f=this.map.queryRenderedFeatures([[e.point.x-5,e.point.y-5],[e.point.x+5,e.point.y+5]],{layers:['interventions','road-targets']})[0];if(f)this.onPick({type:'element',id:f.properties.elementId});return;}
  const detailedHit=this.details?.pick(e.point);if(detailedHit){this.onPick({type:'building',id:detailedHit});this.focusBuilding(detailedHit);document.getElementById('mapConnection').textContent='Building selected · change floor or façade to compare.';return;}
  const hits=this.map.queryRenderedFeatures(e.point,{layers:['receiver-floor','buildings']}),near=hits.length?hits:this.map.queryRenderedFeatures([[e.point.x-5,e.point.y-5],[e.point.x+5,e.point.y+5]],{layers:['buildings']});
  if(near.length){const id=String(near[0].properties.id);this.onPick({type:'building',id});this.focusBuilding(id);document.getElementById('mapConnection').textContent='Building selected · zoom or change its receiver floor.';return;}
  if(!inBounds){document.getElementById('mapConnection').textContent='Choose a receiver inside the imported study window.';return;}
  const nearest=QuietModel.gridPoints(input).reduce((best,g)=>!best||Math.hypot(g.x-p.x,g.y-p.y)<Math.hypot(best.x-p.x,best.y-p.y)?g:best,null);if(nearest)this.onPick({type:'grid',id:nearest.id});
 }
 draw(){if(!this.ready||!this.data)return;const study=this.data.draft.town.study?.id||'demo';this.scene=this.G.scene({...this.data,draft:this.movePreview||this.data.draft,mode:this.mode,metric:this.metric});const map=this.map;
  for(const id of ['areas','roads','buildings','interventions','cells','points','floor','marker'])map.getSource(id).setData(this.scene[id]);
  map.setLayoutProperty('street','visibility',this.basemap&&study!=='demo'?'visible':'none');for(const id of ['grid-points','noise-cells'])map.setLayoutProperty(id,'visibility',this.grid?'visible':'none');
  document.getElementById('city').closest('.map-card').classList.toggle('receiver-mode',this.pickMode==='receiver');
  this.details?.update(this.scene.input);
  if(study!==this.lastStudy){this.lastStudy=study;this.neighborhoodView();}
  const {receiverPoint:p,reading}=this.scene,r=this.data.receiver;
  if(p){const title=r.type==='building'?'Floor '+r.floor+' · '+r.facade:r.grid.toUpperCase(),v=this.G.value?this.G.value(reading,this.metric):this.metric==='dBA'?reading?.dBA:reading?.bands[Number(this.metric)];this.label.getElement().textContent=title+' · '+(Number.isFinite(v)?v.toFixed(1)+(this.metric==='dBA'?' dB(A)':' dB'):'calculate baseline');this.label.setLngLat(this.G.lngLat(this.scene.input,p));this.label.getElement().hidden=false;}else this.label.getElement().hidden=true;
  const selected=this.scene.input.elements.find(e=>e.id===this.data.selectedElement),canMove=selected&&!selected.path&&selected.enabled!==false&&this.mode!=='baseline';this.moveHandle.getElement().hidden=!canMove;if(canMove&&!this.draggingElement){this.moveHandle.setLngLat(this.G.lngLat(this.scene.input,selected));this.moveHandle.setDraggable(!this.data.busy);}
 }
}
window.QuietCity=QuietCity;
