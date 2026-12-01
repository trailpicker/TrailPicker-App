import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h, StrictMode, useState} from 'react';
import {render,fireEvent,screen,waitFor,act} from '../helpers/dom.mjs';
import {createRequire} from 'node:module';
// tsx compiles these .tsx modules to CommonJS. Require their actual exports
// instead of relying on Node's version-dependent ESM default interop.
const requireSource=createRequire(import.meta.url);
const {default:Select}=requireSource('../../components/ui/Select.tsx');
const {default:FormSelect}=requireSource('../../components/ui/FormSelect.tsx');
const {default:StopSelectPicker}=requireSource('../../components/builder/TripPlanner/StopSelectPicker.tsx');
const strict=component=>h(StrictMode,null,component);
const trigger=name=>screen.getByRole('button',{name,exact:true});
const option=name=>screen.getByRole('option',{name,exact:true});
const choose=(name,choice)=>{fireEvent.click(trigger(name));fireEvent.click(option(choice));};
const options=[{value:'stop',label:'Stop'},{value:'off',label:'Unavailable',disabled:true},{value:'water',label:'Water',icon:h('span',null,'W')},{value:'camp',label:'Campsite',detail:'Overnight'}];

test('old stop selector is the canonical selector; optional icons, details and disabled options work',()=>{
 assert.equal(StopSelectPicker,Select);
 const values=[];render(strict(h(StopSelectPicker,{label:'Type',value:'stop',options,onChange:v=>values.push(v)})));
 fireEvent.click(trigger('Type'));assert.ok(option('Unavailable').disabled);assert.equal(option('Stop').getAttribute('aria-selected'),'true');
 fireEvent.keyDown(option('Stop'),{key:'ArrowDown'});assert.equal(document.activeElement,option('Water'));
 fireEvent.keyDown(option('Water'),{key:'End'});assert.equal(document.activeElement,screen.getByRole('option',{name:/Campsite/}));
 fireEvent.click(option('Water'));assert.deepEqual(values,['water']);assert.equal(screen.queryByRole('listbox'),null);assert.equal(document.activeElement,trigger('Type'));
});
test('missing values and changed option lists do not emit unsolicited selection changes',()=>{
 const values=[];const props={label:'Type',value:'missing',options,placeholder:'Choose a stop',onChange:v=>values.push(v)};
 const ui=render(strict(h(Select,props)));assert.match(trigger('Type').textContent,/Choose a stop/);
 fireEvent.click(trigger('Type'));fireEvent.keyDown(option('Stop'),{key:'Escape'});assert.equal(screen.queryByRole('listbox'),null);
 ui.rerender(strict(h(Select,{...props,value:'water',disabled:true})));assert.ok(trigger('Type').disabled);assert.deepEqual(values,[]);
});
test('native-dialog portal is inside the dialog rather than its inert document body',()=>{
 const ui=render(h('dialog',{open:true},h(Select,{label:'Container',value:'stop',options,onChange:()=>{}})));
 fireEvent.click(trigger('Container'));assert.equal(screen.getByRole('listbox').closest('dialog'),ui.container.querySelector('dialog'));
 fireEvent.keyDown(option('Stop'),{key:'Escape'});assert.equal(screen.queryByRole('listbox'),null);assert.ok(ui.container.querySelector('dialog').open);
});
function Form(){const [value,setValue]=useState('1');return h('form',null,
 h('label',null,'Container',h(FormSelect,{name:'container',defaultValue:1},h('option',{value:1},'Container ',1),h('option',{value:2},'Container 2'))),
 h('label',null,'Fuel',h(FormSelect,{name:'fuel',value,onChange:e=>setValue(e.currentTarget.value)},h('option',{value:1},'One'),h('option',{value:2},'Two'))),
 h(FormSelect,{'aria-label':'Disabled',name:'disabled',defaultValue:'a',disabled:true},h('option',{value:'a'},'A')),
 h('label',null,'Required',h(FormSelect,{name:'required',required:true,defaultValue:''},h('option',{value:'',disabled:true},'Choose'),h('option',{value:'yes'},'Yes'))));}
test('form adapter preserves numeric defaults, controlled change events, names, disabled and required semantics',()=>{
 const ui=render(strict(h(Form)));const form=ui.container.querySelector('form');
 assert.equal(trigger('Container').textContent,'Container 1');choose('Container','Container 2');choose('Fuel','Two');
 act(()=>{assert.equal(form.checkValidity(),false);});assert.equal(trigger('Required').getAttribute('aria-invalid'),'true');assert.equal(document.activeElement,trigger('Required'));
 choose('Required','Yes');assert.equal(form.checkValidity(),true);
 const data=new window.FormData(form);assert.equal(data.get('container'),'2');assert.equal(data.get('fuel'),'2');assert.equal(data.get('required'),'yes');assert.equal(data.has('disabled'),false);
});
test('form reset restores uncontrolled values while controlled state remains authoritative',async()=>{
 const ui=render(strict(h(Form)));choose('Container','Container 2');choose('Fuel','Two');
 const form=ui.container.querySelector('form');await act(async()=>{form.reset();await new Promise(resolve=>setTimeout(resolve,25));});
 await waitFor(()=>assert.equal(trigger('Container').textContent,'Container 1'));assert.equal(trigger('Fuel').textContent,'Two');assert.equal(new window.FormData(form).get('fuel'),'2');
});
test('disabling an ancestor fieldset closes the portaled menu and prevents stale selection',async()=>{
 const values=[];const props={label:'Type',value:'stop',options,onChange:v=>values.push(v)};
 const ui=render(h('fieldset',{disabled:false},h(Select,props)));fireEvent.click(trigger('Type'));
 ui.rerender(h('fieldset',{disabled:true},h(Select,props)));
 const stale=screen.queryByRole('option',{name:'Water'});if(stale)fireEvent.click(stale);
 await waitFor(()=>assert.equal(screen.queryByRole('listbox'),null));assert.deepEqual(values,[]);
});


test('disabling or emptying an open selector cannot reopen a stale menu',()=>{
 const props={label:'Type',value:'stop',options,onChange:()=>{}};
 const ui=render(strict(h(Select,props)));fireEvent.click(trigger('Type'));
 assert.ok(screen.getByRole('listbox'));
 ui.rerender(strict(h(Select,{...props,disabled:true})));assert.equal(screen.queryByRole('listbox'),null);
 ui.rerender(strict(h(Select,props)));assert.equal(screen.queryByRole('listbox'),null);
 fireEvent.click(trigger('Type'));assert.ok(screen.getByRole('listbox'));
 ui.rerender(strict(h(Select,{...props,options:[]})));assert.equal(screen.queryByRole('listbox'),null);
 ui.rerender(strict(h(Select,props)));assert.equal(screen.queryByRole('listbox'),null);
 fireEvent.click(trigger('Type'));assert.ok(screen.getByRole('listbox'));
});
