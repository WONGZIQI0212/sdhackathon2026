// Directory reservation check; does not claim application implementation.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'docs/scaffold-manifest.json'),'utf8'));
const missing=manifest.reserved_directories.filter(dir=>!fs.existsSync(path.join(root,dir,'.gitkeep')));
if(missing.length){console.error('Missing reserved directories: '+missing.join(', '));process.exitCode=1;}
else console.log('Scaffold complete: '+manifest.reserved_directories.length+' reserved directories. React/FastAPI implementation remains planned.');
