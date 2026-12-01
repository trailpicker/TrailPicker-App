import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import {render,fireEvent,screen,act} from '../helpers/dom.mjs';
import {foodPlanFixture} from '../fixtures/domain.mjs';
import sourceLoader from '../helpers/load-source.cjs';
import {projectFoodPlan} from '../../lib/food-plan.ts';
import {createRequire} from 'node:module';
// tsx compiles these .tsx modules to CommonJS. Require their actual exports
// instead of relying on Node's version-dependent ESM default interop.
const requireSource=createRequire(import.meta.url);
const {default:StopSelectPicker}=requireSource('../../components/builder/TripPlanner/StopSelectPicker.tsx');
const h=React.createElement;
const {default:FoodInventory}=sourceLoader.loadSource('components/builder/FoodInventorySection.tsx',{
 react:React,'react/jsx-runtime':jsxRuntime,'lucide-react':icons,
 'next/link':{default:({children,...props})=>h('a',props,children)},
 '@/lib/food-library-actions':{getRemoteFoodLibrary:async()=>null,putRemoteFoodLibrary:async()=>{throw Error('Unexpected library write');}},
 '@/components/builder/TripPlanner/StopSelectPicker':{default:StopSelectPicker},
});
const days=[{id:'d1',date:new Date('2026-11-20T00:00:00Z')}];
function mount(initialTarget={kind:'food-batch-edit'}){
 let current;const changes=[];
 function Host(){const [plan,setPlan]=React.useState(foodPlanFixture);const [target,changeTarget]=React.useState(initialTarget);React.useEffect(()=>{current=plan;},[plan]);return h('div',null,h('button',{onClick:()=>changeTarget({kind:'food',id:'bar'})},'Open details from workspace'),h('button',{onClick:()=>changeTarget({kind:'food-batch-edit'})},'Open batch editor from workspace'),h('button',{onClick:()=>setPlan(p=>({...p,foods:p.foods.map(f=>({...f,startingUnits:f.startingUnits+1}))}))},'Simulate edit in another panel'),h(FoodInventory,{buildId:'trip',plan,days,forecast:projectFoodPlan(plan,['d1'],[],0,0),format:n=>`${n} g`,inventoryTarget:target,onChange:p=>{changes.push(p);setPlan(p);}}));}
 const ui=render(h(React.StrictMode,null,h(Host)));return {ui,changes,plan:()=>current};
}
const button=name=>screen.getByRole('button',{name});
const archiveOats=()=>{fireEvent.click(screen.getByRole('checkbox',{name:'Select Oatmeal'}));fireEvent.click(button('Archive selected'));fireEvent.click(button('Archive food'));};
test('batch edit opens with selection enabled and resets selected items on target change',async()=>{
 const model=mount();await act(async()=>{});assert.ok(screen.getByRole('checkbox',{name:'Select Oatmeal'}));fireEvent.click(screen.getByRole('checkbox',{name:'Select Oatmeal'}));assert.ok(screen.getByText('1 selected'));fireEvent.click(button('Open details from workspace'));fireEvent.click(button('Open batch editor from workspace'));assert.equal(screen.getByRole('checkbox',{name:'Select Oatmeal'}).checked,false);assert.equal(model.changes.length,0);
});
test('archive and undo restore the complete previous food plan',async()=>{
 const model=mount();await act(async()=>{});const before=structuredClone(model.plan());archiveOats();assert.deepEqual(model.plan().foods.map(f=>f.id),['bar']);assert.ok(model.plan().foodTrash?.length);fireEvent.click(button('Undo deletion'));assert.deepEqual(model.plan(),before);
});
test('an independent plan edit invalidates stale undo without overwriting the new quantities',async()=>{
 const model=mount();await act(async()=>{});archiveOats();assert.ok(button('Undo deletion'));fireEvent.click(button('Simulate edit in another panel'));assert.equal(screen.queryByRole('button',{name:'Undo deletion'}),null);assert.equal(model.plan().foods[0].startingUnits,4);assert.deepEqual(model.plan().foods.map(f=>f.id),['bar']);
});

