(function(root){
'use strict';
const VERSION='0.3.6',BANDS=[125,250,500,1000,2000,4000],A=[-16.1,-8.6,-3.2,0,1.2,1],clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const BACKGROUND_DBA=sum(BANDS.map((_,k)=>28-k*2+A[k]));
const FACADES=['north','east','south','west'];
const TYPES=['road','barrier','tree','trees','bamboo','playground','custom'];
// Published product ratings are metadata, not interchangeable propagation coefficients.
const BARRIER_PRODUCTS={
 concrete:{label:'Precast concrete',product:'Aljema PAC-1 100/100',specification:'200 mm: 100 mm structural + 100 mm porous concrete',rating:{metric:'DLR',value:46,unit:'dB',standard:'UNE-EN 1793-2'},source:'https://www.prefabricadosaljema.com/pantallas-acusticas/',price:null,checkedOn:'2026-10-22'},
 absorptive:{label:'Metal acoustic panel',product:'KAMCO Temporary Noise Barrier',specification:'35 mm panel; 25 mm glasswool; temporary construction barrier',rating:{metric:'STC',value:30,unit:'',standard:'Catalogue cites TUV SUD PSB Singapore testing'},source:'https://pgfglobal.com.my/wp-content/uploads/2025/07/KAMCO-Temporary-Noise-Barrier.pdf',price:null,checkedOn:'2026-10-22'},
 acrylic:{label:'Transparent acoustic barrier',product:'Alfakel ALFA PMMA',specification:'15 mm PMMA',rating:{metric:'Rw',value:33,unit:'dB',standard:'Manufacturer cites ISO 717-1'},source:'https://www.alfakel.it/en/industrial-soundproofing/transparent-anti-noise-barriers-in-glass-and-pmma-alfa-glass/',price:null,checkedOn:'2026-10-22'}
};
// Legacy material IDs remain valid for existing drafts and snapshots.
const BARRIER_MATERIALS={concrete:{label:'Precast concrete'},timber:{label:'Timber (legacy)'},absorptive:{label:'Metal acoustic panel'},steel:{label:'Steel panel (legacy)'},acrylic:{label:'Transparent acoustic barrier'}};
// Synthetic scenario parameters, not measured material performance or FHWA defaults.
// FHWA design guidance informs the scale only; the material ranking is our demo choice.
const SYNTHETIC_BARRIER_PROFILES={
 concrete:{factor:1,maxBandAttenuation:15},
 absorptive:{factor:.8,maxBandAttenuation:12},
 acrylic:{factor:2/3,maxBandAttenuation:10},
 timber:{factor:.72,maxBandAttenuation:10},
 steel:{factor:.8,maxBandAttenuation:12}
};
const materials=Object.fromEntries(Object.keys(BARRIER_MATERIALS).map(id=>[id,1]));
function barrierBandAttenuation(material,clearance,bandIndex){
 if(clearance<=0)return 0;
 const profile=SYNTHETIC_BARRIER_PROFILES[material];
 if(!profile)throw Error('Invalid barrier material');
 const geometry=2.5+3*Math.log2(1+clearance)+bandIndex*.9;
 return Math.min(profile.maxBandAttenuation,geometry*profile.factor);
}
function barrierCost(){return null;} // No verified installed prices are available.
function compareBarrierMaterials(raw,id,point){
 const input=validate(raw),barrier=input.elements.find(e=>e.id===id&&e.type==='barrier');if(!barrier)return [];
 const reference=point?evaluate({...input,elements:input.elements.filter(e=>e.id!==id)},point).dBA:null;
 return Object.entries(BARRIER_PRODUCTS).map(([material,product])=>{
  const level=point?evaluate({...input,elements:input.elements.map(e=>e.id===id?{...e,material}:e)},point).dBA:null;
  return {material,...structuredClone(product),cost:null,level,reduction:level===null?null:Math.round((reference-level)*100)/100,simulationStatus:'synthetic',profile:{...SYNTHETIC_BARRIER_PROFILES[material]},current:material===barrier.material,geometry:{x:barrier.x,y:barrier.y,length:barrier.length,height:barrier.height,rotation:barrier.rotation},receiver:point?{id:point.id,x:point.x,y:point.y,z:point.z}:null};
 });
}

const EL=(typeof module!=='undefined'&&module.exports)?require('./elmina.js'):root.QuietElmina;
function extents(input){return {width:input?.town?.width||1000,height:input?.town?.height||950,spacing:input?.town?.gridSpacing||50};}
function gridPoints(input){const {width,height,spacing}=extents(input),out=[];for(let y=spacing/2;y<height;y+=spacing)for(let x=spacing/2;x<width;x+=spacing)out.push({id:'g'+out.length,x,y,z:1.5});return out;}
// Custom ground receivers are coordinate IDs, independent of a saved grid or draft.
function pointReceiver(input,x,y){
 const {width,height}=extents(input);
 if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>width||y>height)throw Error('Choose a receiver inside the study boundary');
 x=Math.min(width,Math.round(x*100)/100);y=Math.min(height,Math.round(y*100)/100);
 return {id:'p_'+x.toFixed(2)+'_'+y.toFixed(2),x,y,z:1.5};
}
function receiverPoint(input,id){
 if(typeof id!=='string'||id.length>80)return null;
 if(id.startsWith('p_')){
  const match=/^p_(\d+(?:\.\d{1,2})?)_(\d+(?:\.\d{1,2})?)$/.exec(id);if(!match)return null;
  try{const p=pointReceiver(input,Number(match[1]),Number(match[2]));return {...p,id};}catch{return null;}
 }
 return gridPoints(input).find(p=>p.id===id)||null;
}
function snapshotReceiver(record,id){
 if(!record?.results)return null;
 const stored=record.results.grid?.find(p=>p.id===id);if(stored)return stored;
 if(Object.hasOwn(record.results.receivers||{},id))return record.results.receivers[id];
 // Never recalculate an old-model snapshot using today's formulas.
 if(!record.input||record.results.modelVersion!==VERSION)return null;
 const point=typeof id==='string'&&id.startsWith('p_')?receiverPoint(record.input,id):null;
 return point?{...point,...evaluate(record.input,point),derived:true,modelVersion:VERSION}:null;
}
function studyInput(id='elmina-central-park'){if(id==='demo')return defaultInput();if(id!==EL?.id)throw Error('Unknown study area');return {name:'Elmina Central Park baseline',studyId:EL.id,conditions:{traffic:100,windDirection:0,windStrength:0,period:'day',ambient:40},elements:EL.roads.map(e=>({...defaults('road'),...structuredClone(e),volume:Math.round(e.volume)/1000,trafficSource:'Assumed quiet-start traffic for a 40-50 dB(A) demonstration; not measured'})),town:{width:EL.width,height:EL.height,gridSpacing:EL.gridSpacing,buildings:structuredClone(EL.buildings),areas:structuredClone(EL.areas),study:structuredClone({id:EL.id,name:EL.name,location:EL.location,bbox:EL.bbox,coordinateSystem:EL.coordinateSystem,provenance:EL.provenance})}};}
function studyCatalog(){return [{id:'elmina-central-park',name:'Elmina Central Park · real map, assumed traffic'},{id:'demo',name:'Synthetic demonstration'}];}
function canonicalGeometry(v){if(Array.isArray(v))return '['+v.map(canonicalGeometry).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonicalGeometry(v[k])).join(',')+'}';return JSON.stringify(v);}
function dataContext(input){const out={};if(input.dataReferences!==undefined){if(!Array.isArray(input.dataReferences)||input.dataReferences.length>50||input.dataReferences.some(id=>typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))||new Set(input.dataReferences).size!==input.dataReferences.length)throw Error('Data references must be up to 50 unique import UUIDs');out.dataReferences=[...input.dataReferences];}if(input.dataWindow!==undefined){const w=input.dataWindow;if(!w||typeof w.start!=='string'||typeof w.end!=='string'||![w.start,w.end].every(v=>/T.*(Z|[+-][0-9]{2}:[0-9]{2})$/.test(v)&&Number.isFinite(Date.parse(v)))||Date.parse(w.start)>=Date.parse(w.end))throw Error('Data window requires ordered timestamps with explicit timezones');out.dataWindow={start:new Date(w.start).toISOString(),end:new Date(w.end).toISOString()};}return out;}
function validateTown(town){
 if(!town||!town.study)return defaultTown();
 if(town.study.id!==EL.id)throw Error('Unknown geographic study');
 // Geographic data and provenance are immutable within a study; editable inputs are elements and conditions.
 if(canonicalGeometry(town)!==canonicalGeometry(studyInput().town))throw Error('Study geometry must match the bundled Elmina dataset. Start a new study to change geometry.');
 return structuredClone(town);
}
function roadGain(e,p){
 // Integral of inverse-square energy along a finite line. Adjacent mapped ways
 // sum consistently instead of each behaving as another infinite road.
 let integral=0;for(let i=1;i<e.path.length;i++){const a=e.path[i-1],b=e.path[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.001)continue;const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/len,perp=Math.max(10,Math.hypot(((p.x-a.x)*dy-(p.y-a.y)*dx)/len,(p.z||1.5)-1));integral+=(Math.atan((len-t)/perp)+Math.atan(t/perp))/perp;}
 return 10*Math.log10(Math.max(1e-12,10*integral/Math.PI));
}
function sum(levels){return 10*Math.log10(levels.reduce((n,v)=>n+10**(v/10),0));}
function defaultTown(){const buildings=[];let seed=17;const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};for(let row=0;row<6;row++)for(let col=0;col<7;col++){if(col===4||row===2||(col===3&&row>=2&&row<=4))continue;buildings.push({id:'b'+buildings.length,x:65+col*135,y:60+row*148,w:46+rand()*30,d:42+rand()*27,floors:8+Math.floor(rand()*9),name:'Parkside Residence '+String.fromCharCode(65+buildings.length)});}Object.assign(buildings[0],{x:430,y:465,w:68,d:58,floors:16});return {buildings,green:{x:395,y:417,w:220,d:400}};}
function defaults(type,x=500,y=500){return {id:'',type,name:{road:'New road',barrier:'Acoustic barrier',tree:'Tree',trees:'Tree belt',bamboo:'Bamboo belt',playground:'Playground',custom:'Custom mitigation'}[type],x,y,rotation:0,...(type==='custom'?{shape:'box'}:{}),length:type==='custom'?30:type==='road'?260:type==='barrier'?130:80,width:type==='bamboo'?15:type==='trees'?12:type==='road'?14:10,height:type==='custom'?3:type==='barrier'?3:type==='bamboo'?6:8,material:'concrete',planting:type==='bamboo'?'bamboo':'mixed',volume:900,speed:50,heavy:6,activity:70,cost:type==='custom'?0:type==='road'?250000:type==='barrier'?0:type==='tree'?800:type==='trees'?18000:type==='bamboo'?22000:95000};}
function defaultInput(){return {name:'Prepared neighborhood',conditions:{traffic:100,windDirection:0,windStrength:0,period:'day',ambient:40},elements:[{...defaults('road',500,365),id:'r1',name:'Jalan Parkside',length:1000,volume:1.2,cost:0},{...defaults('road',660,475),id:'r2',name:'Jalan Central',length:950,rotation:90,volume:.65,cost:0}],town:defaultTown()};}
function number(v,min,max,label){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error(`${label} must be between ${min} and ${max}`);return v;}
function validate(input){if(!input||typeof input!=='object')throw Error('A scenario input is required');const base=defaultInput(),town=validateTown(input.town),bounds=extents({town}),c=input.conditions;if(!c||!Array.isArray(input.elements)||input.elements.length>600)throw Error('Use up to 600 town elements');if(!['day','morning','evening','night'].includes(c.period))throw Error('Invalid time period');const conditions={traffic:number(c.traffic,0,250,'Traffic multiplier'),windDirection:number(c.windDirection,0,359,'Wind direction'),windStrength:number(c.windStrength,0,10,'Wind strength'),period:c.period,...(c.ambient!==undefined?{ambient:number(c.ambient,0,80,'Background noise')}: {})};const ids=new Set();const elements=input.elements.map(e=>{if(!e||!TYPES.includes(e.type))throw Error('Invalid town element');if(typeof e.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(e.id)||ids.has(e.id))throw Error('Element identifiers must be unique');ids.add(e.id);if(typeof e.name!=='string'||e.name.length>70)throw Error('Element name must be at most 70 characters');const d=defaults(e.type);const out={...d,id:e.id,name:e.name,type:e.type};for(const [key,min,max]of [['x',0,bounds.width],['y',0,bounds.height],['rotation',0,359],['length',5,10000],['width',1,80],['height',.5,20],['volume',0,5000],['speed',10,100],['heavy',0,100],['activity',45,90],['cost',0,10000000]])out[key]=number(e[key]??d[key],min,max,key);if(!Object.hasOwn(materials,e.material??d.material))throw Error('Invalid barrier material');out.material=e.material??d.material;if(!['mixed','evergreen','bamboo'].includes(e.planting??d.planting))throw Error('Invalid planting type');out.planting=e.planting??d.planting;if(e.type==='custom'){const shape=e.shape??'box';if(!['box','cylinder'].includes(shape))throw Error('Custom geometry must be a box or cylinder');out.shape=shape;}if(e.type==='tree'&&e.canopyDiameter!==undefined)out.canopyDiameter=number(e.canopyDiameter,1,30,'Visual canopy diameter');if(e.type==='playground'){if(e.footprintLength!==undefined)out.footprintLength=number(e.footprintLength,5,10000,'Playground area length');if(e.footprintWidth!==undefined)out.footprintWidth=number(e.footprintWidth,1,80,'Playground area width');}if(e.enabled!==undefined){if(typeof e.enabled!=='boolean')throw Error('Enabled must be true or false');out.enabled=e.enabled;}if(e.path){if(e.type!=='road'||!Array.isArray(e.path)||e.path.length<2||e.path.length>2000)throw Error('Invalid mapped road path');out.path=e.path.map(p=>({x:number(p.x,0,bounds.width,'Path X'),y:number(p.y,0,bounds.height,'Path Y')}));}for(const key of ['source','trafficSource','widthSource'])if(e[key]!==undefined)out[key]=structuredClone(e[key]);return out;});return {...dataContext(input),name:String(input.name||'Untitled scenario').slice(0,70),conditions,elements,town,...(town.study?{studyId:town.study.id}:{})};}
function endpoints(e){const a=e.rotation*Math.PI/180,dx=Math.cos(a)*e.length/2,dy=Math.sin(a)*e.length/2;return [{x:e.x-dx,y:e.y-dy},{x:e.x+dx,y:e.y+dy}];}
function closest(p,e){if(e.path){let nearest=null;for(let i=1;i<e.path.length;i++){const a=e.path[i-1],b=e.path[i],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy,t=den?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/den,0,1):0,q={x:a.x+t*dx,y:a.y+t*dy,z:1};if(!nearest||Math.hypot(q.x-p.x,q.y-p.y)<Math.hypot(nearest.x-p.x,nearest.y-p.y))nearest=q;}return nearest;}const [a,b]=endpoints(e),dx=b.x-a.x,dy=b.y-a.y,t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy),0,1);return {x:a.x+t*dx,y:a.y+t*dy,z:1};}
function intersection(a,b,c,d){const dx=b.x-a.x,dy=b.y-a.y,ex=d.x-c.x,ey=d.y-c.y,den=dx*ey-dy*ex;if(Math.abs(den)<1e-9)return null;const t=((c.x-a.x)*ey-(c.y-a.y)*ex)/den,u=((c.x-a.x)*dy-(c.y-a.y)*dx)/den;return t>0&&t<1&&u>=0&&u<=1?t:null;}
function inside(p,e){const a=-e.rotation*Math.PI/180,dx=p.x-e.x,dy=p.y-e.y;return Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<=e.length/2&&Math.abs(dx*Math.sin(a)+dy*Math.cos(a))<=e.width/2;}
function vegetationPath(a,b,e){
 const angle=-e.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),ax=a.x-e.x,ay=a.y-e.y,dx=b.x-a.x,dy=b.y-a.y;let near=0,far=1;
 const clip=(origin,direction,min,max)=>{if(Math.abs(direction)<1e-10)return origin>=min&&origin<=max;let t1=(min-origin)/direction,t2=(max-origin)/direction;if(t1>t2)[t1,t2]=[t2,t1];near=Math.max(near,t1);far=Math.min(far,t2);return far>near;};
 if(!clip(ax*c-ay*s,dx*c-dy*s,-e.length/2,e.length/2)||!clip(ax*s+ay*c,dx*s+dy*c,-e.width/2,e.width/2)||!clip(a.z??1,(b.z??1.5)-(a.z??1),-Infinity,e.height))return 0;return Math.hypot(dx,dy)*Math.max(0,far-near);
}

function receiverPosition(b,floor,facade){let x=b.x+b.w/2,y=b.y+b.d/2;if(b.footprint){const mids=b.footprint.map((p,i)=>{const q=b.footprint[(i+1)%b.footprint.length];return{x:(p.x+q.x)/2,y:(p.y+q.y)/2};}),axis=['north','south'].includes(facade)?'y':'x',sign=['north','west'].includes(facade)?-1:1,p=mids.sort((a,b)=>sign*(b[axis]-a[axis]))[0];x=p.x;y=p.y;if(axis==='x')x+=sign;else y+=sign;}else{if(facade==='north')y=b.y-1;if(facade==='south')y=b.y+b.d+1;if(facade==='east')x=b.x+b.w+1;if(facade==='west')x=b.x-1;}return{x,y,z:1.5+(floor-1)*3,facade};}
function evaluate(input,p){
const c=input.conditions,interventions=input.elements.filter(e=>e.enabled!==false&&!['road','playground'].includes(e.type)),sources=input.elements.filter(e=>e.enabled!==false&&(e.type==='road'||e.type==='playground')),levels=BANDS.map((_,k)=>28-k*2+(c.ambient??BACKGROUND_DBA)-BACKGROUND_DBA);const roadLevels=BANDS.map(()=>-Infinity);for(const e of sources){if(e.type==='playground'&&c.period==='night')continue;const traffic=e.volume*Math.min(c.traffic,100)/100;if(e.type==='road'&&traffic===0)continue;const source=e.type==='road'?closest(p,e):{x:e.x,y:e.y,z:1},horizontal=Math.hypot(p.x-source.x,p.y-source.y),distance=Math.hypot(horizontal,(p.z||1.5)-source.z),bearing=Math.atan2(p.x-source.x,-(p.y-source.y))*180/Math.PI;const wind= c.windStrength*.4*Math.cos((bearing-(c.windDirection+180))*Math.PI/180)*Math.min(1,horizontal/150);let facade=0;if(p.facade){const facing={north:0,east:90,south:180,west:270}[p.facade],toSource=Math.atan2(source.x-p.x,-(source.y-p.y))*180/Math.PI;facade=-5*Math.max(0,-Math.cos((toSource-facing)*Math.PI/180));}
const flow=e.type==='road'?10*Math.log10(traffic/1200)+8*Math.log10(e.speed/50)+.065*e.heavy+(c.period==='night'?-5:c.period==='morning'?2:c.period==='evening'?1:0):0;
const attenuation=BANDS.map(()=>0);for(const other of interventions){if(other.type==='barrier'){const [a,b]=endpoints(other),t=intersection(source,p,a,b);if(t!==null){const sight=source.z+((p.z||1.5)-source.z)*t,clearance=other.height-sight;if(clearance>0)BANDS.forEach((_,k)=>attenuation[k]+=barrierBandAttenuation(other.material,clearance,k));}}else if(['tree','trees','bamboo'].includes(other.type)){const plant=other.type==='tree'?{...other,length:8,width:8}:other,path=vegetationPath(source,p,plant),coef=other.type==='bamboo'?.075:other.type==='tree'?.015:other.planting==='evergreen'?.06:.045;BANDS.forEach((_,k)=>attenuation[k]+=Math.min(5,path*coef*(.4+k*.3)));}}
const spectrum=e.type==='road'?[71,70,68,65,61,57]:[e.activity-7,e.activity-4,e.activity-2,e.activity,e.activity-1,e.activity-5];const loss=e.path?-roadGain(e,p):(e.type==='road'?10:20)*Math.log10(Math.max(10,distance)/10);BANDS.forEach((_,k)=>{const air=Math.max(0,distance-10)*[.0001,.0003,.0007,.0015,.003,.006][k];const target=e.type==='road'?roadLevels:levels;target[k]=sum([target[k],spectrum[k]+flow-loss+wind+facade-Math.min(22,attenuation[k])-air]);});}
// Custom demonstration scaling boosts only the combined road contribution.
// Other sources and ambient sound are combined afterwards without scaling.
if(roadLevels.some(Number.isFinite)){
 const roadDB=sum(roadLevels.map((v,k)=>v+A[k])),boost=c.traffic>100?Math.max(0,roadDB)*(c.traffic/100-1):0;
 BANDS.forEach((_,k)=>levels[k]=sum([levels[k],roadLevels[k]+boost]));
}
return {bands:levels.map(v=>Math.round(v*100)/100),dBA:Math.round(sum(levels.map((v,k)=>v+A[k]))*100)/100};}
function calculate(raw){const input=validate(raw),grid=[],receivers={};for(const p of gridPoints(input))grid.push({...p,...evaluate(input,p)});for(const b of input.town.buildings)for(let floor=1;floor<=b.floors;floor++)for(const facade of FACADES){const p=receiverPosition(b,floor,facade);receivers[`${b.id}:${floor}:${facade}`]={...p,...evaluate(input,p)};}return {modelVersion:VERSION,bands:BANDS,grid,receivers,cost:input.elements.filter(e=>e.enabled!==false).reduce((s,e)=>s+e.cost,0),calculatedAt:new Date().toISOString()};}
function surfaceAxes(input){
 const {width,height}=extents(input),axes={xs:new Set(Array.from({length:41},(_,i)=>Math.round(width*i/40*10)/10)),ys:new Set(Array.from({length:41},(_,i)=>Math.round(height*i/40*10)/10))},placed=input.elements.filter(e=>e.enabled!==false&&!e.path).slice(-16);
 const add=(key,value,size)=>{const axis=axes[key];if(axis.size<121&&Number.isFinite(value))axis.add(Math.round(Math.max(0,Math.min(size,value))*10)/10);},point=p=>{add('xs',p.x,width);add('ys',p.y,height);};
 // Keep actual source centres and both sides of narrow mitigation geometry in the field.
 for(const e of placed)point(e);
 for(const e of placed){if(e.type==='playground'){for(const d of [-25,-10,10,25]){point({x:e.x+d,y:e.y});point({x:e.x,y:e.y+d});}continue;}
  const length=e.type==='tree'?8:e.length,wide=e.type==='tree'?8:e.type==='barrier'?2:e.width,a=e.rotation*Math.PI/180,ux=Math.cos(a),uy=Math.sin(a),wx=-uy,wy=ux;
  for(const end of [-1,1]){const p={x:e.x+ux*length/2*end,y:e.y+uy*length/2*end};point(p);if(e.type==='barrier'){point({x:p.x-1,y:p.y-1});point({x:p.x+1,y:p.y+1});}for(const side of [-1,1])point({x:p.x+wx*wide/2*side,y:p.y+wy*wide/2*side});}
  for(const side of [-1,1])point({x:e.x+wx*(wide/2+1)*side,y:e.y+wy*(wide/2+1)*side});
 }
 return {xs:[...axes.xs].sort((a,b)=>a-b),ys:[...axes.ys].sort((a,b)=>a-b)};
}
async function calculateAsync(raw,onProgress=()=>{}){
 const input=validate(raw),grid=[],receivers={},points=gridPoints(input),{xs,ys}=surfaceAxes(input),samples=[],receiverCount=input.town.buildings.reduce((n,b)=>n+b.floors*FACADES.length,0),total=points.length+receiverCount+xs.length*ys.length;let completed=0;
 const tick=async()=>{completed++;if(completed%32===0||completed===total){onProgress({completed,total,percent:Math.floor(completed/total*100)});await new Promise(resolve=>setTimeout(resolve,0));}};onProgress({completed:0,total,percent:0});
 for(const p of points){grid.push({...p,...evaluate(input,p)});await tick();}
 for(const b of input.town.buildings)for(let floor=1;floor<=b.floors;floor++)for(const facade of FACADES){const p=receiverPosition(b,floor,facade);receivers[b.id+':'+floor+':'+facade]={...p,...evaluate(input,p)};await tick();}
 for(const y of ys)for(const x of xs){const result=evaluate(input,{x,y,z:1.5});samples.push([result.dBA,...result.bands]);await tick();}
 return {modelVersion:VERSION,bands:BANDS,grid,receivers,noiseSurface:{xs,ys,samples,height:1.5},cost:input.elements.filter(e=>e.enabled!==false).reduce((s,e)=>s+e.cost,0),calculatedAt:new Date().toISOString()};
}
function describe(e){const rm='RM '+Math.round(e.cost).toLocaleString('en-MY');if(e.type==='custom')return `${e.name} · ${e.shape==='cylinder'?'cylinder, '+e.width+' m diameter':e.length+' × '+e.width+' m'} · ${e.height} m high · acoustic effect pending · ${rm}`;if(e.type==='road')return `${e.name} · ${e.volume} vehicles/hour · ${e.speed} km/h · heavy vehicles ${e.heavy}% · ${rm}`;if(e.type==='barrier')return `Barrier · ${e.material} · ${e.height} m high · ${rm}`;if(['trees','bamboo'].includes(e.type))return `${e.type==='bamboo'?'Bamboo belt':e.planting+' tree belt'} · ${e.width} m wide · ${rm}`;if(e.type==='tree')return `Tree · ${e.planting} · ${e.height} m high · ${rm}`;return `Playground · activity reference ${e.activity} dB(A) at 10 m · ${rm}`;}
root.QuietModel={pointReceiver,receiverPoint,snapshotReceiver,SYNTHETIC_BARRIER_PROFILES,barrierBandAttenuation,BARRIER_PRODUCTS,BARRIER_MATERIALS,barrierCost,compareBarrierMaterials,BACKGROUND_DBA,calculateAsync,surfaceAxes,VERSION,BANDS,A,FACADES,TYPES,extents,gridPoints,studyInput,studyCatalog,roadGain,defaultTown,defaultInput,defaults,validate,calculate,evaluate,receiverPosition,endpoints,inside,describe,sum};if(typeof module!=='undefined')module.exports=root.QuietModel;
})(typeof globalThis!=='undefined'?globalThis:this);
