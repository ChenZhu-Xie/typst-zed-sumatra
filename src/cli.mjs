import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {run,sleep,fingerprint,syncMap,zedArgs,zedTaskColumn,recordDistance} from './core.mjs';
import {Mapper} from './mapper.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
export async function watch(config) {
  for(const key of ['root','input','output','tinymist','python','pdftotext','zed'])if(!config[key])throw Error(`Missing config: ${key}`);
  for(const key of ['root','input','output'])config[key]=path.resolve(config[key]);
  if(!config.output.toLowerCase().endsWith('.pdf'))throw Error('Output must end in .pdf');
  const version=(await run(config.tinymist,['--version'],{windowsHide:true})).stdout;
  if(!/v0\.(14\.20|15\.12)\b/.test(version))throw Error('Supported Tinymist versions: v0.14.20, v0.15.12');
  const sourceFingerprint=()=>fingerprint(config.root,config.ignorePaths||[]);
  fs.mkdirSync(path.dirname(config.output),{recursive:true});
  const meta=config.output.replace(/\.pdf$/i,'.sync.json');
  const lock=meta+'.lock';
  let fd;
  try {fd=fs.openSync(lock,'wx');}catch{throw Error(`Another bridge owns this output, or stale lock exists: ${lock}`);}
  fs.writeSync(fd,String(process.pid));fs.closeSync(fd);
  const token=crypto.randomBytes(32).toString('hex');
  let mapper=null, records=new Map(), ready=false, building=false, lastHash='', error=null, next=1, queue=Promise.resolve(), stopping=false;
  // Persist the counter: cached viewer records from previous generations must never resolve to new text.
  if(fs.existsSync(meta)){try{next=read(meta).nextRecord||1;}catch{}}
  let metadata, latestForward=null, forwardAt=0;
  const saveMeta=()=>fs.writeFileSync(meta,JSON.stringify({...metadata,nextRecord:next},null,2));
  const check=()=>{if(!ready||building)throw Error(error||'PDF/source map is not ready');if(sourceFingerprint()!==lastHash)throw Error('Source changed; save and wait for rebuild');};
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');
    const reply=(status,value)=>{res.writeHead(status);res.end(JSON.stringify(value));};
    if(req.headers.authorization!==`Bearer ${token}`)return reply(403,{error:'Unauthorized'});
    if(req.method==='POST'&&req.url==='/shutdown'){reply(200,{stopped:true});setTimeout(()=>stop(),20);return;}
    if(req.method==='GET'&&req.url==='/status')return reply(200,{ready,building,error,records:records.size,pdf:config.output});
    if(req.method!=='POST'||!['/resolve','/forward'].includes(req.url))return reply(404,{error:'Not found'});
    try {
      let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)throw Error('Request too large');}
      const payload=JSON.parse(body), {id}=payload;
      const forward=req.url==='/forward';
      if(forward) { zedArgs(payload); if(!payload.filepath.endsWith('.typ'))throw Error('Expected a Typst file'); }
      else if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid record');
      if(forward && payload.requestId && payload.register) {latestForward=payload.requestId;forwardAt=Date.now();}
      const superseded=()=>forward && payload.requestId && payload.requestId!==latestForward;
      if(superseded())return reply(200,{superseded:true});
      const task=queue.then(async()=>{
        if(forward && payload.requestId)await sleep(Math.max(0,250-(Date.now()-forwardAt)));
        if(superseded())return {superseded:true};
        check(); const point=forward?payload:records.get(id);if(!point)throw Error('Stale PDF record; reload PDF and retry');
        const active=mapper;
        // Tinymist v0.14.20 resolves the boundary before a line to the preceding newline.
        // Move inside its first character when that line contains visible source text.
        if(forward&&point.column===1) {
          const text=fs.readFileSync(point.filepath,'utf8').split(/\r?\n/)[point.line-1];
          if(text?.length)point.column=2;
        }
        const result=await active.query(point,forward?'forward':'inverse');
        if(superseded())return {superseded:true};
        check();if(active!==mapper)throw Error('PDF generation changed');
        if(!result)throw Error('This PDF position has no source span');
        if(forward) {
          const candidates=[...records.values()].filter(p=>p.page_no===result.page_no);
          candidates.sort((a,b)=>recordDistance(a,result)-recordDistance(b,result));
          return {...result,id:candidates[0]&&recordDistance(candidates[0],result)<60?candidates[0].id:undefined,pdf:config.output,metadata:meta};
        }
        // CLI expects UTF-8 filesystem paths; Tinymist reports absolute native paths.
        zedArgs(result);return result;
      });
      queue=task.catch(()=>{});
      reply(200,await task);
    }catch(e){reply(409,{error:e.message});}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  metadata={version:1,port:server.address().port,token,zed:config.zed,pid:process.pid};saveMeta();
  async function build(hash) {
    building=true;ready=false;error=null;mapper?.close();mapper=null;
    const stage=config.output+'.building.pdf';
    try {
      await run(config.tinymist,['compile','--root',config.root,...(config.fontPaths||[]).flatMap(p=>['--font-path',p]),config.input,stage],{windowsHide:true,maxBuffer:8*1024*1024,timeout:120000});
      const {stdout}=await run(config.python,[path.join(here,'extract.py'),config.pdftotext,stage],{windowsHide:true,maxBuffer:64*1024*1024,timeout:60000});
      const map=syncMap(JSON.parse(stdout),meta,next);
      mapper=new Mapper();await mapper.start(config);
      if(sourceFingerprint()!==hash)throw Error('Files changed during build; retrying');
      next=map.next;saveMeta();
      fs.copyFileSync(stage,config.output);
      const sync=config.output.replace(/\.pdf$/i,'.synctex');
      // Sumatra tracks SyncTeX changes at second precision.
      if(fs.existsSync(sync)){const old=fs.statSync(sync).mtimeMs;await sleep(Math.max(0,Math.floor(old/1000)*1000+1005-Date.now()));}
      fs.writeFileSync(sync,map.text);
      if(sourceFingerprint()!==hash)throw Error('Files changed before publication; retrying');
      records=new Map(map.records.map(p=>[p.id,p]));
      fs.writeFileSync(config.output.replace(/\.pdf$/i,'.records.local.json'),JSON.stringify(map.records,null,2));
      lastHash=hash;ready=true;console.log(`READY ${config.output} (${records.size} text boxes)`);
    }catch(e){error=e.message;mapper?.close();mapper=null;console.error(`BUILD ERROR: ${error}`);lastHash=hash;}
    finally{building=false;try{fs.unlinkSync(stage);}catch{}}
  }
  const stop=()=>{stopping=true;ready=false;mapper?.close();server.close();try{if(fs.readFileSync(lock,'utf8')===String(process.pid))fs.unlinkSync(lock);}catch{};};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  try {
    console.log(`Bridge metadata: ${meta}`);
    while(!stopping){
      const hash=sourceFingerprint();
      if(hash!==lastHash||mapper?.error){
        await sleep(250);
        if(!stopping && sourceFingerprint()===hash)await build(hash);
      }
      await sleep(600);
    }
  }finally{stop();}
}
export async function resolve(meta,id,open=false) {
  const config=read(meta);
  const response=await fetch(`http://127.0.0.1:${config.port}/resolve`,{method:'POST',headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},body:JSON.stringify({id:Number(id)}),signal:AbortSignal.timeout(10000)});
  const target=await response.json();if(!response.ok)throw Error(target.error);
  const args=zedArgs(target);
  if(open)await new Promise((accept,reject)=>{const child=spawn(config.zed,args,{windowsHide:true,stdio:'ignore',detached:true});child.once('error',reject);child.once('spawn',()=>{child.unref();accept();});});
  return target;
}
export async function forward(meta,filepath,line,column) {
  const payload={filepath:path.resolve(filepath),line:Number(line),column:Number(column),requestId:crypto.randomUUID(),register:true};
  zedArgs(payload);
  const deadline=Date.now()+120000;
  while(Date.now()<deadline) {
    const m=read(meta);
    const response=await fetch(`http://127.0.0.1:${m.port}/forward`,{method:'POST',headers:{Authorization:`Bearer ${m.token}`,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
    const target=await response.json();
    payload.register=false;
    if(response.ok)return target;
    if(!/not ready|Source changed|generation changed|Mapper stopped|Files changed.*retrying/.test(target.error))throw Error(target.error);
    await sleep(200);
  }
  throw Error('Timed out waiting for saved source to compile');
}
export function viewerArgs(config,target) {
  const args=['-appdata',config.sumatraProfile];
  if(target.id)args.push('-forward-search',target.metadata,String(target.id),target.pdf);
  else args.push('-page',String(target.page_no),'-scroll',`${Math.round(target.x)},${Math.round(target.y)}`,target.pdf);
  return args;
}
export async function jump(configPath,filepath,line,column) {
  const config=read(configPath);
  if(!config.sumatra||!config.sumatraProfile)throw Error('Configure sumatra and sumatraProfile first');
  const relative=path.relative(config.root,filepath);
  if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('This file is outside the configured Typst project');
  const target=await forward(config.output.replace(/\.pdf$/i,'.sync.json'),filepath,line,column);
  if(target.superseded)return target;
  await new Promise((accept,reject)=>{
    const child=spawn(path.join(here,'../.runtime/ViewerBridge.exe'),[config.sumatra,config.sumatraProfile,...viewerArgs(config,target).slice(2)],{stdio:'ignore',windowsHide:true});
    child.once('error',reject);child.once('exit',code=>code===0?accept():reject(Error('Viewer bridge failed; see .runtime/viewer-bridge.log')));
  });
  return target;
}
export async function ensureWatch(configPath) {
  const config=read(configPath), meta=config.output.replace(/\.pdf$/i,'.sync.json'), lock=meta+'.lock';
  let live=false, expectedPid;
  if(fs.existsSync(lock)) {
    const pid=Number(fs.readFileSync(lock,'utf8'));
    if(!Number.isSafeInteger(pid)||pid<1)throw Error('Invalid bridge lock PID');
    try {process.kill(pid,0);live=true;expectedPid=pid;}catch(e){if(e.code!=='ESRCH')throw e;fs.unlinkSync(lock);}
  }
  if(!live) {
    fs.mkdirSync(path.dirname(meta),{recursive:true});
    const out=fs.openSync(config.output.replace(/\.pdf$/i,'.watch.log'),'a');
    const err=fs.openSync(config.output.replace(/\.pdf$/i,'.watch-error.log'),'a');
    try {
      const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'watch',path.resolve(configPath)],
        {cwd:path.dirname(fileURLToPath(import.meta.url)),windowsHide:true,detached:true,stdio:['ignore',out,err]});
      await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});expectedPid=child.pid;child.unref();
    } finally {fs.closeSync(out);fs.closeSync(err);}
  }
  const deadline=Date.now()+120000;
  while(Date.now()<deadline) {
    try {
      const m=read(meta);
      if(m.pid!==expectedPid){await sleep(100);continue;}
      const response=await fetch(`http://127.0.0.1:${m.port}/status`,{headers:{Authorization:`Bearer ${m.token}`},signal:AbortSignal.timeout(2000)});
      const state=await response.json();
      if(response.ok&&state.ready)return state;
      if(state.error)throw Object.assign(Error(state.error),{buildFailure:true});
    }catch(e){if(e.buildFailure)throw e;}
    await sleep(200);
  }
  throw Error('Timed out waiting for the source mapping bridge');
}
// One Node process handles routing, watcher readiness and cursor lookup.
// Invoked directly as Zed's task host; no shell command is evaluated here.
export async function saveJump(configPath, fallbackPath) {
  const file=process.env.ZED_FILE;
  if(!file)throw Error('ZED_FILE is required for save-and-search');
  const config=read(configPath), relative=path.relative(config.root,path.resolve(file));
  const outside=relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative);
  if(outside) {
    if(!fallbackPath)throw Error('The active file is outside the configured project');
    configPath=fallbackPath;
  }
  await ensureWatch(configPath);
  return jump(configPath,file,Number(process.env.ZED_ROW),
    zedTaskColumn(file,process.env.ZED_ROW,process.env.ZED_COLUMN));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [command,...args]=process.argv.slice(2);
  try {
    if(command==='watch')await watch(read(args[0]));
    else if(command==='ensure')console.log(JSON.stringify(await ensureWatch(args[0])));
    else if(command==='save-jump') {
      const logPath=path.join(here,'../.runtime/forward.log');
      fs.mkdirSync(path.dirname(logPath),{recursive:true});
      const started=Date.now();
      try {
        const target=await saveJump(args[0],args[1]);
        fs.appendFileSync(logPath,JSON.stringify({time:new Date().toISOString(),event:'save-jump',milliseconds:Date.now()-started,...target})+'\n');
        console.log(JSON.stringify(target));
      }catch(e){fs.appendFileSync(logPath,JSON.stringify({time:new Date().toISOString(),event:'error',error:e.message})+'\n');throw e;}
    }
    else if(command==='resolve'||command==='open')console.log(JSON.stringify(await resolve(args[0],args[1],command==='open')));
    else if(command==='jump') {
      const position=[args[1]||process.env.ZED_FILE,args[2]||process.env.ZED_ROW,args[3]||process.env.ZED_COLUMN];
      const logPath=path.join(here,'../.runtime/forward.log');
      const log=entry=>{fs.mkdirSync(path.dirname(logPath),{recursive:true});fs.appendFileSync(logPath,JSON.stringify({time:new Date().toISOString(),...entry})+'\n');};
      log({event:'start',file:position[0],line:position[1],column:position[2]});
      try {
        if(!args[1]) {position[2]=zedTaskColumn(position[0],position[1],position[2]);log({event:'normalized',file:position[0],line:position[1],column:position[2]});}
        const target=await jump(args[0],...position);log({event:target.superseded?'superseded':'sent',...target});console.log(JSON.stringify(target));}
      catch(e){log({event:'error',error:e.message});throw e;}
    }
    else if(command==='stop') {const m=read(args[0]);const r=await fetch(`http://127.0.0.1:${m.port}/shutdown`,{method:'POST',headers:{Authorization:`Bearer ${m.token}`}});if(!r.ok)throw Error('Shutdown rejected');console.log('Stopped');}
    else throw Error('Usage: node src/cli.mjs watch CONFIG | resolve META RECORD | open META RECORD');
  }catch(e){console.error(e.message);process.exitCode=1;}
}
