// Convert a checked-in Overpass JSON extract to an offline browser/backend dataset.
// Usage: node backend/scripts/import-elmina.cjs datasets/elmina-osm.json
const fs=require('node:fs'),path=require('node:path');
function convert(raw,bbox){
 const [west,south,east,north]=bbox,lat=(north+south)/2,metres=6371000*Math.PI/180;
 const width=Math.ceil((east-west)*metres*Math.cos(lat*Math.PI/180)),height=Math.ceil((north-south)*metres);
 const point=p=>({x:Math.round((p.lon-west)*metres*Math.cos(lat*Math.PI/180)*100)/100,y:Math.round((north-p.lat)*metres*100)/100});
 const inside=p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height;
 const features=raw.elements.filter(e=>e.type==='way'&&e.geometry?.length>1);
 const buildings=[],roads=[],areas=[];
 const closed=e=>e.geometry.length>=4&&e.geometry[0].lat===e.geometry.at(-1).lat&&e.geometry[0].lon===e.geometry.at(-1).lon;
 for(const e of features){
  const tags=e.tags||{},points=e.geometry.map(point),source={osmId:'way/'+e.id,tags};
  if(tags.building&&tags.building!=='no'&&closed(e)&&points.every(inside)){
   const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,d=Math.max(...ys)-y;
   const levels=Number(tags['building:levels']),floors=Number.isInteger(levels)&&levels>=1&&levels<=60?levels:2;
   if(w<2||d<2)continue;
   buildings.push({id:'osm'+e.id,name:(tags.name||tags['addr:street']||'Mapped building')+' · '+e.id,x,y,w,d,floors,footprint:points.slice(0,-1),source,floorSource:floors===levels?'OSM building:levels (unverified)':'Assumed 2 floors; verify on site'});
  }else if(tags.highway&&['motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'].includes(tags.highway)){
   // Split only at extract boundaries; retain curves as one source per OSM way.
   let runs=[],run=[];
   for(const p of points){if(inside(p))run.push(p);else{if(run.length>1)runs.push(run);run=[];}}if(run.length>1)runs.push(run);
   runs.forEach((points,i)=>{const length=points.slice(1).reduce((sum,p,j)=>sum+Math.hypot(p.x-points[j].x,p.y-points[j].y),0);if(length<5)return;
    const major=['motorway','trunk','primary','secondary'].some(t=>tags.highway.startsWith(t));
    roads.push({id:'osm'+e.id+'_'+i,type:'road',name:(tags.name||tags.highway+' road').slice(0,70),x:points[0].x,y:points[0].y,rotation:0,length,width:major?14:7,volume:major?900:150,speed:major?50:30,heavy:major?6:2,cost:0,path:points,source,trafficSource:'Assumed demo traffic; not measured',widthSource:'Assumed width; verify on site'});
   });
  }else if(closed(e)&&points.every(inside)&&(tags.leisure==='park'||['grass','forest','recreation_ground','meadow'].includes(tags.landuse)||tags.natural==='water'||tags.water))areas.push({id:'osm'+e.id,name:tags.name||tags.leisure||tags.landuse||'Water',kind:tags.natural==='water'||tags.water?'water':'green',points:points.slice(0,-1),source});
 }
 if(!roads.length)throw Error('No mapped roads in the study boundary');
 return {id:'elmina-central-park',name:'Elmina Central Park',location:'City of Elmina · Selangor',bbox,coordinateSystem:{type:'local-equirectangular',origin:[west,north],referenceLatitude:lat,units:'metres',xDirection:'east',yDirection:'south',earthRadius:6371000},width,height,gridSpacing:75,buildings,roads,areas,provenance:{provider:'OpenStreetMap contributors',license:'ODbL 1.0',url:'https://www.openstreetmap.org/copyright',retrievedAt:raw.retrievedAt||new Date().toISOString(),osmTimestamp:raw.osm3s?.timestamp_osm_base||null,query:raw.query||null,boundaryStatus:'Project study window; not the official park or township boundary',geometryStatus:'Community mapped; incomplete and unverified',trafficStatus:'Assumed; no measured traffic imported',acousticsStatus:'Synthetic source spectra; no field calibration',floorStatus:'OSM levels where present; otherwise assumed 2 floors',sourceCoverage:'Only roads inside the study window are modeled; outside traffic sources may affect edge receivers'}};
}
if(require.main===module){const filename=process.argv[2]||path.resolve(__dirname,'../../datasets/elmina-osm.json'),raw=JSON.parse(fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,''));const dataset=convert(raw,raw.bbox);fs.writeFileSync(path.resolve(__dirname,'../../frontend/public/elmina.js'),'(function(root){root.QuietElmina='+JSON.stringify(dataset)+';if(typeof module!=="undefined")module.exports=root.QuietElmina;})(globalThis);\n');console.log(JSON.stringify({roads:dataset.roads.length,buildings:dataset.buildings.length,areas:dataset.areas.length,width:dataset.width,height:dataset.height}));}
module.exports={convert};
