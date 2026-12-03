import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {zedTaskColumn} from '../src/core.mjs';
import {forward} from '../src/cli.mjs';

test('forward waits through an interrupted build instead of dropping the saved cursor', async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typst-forward-'));
  const meta=path.join(dir,'test.sync.json');
  const replies=[{error:'Source changed; save and wait for rebuild'},{error:'Files changed during build; retrying'},{error:'Files changed before publication; retrying'},{page_no:2,x:12,y:30}];
  const server=http.createServer((req,res)=>{const reply=replies.shift();res.writeHead(reply.error?409:200,{'Content-Type':'application/json'});res.end(JSON.stringify(reply));});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  fs.writeFileSync(meta,JSON.stringify({port:server.address().port,token:'test'}));
  try {assert.equal((await forward(meta,path.join(dir,'main.typ'),1,1)).page_no,2);assert.equal(replies.length,0);}
  finally {await new Promise(r=>server.close(r));fs.unlinkSync(meta);fs.rmdirSync(dir);}
});

test('Zed UTF-8 byte column in Chinese prose becomes a valid preview character column',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typst-column-'));
  const file=path.join(dir,'main.typ');
  fs.writeFileSync(file,'代码块支持语法高亮。引用时需要加上 `lst:` @lst:code');
  try {assert.equal(zedTaskColumn(file,1,46),16);assert.equal(zedTaskColumn(file,1,1),1);assert.throws(()=>zedTaskColumn(file,1,999));}
  finally {fs.unlinkSync(file);fs.rmdirSync(dir);}
});
