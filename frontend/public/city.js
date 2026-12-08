'use strict';
class QuietCity{
 constructor(container,onPick,onPlace,onMove){
  this.canvas=container;this.onPick=onPick;this.onPlace=onPlace;this.onMove=onMove;this.movingId=null;this.movePreview=null;this.draggingElement=false;this.grid=false;this.heatmap=true;this.heatmapOpacity=.8;this.mode='scenario';this.metric='dBA';this.placing=false;this.data=null;this.ready=false;this.pickMode='receiver';this.basemap=false;this.lastStudy=null;this.introPlayed=false;this._night=null;this.G=QuietMapGeometry;
  const status=document.getElementById('mapConnection');
  try{this.map=new maplibregl.Map({container,style:{version:8,sources:{street:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}},layers:[{id:'background',type:'background',paint:{'background-color':'#c6cdb3'}},{id:'street',type:'raster',source:'street',paint:{'raster-opacity':.8,'raster-saturation':-.55}}],light:{anchor:'viewport',color:'#ffffff',intensity:.45,position:[1.5,210,45]}},center:[101.512,3.1795],zoom:16,pitch:55,bearing:-25,maxZoom:22,minZoom:12,maxPitch:75,attributionControl:false,renderWorldCopies:false,canvasContextAttributes:{antialias:true}});}catch(error){status.textContent='3D map needs WebGL. Enable hardware acceleration and reload.';container.textContent=status.textContent;return;}
  this.map.addControl(new maplibregl.AttributionControl({compact:false,customAttribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}),'bottom-right');this.map.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-left');
  this.map.on('load',()=>this.initialize());
  this.map.on('error',event=>{if(this.initializing&&event.sourceId!=='street')this.installError ||= event.error.message;if(status)status.textContent=event.sourceId==='street'?'Street tiles unavailable · imported 3D geometry remains available':'Map layer could not load: '+event.error.message;});
  this.map.on('move',()=>{this.updateRotateHandle();const label=document.getElementById('mapZoom');if(label)label.textContent='Zoom '+this.map.getZoom().toFixed(1);const compass=document.querySelector('.compass span');if(compass)compass.style.transform='rotate('+(-this.map.getBearing())+'deg)';});
  this.map.on('click',e=>{if(Date.now()<(this.suppressClickUntil||0))return;this.pick(e);});
  this.installPointerEditing();
  this.map.on('mousemove',e=>{const features=this.ready?this.map.queryRenderedFeatures(e.point,{layers:['buildings','interventions','receiver-floor']}):[];this.map.getCanvas().style.cursor=(this.placing||this.movingId)?'crosshair':features.length?'pointer':'grab';});
  this.map.on('dblclick',e=>{if(this.placing)e.preventDefault();});
  new ResizeObserver(()=>this.map.resize()).observe(container);
 }
 initialize(){
  const status=document.getElementById('mapConnection');this.ready=false;this.initializing=true;this.installError=null;
  try{this.install();this.ready=true;this.draw();if(status)status.textContent=this.details?'Detailed 3D ready · scroll to explore':'3D map ready · detailed rendering unavailable';}
  catch(error){this.ready=false;if(status)status.textContent='Map initialization failed: '+error.message;console.error('Map initialization failed',error);}
  finally{this.initializing=false;}
 }
 install(){
  const map=this.map,empty=this.G.collection([]);
  const addLayer=(layer,before)=>{map.addLayer(layer,before);if(!map.getLayer(layer.id))throw Error(this.installError||'Required layer was not created: '+layer.id);};
  for(const id of ['areas','roads','buildings','interventions','cells','points','floor','marker'])map.addSource(id,{type:'geojson',data:empty});
  addLayer({id:'areas',type:'fill',source:'areas',paint:{'fill-color':['case',['==',['get','kind'],'water'],'#8cbbb8','#99b879'],'fill-opacity':.85}});
  addLayer({id:'study-boundary',type:'line',source:'areas',paint:{'line-color':'#6e9266','line-width':1,'line-opacity':.25}});
  const roadWidth=['interpolate',['exponential',2],['zoom'],14,['*',['get','width'],.105],20,['*',['get','width'],6.7]];
  addLayer({id:'roads-casing',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#d9d5c7','line-width':['interpolate',['exponential',2],['zoom'],14,['+',['*',['get','width'],.105],6],20,['+',['*',['get','width'],6.7],6]]}});
  addLayer({id:'roads',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['case',['get','selected'],'#6a9d9b','#727773'],'line-width':roadWidth}});
  addLayer({id:'road-markings',type:'line',source:'roads',minzoom:16.5,layout:{'line-cap':'butt','line-join':'round'},paint:{'line-color':'#f4edd5','line-width':['interpolate',['linear'],['zoom'],16,.5,20,2],'line-dasharray':[4,5],'line-opacity':.8}});
  addLayer({id:'noise-cells',type:'fill',source:'cells',paint:{'fill-color':['get','color'],'fill-opacity':['*',['get','opacity'],this.heatmapOpacity]}},'roads-casing');
  addLayer({id:'grid-points',type:'circle',source:'points',paint:{'circle-radius':['interpolate',['linear'],['zoom'],14,1.5,19,4],'circle-color':'#55736b','circle-opacity':.38}});
  addLayer({id:'buildings',type:'fill-extrusion',source:'buildings',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':0,'fill-extrusion-color':['get','color'],'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':true}});
  if(window.QuietNeighborhood3D){try{this.details=new QuietNeighborhood3D(this);addLayer(this.details);map.setLayoutProperty('buildings','visibility','none');}catch(error){console.warn('Detailed rendering unavailable',error);this.details=null;this.installError=null;}}
  addLayer({id:'building-selection',type:'fill-extrusion',source:'buildings',filter:['==',['get','selected'],true],paint:{'fill-extrusion-base':['get','height'],'fill-extrusion-height':['+',['get','height'],.15],'fill-extrusion-color':'#a8dc49','fill-extrusion-opacity':.55,'fill-extrusion-vertical-gradient':false}});
  addLayer({id:'building-selection-outline',type:'line',source:'buildings',filter:['==',['get','selected'],true],paint:{'line-color':'#426b11','line-width':3}});
  addLayer({id:'receiver-floor',type:'fill-extrusion',source:'floor',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':'#b7dd68','fill-extrusion-opacity':.85}});
  addLayer({id:'interventions',type:'fill-extrusion',source:'interventions',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':['case',['get','selected'],'#cfdf91',['get','color']],'fill-extrusion-opacity':1}});
  addLayer({id:'receiver-marker',type:'fill-extrusion',source:'marker',paint:{'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-color':['get','color'],'fill-extrusion-opacity':0}});
  addLayer({id:'road-targets',type:'line',source:'roads',paint:{'line-color':'#ffffff','line-width':['interpolate',['exponential',2],['zoom'],14,['max',12,['*',['get','width'],.105]],20,['max',12,['*',['get','width'],6.7]]],'line-opacity':0}});
  map.moveLayer('grid-points');const el=document.createElement('div');el.className='receiver-map-label';el.setAttribute('role','button');el.tabIndex=0;el.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();this.focusReceiver();}});this.label=new maplibregl.Marker({element:el,anchor:'bottom',offset:[0,-45]}).setLngLat([101.512,3.1795]).addTo(map);el.addEventListener('click',event=>{event.stopPropagation();this.focusReceiver();});
  const handle=document.createElement('button');handle.type='button';handle.className='element-rotate-handle';handle.textContent='Rotate';handle.setAttribute('aria-label','Drag to rotate selected element');handle.addEventListener('click',e=>e.stopPropagation());const controls=document.createElement('div');controls.className='element-map-controls';controls.appendChild(handle);const move=document.createElement('button');move.type='button';move.className='element-move-handle';move.textContent='Move';move.setAttribute('aria-label','Drag to move selected element');move.addEventListener('click',e=>e.stopPropagation());move.addEventListener('pointerdown',event=>{if(event.button!==0||!this.beforeEdit?.())return;const element=this.data.draft.elements.find(e=>e.id===this.data.selectedElement);if(!element||element.path)return;event.preventDefault();event.stopPropagation();const p=this.pointerLocal(event);this.beginGesture(event,{kind:'move',id:element.id,original:element,offset:{x:element.x-p.x,y:element.y-p.y}});});controls.prepend(move);const remove=document.createElement('button');remove.type='button';remove.className='element-remove-handle';remove.textContent='Delete';remove.setAttribute('aria-label','Delete selected placed element');remove.addEventListener('pointerdown',e=>e.stopPropagation());remove.addEventListener('click',e=>{e.stopPropagation();this.onDelete?.(this.data.selectedElement);});controls.appendChild(remove);this.rotateButton=handle;this.deleteButton=remove;this.rotateHandle=new maplibregl.Marker({element:controls,anchor:'center'}).setLngLat([101.512,3.1795]).addTo(map);controls.hidden=true;
  handle.addEventListener('pointerdown',event=>{if(event.button!==0||!this.beforeEdit?.())return;const element=this.data.draft.elements.find(e=>e.id===this.data.selectedElement);if(!element||element.path)return;event.preventDefault();event.stopPropagation();const p=this.pointerLocal(event),startAngle=Math.atan2(p.y-element.y,p.x-element.x)*180/Math.PI;this.beginGesture(event,{kind:'rotate',id:element.id,original:element,startAngle});});
 }

 editableHit(point){
  const direct=this.map.queryRenderedFeatures([[point.x-7,point.y-7],[point.x+7,point.y+7]],{layers:['interventions','road-targets']}).find(f=>{const e=this.data.draft.elements.find(e=>e.id===f.properties.elementId);return e&&!e.path&&e.enabled!==false;});if(direct)return direct;
  let closest=null,distance=24;for(const e of this.data.draft.elements){if(e.path||e.enabled===false)continue;const p=this.map.project(this.G.lngLat(this.data.draft,e)),d=Math.hypot(point.x-p.x,point.y-p.y);if(d<distance){closest={properties:{elementId:e.id}};distance=d;}}return closest;
 }
 installPointerEditing(){
  const canvas=this.map.getCanvas();
  canvas.addEventListener('pointerdown',event=>{if(event.button!==0||!this.ready||!this.data||this.mode==='baseline'||this.data.busy||this.pickMode==='receiver'||event.ctrlKey||event.shiftKey)return;const r=canvas.getBoundingClientRect(),point={x:event.clientX-r.left,y:event.clientY-r.top};const hit=this.editableHit(point);if(!hit||!this.beforeEdit?.())return;event.preventDefault();event.stopImmediatePropagation();const id=hit.properties.elementId;this.onPick({type:'element',id});const element=this.data.draft.elements.find(e=>e.id===id),p=this.pointerLocal(event);this.beginGesture(event,{kind:'move',id,original:element,offset:{x:element.x-p.x,y:element.y-p.y}});},{capture:true});
  this.pointerMove=event=>{if(!this.gesture||event.pointerId!==this.gesture.pointerId)return;event.preventDefault();this.updateGesture(event);};
  this.pointerUp=event=>{if(!this.gesture||event.pointerId!==this.gesture.pointerId)return;event.preventDefault();this.updateGesture(event);const g=this.gesture,preview=this.movePreview,valid=g.valid,moved=g.moved;this.cancelGesture();this.suppressClickUntil=Date.now()+350;if(!valid||!moved)return;if(g.kind==='palette')this.onPlace(g.point);else if(g.kind==='move'){const e=preview?.elements.find(e=>e.id===g.id);if(e)this.onMove?.(g.id,{x:e.x,y:e.y});}else{const e=preview?.elements.find(e=>e.id===g.id);if(e)this.onRotate?.(g.id,e.rotation);}};
  document.addEventListener('pointermove',this.pointerMove,{passive:false});document.addEventListener('pointerup',this.pointerUp,{passive:false});document.addEventListener('pointercancel',()=>this.cancelGesture());window.addEventListener('blur',()=>this.cancelGesture());
 }
 pointerLocal(event){const r=this.map.getCanvas().getBoundingClientRect();return this.G.local(this.data.draft,this.map.unproject([event.clientX-r.left,event.clientY-r.top]));}
 beginPaletteDrag(event,type){if(!this.ready||!this.data)return;event.preventDefault();this.beginGesture(event,{kind:'palette',type});}
 beginGesture(event,details){this.cancelGesture();this.gesture={...details,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,moved:false,valid:false};this.panWasEnabled=this.map.dragPan.isEnabled();this.map.dragPan.disable();this.canvas.classList.add('gesture-active');this.captureTarget=event.currentTarget;try{this.captureTarget.setPointerCapture(event.pointerId);}catch{};this.map.getCanvas().style.cursor='grabbing';}
 updateGesture(event){const g=this.gesture;if(!g)return;g.moved ||= Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>4;if(!g.moved)return;const rect=this.map.getCanvas().getBoundingClientRect(),onMap=event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom,p=this.pointerLocal(event),bounds=QuietModel.extents(this.data.draft);g.valid=false;this.movePreview=null;
  try{if(!onMap)throw Error('Drop inside the map.');if(g.kind==='palette'){if(p.x<0||p.y<0||p.x>bounds.width||p.y>bounds.height)throw Error('Drop inside the study boundary.');const e={...QuietModel.defaults(g.type,Math.round(p.x),Math.round(p.y)),id:'placement-preview'};this.movePreview={...this.data.draft,elements:[...this.data.draft.elements,e]};QuietModel.validate(this.movePreview);g.point=p;}
   else if(g.kind==='move')this.movePreview=this.G.moveElement(this.data.draft,g.id,{x:p.x+g.offset.x,y:p.y+g.offset.y});
   else{const angle=Math.atan2(p.y-g.original.y,p.x-g.original.x)*180/Math.PI;this.movePreview=this.G.rotateElement(this.data.draft,g.id,g.original.rotation+angle-g.startAngle);}g.valid=true;document.getElementById('mapConnection').textContent=g.kind==='rotate'?'Release to save element rotation.':'Release to '+(g.kind==='palette'?'place':'move')+' element.';
  }catch(error){document.getElementById('mapConnection').textContent=error.message;}
  this.draw();this.map.getCanvas().style.cursor=g.valid?'grabbing':'not-allowed';
 }
 cancelGesture(){const g=this.gesture;if(!g)return;this.gesture=null;this.movePreview=null;if(this.panWasEnabled)this.map.dragPan.enable();try{this.captureTarget?.releasePointerCapture(g.pointerId);}catch{}this.captureTarget=null;this.canvas.classList.remove('gesture-active');this.map.getCanvas().style.cursor='grab';this.suppressClickUntil=Date.now()+350;this.draw();}

 updateHeatmap(){
 const record=this.mode==='baseline'?this.data.base:this.data.active,base=this.data.base,key=[record,base,this.mode,this.metric];
 if(!this.heatmapKey||key.some((value,i)=>value!==this.heatmapKey[i])){this.heatmapKey=key;const image=this.G.heatmapImage(record,base,this.mode,this.metric);this.hasHeatmap=!!image;
  if(image){const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d'),data=context.createImageData(image.width,image.height);data.data.set(image.pixels);context.putImageData(data,0,0);this.heatmapCanvas=canvas;this.heatmapInput=record.input;this.details?.setHeatmap(canvas,record.input,this.heatmap,this.heatmapOpacity);const options={url:canvas.toDataURL('image/png'),coordinates:image.coordinates};if(this.map.getSource('noise-surface'))this.map.getSource('noise-surface').updateImage(options);else{this.map.addSource('noise-surface',{type:'image',...options});this.map.addLayer({id:'noise-contours',type:'raster',source:'noise-surface',paint:{'raster-opacity':this.heatmapOpacity,'raster-fade-duration':0,'raster-resampling':'linear'}},'roads-casing');}}
 }
 this.details?.setHeatmap(null,this.heatmapInput,this.heatmap&&this.hasHeatmap,this.heatmapOpacity);
 if(this.map.getLayer('noise-contours')){this.map.setLayoutProperty('noise-contours','visibility',this.heatmap&&this.hasHeatmap&&!this.details?.enabled?'visible':'none');this.map.setPaintProperty('noise-contours','raster-opacity',this.heatmapOpacity);}
 }
 updateRotateHandle(){if(!this.scene||!this.rotateHandle)return;const map=this.map;
  const selected=this.scene.input.elements.find(e=>e.id===this.data.selectedElement),canEdit=selected&&!selected.path&&selected.enabled!==false&&this.mode!=='baseline'&&!this.data.busy,canRotate=canEdit;
  this.rotateHandle.getElement().hidden=!canEdit||this.gesture?.kind==='palette';this.rotateButton.hidden=!canRotate;this.deleteButton.disabled=!canEdit;if(canEdit){const a=selected.rotation*Math.PI/180,center=map.project(this.G.lngLat(this.scene.input,selected)),end=map.project(this.G.lngLat(this.scene.input,{x:selected.x+Math.cos(a)*(canRotate?selected.length/2:0),y:selected.y+Math.sin(a)*(canRotate?selected.length/2:0)})),dx=end.x-center.x,dy=end.y-center.y,len=Math.hypot(dx,dy)||1;this.rotateHandle.setLngLat(map.unproject([end.x+dx/len*38,end.y+dy/len*38]));this.rotateButton.textContent='Rotate '+selected.rotation+' deg';}
 }
 get pitch(){return this.map?this.map.getPitch()*Math.PI/180:.95;}
 set pitch(value){this.map?.easeTo({pitch:value*180/Math.PI,duration:300});}
 zoomBy(delta){this.map?.zoomTo(this.map.getZoom()+Math.sign(delta)*.75,{duration:250});}
 reset(){if(!this.map||!this.data)return;const input=this.data.draft,b=QuietModel.extents(input);this.map.fitBounds([this.G.lngLat(input,{x:0,y:b.height}),this.G.lngLat(input,{x:b.width,y:0})],{padding:65,pitch:50,bearing:-20,duration:500});}
 /** Cinematic first-load fly-in: high overview down to street level. */
 intro(){if(!this.map||!this.data)return;const input=this.data.draft,b=QuietModel.extents(input),c=this.G.lngLat(input,{x:b.width*.55,y:b.height*.5});
  this.map.jumpTo({center:c,zoom:12.2,pitch:25,bearing:10});
  setTimeout(()=>this.map.flyTo({center:c,zoom:17.4,pitch:58,bearing:-28,duration:4200,curve:1.5,easing:t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2}),140);}
 /** Sync 3D lighting with the scenario's time period. Night = night mode. */
 syncPeriod(period){const night=period==='night';
  if(this._night!==night){this._night=night;if(this.details?.setNight)this.details.setNight(night);if(this.details?.setLight)this.details.setLight(!night&&period==='evening');
   document.getElementById('city').classList.toggle('night',night);}
 }
 setData(data){this.data=data;this.draw();}
 focusReceiver(){if(!this.scene?.receiverPoint)return;this.map.easeTo({center:this.G.lngLat(this.scene.input,this.scene.receiverPoint),zoom:Math.max(19.5,this.map.getZoom()),pitch:60,duration:600});}
 focusBuilding(id){const b=this.data?.draft.town.buildings.find(b=>b.id===id);if(b)this.map.easeTo({center:this.G.lngLat(this.data.draft,{x:b.x+b.w/2,y:b.y+b.d/2}),zoom:Math.max(19,this.map.getZoom()),pitch:60,duration:450});}
 neighborhoodView(){if(!this.map||!this.data)return;const input=this.data.draft,b=QuietModel.extents(input);this.map.easeTo({center:this.G.lngLat(input,{x:b.width*.60,y:b.height*.69}),zoom:18.0,pitch:58,bearing:-32,duration:650});}
 toggleDetails(){if(!this.details)return;this.details.setEnabled(!this.details.enabled);this.map.setLayoutProperty('buildings','visibility',this.details.enabled?'none':'visible');document.getElementById('detailView').setAttribute('aria-pressed',this.details.enabled);this.updateHeatmap();}
 toggleBasemap(){this.basemap=!this.basemap;this.draw();}
 cancelMove(){this.movingId=null;this.movePreview=null;document.getElementById('elementMoveHint').hidden=true;this.map?.getCanvas().style.setProperty('cursor','grab');}
 startMove(id){const e=this.data?.draft.elements.find(e=>e.id===id);if(!e||e.path||this.mode==='baseline')return;this.movingId=id;this.placing=false;document.getElementById('elementMoveHint').hidden=false;this.map.getCanvas().style.cursor='crosshair';this.map.easeTo({center:this.G.lngLat(this.data.draft,e),zoom:Math.max(18,this.map.getZoom()),duration:350});}
 pick(e){if(!this.data||!this.ready)return;const input=this.scene.input,p=this.G.local(input,e.lngLat),bounds=QuietModel.extents(input);
  const inBounds=p.x>=0&&p.y>=0&&p.x<=bounds.width&&p.y<=bounds.height;
  if(this.movingId){if(inBounds){const id=this.movingId;this.cancelMove();this.onMove?.(id,p);}else document.getElementById('mapConnection').textContent='Move the element inside the study window.';return;}
  if(this.placing){if(inBounds)this.onPlace(p);else document.getElementById('mapConnection').textContent='Place interventions inside the imported study window.';return;}
  if(this.pickMode==='elements'){const f=this.map.queryRenderedFeatures([[e.point.x-5,e.point.y-5],[e.point.x+5,e.point.y+5]],{layers:['interventions','road-targets']})[0];if(f)this.onPick({type:'element',id:f.properties.elementId});return;}
  if(!inBounds){document.getElementById('mapConnection').textContent='Choose a receiver inside the study window.';return;}
  const hit=this.grid?this.map.queryRenderedFeatures(e.point,{layers:['grid-points']})[0]:null;
  const point=hit?QuietModel.receiverPoint(input,hit.properties.id):QuietModel.pointReceiver(input,p.x,p.y);
  if(point)this.onPick({type:'grid',id:point.id});
 }
 draw(){if(!this.ready||!this.data)return;const study=this.data.draft.town.study?.id||'demo';this.scene=this.G.scene({...this.data,draft:this.movePreview||this.data.draft,mode:this.mode,metric:this.metric});const map=this.map;
  this.syncPeriod(this.data.draft.conditions?.period);
  for(const id of ['areas','roads','buildings','interventions','cells','points','floor','marker'])map.getSource(id).setData(this.scene[id]);
  map.setLayoutProperty('street','visibility',this.basemap&&study!=='demo'?'visible':'none');map.setLayoutProperty('grid-points','visibility',this.grid?'visible':'none');map.setLayoutProperty('noise-cells','visibility','none');this.updateHeatmap();map.setPaintProperty('noise-cells','fill-opacity',['*',['get','opacity'],this.heatmapOpacity]);
  document.getElementById('city').closest('.map-card').classList.toggle('receiver-mode',this.pickMode==='receiver');
  this.details?.update(this.scene.input);
  if(study!==this.lastStudy){this.lastStudy=study;if(this.introPlayed)this.neighborhoodView();else{this.introPlayed=true;this.intro();}}
  const {receiverPoint:p,reading}=this.scene,r=this.data.receiver;
  if(p){const title=r.type==='building'?'Floor '+r.floor+' · '+r.facade:(r.grid.startsWith('p_')?'Receiver at '+p.x.toFixed(2)+', '+p.y.toFixed(2)+' m':'Receiver '+r.grid.toUpperCase()),v=this.G.value?this.G.value(reading,this.metric):this.metric==='dBA'?reading?.dBA:reading?.bands[Number(this.metric)];this.label.getElement().textContent=title+' · '+(Number.isFinite(v)?v.toFixed(1)+(this.metric==='dBA'?' dB(A)':' dB'):'awaiting compatible calculation');this.label.getElement().setAttribute('aria-label',title+' at 1.5 metres above ground');this.label.setLngLat(this.G.lngLat(this.scene.input,p));this.label.getElement().hidden=false;}else this.label.getElement().hidden=true;
  this.updateRotateHandle();

 }
}
window.QuietCity=QuietCity;
