import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h,StrictMode,useState} from 'react';
import {render,fireEvent,screen,waitFor,within,act} from '../helpers/dom.mjs';
import {inventoryRowsFixture} from '../fixtures/domain.mjs';
import {createRequire} from 'node:module';
// tsx compiles these .tsx modules to CommonJS. Require their actual exports
// instead of relying on Node's version-dependent ESM default interop.
const requireSource=createRequire(import.meta.url);
const {default:UnifiedInventory}=requireSource('../../components/builder/UnifiedInventory.tsx');
const {default:QuantityStepperControl}=requireSource('../../components/builder/QuantityStepperControl.tsx');
const {default:RemoveItemControl}=requireSource('../../components/builder/RemoveItemControl.tsx');
// JSDOM does not implement the native dialog top layer. Stub only that API.
const dialogProto=window.HTMLDialogElement.prototype;
if(!dialogProto.showModal)dialogProto.showModal=function(){this.setAttribute('open','');};
if(!dialogProto.close)dialogProto.close=function(){this.removeAttribute('open');};
const button=name=>screen.getByRole('button',{name});
const click=name=>fireEvent.click(button(name));
const search=value=>fireEvent.change(screen.getByRole('textbox',{name:'Search all inventory'}),{target:{value}});
const isPressed=name=>button(name).getAttribute('aria-pressed')==='true';
function mount(options={}){
 const {rows=inventoryRowsFixture(),active=true}=options;const targets=[],steps=[],added=[],removed=[],quantities=[];
 function Host(){const [target,setTarget]=useState(null);return h(UnifiedInventory,{rows,target,active,onTarget:value=>{targets.push(value);setTarget(value);},onAdd:value=>added.push(value),summary:[],archiveCount:2,onFoodQuantity:(...args)=>steps.push(args),onSetFoodQuantity:(...args)=>quantities.push(args),onRemove:row=>removed.push(row.id)},h('span',null,'Mounted inventory editor'));}
 const ui=render(h(StrictMode,null,h(Host)));return {ui,targets,steps,added,removed,quantities};
}
test('inventory shows all records and changes category through the mobile selector',()=>{
 mount();assert.equal(screen.getAllByRole('listitem').length,4);
 click('Inventory category');fireEvent.click(screen.getByRole('option',{name:/^Water/}));
 assert.ok(button('Edit Bottle'));assert.equal(screen.queryByRole('button',{name:'Edit Oatmeal'}),null);assert.equal(isPressed('Water'),true);
});
test('row opens the shared modal; closing returns to unchanged inventory view',()=>{
 const {targets,steps}=mount();click('Edit Oatmeal');assert.deepEqual(targets.at(-1),{kind:'food',id:'f'});
 const dialog=screen.getByRole('dialog',{name:'Edit food'});assert.ok(dialog.open);assert.ok(within(dialog).getByText('Mounted inventory editor'));
 click('Close inventory editor');assert.equal(targets.at(-1),null);assert.equal(dialog.open,false);assert.equal(isPressed('Row view'),true);
 click('Grid view');click('Increase Oatmeal');click('Decrease Oatmeal');assert.deepEqual(steps,[['f',1],['f',-1]]);
 click('Edit Oatmeal');fireEvent(screen.getByRole('dialog'),new window.Event('cancel',{cancelable:true}));assert.equal(targets.at(-1),null);assert.equal(isPressed('Grid view'),true);
});
test('search and needs-details filtering work across both views',()=>{
 mount();search('breakfast');assert.ok(button('Edit Oatmeal'));assert.equal(screen.queryByRole('button',{name:'Edit Bottle'}),null);click('Grid view');assert.ok(button('Edit Oatmeal'));assert.equal(screen.queryByRole('button',{name:'Edit Canister'}),null);
 click('Clear search');fireEvent.click(screen.getByRole('checkbox',{name:'Needs details'}));assert.ok(button('Edit Oatmeal'));assert.ok(button('Edit Canister'));assert.equal(screen.queryByRole('button',{name:'Edit Bottle'}),null);
 search('unmatched');assert.ok(screen.getByText('No matching items'));click('Clear filters');assert.equal(screen.getAllByRole('listitem').length,4);
});
test('grid preference restores after mounting and persists on change',async()=>{
 localStorage.setItem('trailpicker.inventory.view','grid');const {ui}=mount();await waitFor(()=>assert.equal(isPressed('Grid view'),true));click('Row view');assert.equal(localStorage.getItem('trailpicker.inventory.view'),'row');ui.unmount();mount();await waitFor(()=>assert.equal(isPressed('Row view'),true));
});
test('invalid storage preference falls back to rows and blocked storage remains usable',async()=>{
 localStorage.setItem('trailpicker.inventory.view','invalid');const {ui}=mount();await waitFor(()=>assert.equal(isPressed('Row view'),true));ui.unmount();
 const proto=Object.getPrototypeOf(localStorage);const previous=Object.getOwnPropertyDescriptor(proto,'getItem');const previousSet=Object.getOwnPropertyDescriptor(proto,'setItem');
 try{Object.defineProperty(proto,'getItem',{...previous,value:()=>{throw Error('storage blocked');}});Object.defineProperty(proto,'setItem',{...previousSet,value:()=>{throw Error('storage blocked');}});mount();await act(async()=>{});assert.equal(isPressed('Row view'),true);click('Grid view');assert.equal(isPressed('Grid view'),true);}finally{Object.defineProperty(proto,'getItem',previous);Object.defineProperty(proto,'setItem',previousSet);}
});
test('global add actions and category-specific editor callbacks use their original record types',()=>{
 const {added,targets}=mount();click('Water');click('Add item');click('Fuel supply');assert.deepEqual(added,['fuel']);assert.equal(isPressed('Fuel'),true);click('Food');click('Batch edit food');assert.deepEqual(targets.at(-1),{kind:'food-batch-edit'});click('Recently removed (2)');assert.deepEqual(targets.at(-1),{kind:'food-trash'});
});
test('group collapse is temporary while searching and restored when clearing search',()=>{
 mount();click('Sort inventory');fireEvent.click(screen.getByRole('option',{name:'Group by category'}));click('Collapse Food');assert.equal(screen.queryByRole('button',{name:'Edit Oatmeal'}),null);search('breakfast');assert.ok(button('Edit Oatmeal'));click('Clear search');assert.equal(screen.queryByRole('button',{name:'Edit Oatmeal'}),null);click('Expand Food');assert.ok(button('Edit Oatmeal'));
});
test('direct quantity input rejects invalid text and commits valid values; blocked removal is inert',()=>{
 const rows=inventoryRowsFixture();rows[0].decreaseDisabled=true;rows[3].removeBlocked='Remove in Builder';const {quantities,steps,removed}=mount({rows});
 for(const view of ['Row view','Grid view']){click(view);const input=screen.getByRole('textbox',{name:'Quantity for Oatmeal'});fireEvent.change(input,{target:{value:'7.25'}});fireEvent.blur(input);assert.deepEqual(quantities.at(-1),['f',7.25]);fireEvent.change(input,{target:{value:'-5'}});fireEvent.blur(input);assert.equal(input.value,'4');assert.equal(button('Decrease Oatmeal').disabled,true);click('Decrease Oatmeal');assert.equal(button('Remove Stove').disabled,true);click('Remove Stove');}
 assert.deepEqual(quantities,[['f',7.25],['f',7.25]]);assert.deepEqual(steps,[]);assert.deepEqual(removed,[]);click('Remove Bottle');assert.deepEqual(removed,['w']);
});
test('shared quantity control emits deltas, restores invalid input and respects disabled buttons',()=>{
 const values=[],deltas=[];render(h(QuantityStepperControl,{quantityLabel:2,onChange:v=>deltas.push(v),onSetQuantity:v=>values.push(v),decreaseDisabled:true}));click('Increase quantity');click('Decrease quantity');assert.deepEqual(deltas,[1]);const input=screen.getByRole('textbox',{name:'Set quantity'});fireEvent.change(input,{target:{value:'10001'}});fireEvent.blur(input);assert.equal(input.value,'2');assert.deepEqual(values,[]);fireEvent.change(input,{target:{value:'3.5'}});fireEvent.blur(input);assert.deepEqual(values,[3.5]);
});
test('shared removal button honors disabled and submit semantics',()=>{
 let removed=0;const ui=render(h('div',null,h(RemoveItemControl,{onClick:()=>removed++,disabled:true,label:'Remove blocked'}),h(RemoveItemControl,{onClick:()=>removed++,label:'Remove available'}),h(RemoveItemControl,{type:'submit',label:'Submit removal'})));fireEvent.click(within(ui.container).getByRole('button',{name:'Remove blocked'}));assert.equal(removed,0);click('Remove available');assert.equal(removed,1);assert.equal(button('Submit removal').type,'submit');
});



