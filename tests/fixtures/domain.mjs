// Fresh domain fixtures: no mutable object is shared between tests.
export function inventoryRowsFixture(){return [
 {kind:'food',id:'f',group:'food',name:'Oatmeal',detail:'Weight unknown',quantity:'4 items',stepQuantity:4,weight:'Unknown',scheduled:'2 items',unassigned:'2 items',attention:true,searchText:'breakfast'},
 {kind:'container',id:'w',group:'water',name:'Bottle',detail:'Clean-water container · 1 L capacity · Builder',quantity:'0.5 L',capacity:'1 L',weight:'500 g',attention:false,searchText:''},
 {kind:'fuel',id:'s',group:'fuel',name:'Canister',detail:'Fuel supply · Day 2',quantity:'Unknown',availability:'Day 2',weight:'Unknown',attention:true,searchText:''},
 {kind:'stove',id:'e',group:'equipment',name:'Stove',detail:'Stove · Builder',quantity:'1 item',weight:'In Builder',attention:false,searchText:''},
];}
export function foodPlanFixture(){return {foods:[{id:'oats',name:'Oatmeal',unitType:'item',startingUnits:4,gramsPerUnit:50,countInPack:true},{id:'bar',name:'Energy bar',unitType:'bar',startingUnits:3,gramsPerUnit:45,countInPack:true}],meals:[]};}
export function withLegacySupplyTemplate(plan,id='t1'){
 const definition={...plan.supplies[0]};delete definition.id;delete definition.linkedGearItemId;delete definition.participantId;
 return {...plan,supplyTemplates:[{id,name:definition.name,definition}]};
}
