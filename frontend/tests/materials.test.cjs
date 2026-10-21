const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/model.js');

test('three synthetic material comparisons preserve geometry and keep unquoted prices separate', () => {
  const input = M.defaultInput();
  input.elements.push({...M.defaults('barrier', 500, 430), id: 'wall', cost: 12345});
  const before = structuredClone(input), point = {id:'g0', x:500, y:495, z:1.5};
  const rows = M.compareBarrierMaterials(input, 'wall', point);
  assert.deepEqual(input, before);
  assert.deepEqual(rows.map(r => r.material), ['concrete', 'absorptive', 'acrylic']);
  assert.deepEqual(rows.map(r => [r.rating.metric, r.rating.value]), [['DLR',46],['STC',30],['Rw',33]]);
  for (const row of rows) {
    assert.equal(row.cost, null);
    assert.equal(row.price, null);
    assert.ok(Number.isFinite(row.level));
    assert.ok(Number.isFinite(row.reduction));
    assert.equal(row.simulationStatus, 'synthetic');
    assert.deepEqual(row.geometry, rows[0].geometry);
    assert.deepEqual(row.receiver, point);
    assert.match(row.source, /^https:\/\//);
    assert.ok(row.specification.length > 0);
  }
  assert.equal(rows.filter(r => r.current).length, 1);
  assert.match(rows[1].specification, /temporary/);
  assert.equal(M.barrierCost(input.elements.at(-1)), null);
  assert.equal(M.defaults('barrier').cost, 0);
  rows[0].rating.value = 0;
  assert.equal(M.BARRIER_PRODUCTS.concrete.rating.value, 46);
});

test('synthetic material profiles change blocked receiver levels without mutating the study', () => {
  const input = M.defaultInput(), point = {x:500,y:495,z:1.5};
  input.elements = [{...M.defaults('road',500,365),id:'road',volume:1200,cost:0},
    {...M.defaults('barrier',500,430),id:'wall'}];
  const before=structuredClone(input),rows=M.compareBarrierMaterials(input,'wall',point);
  assert.deepEqual(input,before);
  assert.ok(rows[0].level < rows[1].level);
  assert.ok(rows[1].level < rows[2].level);
  assert.ok(rows[0].reduction > rows[1].reduction);
  assert.ok(rows[1].reduction > rows[2].reduction);
  for(const row of rows){input.elements[1].material=row.material;assert.equal(M.evaluate(M.validate(input),point).dBA,row.level);}
  assert.equal(M.compareBarrierMaterials(input,'missing',point).length,0);
  input.elements[1].enabled=false;
  assert.equal(M.compareBarrierMaterials(input,'wall',point).length,3);
  assert.equal(M.compareBarrierMaterials(input,'wall',point).every(row=>row.reduction===0),true);
  input.elements[1].enabled=true;input.elements[1].x=100;
  assert.equal(M.compareBarrierMaterials(input,'wall',point).every(row=>row.reduction===0),true);
});

test('synthetic band attenuation respects geometry and caps without changing product ratings',()=>{
  for(const [material,cap] of [['concrete',15],['absorptive',12],['acrylic',10]]){
    assert.equal(M.barrierBandAttenuation(material,0,3),0);
    assert.equal(M.barrierBandAttenuation(material,-1,3),0);
    assert.equal(M.barrierBandAttenuation(material,1000,5),cap);
    assert.ok(M.barrierBandAttenuation(material,1,2)<M.barrierBandAttenuation(material,3,2));
  }
});

test('comparison table labels simulated effects and keeps product ratings separate', () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('../public/app.js'),'utf8');
  const start = source.indexOf('function renderMaterialComparison(){');
  const end = source.indexOf('\n}\n',start) + 3;
  const draft = M.defaultInput();
  draft.elements.push({...M.defaults('barrier',500,430),id:'wall'});
  const target = {innerHTML:''};
  const context = {M,draft,selectedElement:'wall',receiver:{grid:'g0'},fmt:v=>v.toFixed(1),
    $:()=>target,esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')};
  vm.createContext(context);
  vm.runInContext(source.slice(start,end)+'\nrenderMaterialComparison();',context);
  assert.match(target.innerHTML,/DLR 46 dB/);
  assert.match(target.innerHTML,/STC 30/);
  assert.match(target.innerHTML,/Rw 33 dB/);
  assert.equal((target.innerHTML.match(/Quote required/g)||[]).length,3);
  assert.equal((target.innerHTML.match(/rel="noopener noreferrer"/g)||[]).length,4);
  assert.match(target.innerHTML,/Synthetic material simulation/);
  assert.match(target.innerHTML,/Simulated effect/);
  assert.match(target.innerHTML,/not used as simulation inputs/);
  assert.doesNotMatch(target.innerHTML,/RM 220|RM 320|RM 380/);
});
