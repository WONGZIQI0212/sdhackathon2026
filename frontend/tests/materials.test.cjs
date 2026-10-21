const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/model.js');

test('material comparison isolates one barrier and preserves the draft', () => {
  const input = M.defaultInput();
  input.elements = [{...M.defaults('road', 500, 365), id: 'road', volume: 1200, cost: 0},
    {...M.defaults('barrier', 500, 430), id: 'wall', cost: 12345}];
  const before = structuredClone(input), point = {x: 500, y: 495, z: 1.5};
  const rows = M.compareBarrierMaterials(input, 'wall', point);
  assert.equal(rows.length, 5);
  assert.deepEqual(input, before);
  assert.equal(rows.find(r => r.current).cost, 12345);
  assert.equal(rows.find(r => r.current).level, M.evaluate(M.validate(input), point).dBA);
  const unblocked = M.evaluate({...input, elements: [input.elements[0]]}, point).dBA;
  for (const row of rows) {
    assert.ok(row.reduction > 0);
    assert.equal(row.reduction, unblocked - row.level);
    assert.ok(Number.isFinite(row.cost));
  }
  assert.ok(rows.find(r => r.material === 'absorptive').reduction > rows.find(r => r.material === 'timber').reduction);
  for (const material of ['steel', 'acrylic']) {
    const barrier = {...input.elements[1], material};
    assert.equal(M.barrierCost({...barrier, length: barrier.length * 2}), M.barrierCost(barrier) * 2);
    assert.equal(rows.find(r => r.material === material).cost, M.barrierCost(barrier));
    assert.equal(M.validate({...input, elements: [barrier]}).elements[0].material, material);
  }
});

test('disabled and out-of-path barriers do not promise a material benefit', () => {
  const input = M.defaultInput(), point = {x: 500, y: 495, z: 1.5};
  input.elements.push({...M.defaults('barrier', 100, 800), id: 'wall', length: 20});
  assert.ok(M.compareBarrierMaterials(input, 'wall', point).every(r => r.reduction === 0));
  input.elements.at(-1).enabled = false;
  assert.deepEqual(M.compareBarrierMaterials(input, 'wall', point), []);
});
