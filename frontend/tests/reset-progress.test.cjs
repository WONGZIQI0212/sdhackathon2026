const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
function harness(){
 const nodes=new Map(),calls=[],errors=[],toasts=[];
 const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',open:false,style:{setProperty(){}},close(){this.open=false;}});return nodes.get(id);};
 let releaseReset,rejectReset,releasePreview,rejectPreview;
 const reset=new Promise((resolve,reject)=>{releaseReset=resolve;rejectReset=reject;}),preview=new Promise((resolve,reject)=>{releasePreview=resolve;rejectPreview=reject;});
 const context={busy:false,liveGeneration:0,liveTimer:null,backgroundController:null,backgroundWork:null,clearTimeout,setTimeout,requestAnimationFrame:fn=>fn(),
  draft:{studyId:'demo',town:{},name:'Old'},project:{baseline:{}},clone:structuredClone,preview:{id:'old'},activeId:'old',selectedElement:'old',groupSelection:{town:'old',mitigation:'old'},groupTools:{town:'road',mitigation:'tree'},tool:'road',receiver:{floor:4},
  $:node,document:{querySelector:()=>({setAttribute(){}})},modal(){node('modal').open=true;},applyEditor:()=>true,persistDraft:async()=>{},refresh(){},syncConditions(){},syncReceivers(){},renderElements(){},setMode(){},city:{reset(){}},
  showError(message){errors.push(message);},toast(message){toasts.push(message);},
  request(path,method,body){calls.push({path,method,body});return path==='reset'?reset:preview;}};
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('const loadingJobs='),source.indexOf("$('calculateBaseline').onclick")),context);
 vm.runInContext(source.slice(source.indexOf('async function resetStudy('),source.indexOf("$('newStudy').onclick")),context);
 const progress=percent=>vm.runInContext(`updateLoading([...loadingJobs.keys()].at(-1),${percent})`,context);
 return {context,node,calls,errors,toasts,progress,releaseReset,rejectReset,releasePreview,rejectPreview};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));

test('confirmed reset exposes loading immediately and keeps it visible until the new heatmap finishes',async()=>{
 const h=harness();h.context.chooseStudy();assert.equal(h.node('modal').open,true);assert.equal(h.calls.length,0);
 const running=h.node('confirmReset').onclick();assert.equal(h.node('modal').open,false);assert.equal(h.node('calculationLoading').hidden,false);assert.equal(h.node('calculationLoadingText').textContent,'Resetting study...');
 await tick();assert.equal(h.calls[0].path,'reset');h.node('confirmReset').onclick();assert.equal(h.calls.length,1,'double clicks cannot start another reset');
 h.releaseReset({draft:{studyId:'demo',name:'New',town:{}},baseline:null,scenarios:[]});await tick();
 assert.equal(h.calls[1].path,'preview');assert.equal(h.calls[1].body.input.name,'New');assert.equal(h.context.busy,true);assert.equal(h.node('calculationLoadingText').textContent,'Calculating starting heatmap...');
 h.progress(35);assert.equal(h.node('calculationPercent').textContent,'35%');h.progress(79);assert.equal(h.node('calculationProgress').value,79);
 const finalProgress=[];Object.defineProperty(h.node('calculationProgress'),'value',{set:value=>finalProgress.push(value)});
 h.releasePreview({id:'new-preview'});await running;
 assert.equal(h.context.activeId,'preview');assert.equal(h.context.preview.id,'new-preview');assert.ok(finalProgress.includes(100));assert.equal(h.node('calculationLoading').hidden,true);assert.equal(h.context.busy,false);assert.equal(h.errors.length,0);assert.equal(h.toasts.length,1);
});
for(const phase of ['reset','preview'])test(phase+' failure clears loading and reports the correct outcome',async()=>{
 const h=harness();h.context.chooseStudy();const running=h.node('confirmReset').onclick();await tick();
 if(phase==='reset')h.rejectReset(Error('Server unavailable'));
 else{h.releaseReset({draft:{studyId:'demo',town:{}},baseline:null,scenarios:[]});await tick();h.rejectPreview(Error('Calculation failed'));}
 await running;assert.equal(h.node('calculationLoading').hidden,true);assert.equal(h.context.busy,false);
 assert.equal(h.errors.length,1);assert.equal(h.toasts.length,1,'only the error toast is shown');
 if(phase==='preview')assert.match(h.errors[0],/Study reset, but the starting heatmap/);else assert.equal(h.calls.length,1);
});
