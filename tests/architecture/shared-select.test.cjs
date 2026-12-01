const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==='generated'?[]:walk(path.join(dir,e.name))):e.name.endsWith('.tsx')?[path.join(dir,e.name)]:[]);}
test('one visible dropdown implementation across application; only FormSelect owns a hidden native field',()=>{
 const native=[],listboxes=[];
 for(const file of ['app','components'].flatMap(dir=>walk(path.join(root,dir)))){
  const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function visit(node){if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   if(node.tagName.getText(source)==='select')native.push(path.relative(root,file).split(path.sep).join('/'));
   if(node.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='role'&&a.initializer?.getText(source)==='"listbox"'))listboxes.push(path.relative(root,file).split(path.sep).join('/'));
  }ts.forEachChild(node,visit);}visit(source);
 }
 assert.deepEqual(native,['components/ui/FormSelect.tsx']);assert.deepEqual(listboxes,['components/ui/Select.tsx']);
 const field=fs.readFileSync(path.join(root,native[0]),'utf8');assert.match(field,/aria-hidden="true" tabIndex=\{-1\} className="sr-only pointer-events-none"/);
 assert.match(field,/import Select,/);assert.match(fs.readFileSync(path.join(root,'components/builder/TripPlanner/StopSelectPicker.tsx'),'utf8'),/export \{ default \} from "\.\.\/\.\.\/ui\/Select"/);
});

