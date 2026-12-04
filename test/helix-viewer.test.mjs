import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {ready} from '../scripts/helix-viewer.mjs';
test('Helix jump rejects missing sync, old PDF and changed source',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'helix-viewer-'));
 try {
  const src=path.join(dir,'章节 空格.tex'),pdf=path.join(dir,'main.pdf');
  fs.writeFileSync(src,'one');fs.writeFileSync(pdf,'pdf');
  const r={pdf,sourceHash:crypto.createHash('sha256').update('one').digest('hex')};
  assert.equal(ready(r,src),false);
  fs.writeFileSync(path.join(dir,'main.synctex.gz'),'sync');
  fs.utimesSync(pdf,new Date(),new Date(Date.now()+2000));assert.equal(ready(r,src),true);
  fs.writeFileSync(src,'two');assert.equal(ready(r,src),false);
  fs.writeFileSync(src,'one');fs.utimesSync(pdf,new Date(0),new Date(0));assert.equal(ready(r,src),false);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
