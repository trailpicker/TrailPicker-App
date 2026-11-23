import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validateOtherConsumables,readOtherConsumables,projectOtherConsumables,
  saveOtherSupplyTemplate,addOtherSupplyFromTemplate,saveOtherUsageTemplate,applyOtherUsageTemplate,
  exportOtherTemplateLibrary,importOtherTemplateLibrary,pruneOtherParticipants,detachOtherGearLinks,
  remapOtherConsumableDays,pruneOtherConsumableDays,
} from '../lib/other-consumables.ts';
import {emptyFoodPlan,readFoodPlan,validateFoodPlan} from '../lib/food-plan.ts';
import {exportOtherConsumablesCsv,printableTripHtml} from '../lib/trip-resources-export.ts';
const days=['d1','d2','d3'];
const supply=(patch={})=>({id:'s1',name:'<script>Private sunscreen</script>',category:'Sun protection',unit:'mL',startingQuantity:70,capacity:100,gramsPerUnit:1.2,tareGrams:25,countContentsInPack:true,countTareInPack:true,linkedGearItemId:undefined,participantId:undefined,notes:'=SECRET PERSONAL NOTES',...patch});
const plan=()=>({version:1,supplies:[supply()],events:[]});
const newId=()=>{let i=0;return()=>`created-${++i}`;};
const trip=(other=plan())=>{const foodPlan=emptyFoodPlan();foodPlan.otherConsumables=other;return {name:'Other consumable trip',days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,7,2+i))})),points:[],bookings:[],logistics:{},packLines:[],foodPlan};};

test('v133 existing v132 plans validate unchanged',()=>{
  const p=plan(); assert.deepEqual(validateOtherConsumables(p,[],days),p);
  assert.deepEqual(readOtherConsumables(p),p);
});
test('v133 saving a supply template omits gear and participant links',()=>{
  const input=plan();input.supplies[0]={...supply({linkedGearItemId:'builder-1',countTareInPack:false,participantId:'hiker-1'})};
  const result=saveOtherSupplyTemplate(input,'s1','tpl1');
  const template=result.supplyTemplates[0];
  assert.equal(template.definition.linkedGearItemId,undefined);
  assert.equal(template.definition.participantId,undefined);
  assert.equal(template.definition.countTareInPack,false);
  assert.equal(template.definition.name,input.supplies[0].name);
  assert.deepEqual(input.supplyTemplates,undefined);
  assert.deepEqual(validateOtherConsumables(result,['hiker-1'],days),result);
});
test('v133 template creates fresh supply with no linked gear, owner or old events',()=>{
  const original={...plan(),events:[{id:'old',dayId:'d1',supplyId:'s1',order:0,kind:'use',quantity:5}]};
  const stored=saveOtherSupplyTemplate(original,'s1','template');
  const added=addOtherSupplyFromTemplate(stored,'template','new-supply');
  assert.equal(added.supplies.length,2);
  assert.equal(added.supplies[1].id,'new-supply');
  assert.deepEqual(added.events,original.events);
  assert.equal(added.supplies[1].startingQuantity,70);
  assert.notEqual(added.supplies[0],added.supplies[1]);
});
test('v133 adding unknown supply template or duplicate supply fails',()=>{
  assert.throws(()=>addOtherSupplyFromTemplate(plan(),'none','new'),/not found/);
  const p=saveOtherSupplyTemplate(plan(),'s1','template');
  assert.throws(()=>addOtherSupplyFromTemplate(p,'template','s1'),/duplicate ID/);
});
test('v133 templates reject malicious fields and invalid capacities',()=>{
  const p=saveOtherSupplyTemplate(plan(),'s1','t1');
  assert.throws(()=>validateOtherConsumables({...p,supplyTemplates:[{...p.supplyTemplates[0],definition:{...p.supplyTemplates[0].definition,linkedGearItemId:'secret'}}]}),/template/);
  assert.throws(()=>validateOtherConsumables({...p,supplyTemplates:[{...p.supplyTemplates[0],definition:{...p.supplyTemplates[0].definition,startingQuantity:101}}]}),/Invalid Other/);
  assert.throws(()=>validateOtherConsumables({...p,supplyTemplates:[p.supplyTemplates[0],p.supplyTemplates[0]]}),/Duplicate/);
});
test('v133 usage templates save measured unit and quantity',()=>{
  const p=saveOtherUsageTemplate(plan(),'s1',10,'Daily sunscreen','usage-1');
  assert.deepEqual(p.usageTemplates[0],{id:'usage-1',name:'Daily sunscreen',unit:'mL',quantity:10});
  assert.deepEqual(validateOtherConsumables(p,[],days),p);
});
test('v133 template applied to selected days creates ordinary chronological use events',()=>{
  const p=saveOtherUsageTemplate(plan(),'s1',10,'Daily sunscreen','usage-1');
  const applied=applyOtherUsageTemplate(p,'usage-1','s1',['d1','d3'],newId());
  assert.equal(applied.events.length,2);
  assert.deepEqual(applied.events.map(e=>e.dayId),['d1','d3']);
  assert.ok(applied.events.every(e=>e.kind==='use'&&e.quantity===10&&e.templateId==='usage-1'));
  assert.equal(projectOtherConsumables(applied,days).endingSupplies[0].quantity,50);
});
test('v133 applying same usage preset again is idempotent',()=>{
  const p=saveOtherUsageTemplate(plan(),'s1',5,'Daily use','usage-1');
  const once=applyOtherUsageTemplate(p,'usage-1','s1',days,newId());
  const twice=applyOtherUsageTemplate(once,'usage-1','s1',days,newId());
  assert.deepEqual(twice,once);
  assert.equal(twice.events.length,3);
});
test('v133 template application appends after existing same-day events without replacing them',()=>{
  const p=saveOtherUsageTemplate(plan(),'s1',5,'Daily use','u1');
  p.events.push({id:'manual',dayId:'d2',supplyId:'s1',kind:'replenish',quantity:10,order:4});
  const applied=applyOtherUsageTemplate(p,'u1','s1',['d2'],newId());
  assert.equal(applied.events[1].order,5);
  assert.equal(applied.events[0].order,4);
  assert.equal(validateOtherConsumables(applied,[],days).events.length,2);
});
test('v133 unknown usage preset remains unknown and never invents weight',()=>{
  const p=saveOtherUsageTemplate(plan(),'s1',null,'Unknown daily','u1');
  const applied=applyOtherUsageTemplate(p,'u1','s1',['d1'],newId());
  assert.equal(projectOtherConsumables(applied,days).trace[0].requested,null);
  assert.equal(projectOtherConsumables(applied,days).days[0].unknownDuringDay,true);
});
test('v133 countable uses reject fractional usage presets',()=>{
  const p={version:1,supplies:[supply({unit:'use',startingQuantity:12,capacity:15,gramsPerUnit:3})]};
  assert.throws(()=>saveOtherUsageTemplate(p,'s1',1.5,'Fraction','u1'),/Invalid/);
});
test('v133 custom units only match the exact custom unit label',()=>{
  const p={version:1,supplies:[supply({unit:'custom',customUnit:'wipes'}),supply({id:'s2',unit:'custom',customUnit:'sachets'})]};
  const stored=saveOtherUsageTemplate(p,'s1',2,'Daily wipes','u1');
  assert.throws(()=>applyOtherUsageTemplate(stored,'u1','s2',['d1'],newId()),/unit does not match/);
});
test('v133 portable JSON contains definitions but no inventory, trips or references',()=>{
  const p=saveOtherSupplyTemplate({...plan(),supplies:[supply({linkedGearItemId:'builder',countTareInPack:false,participantId:'hiker'})]},'s1','t1');
  const withUsage=saveOtherUsageTemplate(p,'s1',10,'Daily','u1');
  withUsage.events=[{id:'secret-event',dayId:'d1',order:0,supplyId:'s1',kind:'use',quantity:2}];
  const json=exportOtherTemplateLibrary(withUsage);
  for(const str of ['secret-event','builder','hiker','"d1"','"s1"','"t1"'])assert.ok(!json.includes(str),str);
  assert.equal(JSON.parse(json).supplyTemplates[0].definition.name,withUsage.supplies[0].name);
});
test('v133 import regenerates IDs and can be reused on a different trip',()=>{
  const source=saveOtherUsageTemplate(saveOtherSupplyTemplate(plan(),'s1','t1'),'s1',6,'Daily','u1');
  const imported=importOtherTemplateLibrary({version:1,supplies:[]},exportOtherTemplateLibrary(source),newId());
  assert.equal(imported.supplies.length,0);
  assert.equal(imported.events,undefined);
  assert.equal(imported.supplyTemplates.length,1);
  assert.equal(imported.usageTemplates.length,1);
  assert.notEqual(imported.supplyTemplates[0].id,'t1');
  assert.notEqual(imported.usageTemplates[0].id,'u1');
  assert.deepEqual(validateOtherConsumables(imported),imported);
});
test('v133 import rejects invented keys, oversized payloads and corrupted definitions',()=>{
  const p=plan();
  assert.throws(()=>importOtherTemplateLibrary(p,'{',newId()),/JSON/);
  assert.throws(()=>importOtherTemplateLibrary(p,'a'.repeat(256001),newId()),/too large/);
  assert.throws(()=>importOtherTemplateLibrary(p,JSON.stringify({format:'trailpicker-other-templates',version:1,supplyTemplates:[],usageTemplates:[],inventory:[1]}),newId()),/Invalid/);
  const data=JSON.parse(exportOtherTemplateLibrary(saveOtherSupplyTemplate(p,'s1','t1')));
  data.supplyTemplates[0].definition.linkedGearItemId='builder-secret';
  assert.throws(()=>importOtherTemplateLibrary(p,JSON.stringify(data),newId()),/template/);
});
test('v133 malformed persisted templates are skipped without deleting supplies',()=>{
  const p=saveOtherSupplyTemplate(plan(),'s1','t1');
  p.supplyTemplates.push({id:'bad',name:'Bad',definition:{unit:'nonsense'}});
  assert.equal(readOtherConsumables(p).supplyTemplates.length,1);
  assert.equal(readOtherConsumables(p).supplies.length,1);
});
test('v133 templates survive Food Plan save and read',()=>{
  const p=saveOtherUsageTemplate(saveOtherSupplyTemplate(plan(),'s1','t1'),'s1',7,'Daily','u1');
  const food=emptyFoodPlan();food.otherConsumables=p;
  const validated=validateFoodPlan(food,days,[]);
  assert.deepEqual(readFoodPlan({phase7:validated}).otherConsumables,p);
});
test('v133 templates survive day remapping, and removed-day events are pruned',()=>{
  const p=applyOtherUsageTemplate(saveOtherUsageTemplate(plan(),'s1',4,'Daily','u1'),'u1','s1',days,newId());
  const remapped=remapOtherConsumableDays(p,new Map([['d1','copy1'],['d2','copy2'],['d3','copy3']]));
  assert.equal(remapped.usageTemplates[0].name,'Daily');
  assert.equal(remapped.events[0].dayId,'copy1');
  const pruned=pruneOtherConsumableDays(p,new Set(['d2','d3']));
  assert.equal(pruned.events.length,1);
  assert.equal(pruned.usageTemplates.length,1);
});
test('v133 participant and gear cleanup leaves templates reference-free',()=>{
  const p=saveOtherSupplyTemplate({...plan(),supplies:[supply({linkedGearItemId:'b',countTareInPack:false,participantId:'h'})]},'s1','t1');
  const result=detachOtherGearLinks(pruneOtherParticipants(p,new Set()));
  assert.deepEqual(result.supplyTemplates,p.supplyTemplates);
  assert.equal(result.supplies[0].linkedGearItemId,undefined);
  assert.equal(result.supplies[0].participantId,undefined);
});
test('v133 default CSV hides private supply and event names',()=>{
  const p=plan();p.events=[{id:'=SECRET EVENT',dayId:'d1',supplyId:'s1',order:0,kind:'use',quantity:10,notes:'private stop'}];
  const out=exportOtherConsumablesCsv(trip(p));
  for(const value of ['Private sunscreen','SECRET PERSONAL NOTES','SECRET EVENT','private stop','Sun protection'])assert.ok(!out.includes(value),value);
  assert.match(out,/Daily subtotal/);assert.match(out,/Day 1/);
});
test('v133 private CSV includes names and neutralizes formula injection',()=>{
  const p=plan();p.supplies[0].name='=HYPERLINK("https://bad.test")';
  const out=exportOtherConsumablesCsv(trip(p),true);
  assert.ok(out.includes("'=HYPERLINK"));
  assert.ok(out.includes("'=SECRET PERSONAL NOTES"));
  assert.match(out,/Private supplies/);
});
test('v133 CSV unknown mass stays marked incomplete',()=>{
  const p=plan();p.supplies[0].gramsPerUnit=null;
  const out=exportOtherConsumablesCsv(trip(p));
  assert.ok(out.includes('"Yes"'));
});
test('v133 printable checklist includes Other Consumables only with private details enabled',()=>{
  const normal=printableTripHtml(trip(),false);
  const priv=printableTripHtml(trip(),true);
  assert.ok(!normal.includes('Private sunscreen'));
  assert.ok(priv.includes('Private sunscreen'));
  assert.ok(!priv.includes('<script>Private sunscreen</script>'));
  assert.ok(priv.includes('&lt;script&gt;Private sunscreen&lt;/script&gt;'));
});
test('v133 Builder-linked tare is not duplicated in printed Other checklist',()=>{
  const p=plan();p.supplies[0]={...supply({linkedGearItemId:'gear',countTareInPack:false})};
  const output=printableTripHtml(trip(p),true);
  assert.ok(output.includes('container counted in Builder'));
  assert.ok(!output.includes('25 g container'));
});
test('v133 client UI connects reusable templates, usage presets, search and import',()=>{
  const text=fs.readFileSync(new URL('../components/builder/OtherConsumablesSection.tsx',import.meta.url),'utf8');
  for(const key of ['saveOtherSupplyTemplate','addOtherSupplyFromTemplate','saveOtherUsageTemplate','applyOtherUsageTemplate','importOtherTemplateLibrary','exportOtherTemplateLibrary','Find supplies'])assert.match(text,new RegExp(key));
  assert.match(fs.readFileSync(new URL('../components/builder/BuildDataTools.tsx',import.meta.url),'utf8'),/"other", "Other consumables"/);
});
test('v133 packing CSV includes only separately counted Other contents and tare',async()=>{
  const {exportPackCsv}=await import('../lib/trip-resources-export.ts');
  const p=plan();
  assert.match(exportPackCsv(trip(p)),/Other contents/);
  assert.match(exportPackCsv(trip(p)),/Other packaging/);
  p.supplies[0]={...supply({linkedGearItemId:'gear',countTareInPack:false})};
  assert.doesNotMatch(exportPackCsv(trip(p)),/Other packaging/);
  p.supplies[0].countContentsInPack=false;
  assert.doesNotMatch(exportPackCsv(trip(p)),/Other contents/);
});

