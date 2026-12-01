import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import {render,act,screen} from '../helpers/dom.mjs';
import {foodPlanFixture} from '../fixtures/domain.mjs';
import sourceLoader from '../helpers/load-source.cjs';
const h=React.createElement;
const pack={baseGrams:0,consumableGrams:0,lines:[]};
const routePoint=(name)=>({id:'water',name,dayId:'d1',kind:'water',lat:49.2,lng:-123.2,elevationM:null});
function mount(){
 const saves=[],statuses=[];let refreshes=0,api;
 const router={refresh:()=>refreshes++};
 const {TripFoodDraftProvider,useTripFoodDraft}=sourceLoader.loadSource('components/builder/TripFoodDraft.tsx',{
  react:React,'react/jsx-runtime':jsxRuntime,'next/navigation':{useRouter:()=>router},
  '@/lib/tracked-build-actions':{saveTripFoodPlan:form=>new Promise((resolve,reject)=>saves.push({plan:JSON.parse(form.get('foodPlan')),resolve,reject}))},
  '@/lib/build-save-status':{isBuildReplacement:(event,id,epoch)=>typeof event.detail==='string'?event.detail===id:event.detail?.buildId===id&&event.detail.draftEpoch!==epoch,markBuildDirty:()=>statuses.push('dirty'),clearBuildDirty:()=>statuses.push('saved'),failBuildSave:()=>statuses.push('failed')},
 });
 function Probe(){const draft=useTripFoodDraft();React.useEffect(()=>{api=draft;},[draft]);return h('div',null,h('output',{'aria-label':'Draft quantity'},draft.plan.foods[0]?.startingUnits??0),h('output',{'aria-label':'Saved route'},draft.report.route.map(p=>p.name).join(',')),h('output',{'aria-label':'Draft status'},draft.dirty?'dirty':'clean'),h('output',{'aria-label':'Save error'},draft.status));}
 const original={id:'trip',days:[{id:'d1',date:'2026-11-20'}],routeWaypoints:[routePoint('Original')],tripLogistics:{phase7:foodPlanFixture()}};
 const element=trip=>h(React.StrictMode,null,h(TripFoodDraftProvider,{trip,pack},h(Probe)));
 const ui=render(element(original));return {ui,original,saves,statuses,api:()=>api,refreshes:()=>refreshes,rerender:trip=>ui.rerender(element(trip))};
}
const quantity=n=>plan=>({...plan,foods:plan.foods.map((f,i)=>i===0?{...f,startingUnits:n}:f)});
const output=label=>screen.getByLabelText(label).textContent;
test('real draft provider does not save on mount and preserves newer edits during a manual save',async()=>{
 const m=mount();assert.equal(m.saves.length,0);assert.equal(output('Draft quantity'),'4');act(()=>m.api().updatePlan(quantity(5)));assert.equal(output('Draft status'),'dirty');assert.equal(m.saves.length,0);
 let pending;act(()=>{pending=m.api().save();});assert.equal(m.saves[0].plan.foods[0].startingUnits,5);act(()=>m.api().updatePlan(quantity(6)));await act(async()=>{m.saves[0].resolve();await pending;});assert.equal(output('Draft quantity'),'6');assert.equal(output('Draft status'),'dirty');
 act(()=>{pending=m.api().save();});assert.equal(m.saves[1].plan.foods[0].startingUnits,6);await act(async()=>{m.saves[1].resolve();await pending;});assert.equal(output('Draft status'),'clean');assert.equal(m.refreshes(),2);
});
test('failed save retains the draft and exposes a retryable error',async()=>{
 const m=mount();act(()=>m.api().updatePlan(quantity(7)));let pending;act(()=>{pending=m.api().save();});await act(async()=>{m.saves[0].reject(Error('offline'));await pending;});assert.equal(output('Draft quantity'),'7');assert.equal(output('Draft status'),'dirty');assert.equal(output('Save error'),'offline');assert.ok(m.statuses.includes('failed'));
});
test('route override is invalidated when the saved server route changes and cannot reappear later',async()=>{
 const m=mount();assert.equal(output('Saved route'),'Original');await act(async()=>{await m.api().runRouteSave(async()=>({points:[routePoint('Locally committed')],dayIds:['d1'],redirects:{}}),[]);});assert.equal(output('Saved route'),'Locally committed');m.rerender({...m.original,routeWaypoints:[routePoint('Refreshed')]});assert.equal(output('Saved route'),'Refreshed');m.rerender(m.original);assert.equal(output('Saved route'),'Original');
});
