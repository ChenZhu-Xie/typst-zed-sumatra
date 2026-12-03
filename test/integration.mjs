import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {run,sleep} from '../src/core.mjs';
import {resolve,forward,viewerArgs} from '../src/cli.mjs';
const repo=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const config=read(path.resolve(repo,process.argv[2]||'demo.local.json'));
const dir=fs.mkdtempSync(path.join(repo,'.runtime','integration-'));
config.root=path.join(dir,'source space');fs.cpSync(path.join(repo,'examples'),config.root,{recursive:true});
config.input=path.join(config.root,'main.typ');config.output=path.join(dir,'output','main.pdf');
const cfg=path.join(dir,'config.local.json');fs.writeFileSync(cfg,JSON.stringify(config));
const meta=config.output.replace('.pdf','.sync.json');
const rec=config.output.replace('.pdf','.records.local.json');
const child=spawn(process.execPath,[path.join(repo,'src/cli.mjs'),'watch',cfg],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
async function status(){const m=read(meta);return (await fetch(`http://127.0.0.1:${m.port}/status`,{headers:{Authorization:`Bearer ${m.token}`}})).json();}
async function waitFor(fn){const end=Date.now()+100000;while(Date.now()<end){try{if(await fn())return;}catch{}await sleep(100);}throw Error('Timeout\n'+logs);}
try {
 await waitFor(async()=> (await status()).ready);
 const records=read(rec), alpha=records.find(p=>p.text==='AlphaMarker'), beta=records.find(p=>p.text==='BetaMarker');
 // Real SyncTeX parser takes PDF coordinates and returns the bridge record.
 const parsed=await run('synctex',['edit','-o',`${beta.page_no}:${beta.x}:${beta.y}:${config.output}`],{windowsHide:true});
 assert.match(parsed.stdout,new RegExp(`Line:${beta.id}\\b`));
 const a=await resolve(meta,alpha.id), b=await resolve(meta,beta.id);
 assert.equal(a.line,5);assert.equal(path.basename(a.filepath),'main.typ');
 assert.equal(b.line,1);assert.equal(path.basename(b.filepath),'章节 空格.typ');
 const fa=await forward(meta,a.filepath,a.line,a.column), fb=await forward(meta,b.filepath,b.line,b.column);
 assert.equal(fa.page_no,alpha.page_no);assert.equal(fb.page_no,beta.page_no);
 assert.ok(Math.hypot(fb.x-beta.x,fb.y-beta.y)<100);
 const view=await run('synctex',['view','-i',`${fb.id}:1:${meta}`,'-o',config.output],{windowsHide:true});
 assert.match(view.stdout,new RegExp(`Page:${beta.page_no}\\b`));
 assert.ok(viewerArgs({sumatraProfile:'profile space'},fb).includes(String(fb.id)));
 console.log('PASS forward main/include locations and real SyncTeX viewer lookup');
 console.log('PASS real PDF + SyncTeX + Tinymist: main source and Unicode/spaced include');
 const m=read(meta);
 const unauth=await fetch(`http://127.0.0.1:${m.port}/resolve`,{method:'POST',body:JSON.stringify({id:alpha.id})});assert.equal(unauth.status,403);
 console.log('PASS unauthenticated request rejected');
 const sendForward=payload=>fetch(`http://127.0.0.1:${m.port}/forward`,{method:'POST',headers:{Authorization:`Bearer ${m.token}`,'Content-Type':'application/json'},body:JSON.stringify(payload)}).then(r=>r.json());
 const old={...a,requestId:'old',register:true};
 const newer={...b,requestId:'new',register:true};
 const pending=sendForward(old);
 await sleep(50);
 const latest=sendForward(newer);
 assert.equal((await pending).superseded,true);
 assert.equal((await latest).page_no,beta.page_no);
 assert.equal((await sendForward({...old,register:false})).superseded,true);
 console.log('PASS newest cursor wins; old retry cannot reclaim priority');
 const original=fs.readFileSync(config.input,'utf8');fs.writeFileSync(config.input,'\n\n'+original);
 await assert.rejects(resolve(meta,alpha.id));
 const afterSave=await forward(meta,config.input,7,1); assert.equal(afterSave.page_no,alpha.page_no);
 await waitFor(async()=> (await status()).ready && read(rec)[0].id>records.at(-1).id);
 const fresh=read(rec).find(p=>p.text==='AlphaMarker');assert.equal((await resolve(meta,fresh.id)).line,7);
 await assert.rejects(resolve(meta,alpha.id));
 console.log('PASS source edits rebuild correctly; old viewer IDs rejected');
 fs.writeFileSync(config.input,'#let broken = (');
 await waitFor(async()=>!!(await status()).error);
 await assert.rejects(resolve(meta,fresh.id));
 assert.ok(fs.existsSync(config.output));
 fs.writeFileSync(config.input,original);
 await waitFor(async()=>(await status()).ready);
 assert.equal((await resolve(meta,read(rec).find(p=>p.text==='AlphaMarker').id)).line,5);
 console.log('PASS compile error preserves PDF and blocks jumps; recovery succeeds');
} finally {
 // Kill only this test-owned process tree on Windows; fixtures remain for review.
 if(process.platform==='win32')await run('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 else child.kill();
}
