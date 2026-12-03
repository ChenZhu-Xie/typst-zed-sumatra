import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncMap,zedArgs,recordDistance,fingerprint} from '../src/core.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
test('record IDs cannot be reused across PDF generations',()=>{
 const pages=[{width:100,height:100,words:[{box:[10,20,50,30],text:'hello'}]}];
 const a=syncMap(pages,'C:\\中文 路径\\doc.sync.json',1),b=syncMap(pages,'C:\\中文 路径\\doc.sync.json',a.next);
 assert.equal(a.records[0].id,1);assert.equal(b.records[0].id,2);
 assert.equal(a.records[0].y,25);assert.match(a.text,/Input:1:C:\\中文 路径/);
});
test('a Chinese text run under the cursor beats the center of a nearby equation',()=>{
 const point={x:102,y:207};
 const prose={x:196,y:203,box:[102,198,290,208]};
 const equation={x:104,y:190,box:[100,185,108,195]};
 assert.ok(recordDistance(prose,point)<recordDistance(equation,point));
});
test('generated sidecars inside an excluded output tree do not trigger rebuilds',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'typst-fingerprint-'));
 const output=path.join(dir,'build');fs.mkdirSync(output);
 const source=path.join(dir,'main.typ'),sidecar=path.join(output,'main.records.local.json');
 try {
  fs.writeFileSync(source,'hello');const before=fingerprint(dir,['build']);
  fs.writeFileSync(sidecar,'[1]');assert.equal(fingerprint(dir,['build']),before);
  fs.writeFileSync(sidecar,'[2]');assert.equal(fingerprint(dir,['build']),before);
  fs.writeFileSync(source,'changed');assert.notEqual(fingerprint(dir,['build']),before);
 } finally {fs.unlinkSync(source);fs.unlinkSync(sidecar);fs.rmdirSync(output);fs.rmdirSync(dir);}
});
test('Zed receives one argument even for spaces and shell metacharacters',()=>{
 const filepath=process.platform==='win32'?'C:\\中文 空格\\a&b.typ':'/tmp/中文 空格/a&b.typ';
 assert.deepEqual(zedArgs({filepath,line:3,column:5}),[`${filepath}:3:5`]);
 assert.throws(()=>zedArgs({filepath,line:0,column:1}));
});
