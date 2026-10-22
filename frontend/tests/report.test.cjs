const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/model.js');
const R=require('../public/report.js');
function fixture(){
 const input=M.defaultInput();input.elements.push({...M.defaults('barrier',500,430),id:'barrier',cost:0});
 const point={id:'g0',x:500,y:495,z:1.5,bands:[60,59,58,57,56,55],dBA:61};
 const baseline={id:'base',name:'Baseline',input,results:{modelVersion:M.VERSION,grid:[point],calculatedAt:'2026-10-22T00:00:00Z'}};
 const option=structuredClone(baseline);option.id='option';option.name='<script>alert("x")</script>';option.baselineId='base';option.results.grid[0].dBA=54;
 return {baseline,scenarios:[option],selectedReceiver:{type:'grid',grid:'g0'},selectedSnapshot:'option',draftHasUncalculatedChanges:true};
}
test('readable report uses selected immutable snapshot, exact reduction, bands and quote status',()=>{
 const data=fixture(),before=structuredClone(data),html=R.render(data,M);
 assert.match(html,/7\.00 dB less noise/);assert.match(html,/<td>-7\.00<\/td>/);assert.match(html,/<td>0\.00<\/td>/);assert.doesNotMatch(html,/<td>\+0\.00<\/td>/);assert.match(html,/Change vs baseline/);assert.match(html,/125 Hz/);assert.match(html,/Supplier quote required/);
 assert.match(html,/uncalculated changes/);assert.match(html,/window.print\(\)/);assert.match(html,/@media print/);
 assert.ok(!html.includes('<script>alert'));assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('"footprint"'));
 assert.deepEqual(data,before);
});
test('incompatible model or changed receiver coordinates never produce a claimed reduction',()=>{
 for(const kind of ['version','coordinates']){const data=fixture();if(kind==='version')data.scenarios[0].results.modelVersion='old';else data.scenarios[0].results.grid[0].x=501;
 const html=R.render(data,M);assert.match(html,/Not comparable/);assert.match(html,/no reduction is inferred/);assert.doesNotMatch(html,/7\.00 dB less noise/);}
});
test('scoped API report renders direct receiver results and rejects unsafe source links',()=>{
 const data=fixture(),snapshots=[data.baseline,...data.scenarios].map(r=>({id:r.id,name:r.name,baselineId:'base',modelVersion:M.VERSION,receiver:r.results.grid[0],conditions:r.input.conditions,elements:r.input.elements}));
 const html=R.render({snapshots,baselineId:'base',selectedSnapshot:'option',receiverId:'g0',provenance:{url:'javascript:alert(1)'}},M);
 assert.match(html,/7\.00 dB less noise/);assert.ok(!html.includes('href="javascript:'));assert.match(html,/Precast|Concrete/);
});
