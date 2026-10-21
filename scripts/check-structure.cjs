// Check the active source layout. This is not a runtime or feature-readiness test.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'docs/project-structure.json'),'utf8'));
const missing=[];
for(const directory of manifest.required_directories){const target=path.join(root,directory);if(!fs.existsSync(target)||!fs.statSync(target).isDirectory())missing.push(directory+'/');}
for(const file of manifest.required_files){const target=path.join(root,file);if(!fs.existsSync(target)||!fs.statSync(target).isFile())missing.push(file);}
if(missing.length){console.error('Missing project paths:\n'+missing.join('\n'));process.exitCode=1;}
else console.log('Project structure verified: '+manifest.required_directories.length+' directories and '+manifest.required_files.length+' source/configuration files.');
