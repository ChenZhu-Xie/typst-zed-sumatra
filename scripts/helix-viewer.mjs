import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const runtime=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../.runtime/helix-viewer');
const key=file=>crypto.createHash('sha256').update(path.resolve(file).toLowerCase()).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function ready(record, source) {
  try {
    const stat=fs.statSync(source), pdf=fs.statSync(record.pdf);
    const sync=[record.pdf.replace(/\.pdf$/i,'.synctex.gz'),record.pdf.replace(/\.pdf$/i,'.synctex')].some(p=>fs.existsSync(p));
    return sync && pdf.mtimeMs>=stat.mtimeMs && record.sourceHash===crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  } catch {return false;}
}
async function main([mode,...args]) {
 fs.mkdirSync(runtime,{recursive:true});
 if(mode==='record') {
  const [pdf,source]=args;
  if(!pdf||!source)throw Error('Missing PDF/source');
  const record={pdf:path.resolve(pdf),sourceHash:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex')};
  const dest=path.join(runtime,key(source)+'.json'),temp=dest+'.'+process.pid;
  fs.writeFileSync(temp,JSON.stringify(record));fs.renameSync(temp,dest);return;
 }
 if(mode!=='jump')throw Error('Expected record or jump');
 const [source,line]=args;
 if(!source||path.extname(source).toLowerCase()!=='.tex')throw Error('Save and jump requires a .tex file');
 if(!Number.isInteger(Number(line))||Number(line)<1)throw Error('Invalid source line');
 const dest=path.join(runtime,key(source)+'.json');
 // Let Helix finish its asynchronous write before testing the compiled result.
 await sleep(500);
 for(let i=0;i<240;i++) {
  let record;try{record=JSON.parse(fs.readFileSync(dest,'utf8'));}catch{}
  if(record&&ready(record,source)) {
   const exe=path.resolve(runtime,'../ViewerBridge.exe');
   await new Promise((resolve,reject)=>{
    const p=spawn(exe,['E:/Scoop/apps/sumatrapdf/current/SumatraPDF.exe','E:/Scoop/apps/sumatrapdf/current','-forward-search',path.resolve(source),line,record.pdf],{windowsHide:true,stdio:'ignore'});
    p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error('Viewer bridge failed')));
   }); return;
  }
  await sleep(500);
 }
 throw Error('No current compiled PDF: check Texlab/LaTeX build errors, then save again');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
