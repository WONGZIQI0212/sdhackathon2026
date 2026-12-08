/* Detailed illustrative architecture over the existing OSM footprints.
 * Visual embellishments are not surveyed geometry and never enter the acoustic model.
 * Uses locally bundled Three.js (MIT). Coordinates: metres, X east / Y south / Z up.
 */
(function(root){
'use strict';
const T=root.THREE;
if(!T)return;
const hash=s=>{let n=2166136261;for(const c of String(s)){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return n>>>0;};
function random(seed){return()=>{seed=Math.imul(1664525,seed)+1013904223|0;return(seed>>>0)/4294967296;};}
const inside=(p,ring)=>{let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;}return yes;};
function texture(draw,size=256){const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;}
// Night windows: warm irregular lit rooms, drawn once per facade tone.
function windowTexture(seed,tone){return texture((c,n)=>{
 const r=random(seed);c.fillStyle=tone;c.fillRect(0,0,n,n);
 for(let y=12;y<n-10;y+=42)for(let x=12;x<n-10;x+=34){
  if(r()<=.42)continue;
  c.fillStyle=['#ffe9b0','#ffd98c','#f7e3a8','#fff2cf'][Math.floor(r()*4)];
  c.globalAlpha=.55+r()*.45;c.fillRect(x,y,20,26);
 }
 c.globalAlpha=1;},128);}
function facadeTexture(tone){return texture((c,n)=>{
 c.fillStyle=tone;c.fillRect(0,0,n,n);const r=random(17);
 for(let i=0;i<1800;i++){c.fillStyle=`rgba(80,65,45,${r()*.055})`;c.fillRect(r()*n,r()*n,1,1);}
 c.fillStyle='#c4b9a5';c.fillRect(0,0,n,9);c.fillStyle='#f6f1e5';c.fillRect(0,9,n,5);
 c.fillStyle='rgba(48,43,34,.22)';c.fillRect(44,52,170,146);
 c.fillStyle='#e9e5d9';c.fillRect(39,43,174,145);c.fillStyle='#3b5057';c.fillRect(45,49,162,131);
 const g=c.createLinearGradient(45,49,207,180);g.addColorStop(0,'#88a7ad');g.addColorStop(.45,'#52717a');g.addColorStop(.46,'#344c58');g.addColorStop(1,'#9aafb0');c.fillStyle=g;c.fillRect(49,53,154,122);
 c.fillStyle='rgba(238,226,194,.58)';c.fillRect(52,56,22,116);c.fillRect(179,56,22,116);
 c.fillStyle='#e5e2d7';c.fillRect(123,49,5,131);c.fillRect(45,114,162,4);
 c.fillStyle='#b7b2a6';c.fillRect(33,184,188,9);c.fillStyle='#f4f1e8';c.fillRect(30,183,194,4);
});}
function roofTexture(){return texture((c,n)=>{c.fillStyle='#ffffff';c.fillRect(0,0,n,n);for(let y=0;y<n;y+=16){c.fillStyle='#766657';c.fillRect(0,y,n,2);for(let x=0;x<n;x+=24){c.fillStyle='#b9aea2';c.fillRect(x+(y%32?12:0),y+2,2,13);c.fillStyle='#e2dbd1';c.fillRect(x,y+3,22,2);}}});}
class QuietNeighborhood3D{
 constructor(city){this.city=city;this.id='detailed-neighborhood';this.type='custom';this.renderingMode='3d';this.enabled=true;this.key=null;this.stats={};this.night=false;this.hi3d=null;this.hi3dUrl=null;this.lastFrameKey=null;this.MIN_ZOOM=13.5;}
 onAdd(map,gl){
  this.map=map;this.camera=new T.Camera();this.scene=new T.Scene();
  this.renderer=new T.WebGLRenderer({canvas:map.getCanvas(),context:gl,antialias:true});this.renderer.autoClear=false;this.renderer.outputColorSpace=T.SRGBColorSpace;
  // MapLibre resizes the shared canvas. Keep Three's viewport in sync, including
  // expanded-map mode and high-DPI windows, before the next map render.
  this.resize=()=>{const c=map.getCanvas();this.renderer.setSize(c.width,c.height,false);};map.on('resize',this.resize);
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
  this.sun=new T.DirectionalLight('#fff2d8',2.7);this.sun.position.set(-500,-400,850);this.sun.castShadow=true;
  Object.assign(this.sun.shadow.camera,{left:-1250,right:1250,top:1250,bottom:-1250,near:1,far:4000});this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.bias=-.0002;this.sun.shadow.normalBias=.2;
  this.scene.add(this.sun);this.scene.add(this.sun.target);
  // Night mode: ambient sun swaps for a moon + warm street glow.
  this.ambient=new T.AmbientLight('#e9eef1',1.65);this.scene.add(this.ambient);
  this.moon=new T.DirectionalLight('#cdd6e8',.9);this.moon.position.set(600,500,900);
  const b=QuietModel.extents(this.city.data?.draft||undefined);this.moon.target.position.set(b.width/2,b.height/2,0);
  this.scene.add(this.moon);this.scene.add(this.moon.target);
  this.windowMaterials=['#e8dfce','#eee9db','#d3c6b1','#f1e9db','#d9d7c9'].map((tone,i)=>new T.MeshLambertMaterial({map:windowTexture(31+i*7,tone),side:T.DoubleSide}));
  this.facades=['#e8dfce','#eee9db','#d3c6b1','#f1e9db','#d9d7c9'].map(color=>new T.MeshLambertMaterial({map:facadeTexture(color),side:T.DoubleSide}));
  const tiles=roofTexture();this.roofs=['#9c5b40','#695d51','#a97655','#665a54','#a28b70'].map(color=>new T.MeshLambertMaterial({color,map:tiles,side:T.DoubleSide}));
  this.flat=new T.MeshLambertMaterial({color:'#b4b2a4'});this.paving=new T.MeshLambertMaterial({color:'#c5c2b4'});this.hedge=new T.MeshLambertMaterial({color:'#6d8648'});this.trim=new T.MeshLambertMaterial({color:'#f2ecdd'});this.dark=new T.MeshLambertMaterial({color:'#4b6065'});
  this.unitBox=new T.BoxGeometry(1,1,1);this.sphere=new T.IcosahedronGeometry(1,1);this.trunk=new T.CylinderGeometry(.24,.38,1,6);this.trunk.rotateX(Math.PI/2);
  this.carMats=['#edf0e8','#426271','#b49b80','#983f36','#56646c'].map(color=>new T.MeshLambertMaterial({color}));
  this.shadowTexture=texture((c,n)=>{const g=c.createRadialGradient(n/2,n/2,10,n/2,n/2,n/2);g.addColorStop(0,'rgba(27,36,22,.35)');g.addColorStop(.55,'rgba(27,36,22,.15)');g.addColorStop(1,'rgba(27,36,22,0)');c.fillStyle=g;c.fillRect(0,0,n,n);},64);
  if(this.pending)this.update(this.pending);if(this.pendingHeatmap){const p=this.pendingHeatmap;this.pendingHeatmap=null;this.setHeatmap(p.canvas,p.input,p.visible,p.opacity);}
 }
 setHeatmap(canvas,input,visible,opacity=.8){
  if(!this.renderer){this.pendingHeatmap={canvas,input,visible,opacity};return;}
  if(canvas){if(this.heatmapMesh){this.scene.remove(this.heatmapMesh);this.heatmapMesh.geometry.dispose();this.heatmapMesh.material.map.dispose();this.heatmapMesh.material.dispose();}
   const bounds=QuietModel.extents(input),texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;
   const geometry=new T.PlaneGeometry(bounds.width,bounds.height),positions=geometry.attributes.position,uv=geometry.attributes.uv;for(let i=0;i<positions.count;i++)uv.setXY(i,(positions.getX(i)+bounds.width/2)/bounds.width,1-(positions.getY(i)+bounds.height/2)/bounds.height);
   const material=new T.MeshBasicMaterial({map:texture,transparent:true,opacity,depthWrite:false,side:T.DoubleSide});this.heatmapMesh=new T.Mesh(geometry,material);this.heatmapMesh.position.set(bounds.width/2,bounds.height/2,.18);this.heatmapMesh.renderOrder=2;this.heatmapMesh.frustumCulled=false;this.scene.add(this.heatmapMesh);
  }
  if(this.heatmapMesh){this.heatmapMesh.visible=!!visible;this.heatmapMesh.material.opacity=opacity;}this.map.triggerRepaint();
 }
 setEnabled(value){this.enabled=value;this.map?.triggerRepaint();}
 setLight(warm){this.sun.color.set(warm?'#ffce8e':'#fff2d8');this.sun.position.set(warm?-800:-500,warm?300:-400,warm?450:850);this.map.triggerRepaint();}
 setNight(on){
  this.night=on;
  this.sun.intensity=on?0:2.7;this.moon.intensity=on?1.15:.0;this.ambient.intensity=on?.5:1.65;
  this.ambient.color.set(on?'#5d6b8a':'#e9eef1');
  if(on){this.sun.castShadow=false;this.moon.castShadow=true;this.moon.shadow.copy(this.sun.shadow);}else{this.sun.castShadow=true;this.moon.castShadow=false;}
  this.facades.forEach((m,i)=>{if(!this.night){if(m._dayMap)m.map=m._dayMap;}else{if(!m._dayMap)m._dayMap=m.map;m.map=this.windowMaterials[i%this.windowMaterials.length];}m.needsUpdate=true;});
  const street=this.map.getStyle?null:null;
  this.map.setLight({anchor:'map',color:on?'#3a4a6b':'#ffffff',intensity:on?.28:.45,position:on?[315,40,315]:[210,45,1.5]});
  this.map.triggerRepaint();
 }
 /** Attach a Hi3D photoreal building model (GLB). Falls back silently when absent. */
 setHi3d(url){
  if(url===this.hi3dUrl)return;this.hi3dUrl=url;
  if(!url){if(this.hi3d){this.scene.remove(this.hi3d);this.hi3d=null;this.map.triggerRepaint();}return;}
  if(!T.GLTFLoader)return; // classic three.min.js build: Hi3D models need the module build
  const loader=new T.GLTFLoader();loader.load(url,g=>{
   if(this.hi3dUrl!==url)return;
   if(this.hi3d)this.scene.remove(this.hi3d);
   this.hi3d=g.scene;const b=QuietModel.extents(this.city.data?.draft||undefined);
   this.hi3d.position.set(b.width/2,b.height/2,0);this.scene.add(this.hi3d);this.map.triggerRepaint();
  },undefined,()=>{});
 }
 clear(){if(!this.group)return;this.group.traverse(o=>{if(o.isMesh&&o.geometry&&!o.userData.shared)o.geometry.dispose();if(o.userData.ownedMaterial)o.material.dispose();});this.scene.remove(this.group);this.group=null;}
 box(x,y,z,w,d,h,mat,angle=0){if(!this.boxBatches.has(mat))this.boxBatches.set(mat,[]);this.boxBatches.get(mat).push({x,y,z,w,d,h,angle});}
 geometry(g,mat){
  const flat=g.index?g.toNonIndexed():g;if(!flat.attributes.normal)flat.computeVertexNormals();
  if(!this.meshBatches.has(mat))this.meshBatches.set(mat,{position:[],normal:[],uv:[]});const batch=this.meshBatches.get(mat);
  for(const key of ['position','normal','uv']){const a=flat.attributes[key]?.array;if(a)for(const n of a)batch[key].push(n);else for(let i=0;i<flat.attributes.position.count*2;i++)batch.uv.push(0);}
  if(flat!==g)flat.dispose();g.dispose();
 }
 flush(){
  const dummy=new T.Object3D();for(const [mat,items] of this.boxBatches){const m=new T.InstancedMesh(this.unitBox,mat,items.length);items.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z+p.h/2);dummy.rotation.set(0,0,p.angle);dummy.scale.set(p.w,p.d,p.h);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);});m.castShadow=m.receiveShadow=true;m.userData.shared=true;this.group.add(m);}
  for(const [mat,batch] of this.meshBatches){const g=new T.BufferGeometry();for(const key of ['position','normal','uv'])g.setAttribute(key,new T.Float32BufferAttribute(batch[key],key==='uv'?2:3));const mesh=new T.Mesh(g,mat);mesh.castShadow=mesh.receiveShadow=true;this.group.add(mesh);}
  this.boxBatches.clear();this.meshBatches.clear();
 }
 update(input){
  if(!this.renderer){this.pending=input;return;}
  // Acoustic preview/results changes do not rebuild the visual meshes.
  const key=JSON.stringify([input.town.study?.id||'demo',input.town.buildings.map(b=>[b.id,b.floors]),input.elements.filter(e=>['road','tree','trees','bamboo'].includes(e.type)).map(e=>[e.id,e.type,e.enabled,e.x,e.y,e.length,e.width,e.height,e.rotation,e.canopyDiameter,e.path?.length])]);
  if(key===this.key)return;this.key=key;this.pending=null;this.clear();this.group=new T.Group();this.scene.add(this.group);this.boxBatches=new Map();this.meshBatches=new Map();
  const origin=QuietMapGeometry.lngLat(input,{x:0,y:0}),mc=maplibregl.MercatorCoordinate.fromLngLat(origin,0),s=mc.meterInMercatorCoordinateUnits();this.transform=new T.Matrix4().makeTranslation(mc.x,mc.y,mc.z).scale(new T.Vector3(s,s,s));
  this.buildingPlan=QuietMapGeometry.buildingRenderPlan(input.town.buildings);this.buildingPickData=this.buildingPlan.buildings;
  const bounds=QuietModel.extents(input);this.sun.target.position.set(bounds.width/2,bounds.height/2,0);this.sun.position.set(bounds.width/2-500,bounds.height/2-400,850);
  const shadow=new T.Mesh(new T.PlaneGeometry(bounds.width,bounds.height),new T.ShadowMaterial({opacity:.22,depthWrite:false}));shadow.position.set(bounds.width/2,bounds.height/2,.09);shadow.receiveShadow=true;shadow.userData.ownedMaterial=true;this.group.add(shadow);
  let buildings=0;for(const b of this.buildingPlan.buildings){this.building(b);buildings++;}
  const trees=[],cars=[];const rng=random(7639),obstacles=input.town.buildings;
  const clear=p=>p.x>8&&p.y>8&&p.x<bounds.width-8&&p.y<bounds.height-8&&!obstacles.some(b=>p.x>b.x-3&&p.x<b.x+b.w+3&&p.y>b.y-3&&p.y<b.y+b.d+3);
  for(const road of input.elements.filter(e=>e.enabled!==false&&e.type==='road')){
   const path=road.path||QuietModel.endpoints(road);let along=0;
   for(let j=1;j<path.length;j++){
    const a=path[j-1],b=path[j],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<1)continue;const ux=dx/len,uy=dy/len,angle=Math.atan2(dy,dx);
    for(let k=8;k<len;k+=30){for(const side of [-1,1]){const p={x:a.x+ux*k-uy*(road.width/2+3)*side,y:a.y+uy*k+ux*(road.width/2+3)*side};if(clear(p)&&rng()>.15)trees.push({...p,size:3.1+rng()*1.5,height:6+rng()*3});}}
    for(let k=13;k<len;k+=38){if(rng()>.3)cars.push({x:a.x+ux*k-uy*road.width*.23,y:a.y+uy*k+ux*road.width*.23,angle,index:Math.floor(rng()*5)});}
    // A few curbside light poles, kept sparse for a calm readable scene.
    if(len>45&&j%2===1){const k=len*.6,x=a.x+ux*k-uy*(road.width/2+1),y=a.y+uy*k+ux*(road.width/2+1);this.box(x,y,0,.16,.16,6.5,this.dark);this.box(x+uy*.6,y-ux*.6,6.3,.3,1.5,.15,this.trim,angle);}
    along+=len;
   }
  }
  for(const area of input.town.areas||[]){if(area.kind!=='green')continue;const xs=area.points.map(p=>p.x),ys=area.points.map(p=>p.y);let added=0;for(let i=0;i<700&&added<90;i++){const p={x:Math.min(...xs)+rng()*(Math.max(...xs)-Math.min(...xs)),y:Math.min(...ys)+rng()*(Math.max(...ys)-Math.min(...ys))};if(inside(p,area.points)&&clear(p)){trees.push({...p,size:3+rng()*2.2,height:6+rng()*5});added++;}}}
  // New planting uses the actual editor element position and visual height.
  for(const e of input.elements.filter(e=>e.enabled!==false&&['tree','trees','bamboo'].includes(e.type))){const n=e.type==='tree'?1:Math.min(50,Math.ceil(e.length/5)),a=e.rotation*Math.PI/180;for(let i=0;i<n;i++){const t=n===1?0:(i/(n-1)-.5)*e.length;trees.push({x:e.x+Math.cos(a)*t,y:e.y+Math.sin(a)*t,size:e.type==='bamboo'?1.1:e.type==='tree'?(e.canopyDiameter??7.6)/2:Math.min(3.8,e.width/2),height:e.height});}}
  this.addTrees(trees.slice(0,2200));this.addCars(cars.slice(0,700));this.flush();this.stats={buildings,trees:Math.min(trees.length,2200),cars:Math.min(cars.length,700)};
  this.map.triggerRepaint();
 }
 building(b){
  const ring=b.footprint||[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.d},{x:b.x,y:b.y+b.d}];
  const id=hash(b.id),h=QuietMapGeometry.height(b).metres,mat=this.facades[id%this.facades.length],pos=[],uv=[];
  for(let i=0;i<ring.length;i++){const a=ring[i],q=ring[(i+1)%ring.length],len=Math.hypot(q.x-a.x,q.y-a.y),u=len/3.4,v=h/3;
   if(this.buildingPlan?.sharedEdges.has(this.buildingPlan.edgeKey(a,q)+'@'+h))continue;
   pos.push(a.x,a.y,0,q.x,q.y,0,q.x,q.y,h,a.x,a.y,0,q.x,q.y,h,a.x,a.y,h);uv.push(0,0,u,0,u,v,0,0,u,v,0,v);
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();this.geometry(geometry,mat);
  const shape=new T.Shape(ring.map(p=>new T.Vector2(p.x,p.y))),g=new T.ShapeGeometry(shape);const roof=new T.Mesh(g,this.roofs[id%this.roofs.length]);roof.position.z=h;roof.receiveShadow=true;this.group.add(roof);
  // Footprints do not provide porch locations; omit guessed canopies.
 }
 addTrees(points){
  const count=points.length,dummy=new T.Object3D(),leaves=new T.InstancedMesh(this.sphere,new T.MeshLambertMaterial({color:'#ffffff',flatShading:true}),count*3),trunks=new T.InstancedMesh(this.trunk,new T.MeshLambertMaterial({color:'#76634b'}),count),shadows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:this.shadowTexture,transparent:true,depthWrite:false}),count);
  const colors=['#567443','#64854a','#3c6540','#7c9654','#466c3f'];
  points.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.height*.28);dummy.scale.set(1,1,p.height*.55);dummy.rotation.set(0,0,0);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
   for(let k=0;k<3;k++){dummy.position.set(p.x+(k-1)*p.size*.43,p.y+(k===1?.35:-.2)*p.size,p.height*.65+(k===1?.65:0));dummy.scale.set(p.size*.8,p.size*.85,p.height*.34);dummy.rotation.set(i*.7,k*.4,i*.9);dummy.updateMatrix();leaves.setMatrixAt(i*3+k,dummy.matrix);leaves.setColorAt(i*3+k,new T.Color(colors[(i+k)%colors.length]));}
   dummy.position.set(p.x+1.2,p.y+1.2,.12);dummy.rotation.set(0,0,0);dummy.scale.set(p.size*3.8,p.size*3.8,1);dummy.updateMatrix();shadows.setMatrixAt(i,dummy.matrix);
  });leaves.castShadow=true;leaves.receiveShadow=true;trunks.castShadow=true;leaves.instanceMatrix.needsUpdate=true;leaves.userData.shared=trunks.userData.shared=true;leaves.userData.ownedMaterial=trunks.userData.ownedMaterial=shadows.userData.ownedMaterial=true;this.group.add(shadows,trunks,leaves);
 }
 addCars(cars){
  const dummy=new T.Object3D(),body=new T.InstancedMesh(this.unitBox,new T.MeshLambertMaterial({color:'#ffffff'}),cars.length),glass=new T.InstancedMesh(this.unitBox,this.dark,cars.length);
  cars.forEach((p,i)=>{dummy.position.set(p.x,p.y,.67);dummy.scale.set(4.1,1.75,.85);dummy.rotation.set(0,0,p.angle);dummy.updateMatrix();body.setMatrixAt(i,dummy.matrix);body.setColorAt(i,new T.Color(['#ecefe9','#4c6c7e','#b9ab93','#a35242','#7a8586'][p.index]));dummy.position.z=1.26;dummy.scale.set(2.05,1.48,.55);dummy.updateMatrix();glass.setMatrixAt(i,dummy.matrix);});body.castShadow=true;glass.castShadow=true;body.userData.shared=glass.userData.shared=true;body.userData.ownedMaterial=true;this.group.add(body,glass);
 }
 pick(point){
  if(!this.enabled||!this.transform||!this.buildingPickData)return null;
  const canvas=this.map.getCanvas(),inverse=this.camera.projectionMatrixInverse,x=point.x/canvas.clientWidth*2-1,y=1-point.y/canvas.clientHeight*2;
  const origin=new T.Vector3(x,y,-1).applyMatrix4(inverse),far=new T.Vector3(x,y,1).applyMatrix4(inverse),ray=new T.Ray(origin,far.sub(origin).normalize()),hit=new T.Vector3();let selected=null,nearest=Infinity;
  const test=(a,b,c,id)=>{if(ray.intersectTriangle(a,b,c,false,hit)){const distance=hit.distanceToSquared(origin);if(distance<nearest){nearest=distance;selected=id;}}};
  for(const b of this.buildingPickData){const h=QuietMapGeometry.height(b).metres,ring=b.footprint||[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.d},{x:b.x,y:b.y+b.d}],top=ring.map(p=>new T.Vector3(p.x,p.y,h)),bottom=ring.map(p=>new T.Vector3(p.x,p.y,0));
   for(const [i,j,k] of T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(p.x,p.y)),[]))test(top[i],top[j],top[k],b.id);
   for(let i=0;i<ring.length;i++){const j=(i+1)%ring.length;test(bottom[i],bottom[j],top[j],b.id);test(bottom[i],top[j],top[i],b.id);}
  }
  return selected;
 }

 render(gl,args){
  if(!this.enabled||!this.transform||!this.group)return;
  if(this.map.getZoom()<this.MIN_ZOOM)return;
  const matrix=args.defaultProjectionData?.mainMatrix||args;
  this.camera.projectionMatrix=new T.Matrix4().fromArray(matrix).multiply(this.transform);this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  this.renderer.resetState();this.renderer.render(this.scene,this.camera);this.renderer.resetState();
 }
 onRemove(){if(this.heatmapMesh){this.scene.remove(this.heatmapMesh);this.heatmapMesh.geometry.dispose();this.heatmapMesh.material.map.dispose();this.heatmapMesh.material.dispose();}this.map?.off('resize',this.resize);this.clear();this.facades?.forEach(m=>{m.map?.dispose();m.dispose();});this.roofs?.forEach(m=>m.dispose());this.shadowTexture?.dispose();this.renderer?.dispose();}
}
root.QuietNeighborhood3D=QuietNeighborhood3D;
})(window);
