import {spawn} from 'node:child_process';
import {sleep} from './core.mjs';
export class Mapper {
  async start(config) {
    this.error = null; this.ready = false; this.closed = false;
    let dataPort, controlPort, buffer='';
    this.child = spawn(config.tinymist, ['--log-filter','tinymist_preview::actor::render=debug,tinymist=info','preview','--no-open','--root',config.root,'--data-plane-host','127.0.0.1:0','--control-plane-host','127.0.0.1:0',...(config.fontPaths||[]).flatMap(p=>['--font-path',p]),config.input],{cwd:config.root,windowsHide:true,stdio:['ignore','ignore','pipe']});
    this.child.on('error',e=>this.fail(e));
    this.child.on('exit',()=>{if(!this.closed)this.fail(Error('Tinymist exited'));});
    this.child.stderr.on('data',chunk=>{
      buffer+=chunk;
      let n;
      while((n=buffer.indexOf('\n'))>=0) {
        const line=buffer.slice(0,n); buffer=buffer.slice(n+1);
        dataPort ||= line.match(/Data plane server listening on: 127\.0\.0\.1:(\d+)/)?.[1];
        controlPort ||= line.match(/Control (?:plane|panel) server listening on: 127\.0\.0\.1:(\d+)/)?.[1];
        if(line.includes('compilation succeeded'))this.ready=true;
        if(line.includes('compilation failed'))this.fail(Error('Mapper compilation failed'));
        if(/resolved WebviewResolve(?:Span|FrameLoc): None/.test(line))this.pending?.(null);
      }
    });
    const deadline=Date.now()+90000;
    const check=()=>{if(this.error)throw this.error;if(Date.now()>deadline)throw Error('Mapper startup timed out');};
    while(!dataPort||!controlPort){check();await sleep(25);}
    this.data=new WebSocket(`ws://127.0.0.1:${dataPort}`);
    this.data.binaryType='arraybuffer';
    this.data.addEventListener('message',e=>{
      const message=typeof e.data==='string'?e.data:new TextDecoder().decode(e.data);
      if(message.startsWith('jump,')&&this.direction==='forward') {
        const [page_no,x,y]=message.slice(5).split(',')[0].split(' ').map(Number);
        if(Number.isInteger(page_no)&&page_no>0&&Number.isFinite(x)&&Number.isFinite(y))this.pending?.({page_no,x,y});
      }
    });
    this.control=new WebSocket(`ws://127.0.0.1:${controlPort}`);
    this.control.addEventListener('message',e=>{
      try {
        const msg=JSON.parse(e.data);
        if(msg.event==='editorScrollTo'&&this.direction!=='forward') {
          const pos=msg.start||msg.end;
          this.pending?.({filepath:msg.filepath,line:pos[0]+1,column:pos[1]+1});
        }
        if(msg.event==='compileStatus'&&msg.kind==='CompileError')this.fail(Error('Mapper compilation failed'));
      }catch(err){this.fail(err);}
    });
    for(const ws of [this.data,this.control]) {
      ws.addEventListener('error',()=>this.fail(Error('Mapper socket error')));
      ws.addEventListener('close',()=>{if(!this.closed)this.fail(Error('Mapper disconnected'));});
    }
    while(!this.ready||this.data.readyState!==1||this.control.readyState!==1){check();await sleep(25);}
  }
  fail(e){this.error=e;this.reject?.(e);}
  query(point, direction='inverse') {
    if(this.error)return Promise.reject(this.error);
    if(this.pending)return Promise.reject(Error('Concurrent mapper query'));
    this.direction=direction;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.fail(Error(direction==='forward'?'No PDF position returned for this source location (lookup timed out)':'Source lookup timed out'));this.close();},5000);
      const finish=()=>{clearTimeout(timer);this.pending=null;this.reject=null;};
      this.pending=v=>{finish();resolve(v);};
      this.reject=e=>{finish();reject(e);};
      if(direction==='forward')this.control.send(JSON.stringify({event:'panelScrollTo',filepath:point.filepath,line:point.line-1,character:point.column-1}));
      else this.data.send('src-point '+JSON.stringify({page_no:point.page_no,x:point.x,y:point.y}));
    });
  }
  close(){this.closed=true;this.reject?.(Error('Mapper stopped'));this.data?.close();this.control?.close();this.child?.kill();}
}
