const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Client=require('../public/backend-client.js');
const source=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
function harness(){
 const handlers={},requests=[],errors=[],saved={name:'Saved',elements:[]},document={visibilityState:'visible',addEventListener(type,fn){handlers[type]=fn;}};
 const context={QuietBackendClient:Client,document,addEventListener(type,fn){handlers[type]=fn;},$:()=>null,FormData:class{constructor(form){return form.values;}},selectedElement:null,
  draft:structuredClone(saved),project:{draft:structuredClone(saved)},pendingDraftSaves:0,connected:true,draftTimer:null,saveQueue:Promise.resolve(),clone:structuredClone,clearTimeout(){},setTimeout(){},renderImportState(){},showError(message){errors.push(message);},
  request(path,method,body){return new Promise((resolve,reject)=>requests.push({input:body.input,resolve:()=>resolve({revision:1,draft:body.input}),reject}));}};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function hasUnsavedDraft()'),source.indexOf('function change()')),context);
 const unload=()=>{let prevented=false;const event={preventDefault(){prevented=true;}};handlers.beforeunload(event);return prevented;};
 return {context,handlers,requests,errors,unload};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('clean draft leaves without prompting; immediate reload flushes and protects unsaved changes',async()=>{
 const h=harness();assert.equal(h.unload(),false);assert.equal(h.requests.length,0);
 h.context.draft.name='Edited';assert.equal(h.unload(),true);await tick();assert.equal(h.requests[0].input.name,'Edited');
 h.requests[0].resolve();await h.context.saveQueue;assert.equal(h.unload(),false);
});
test('backgrounding flushes the debounce and failed saves remain protected',async()=>{
 const h=harness();h.context.draft.name='Edited';h.context.document.visibilityState='hidden';h.handlers.visibilitychange();await tick();
 h.requests[0].reject(Error('Offline'));await h.context.saveQueue.catch(()=>{});assert.equal(h.context.hasUnsavedDraft(),true);assert.match(h.errors[0],/Offline/);
});
test('an older save cannot mark a newer edit as saved; pending writes protect reverted changes',async()=>{
 const h=harness();h.context.draft.name='First';const first=h.context.persistDraft();await tick();
 h.context.draft.name='Second';h.requests[0].resolve();await first;assert.equal(h.context.hasUnsavedDraft(),true);
 const second=h.context.persistDraft();await tick();h.context.draft.name='First';
 assert.equal(h.context.hasUnsavedDraft(),true,'pending write matters even when draft matches last acknowledgement');
 h.requests[1].resolve();await second;assert.equal(h.context.hasUnsavedDraft(),true);
 const final=h.context.persistDraft();await tick();h.requests[2].resolve();await final;assert.equal(h.context.hasUnsavedDraft(),false);
});
test('unapplied element form edits trigger the leave warning without silently applying them',()=>{
 const h=harness();h.context.draft.elements=[];h.context.project.draft.elements=[];
 const element={id:'tree',name:'Tree'};h.context.draft.elements.push(element);h.context.project.draft.elements.push({...element});h.context.selectedElement='tree';
 h.context.$=()=>({values:[['name','Tree']]});assert.equal(h.unload(),false);
 h.context.$=()=>({values:[['name','New tree']]});assert.equal(h.unload(),true);assert.equal(element.name,'Tree');
});
