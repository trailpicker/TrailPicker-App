import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h,StrictMode} from 'react';
import {render,fireEvent,screen,within} from '../helpers/dom.mjs';
import {DEFAULT_USER_PREFERENCES} from '../../lib/user-preferences.ts';
import {createConsumablesReport} from '../../lib/consumables-report.ts';
import {createRequire} from 'node:module';
// tsx compiles these .tsx modules to CommonJS. Require their actual exports
// instead of relying on Node's version-dependent ESM default interop.
const requireSource=createRequire(import.meta.url);
const {default:UnifiedCarriedWeight}=requireSource('../../components/builder/UnifiedCarriedWeight.tsx');
const {DisplayPreferencesProvider}=requireSource('../../components/settings/DisplayPreferencesProvider.tsx');

const pack={baseGrams:6430,consumableGrams:0,lines:[]};
const ids=['d1','d2'];
const plan=()=>({
 foods:[],meals:[],water:{startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',capacityL:2,startingLiters:2,kind:'clean'}],events:[{id:'drink',dayId:'d1',position:1,kind:'consume',containerId:'b',liters:0.5}]},
 fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'fuel',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:ids.map(dayId=>({dayId,gramsUsed:0})),events:[]},
});
const button=name=>screen.getByRole('button',{name});
const day=n=>button(new RegExp(`^Day ${n}:`));
const selected=n=>screen.getByRole('group',{name:`Day ${n} weight breakdown`});
const mount=(report=createConsumablesReport(plan(),ids,[],pack),weightUnit='metric')=>{
 let calls=0;
 const element=r=>h(StrictMode,null,h(DisplayPreferencesProvider,{preferences:{...DEFAULT_USER_PREFERENCES,weightUnit}},h(UnifiedCarriedWeight,{report:r,onInspectEvents:()=>calls++})));
 const ui=render(element(report));return {ui,rerender:r=>ui.rerender(element(r)),calls:()=>calls};
};
test('real React: chart clicks, mode changes and day picker share one selection',()=>{
 const {calls}=mount();assert.equal(day(1).getAttribute('aria-pressed'),'true');
 fireEvent.click(day(2));assert.equal(day(2).getAttribute('aria-pressed'),'true');assert.match(button('Trip day').textContent,/Day 2/);assert.ok(selected(2));
 fireEvent.click(button('Changes'));assert.equal(button('Changes').getAttribute('aria-pressed'),'true');assert.equal(day(2).getAttribute('aria-pressed'),'true');assert.equal(screen.queryByRole('button',{name:'Composition'}),null);
 fireEvent.click(button('Trip day'));fireEvent.click(screen.getByRole('option',{name:'Day 1'}));assert.ok(selected(1));assert.equal(day(1).getAttribute('aria-pressed'),'true');
 fireEvent.click(button('Inspect events in itinerary'));assert.equal(calls(),1);
});
test('real React: start/end stacks use actual water consumption and retained tare is expandable',()=>{
 mount();const bar=day(1);const start=bar.querySelector('[data-weight-phase="start"]'),end=bar.querySelector('[data-weight-phase="end"]');assert.ok(start&&end);assert.ok(parseFloat(start.style.height)>parseFloat(end.style.height));
 const water=selected(1).querySelector('[data-weight-group="water"]');assert.match(water.textContent,/2\.00 kg/);assert.match(water.textContent,/1\.50 kg/);
 const retained=selected(1).querySelector('details[data-weight-group="retained"]');assert.equal(retained.open,false);fireEvent.click(retained.querySelector('summary'));assert.equal(retained.open,true);assert.match(retained.textContent,/Fuel container tare/);assert.equal(selected(1).querySelector('[data-weight-group="other"]'),null);
});
test('real React: deleted day falls back, and no itinerary never fabricates an ending weight',()=>{
 const {rerender}=mount();fireEvent.click(day(2));rerender(createConsumablesReport(plan(),['d1'],[],pack));assert.equal(day(1).getAttribute('aria-pressed'),'true');assert.ok(selected(1));
 rerender(createConsumablesReport({foods:[],meals:[]},[],[],pack));assert.equal(screen.queryByRole('button',{name:'Trip day'}),null);assert.match(screen.getByRole('region',{name:'Unified carried-weight accounting'}).textContent,/Ending weightUnavailable/);assert.ok(screen.getByText(/Add itinerary days/));
});
test('real React: incomplete weight and selected-day values remain labelled in imperial units',()=>{
 const p=plan();p.fuelPlan.days=p.fuelPlan.days.map(d=>({...d,gramsUsed:null}));mount(createConsumablesReport(p,ids,[],pack),'imperial');assert.ok(screen.getByText('Partial estimate.'));assert.ok(screen.getByText(/Missing weights and quantities/));assert.match(day(1).getAttribute('aria-label'),/lb/);assert.match(within(selected(1)).getByText('Known total').parentElement.textContent,/lb/);assert.doesNotMatch(screen.getByRole('region',{name:'Unified carried-weight accounting'}).textContent,/lb\*/);assert.equal(screen.queryByText('Weight and data notices'),null);
});


