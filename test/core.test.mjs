import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncMap,zedArgs} from '../src/core.mjs';
test('record IDs cannot be reused across PDF generations',()=>{
 const pages=[{width:100,height:100,words:[{box:[10,20,50,30],text:'hello'}]}];
 const a=syncMap(pages,'C:\\中文 路径\\doc.sync.json',1),b=syncMap(pages,'C:\\中文 路径\\doc.sync.json',a.next);
 assert.equal(a.records[0].id,1);assert.equal(b.records[0].id,2);
 assert.equal(a.records[0].y,25);assert.match(a.text,/Input:1:C:\\中文 路径/);
});
test('Zed receives one argument even for spaces and shell metacharacters',()=>{
 const filepath=process.platform==='win32'?'C:\\中文 空格\\a&b.typ':'/tmp/中文 空格/a&b.typ';
 assert.deepEqual(zedArgs({filepath,line:3,column:5}),[`${filepath}:3:5`]);
 assert.throws(()=>zedArgs({filepath,line:0,column:1}));
});
