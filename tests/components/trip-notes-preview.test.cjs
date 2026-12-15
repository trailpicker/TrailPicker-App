const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const jsx=(type,props)=>({type,props:props??{}});
const walk=n=>Array.isArray(n)?n.flatMap(walk):n?.props?[n,...walk(n.props.children)]:[];
const label=n=>n.props.children;
function setup(notes,extra={}){
 const states=[],effects=[],writes=[];let cursor=0;const ref={current:null};
 const react={useId:()=>':notes:',useRef:()=>ref,useEffect:fn=>effects.push(fn),useState(init){const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];}};
 const component=loadSource('components/builder/TripPlanner/TripInformation.tsx',{react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({},{get:(_,k)=>String(k)}),'next/navigation':{useRouter:()=>({refresh(){}})},'@/components/ui/PlannerDialog':{default:'PlannerDialog',plannerDialogHeader:'header',plannerDialogClose:'close'},'@/lib/tracked-build-actions':{saveTripLogistics:async f=>{writes.push(Object.fromEntries(f));return {editToken:'next'};}},'./PermitReservationManager':{BookingList:'BookingList'},'../workspace/WorkspaceContext':{useWorkspace:()=>null}}).default;
 const props={buildId:'b',value:{notes,...extra},editToken:'initial'};
 const render=()=>{cursor=0;effects.length=0;return walk(component(props));};
 const find=(nodes,name)=>nodes.find(n=>n.type==='button'&&(label(n)===name||n.props['aria-label']===name));
 const expand=()=>{let nodes=render();nodes.find(n=>n.props['aria-expanded']===false).props.onClick();return render();};
 const measure=(scrollHeight,clientHeight)=>{ref.current={scrollHeight,clientHeight};const oldWindow=global.window,oldDocument=global.document;global.window={addEventListener(){},removeEventListener(){}};global.document={};try{effects[1]()?.();}finally{global.window=oldWindow;global.document=oldDocument;}return render();};
 return {render,find,expand,measure,writes};
}
test('long note is visually clamped, wraps unbroken words and keeps full saved text',()=>{
 const note='d'.repeat(4900);const h=setup(note);let nodes=h.expand();const preview=nodes.find(n=>n.type==='p'&&n.props.className.includes('line-clamp-3'));assert.equal(preview.props.children,note);assert.match(preview.props.className,/max-h-\[3\.75rem\]/);assert.match(preview.props.className,/overflow-wrap:anywhere/);assert.ok(nodes.some(n=>n.props.className?.includes('items-start gap-2.5')));
 nodes=h.measure(1000,60);h.find(nodes,'View notes').props.onClick();nodes=h.render();assert.ok(nodes.some(n=>n.type==='PlannerDialog'));const full=nodes.find(n=>n.type==='p'&&n.props.children===note&&!n.props.className.includes('line-clamp'));assert.ok(full);assert.equal(nodes.some(n=>n.type==='textarea'),false);assert.equal(h.writes.length,0);h.find(nodes,'Close').props.onClick();assert.ok(!h.render().some(n=>n.type==='PlannerDialog'));
});
test('short notes and empty notes do not show View notes',()=>{for(const note of ['A short note','']){const h=setup(note);h.expand();const nodes=h.measure(20,20);assert.equal(h.find(nodes,'View notes'),undefined);assert.ok(h.find(nodes,'Edit trip notes'));}});
test('full note can be edited from viewer; cancel preserves saved note and save sends complete text',async()=>{
 const note='long '.repeat(500);const h=setup(note);h.expand();let nodes=h.measure(1000,60);h.find(nodes,'View notes').props.onClick();nodes=h.render();h.find(nodes,'Edit notes').props.onClick();nodes=h.render();let field=nodes.find(n=>n.type==='textarea');assert.equal(field.props.value,note);field.props.onChange({target:{value:'discard'}});nodes=h.render();h.find(nodes,'Cancel').props.onClick();assert.equal(h.writes.length,0);nodes=h.render();h.find(nodes,'Edit trip notes').props.onClick();nodes=h.render();field=nodes.find(n=>n.type==='textarea');assert.equal(field.props.value,note);const changed='x'.repeat(4900);field.props.onChange({target:{value:changed}});nodes=h.render();h.find(nodes,'Save changes').props.onClick();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.writes[0].notes,changed);assert.equal(h.writes[0].scope,'notes');assert.equal(h.writes[0].expectedEditToken,'initial');assert.ok(!h.render().some(n=>n.type==='PlannerDialog'));
});

test('existing access information appears in the single notes editor, with no separate UI',()=>{const h=setup('Existing notes',{transportation:'Bus',parking:'Lot'});let nodes=h.expand();h.find(nodes,'Edit trip notes').props.onClick();nodes=h.render();const field=nodes.find(n=>n.type==='textarea');assert.equal(field.props.value,'Existing notes\n\nTransportation: Bus\n\nParking & trailhead access: Lot');assert.equal(h.writes.length,0);});
test('combined notes exceeding the limit stay readable and cannot be silently saved',()=>{const h=setup('x'.repeat(4900),{parking:'p'.repeat(500)});let nodes=h.expand();h.find(nodes,'Edit trip notes').props.onClick();nodes=h.render();assert.ok(nodes.find(n=>n.type==='textarea').props.value.length>5000);assert.equal(h.find(nodes,'Save changes').props.disabled,true);assert.ok(nodes.some(n=>n.props.role==='alert'));assert.equal(h.writes.length,0);});

