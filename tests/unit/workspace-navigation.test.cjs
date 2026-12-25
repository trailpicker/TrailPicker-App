const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {initialWorkspace,workspaceForAnchor,WORKSPACES}=loadSource('components/builder/workspace/workspace-navigation.ts');
test('classic links enter the correct experimental workspace',()=>{
  assert.equal(initialWorkspace('trip'),'route');
  assert.equal(initialWorkspace('gear'),'gear');
  assert.equal(initialWorkspace(undefined),'gear');
  for(const view of WORKSPACES)assert.equal(initialWorkspace('trip',view),view);
  assert.equal(initialWorkspace('trip','invalid'),'route');
});
test('existing cross-tool links select the correct workspace and route panel',()=>{
  assert.deepEqual(workspaceForAnchor('#compatibility-details'),{workspace:'analysis',anchor:'compatibility-details'});
  assert.deepEqual(workspaceForAnchor('#weather'),{workspace:'route',panel:'weather',anchor:'weather'});
  assert.deepEqual(workspaceForAnchor('#analysis'),{workspace:'route',panel:'terrain',anchor:'analysis'});
  assert.deepEqual(workspaceForAnchor('#consumables'),{workspace:'supplies',anchor:'consumables'});
  assert.deepEqual(workspaceForAnchor('#carried-weight'),{workspace:'analysis',anchor:'carried-weight'});
  assert.deepEqual(workspaceForAnchor('#trip-information'),{workspace:'info',anchor:'trip-information'});
  assert.deepEqual(workspaceForAnchor('#meal-planning'),{workspace:'route',panel:'itinerary',anchor:'meal-planning'});
  assert.equal(workspaceForAnchor('#unrecognized'),undefined);
});
