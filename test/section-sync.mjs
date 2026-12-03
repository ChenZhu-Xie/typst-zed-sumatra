// Read-only acceptance against the running real subsection, including macros.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {ensureWatch,forward,resolve} from '../src/cli.mjs';
import {run} from '../src/core.mjs';
const cfg=JSON.parse(fs.readFileSync(process.argv[2]||'section.local.json','utf8').replace(/^\uFEFF/,''));
const configPath=process.argv[2]||'section.local.json';
await ensureWatch(configPath);
const meta=cfg.output.replace('.pdf','.sync.json');
const records=JSON.parse(fs.readFileSync(cfg.output.replace('.pdf','.records.local.json'),'utf8'));
const file=path.join(cfg.root,'migration-section/section.typ');
const rows=fs.readFileSync(file,'utf8').split(/\r?\n/);
const report=[];
for(const needle of ['其中，对动态','时变电流源']) {
 const i=rows.findIndex(r=>r.includes(needle));assert.ok(i>=0);
 const target=await forward(meta,file,i+1,rows[i].indexOf(needle)+1);
 const back=await resolve(meta,target.id);
 assert.equal(path.resolve(back.filepath),file);assert.equal(back.line,i+1);
 report.push({kind:'forward-return',needle,line:back.line,column:back.column,page:target.page_no});
}
for(const needle of ['wherein','本文将多极','定义了二']) {
 const record=records.find(r=>r.page_no===2&&r.text.includes(needle));assert.ok(record,needle);
 const parsed=await run('synctex',['edit','-o',`${record.page_no}:${record.x}:${record.y}:${cfg.output}`],{windowsHide:true});
 assert.match(parsed.stdout,new RegExp(`Line:${record.id}\\b`));
 const back=await resolve(meta,record.id);
 assert.equal(path.resolve(back.filepath),file);
 assert.ok(rows[back.line-1].includes(needle==='wherein'?'wherein':needle==='本文将多极'?'本文将':'定义了二'));
 const target=await forward(meta,back.filepath,back.line,back.column);
 assert.equal(target.page_no,record.page_no);
 assert.ok(Math.abs(target.y-record.y)<18);
 const view=await run('synctex',['view','-i',`${target.id}:1:${meta}`,'-o',cfg.output],{windowsHide:true});
 assert.match(view.stdout,/Page:2\b/);
 report.push({kind:'synctex-inverse-forward',needle,line:back.line,column:back.column,page:target.page_no});
}
const generated=records.find(r=>r.text==='1返回'&&r.page_no===2);
assert.ok(generated);
await assert.rejects(resolve(meta,generated.id),/no source span/);
report.push({kind:'generated-without-span',text:'1返回',result:'explicitly rejected'});
console.log(JSON.stringify({status:'passed',compiler:cfg.tinymist,checks:report},null,2));
