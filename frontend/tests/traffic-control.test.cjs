const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('../public/model.js');
test('traffic feedback shows the actual nonnegative level including when roads are off',()=>{
 const source=fs.readFileSync(require.resolve('../public/app.js'),'utf8'),start=source.indexOf('function renderTrafficImpact()'),end=source.indexOf('function receiverName()',start),nodes=new Map();
 const draft=M.defaultInput();draft.elements=[{...M.defaults('road',500,365),id:'road',volume:1200}];
 const context={M,draft,receiver:{grid:'g0'},busy:false,fmt:v=>v.toFixed(1),receiverName:()=> 'Grid receiver G0',document:{querySelectorAll:()=>[]},$:id=>{if(!nodes.has(id))nodes.set(id,{style:{}});return nodes.get(id);}};
 vm.createContext(context);vm.runInContext(source.slice(start,end),context);
 context.renderTrafficImpact();assert.equal(nodes.get('trafficEffect').textContent,M.evaluate(draft,M.receiverPoint(draft,'g0')).dBA.toFixed(1)+' dB(A)');
 draft.conditions.traffic=250;context.renderTrafficImpact();assert.match(nodes.get('trafficEffect').textContent,/^\d/);assert.match(nodes.get('trafficValue').textContent,/250%/);
 draft.conditions.traffic=0;context.renderTrafficImpact();assert.equal(nodes.get('trafficEffect').textContent,'40.0 dB(A)');assert.match(nodes.get('trafficEstimate').textContent,/road traffic off/);
});
test('traffic UI caps at 250 percent and omits the unwanted explanatory line',()=>{const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');assert.match(html,/id="traffic"[^>]*max="250"/);assert.doesNotMatch(html,/trafficEffectLabel|Noise change at selected receiver|data-traffic="(?:500|1000)"/);});
