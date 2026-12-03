import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
export const run = promisify(execFile);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function fingerprint(root, ignorePaths = []) {
  const hash = crypto.createHash('sha256');
  const excluded = ignorePaths.map(p => path.resolve(root, p));
  function walk(dir) {
    for (const e of fs.readdirSync(dir, {withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (e.isSymbolicLink() || ['.git','.tools','.runtime','node_modules'].includes(e.name)) continue;
      const file = path.join(dir,e.name);
      if (excluded.some(p => file === p || file.startsWith(p + path.sep))) continue;
      if (e.isDirectory()) walk(file);
      else if (!/\.(pdf|synctex|gz|log)$|\.sync\.json$/.test(e.name)) {
        hash.update(path.relative(root,file)); hash.update(fs.readFileSync(file));
      }
    }
  }
  walk(root); return hash.digest('hex');
}
export function syncMap(pages, metadata, base = 1) {
  const unit = n => Math.round(n * 65536 * 72.27 / 72);
  const lines = ['SyncTeX Version:1',`Input:1:${metadata}`,'Output:pdf','Magnification:1000','Unit:1','X Offset:0','Y Offset:0','Content:'];
  const records = [];
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    lines.push(`{${p+1}`,`[1,${base}:0,${unit(page.height)}:${unit(page.width)},${unit(page.height)},0`);
    for (const word of page.words) {
      const id = base++;
      if (id > 2000000000) throw Error('SyncTeX record range exhausted; restart viewer and bridge');
      const [x0,y0,x1,y1] = word.box;
      records.push({id,page_no:p+1,x:(x0+x1)/2,y:(y0+y1)/2,box:word.box,text:word.text});
      const x=unit(x0), y=unit(y1), w=unit(x1-x0), h=unit(y1-y0);
      lines.push(`(1,${id}:${x},${y}:${w},${h},0`,`x1,${id}:${x},${y}`,`x1,${id}:${x+w},${y}`,')');
    }
    lines.push(']',`}${p+1}`);
  }
  lines.push('Postamble:',`Count:${lines.length}`,'Post scriptum:');
  return {text:lines.join('\n')+'\n',records,next:base};
}
// Text runs can contain an entire Chinese sentence. Distance to their centers
// can select an adjacent equation instead of the run under the source cursor.
export function recordDistance(record, point) {
  if (!record.box) return Math.hypot(record.x-point.x,record.y-point.y);
  const [x0,y0,x1,y1]=record.box;
  return Math.hypot(Math.max(x0-point.x,0,point.x-x1),Math.max(y0-point.y,0,point.y-y1));
}
export function zedArgs(target) {
  if (!path.isAbsolute(target.filepath) || !Number.isInteger(target.line) || target.line < 1 || !Number.isInteger(target.column) || target.column < 1) throw Error('Invalid source position');
  return [`${target.filepath}:${target.line}:${target.column}`];
}

// Zed task Point columns count UTF-8 bytes; the preview source request counts characters.
export function zedTaskColumn(filepath,line,column) {
  const row=Number(line), byteColumn=Number(column);
  if(!Number.isSafeInteger(row)||row<1||!Number.isSafeInteger(byteColumn)||byteColumn<1)throw Error('Invalid Zed cursor position');
  const text=fs.readFileSync(filepath,'utf8').split(/\r?\n/)[row-1];
  if(text===undefined)throw Error('Zed cursor line is outside the saved file');
  let bytes=0, characters=0;
  for(const character of text) {
    const width=Buffer.byteLength(character);
    if(bytes+width>byteColumn-1)break;
    bytes+=width;characters++;
  }
  if(byteColumn-1>Buffer.byteLength(text))throw Error('Zed cursor column is outside the saved line');
  return characters+1;
}
