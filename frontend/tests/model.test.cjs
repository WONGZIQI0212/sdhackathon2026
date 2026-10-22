const test=require('node:test'),assert=require('node:assert/strict'),M=require('../../frontend/public/model.js');
const sourceInput=()=>{const s=M.defaultInput();s.elements=[{...M.defaults('road',500,365),id:'r1',length:1000,volume:1200,cost:0}];return s;};
test('prepared neighborhood has six bands, 380 grid receivers and floor/facade outputs',()=>{const input=sourceInput(),r=M.calculate(input);assert.deepEqual(r.bands,[125,250,500,1000,2000,4000]);assert.equal(r.grid.length,380);const b=input.town.buildings[0];assert.ok(r.receivers[`${b.id}:${b.floors}:east`]);assert.equal(r.grid[0].bands.length,6);});
test('overall is logarithmic A-weighted sum of modeled bands',()=>{const r=M.evaluate(sourceInput(),{x:500,y:465,z:1.5}),expected=M.sum(r.bands.map((v,i)=>v+M.A[i]));assert.ok(Math.abs(r.dBA-expected)<.02);});
test('nearby playground raises receiver exposure and is inactive at night',()=>{const s=sourceInput(),p={x:500,y:495,z:1.5},base=M.evaluate(s,p);s.elements.push({...M.defaults('playground',505,495),id:'p',activity:80});assert.ok(M.evaluate(s,p).dBA>base.dBA+10);s.conditions.period='night';const on=M.evaluate(s,p);s.elements.pop();assert.deepEqual(M.evaluate(s,p),on);});
test('barrier depends on path, synthetic material profile, height and receiver floor',()=>{const s=sourceInput(),p={x:500,y:495,z:1.5},base=M.evaluate(s,p).dBA,b={...M.defaults('barrier',500,430),id:'wall',length:130,height:3};s.elements.push(b);const concrete=M.evaluate(s,p).dBA;assert.ok(concrete<base-3);b.material='timber';assert.ok(M.evaluate(s,p).dBA>concrete);b.height=.5;assert.equal(M.evaluate(s,p).dBA,base);b.height=3;const upper=M.evaluate(s,{...p,z:31.5});s.elements.pop();assert.deepEqual(upper,M.evaluate(s,{...p,z:31.5}));});
test('belt width, planting type and canopy height influence attenuation',()=>{const s=sourceInput(),p={x:500,y:495,z:1.5},base=M.evaluate(s,p).dBA,b={...M.defaults('bamboo',500,430),id:'belt',width:15};s.elements.push(b);const narrow=M.evaluate(s,p).dBA;b.width=60;const wide=M.evaluate(s,p).dBA;assert.ok(narrow<base);assert.ok(wide<narrow);b.type='trees';b.planting='mixed';assert.ok(M.evaluate(s,p).dBA>wide);b.height=.5;assert.equal(M.evaluate(s,p).dBA,base);});
test('traffic, wind direction, facade, additional road and cost respond',()=>{const s=sourceInput(),p={x:500,y:565,z:1.5};const base=M.evaluate(s,p).dBA;s.conditions.traffic=50;assert.ok(M.evaluate(s,p).dBA<base);s.conditions.traffic=100;s.conditions.windStrength=5;s.conditions.windDirection=0;const down=M.evaluate(s,p).dBA;s.conditions.windDirection=180;assert.ok(down>M.evaluate(s,p).dBA+3);s.conditions.windStrength=0;assert.ok(M.evaluate(s,{...p,facade:'south'}).dBA<M.evaluate(s,{...p,facade:'north'}).dBA);s.elements.push({...M.defaults('road',500,550),id:'extra',cost:25000});assert.ok(M.evaluate(s,p).dBA>base);assert.equal(M.calculate(s).cost,25000);});
test('invalid properties, nonfinite values and duplicate identifiers rejected',()=>{const s=sourceInput();s.elements[0].height=-2;assert.throws(()=>M.validate(s));s.elements[0].height=3;s.elements.push({...s.elements[0]});assert.throws(()=>M.validate(s));s.elements.pop();s.conditions.windStrength=NaN;assert.throws(()=>M.validate(s));});

test('narrow tree interception is detected along long sound paths and vanishes outside the path',()=>{
 const input=M.defaultInput();input.elements=[{...M.defaults('playground',100,475),id:'source',activity:90}];const p={x:900,y:475,z:1.5},before=M.evaluate(input,p).dBA,tree={...M.defaults('tree',507,475),id:'tree'};input.elements.push(tree);assert.ok(M.evaluate(input,p).dBA<before);tree.y=500;assert.equal(M.evaluate(input,p).dBA,before);tree.y=475;tree.height=.5;assert.equal(M.evaluate(input,p).dBA,before);
});

test('new studies start with a calculated 40-50 dB(A) heatmap and added sources can exceed it',()=>{
 for(const id of ['demo','elmina-central-park']){const input=M.studyInput(id),axes=M.surfaceAxes(input);assert.equal(input.conditions.ambient,40);M.validate(input);for(const y of axes.ys)for(const x of axes.xs){const value=M.evaluate(input,{x,y,z:1.5}).dBA;assert.ok(value>=40&&value<=50,id+' at '+x+','+y+': '+value);}const source={...M.defaults('playground',500,475),id:'new-source'};input.elements.push(source);assert.ok(M.evaluate(input,{x:500,y:475,z:1.5}).dBA>50);}
});
test('background noise is editable while legacy inputs retain their previous ambient spectrum',()=>{
 const input=M.defaultInput();input.elements=[];assert.equal(M.evaluate(input,{x:500,y:475,z:1.5}).dBA,40);input.conditions.ambient=45;assert.equal(M.evaluate(M.validate(input),{x:500,y:475,z:1.5}).dBA,45);delete input.conditions.ambient;const legacy=M.validate(input);assert.equal(legacy.conditions.ambient,undefined);assert.equal(M.evaluate(legacy,{x:500,y:475,z:1.5}).dBA,Math.round(M.BACKGROUND_DBA*100)/100);input.conditions.ambient=81;assert.throws(()=>M.validate(input),/Background noise/);
});

test('traffic scales only road sound while ambient and playground energy stay fixed',()=>{
 const input=sourceInput(),p={x:500,y:400,z:1.5};input.conditions.ambient=0;
 const original=M.evaluate(input,p).dBA;
 for(const traffic of [125,150,200,250]){input.conditions.traffic=traffic;const result=M.evaluate(M.validate(input),p);assert.ok(Math.abs(result.dBA-original*traffic/100)<.03);assert.ok(Math.abs(result.dBA-M.sum(result.bands.map((v,k)=>v+M.A[k])))<.03);}
 input.conditions.traffic=255;assert.throws(()=>M.validate(input),/Traffic multiplier/);
 input.conditions.traffic=0;input.conditions.ambient=40;assert.equal(M.evaluate(input,p).dBA,40);
 input.elements.push({...M.defaults('playground',500,410),id:'play',activity:80});
 for(const traffic of [0,50,100,250]){
  input.conditions.traffic=traffic;
  const mixed=M.evaluate(input,p),roads=M.evaluate({...input,conditions:{...input.conditions,ambient:0},elements:input.elements.filter(e=>e.type==='road')},p),other=M.evaluate({...input,elements:input.elements.filter(e=>e.type!=='road')},p);
  if(traffic>0)assert.ok(Math.abs(mixed.dBA-M.sum([roads.dBA,other.dBA]))<.03);
  else assert.deepEqual(mixed,other);
 }
 input.elements=input.elements.filter(e=>e.type!=='road');input.conditions.traffic=0;const unchanged=M.evaluate(input,p);input.conditions.traffic=250;assert.deepEqual(M.evaluate(input,p),unchanged);
});
