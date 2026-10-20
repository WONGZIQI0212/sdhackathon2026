import '../dist/elmina.js';
import '../dist/model.js';
const M=globalThis.QuietModel;
export const emptyProject=(studyId='elmina-central-park')=>({revision:0,baseline:null,scenarios:[],draft:M.studyInput(studyId)});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
export async function api(request,storage){
 const path=new URL(request.url).pathname,method=request.method;
 try{
 if(path==='/api/health')return json({ok:true,model:M.VERSION,storage:storage.kind});
 if(path==='/api/studies'&&method==='GET')return json(M.studyCatalog());
 let project=await storage.read()||emptyProject();
 if(method==='GET'&&path==='/api/project')return json(project);
 if(method==='GET'&&path==='/api/report')return json({title:'QuietSense planning report',limitations:'Screening estimates using synthetic source spectra and assumed or user-entered traffic. Elmina geometry is community-mapped OpenStreetMap data; floor counts may be assumed. Not a certified acoustic assessment. Six octave-band levels are unweighted dB. dB(A) combines those six bands with A-weighting only. No field calibration, reflections, diffraction solver, CFD or room acoustics. Cost values are editable assumptions, not quotations. Wind is a directional sensitivity adjustment.',...project});
 if(!['POST','DELETE'].includes(method))return json({error:'Not found'},404);
 const body=method==='DELETE'?{}:await request.json();
 const validateInput=()=>{const input=M.validate(body.input);if(project.baseline&&(input.studyId||'demo')!==(project.baseline.input.studyId||'demo'))throw Error('Start a new study before changing the study area');return input;};
 const save=async()=>{const revision=project.revision;project.revision++;await storage.write(project,revision);return json(project);};
 if(path==='/api/open-study'&&method==='POST'){
 const studyId=body.studyId||'elmina-central-park';M.studyInput(studyId);
 const currentId=project.draft.studyId||'demo';if(studyId===currentId)return json(project);
 const {archivedStudies={},...current}=project;
 archivedStudies[currentId]=structuredClone(current);
 project={...(archivedStudies[studyId]||emptyProject(studyId)),revision:project.revision,archivedStudies};return await save();}
 if(path==='/api/draft'&&method==='POST'){project.draft=validateInput();return await save();}
 if(path==='/api/baseline'&&method==='POST'){
 if(project.baseline)return json({error:'Baseline is locked. Start a new study to create a different baseline.'},409);
 const input=validateInput();project.baseline={id:crypto.randomUUID(),name:'Saved baseline',input,results:M.calculate(input),createdAt:new Date().toISOString()};project.draft=input;return await save();}
 if(path==='/api/preview'&&method==='POST'){if(!project.baseline)return json({error:'Calculate a baseline first'},409);const input=validateInput();return json({id:'preview',name:input.name,input,results:M.calculate(input),baselineId:project.baseline.id});}
 if(path==='/api/scenarios'&&method==='POST'){
 if(!project.baseline)return json({error:'Calculate a baseline first'},409);if(body.baselineId!==project.baseline.id)return json({error:'Baseline changed. Reload the study.'},409);if(project.scenarios.length>=3)return json({error:'Three scenarios already saved. Remove one before saving another.'},409);
 const input=validateInput();const record={id:crypto.randomUUID(),baselineId:project.baseline.id,name:input.name,input,results:M.calculate(input),createdAt:new Date().toISOString()};project.scenarios.push(record);project.draft=input;return await save();}
 if(path.startsWith('/api/scenarios/')&&method==='DELETE'){const id=path.slice('/api/scenarios/'.length);if(!project.scenarios.some(s=>s.id===id))return json({error:'Scenario not found'},404);project.scenarios=project.scenarios.filter(s=>s.id!==id);return await save();}
 if(path==='/api/reset'&&method==='POST'){if(body.confirm!=='NEW STUDY')return json({error:'Explicit new-study confirmation required'},400);project={...emptyProject(body.studyId||'elmina-central-park'),revision:project.revision,...(project.archivedStudies?{archivedStudies:project.archivedStudies}:{})};return await save();}
 return json({error:'Not found'},404);
 }catch(err){return json({error:err.message||'Calculation failed'},err.status||400);}
}
