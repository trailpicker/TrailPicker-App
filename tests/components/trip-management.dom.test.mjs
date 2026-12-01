import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h,StrictMode,useState} from 'react';
import {render,fireEvent,screen} from '../helpers/dom.mjs';
import {createRequire} from 'node:module';
// tsx compiles these .tsx modules to CommonJS. Require their actual exports
// instead of relying on Node's version-dependent ESM default interop.
const requireSource=createRequire(import.meta.url);
const {default:DateRangePicker}=requireSource('../../components/build/DateRangePicker.tsx');
const {default:StopSelectPicker}=requireSource('../../components/builder/TripPlanner/StopSelectPicker.tsx');
const renderStrict=(component)=>render(h(StrictMode,null,component));
const button=(name)=>screen.getByRole('button',{name});
const props={startValue:'2026-11-15',endValue:'2026-11-16',allowPast:true,startName:'start',endName:'end'};
function day(value){const node=document.querySelector(`[data-day="${value}"]`);assert.ok(node,value);return node;}
test('controlled calendar opens and settles in real React; changed props update the selected dates',()=>{
 const ui=renderStrict(h(DateRangePicker,props));
 fireEvent.click(screen.getByRole('button',{name:/Nov/i}));
 assert.ok(screen.getByRole('dialog'));
 assert.equal(day('2026-11-15').getAttribute('aria-pressed'),'true');
 ui.rerender(h(StrictMode,null,h(DateRangePicker,{...props,endValue:'2026-11-17'})));
 assert.equal(day('2026-11-17').getAttribute('aria-pressed'),'true');
 assert.equal(day('2026-11-16').getAttribute('aria-pressed'),'false');
 assert.equal(ui.container.querySelector('[name=end]').value,'2026-11-17');
});
test('disabling an open calendar closes it permanently until the user reopens it',()=>{
 const ui=renderStrict(h(DateRangePicker,props));const trigger=screen.getByRole('button',{name:/Nov/i});fireEvent.click(trigger);assert.ok(screen.getByRole('dialog'));
 ui.rerender(h(StrictMode,null,h(DateRangePicker,{...props,disabled:true})));
 assert.equal(screen.queryByRole('dialog'),null);assert.equal(trigger.disabled,true);
 ui.rerender(h(StrictMode,null,h(DateRangePicker,props)));assert.equal(screen.queryByRole('dialog'),null);fireEvent.click(trigger);assert.ok(screen.getByRole('dialog'));
});
test('selecting a controlled range updates both hidden form values and the calendar day count',()=>{
 function Form(){const [dates,setDates]=useState(['2026-11-15','']);return h(DateRangePicker,{...props,startValue:dates[0],endValue:dates[1],onChange:(a,b)=>setDates([a,b])});}
 const ui=renderStrict(h(Form));fireEvent.click(screen.getByRole('button',{name:/Nov/i}));fireEvent.click(day('2026-11-18'));assert.equal(ui.container.querySelector('[name=start]').value,'2026-11-15');assert.equal(ui.container.querySelector('[name=end]').value,'2026-11-18');
 assert.ok(screen.getAllByText('4 days · 3 nights').length);fireEvent.click(button('Done'));assert.equal(screen.queryByRole('dialog'),null);
});
test('single date selection and clear do not emit an end date',()=>{
 const calls=[];const ui=renderStrict(h(DateRangePicker,{...props,singleDate:true,onChange:(...args)=>calls.push(args)}));fireEvent.click(screen.getByRole('button',{name:/Trip dates/i}));fireEvent.click(day('2026-11-17'));assert.deepEqual(calls,[['2026-11-17','']]);assert.equal(ui.container.querySelector('[name=end]'),null);assert.equal(screen.queryByRole('dialog'),null);
 fireEvent.click(screen.getByRole('button',{name:/Trip dates/i}));fireEvent.click(button('Clear date'));assert.deepEqual(calls.at(-1),['','']);
});
test('Escape dismisses the portal and restores focus to the trigger',()=>{
 renderStrict(h(DateRangePicker,props));const trigger=screen.getByRole('button',{name:/Nov/i});fireEvent.click(trigger);fireEvent.keyDown(screen.getByRole('dialog'),{key:'Escape'});assert.equal(screen.queryByRole('dialog'),null);assert.equal(document.activeElement,trigger);
});
test('stop selector reports the actual selected option and closes',()=>{
 const changes=[];renderStrict(h(StopSelectPicker,{label:'Stop type',value:'camp',options:[{value:'camp',label:'Camp'},{value:'water',label:'Water source'}],onChange:v=>changes.push(v)}));
 fireEvent.click(screen.getByRole('button',{name:/Stop type/}));fireEvent.click(screen.getByRole('option',{name:'Water source'}));assert.deepEqual(changes,['water']);assert.equal(screen.queryByRole('listbox'),null);
});


test('calendar portal stays inside an owning native dialog and Escape closes only the calendar',()=>{
 const ui=renderStrict(h('dialog',{open:true},h(DateRangePicker,props)));
 const owner=ui.container.querySelector('dialog');
 const trigger=screen.getByRole('button',{name:/Nov/i});fireEvent.click(trigger);
 const calendar=screen.getByRole('dialog',{name:'Choose trip dates'});
 assert.equal(calendar.closest('dialog'),owner);
 fireEvent.keyDown(calendar,{key:'Escape'});
 assert.equal(screen.queryByRole('dialog',{name:'Choose trip dates'}),null);
 assert.ok(owner.open);assert.equal(document.activeElement,trigger);
});
