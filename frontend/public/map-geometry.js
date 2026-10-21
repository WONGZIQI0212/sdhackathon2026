(function(root){
'use strict';
const M=typeof module!=='undefined'&&module.exports?require('./model.js'):root.QuietModel;
function frame(input){return input.town.study?.coordinateSystem||{origin:[0,0],referenceLatitude:0,earthRadius:6371000};}
function lngLat(input,p){const f=frame(input),m=f.earthRadius*Math.PI/180;return [f.origin[0]+p.x/(m*Math.cos(f.referenceLatitude*Math.PI/180)),f.origin[1]-p.y/m];}
function local(input,ll){const f=frame(input),m=f.earthRadius*Math.PI/180;return {x:(ll.lng-f.origin[0])*m*Math.cos(f.referenceLatitude*Math.PI/180),y:(f.origin[1]-ll.lat)*m};}
const collection=features=>({type:'FeatureCollection',features});
function feature(input,id,points,properties={},line=false){const coords=points.map(p=>lngLat(input,p));if(!line)coords.push(coords[0]);return {type:'Feature',id,properties:{id,...properties},geometry:{type:line?'LineString':'Polygon',coordinates:line?coords:[coords]}};}
function rectangle(e,width=e.width){const a=e.rotation*Math.PI/180,dx=Math.cos(a)*e.length/2,dy=Math.sin(a)*e.length/2,wx=-Math.sin(a)*width/2,wy=Math.cos(a)*width/2;return [{x:e.x-dx+wx,y:e.y-dy+wy},{x:e.x+dx+wx,y:e.y+dy+wy},{x:e.x+dx-wx,y:e.y+dy-wy},{x:e.x-dx-wx,y:e.y-dy-wy}];}
function circle(p,r,n=12){return Array.from({length:n},(_,i)=>({x:p.x+Math.cos(i*2*Math.PI/n)*r,y:p.y+Math.sin(i*2*Math.PI/n)*r}));}
function buildingRenderPlan(buildings){
 const edgeKey=(a,b)=>[a,b].map(p=>[Math.round(p.x*100),Math.round(p.y*100)].join(',')).sort().join('|'),unique=new Map();
 for(const b of buildings){const ring=b.footprint||[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.d},{x:b.x,y:b.y+b.d}],edges=ring.map((p,i)=>edgeKey(p,ring[(i+1)%ring.length])),key=edges.slice().sort().join(';');const previous=unique.get(key);if(!previous||height(b).metres>height(previous.building).metres)unique.set(key,{building:b,edges});}
 const counts=new Map();for(const {building,edges} of unique.values())for(const edge of edges){const key=edge+'@'+height(building).metres;counts.set(key,(counts.get(key)||0)+1);}
 return {buildings:[...unique.values()].map(p=>p.building),sharedEdges:new Set([...counts].filter(([,count])=>count>1).map(([key])=>key)),edgeKey};
}
function simpleRoof(ring){if(ring.length!==4)return false;let sign=0;for(let i=0;i<4;i++){const a=ring[i],b=ring[(i+1)%4],c=ring[(i+2)%4],ux=b.x-a.x,uy=b.y-a.y,vx=c.x-b.x,vy=c.y-b.y,len=Math.hypot(ux,uy)*Math.hypot(vx,vy),cross=ux*vy-uy*vx;if(!len||Math.abs((ux*vx+uy*vy)/len)>.15||!cross)return false;if(sign&&Math.sign(cross)!==sign)return false;sign=Math.sign(cross);}return true;}
function height(b){const raw=b.source?.tags?.height,value=Number(String(raw??'').replace(/\s*m\s*$/i,''));return raw&&Number.isFinite(value)&&value>0&&value<400?{metres:value,source:'OSM height (unverified)'}:{metres:b.floors*3,source:b.floorSource||'Model floors × 3 m'};}
function at(record,r){return r.type==='building'?record?.results.receivers[`${r.building}:${r.floor}:${r.facade}`]:M.snapshotReceiver(record,r.grid);}
function value(result,metric){return metric==='dBA'?result?.dBA:result?.bands[Number(metric)];}
function color(v,change=false){if(!Number.isFinite(v))return '#bcc9c5';if(change)return v>0?'#dc2626':'#087f8c';const stops=[[40,[21,159,136]],[50,[132,204,22]],[60,[250,204,21]],[70,[249,115,22]],[80,[220,38,38]]],i=Math.max(0,Math.min(3,Math.floor((v-40)/10))),a=stops[i],b=stops[i+1],t=Math.max(0,Math.min(1,(v-a[0])/10));return 'rgb('+a[1].map((q,k)=>Math.round(q+(b[1][k]-q)*t)).join(',')+')';}
function noiseField(record){if(record?.results?.noiseSurface)return record.results.noiseSurface;const grid=record?.results?.grid;if(!grid?.length)return null;const xs=[...new Set(grid.map(p=>p.x))].sort((a,b)=>a-b),ys=[...new Set(grid.map(p=>p.y))].sort((a,b)=>a-b),lookup=new Map(grid.map(p=>[p.x+':'+p.y,[p.dBA,...p.bands]]));return {xs,ys,samples:ys.flatMap(y=>xs.map(x=>lookup.get(x+':'+y)))};}
function fieldValue(field,x,y,metric='dBA'){
 if(!field?.xs?.length||!field?.ys?.length)return NaN;const {xs,ys,samples}=field,k=metric==='dBA'?0:Number(metric)+1;
 const interval=(axis,v)=>{let lo=0,hi=axis.length-1;while(lo+1<hi){const mid=(lo+hi)>>1;if(axis[mid]<=v)lo=mid;else hi=mid;}return lo;},ix=interval(xs,x),iy=interval(ys,y),jx=Math.min(ix+1,xs.length-1),jy=Math.min(iy+1,ys.length-1),tx=jx===ix?0:Math.max(0,Math.min(1,(x-xs[ix])/(xs[jx]-xs[ix]))),ty=jy===iy?0:Math.max(0,Math.min(1,(y-ys[iy])/(ys[jy]-ys[iy]))),v=[samples[iy*xs.length+ix]?.[k],samples[iy*xs.length+jx]?.[k],samples[jy*xs.length+ix]?.[k],samples[jy*xs.length+jx]?.[k]];
 if(v.some(n=>!Number.isFinite(n)))return NaN;const energy=v.map(n=>10**(n/10));return 10*Math.log10((energy[0]*(1-tx)+energy[1]*tx)*(1-ty)+(energy[2]*(1-tx)+energy[3]*tx)*ty);
}
function contourColor(v,change=false){if(change){if(Math.abs(v)<.01)return [238,241,229];const strong=Math.min(1,Math.abs(v)/10),target=v>0?[220,38,38]:[8,127,140];return target.map((n,i)=>Math.round([238,241,229][i]*(1-strong)+n*strong));}const palette=[[21,139,63],[91,184,52],[186,217,38],[255,224,40],[255,158,33],[244,79,40],[220,38,67],[170,42,126],[112,31,132]],level=Math.max(0,Math.min(8,(v-40)/5)),i=Math.min(7,Math.floor(level)),t=level-i;return palette[i].map((n,k)=>Math.round(n+(palette[i+1][k]-n)*t));}

function heatmapImage(record,base,mode='scenario',metric='dBA',size=513){
 const field=noiseField(record),reference=mode==='change'?noiseField(base):null;if(!field||(mode==='change'&&!reference))return null;const input=record.input,bounds=M.extents(input),width=size,height=Math.max(2,Math.round(size*bounds.height/bounds.width)),pixels=new Uint8ClampedArray(width*height*4);
 for(let row=0;row<height;row++)for(let col=0;col<width;col++){const x=col/(width-1)*bounds.width,y=row/(height-1)*bounds.height,value=fieldValue(field,x,y,metric)-(reference?fieldValue(reference,x,y,metric):0),i=(row*width+col)*4;if(!Number.isFinite(value))continue;const rgb=contourColor(value,mode==='change');pixels.set([...rgb,mode==='change'?Math.round(Math.min(.95,.15+Math.abs(value)/6)*255):245],i);}
 return {width,height,pixels,coordinates:[lngLat(input,{x:0,y:0}),lngLat(input,{x:bounds.width,y:0}),lngLat(input,{x:bounds.width,y:bounds.height}),lngLat(input,{x:0,y:bounds.height})]};
}
function scene({draft,base,active,receiver,selectedElement,mode='scenario',metric='dBA'}){
 const input=mode==='baseline'?(base?.input||draft):draft,record=mode==='baseline'?base:active,bounds=M.extents(input),areas=[],roads=[],buildings=[],interventions=[],cells=[],points=[];
 for(const a of input.town.areas||[])areas.push(feature(input,a.id,a.points,{name:a.name,kind:a.kind}));
 if(input.town.green){const g=input.town.green;areas.push(feature(input,'demo-green',[{x:g.x,y:g.y},{x:g.x+g.w,y:g.y},{x:g.x+g.w,y:g.y+g.d},{x:g.x,y:g.y+g.d}],{name:'Synthetic park',kind:'green'}));}
 for(const b of input.town.buildings){const footprint=b.footprint||[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.d},{x:b.x,y:b.y+b.d}],h=height(b),selected=receiver.type==='building'&&receiver.building===b.id;
  buildings.push(feature(input,b.id,footprint,{name:b.name,height:h.metres,heightSource:h.source,selected,kind:'building',color:selected?'#d9ee99':'#e1e4dc'}));
 }
 for(const e of input.elements){if(e.enabled===false)continue;const props={elementId:e.id,name:e.name,kind:e.type,selected:e.id===selectedElement};
  if(e.type==='road'){roads.push(feature(input,e.id,e.path||M.endpoints(e),{...props,width:e.width},true));continue;}
  if(e.type==='custom')interventions.push(feature(input,e.id,e.shape==='cylinder'?circle(e,e.width/2,32):rectangle(e),{...props,height:e.height,base:0,color:'#708aa4'}));
  else if(e.type==='barrier')interventions.push(feature(input,e.id,rectangle(e,Math.max(.8,Math.min(e.width,2))),{...props,height:e.height,base:0,color:'#788b9b'}));
  else if(e.type==='playground'){interventions.push(feature(input,e.id,rectangle({...e,length:e.footprintLength??40},e.footprintWidth??34),{...props,height:.35,base:0,color:'#e5b371'}));interventions.push(feature(input,e.id+'-play',rectangle({...e,length:8},6),{...props,height:4,base:.35,color:'#c97e55'}));}
  else{const tree=e.type==='tree',count=tree?1:Math.min(45,Math.max(7,Math.round(e.length/7))),a=e.rotation*Math.PI/180;
   if(!tree)interventions.push(feature(input,e.id+'-belt',rectangle(e),{...props,height:.2,base:0,color:'#a1bc83'}));
   for(let i=0;i<count;i++){const t=tree?0:(i/(count-1)-.5)*e.length,p={x:e.x+Math.cos(a)*t,y:e.y+Math.sin(a)*t},r=tree?(e.canopyDiameter??6)/2:Math.min(e.width/2,3.5);interventions.push(feature(input,e.id+'-tree'+i,circle(p,r),{...props,height:e.height,base:e.height*.45,color:e.type==='bamboo'?'#62996d':'#81a877'}));interventions.push(feature(input,e.id+'-trunk'+i,circle(p,.3,6),{...props,height:e.height*.5,base:0,color:'#8e775d'}));}
  }
 }
 for(const p of record?.results.grid||[]){const v=value(p,metric),bv=value(base?.results.grid.find(b=>b.id===p.id),metric),delta=v-bv,h=bounds.spacing/2,x1=Math.max(0,p.x-h),y1=Math.max(0,p.y-h),x2=Math.min(bounds.width,p.x+h),y2=Math.min(bounds.height,p.y+h);cells.push(feature(input,p.id,[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}],{color:color(mode==='change'?delta:v,mode==='change'),opacity:mode==='change'?Math.min(.95,.15+Math.abs(delta)/6):.95}));}
 const visiblePoints=M.gridPoints(input);const custom=receiver.type==='grid'&&receiver.grid?.startsWith('p_')?M.receiverPoint(input,receiver.grid):null;if(custom)visiblePoints.push(custom);for(const p of visiblePoints)points.push({type:'Feature',id:p.id,properties:{id:p.id,kind:'grid',selected:receiver.type==='grid'&&p.id===receiver.grid},geometry:{type:'Point',coordinates:lngLat(input,p)}});
 let p=receiver.type==='building'?null:M.receiverPoint(input,receiver.grid),floor=[];
 if(receiver.type==='building'){const b=input.town.buildings.find(b=>b.id===receiver.building);if(b){p=M.receiverPosition(b,receiver.floor,receiver.facade);const h=height(b).metres,footprint=b.footprint||[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.d},{x:b.x,y:b.y+b.d}];floor.push(feature(input,b.id,footprint,{base:Math.min(h-.15,(receiver.floor-1)*3),height:Math.min(h,receiver.floor*3),kind:'building'}));}}
 const marker=p?collection([feature(input,'receiver',circle(p,2),{base:Math.max(0,p.z-.5),height:p.z+.5,color:'#164e63'}),feature(input,'stem',circle(p,.3,8),{base:0,height:p.z,color:'#1d7b8c'})]):collection([]);
 return {input,areas:collection(areas),roads:collection(roads),buildings:collection(buildings),interventions:collection(interventions),cells:collection(cells),points:collection(points),floor:collection(floor),marker,receiverPoint:p,reading:at(record,receiver)};
}
function moveElement(input,id,point){const element=input.elements.find(e=>e.id===id);if(!element)throw Error('Select a town element first');if(element.path)throw Error('Mapped road geometry is fixed; move a placed element instead');const bounds=M.extents(input);if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.y<0||point.x>bounds.width||point.y>bounds.height)throw Error('Move the element inside the study boundary');const next=structuredClone(input);Object.assign(next.elements.find(e=>e.id===id),{x:Math.round(point.x*10)/10,y:Math.round(point.y*10)/10});M.validate(next);return next;}
function rotateElement(input,id,angle){const element=input.elements.find(e=>e.id===id);if(!element)throw Error('Select a placed element to rotate');if(element.path)throw Error('Mapped road geometry is fixed; rotate a placed element instead');if(!Number.isFinite(angle))throw Error('Rotation must be a finite angle');const next=structuredClone(input);next.elements.find(e=>e.id===id).rotation=((Math.round(angle)%360)+360)%360;M.validate(next);return next;}
const api={noiseField,fieldValue,contourColor,heatmapImage,buildingRenderPlan,simpleRoof,rotateElement,lngLat,local,rectangle,circle,height,feature,collection,scene,color,moveElement};root.QuietMapGeometry=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
