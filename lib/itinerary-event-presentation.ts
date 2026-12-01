/** UI-only formatting. Never changes the report, inventory, ordering, or event identity. */
import type {ModeEvent,ResourceFilter} from './itinerary-consumables';
import {filteredLedgerTransactions,ledgerQuantity} from './itinerary-ledger-view';
import {refillTreatmentNotices} from './water-system';

export function isTimelineEvent(event:ModeEvent):boolean {
  return !(event.derived && event.outcome?.origin==='fuel-day');
}

export function presentItineraryEvent(event:ModeEvent,filter:ResourceFilter){
  const entries=filteredLedgerTransactions(event,filter);
  const issues=new Set<string>();
  let label=event.category==='water'&&event.label==='Refill'?'Water refill':event.label;
  let detail=event.detail;
  let amount=event.amount;
  let amountNote='';
  if(event.category==='water'&&event.label==='Refill'&&event.outcome?.requested!=null)amount=`+${ledgerQuantity(event.outcome.requested,'L')}`;
  if(event.category==='food'&&!event.derived){
    const count=Number(event.amount.match(/^\d+/)?.[0]);
    const ingredients=Number.isFinite(count)?count===0?'No ingredients added':`${count} ingredient${count===1?'':'s'}`:event.amount;
    detail=event.detail.toLowerCase()===event.label.trim().toLowerCase()?ingredients:[event.detail,ingredients].filter(Boolean).join(' · ');
    amount='';
  }
  if(event.category==='fuel'&&label==='Fuel usage')label='Fuel use';
  if(event.derived)detail=event.outcome?.origin==='automatic-water'?'Estimated consumption':event.outcome?.origin==='day-arrival'?'Start-of-day arrival':event.outcome?.kind==='handoff'?'Supply handoff':'Read-only';
  if(event.warning&&event.outcome?.origin!=='automatic-water')issues.add('Review event location');
  if(!entries.length&&!event.derived){
    if(event.category==='water'||event.category==='fuel')issues.add('Amount could not be calculated');
    if(event.category==='food'&&amount===''&&!detail.includes('No ingredients added'))issues.add('Ingredient quantities could not be calculated');
  }
  for(const entry of entries){
    const category=entry.category;
    const resource=category==='food'?'Food':category==='water'?'Water':category==='fuel'?'Fuel':'Supply';
    if(entry.kind==='pickup')continue;
    if(entry.requested==null||entry.fulfilled==null||entry.evidence==='unknown')issues.add(`${resource} quantity uncertain`);
    else if(entry.requested>entry.fulfilled+1e-6){
      if(entries.length===1&&(event.category==='water'||event.category==='fuel')&&!event.derived){
        amountNote=`${ledgerQuantity(entry.fulfilled,entry.unit)} fulfilled`;
      }
      if(entry.origin==='automatic-water'){amountNote=`${ledgerQuantity(entry.fulfilled,entry.unit)} covered`;}else issues.add(`${resource} ${entry.kind==='add'?'refill or receipt incomplete':'use not fully covered'}`);
    }
    // Translate warnings without exposing source identifiers or implementation text.
    for(const warning of entry.warnings){
      const w=warning.toLowerCase();
      if(w.includes('estimated water may run out'))issues.add('Estimated water may run out before the next stop');
      else if(w.includes('additional water use exceeds available clean water'))issues.add('Water use not fully covered');
      else if(w.includes('estimated water shortage'))issues.add('Estimated water shortage for cooking or camp use');
      else if(w.includes('estimated clean water below'))issues.add('Estimated clean water below reserve');
      else if(w.includes('no treatment planned'))issues.add(refillTreatmentNotices.missing.title);
      else if(w.includes('water safety unverified')||w.includes('planned treatment does not verify water safety')){if(!event.treatmentName)issues.add(refillTreatmentNotices.missing.title);}
      else if(w.includes('verify source and treatment')){if(!event.treatmentName)issues.add(refillTreatmentNotices.missing.title);}
      else if(w.includes('marked unavailable'))issues.add('Water source reported unavailable');
      else if(w.includes('seasonal water'))issues.add('Seasonal source may be dry');
      else if(category==='water'&&w.includes('osm default flow assumption'))issues.add('Refill based on mapped flow');
      else if(w.includes('no reported availability'))issues.add('Verify water availability');
      else if(w.includes('not linked to a mapped source'))issues.add('Water source not linked');
      else if(w.includes('exceeded container capacity'))issues.add('Container capacity exceeded');
      else if(w.includes('insufficient stock'))issues.add('Insufficient food stock');
      else if(w.includes('filter lifetime is untracked; rated capacity is not checked'))continue;
      else if(w.includes('filter lifetime is untracked'))issues.add('Filter capacity not tracked');
      else if(w.includes('filter')&&(w.includes('capacity')||w.includes('lifetime')))issues.add('Check remaining filter capacity');
      else if(w.includes('chemical treatment supply')&&w.includes('no recorded rated coverage'))issues.add('Treatment coverage not set');
      else if(w.includes('chemical treatment supply')&&w.includes('insufficient'))issues.add('Insufficient treatment supplies');
      else if(w.includes('linked refill treatment is missing'))issues.add('Treatment equipment missing');
      else if(w.includes('treatment'))issues.add('Review water treatment');
      else if(w.includes('unknown')||w.includes('uncertain')||w.includes('unconfirmed'))issues.add(`${resource} quantity uncertain`);
      else if(w.includes('could not be fully completed')||w.includes('cannot fulfill')||w.includes('shortage')){if(!(entry.requested!=null&&entry.fulfilled!=null&&entry.requested>entry.fulfilled+1e-6))issues.add(`${resource} use not fully covered`);}
      else if(w.includes('unavailable'))issues.add(`${resource} supply unavailable`);
      else issues.add(`Review ${resource.toLowerCase()} plan`);
    }
  }
  // Refills display the projected addition, not the requested volume. Keep
  // the request visible when a known forecast cannot fulfill it.
  if(event.category==='water'&&event.label==='Refill'&&event.stopId!==null){
    const projection=refillProjection(event);
    const receipt=event.outcome?.kind==='add'?event.outcome:entries.find(e=>e.kind==='add');
    amount=projection?.amount??'Unknown';amountNote='';
    if(projection?.partial&&projection.requested){
      detail=[detail,`${projection.requested} requested`].filter(Boolean).join(' · ');
      if(issues.has('Container capacity exceeded'))issues.delete('Water refill or receipt incomplete');
    }else if(!projection){
      const requested=receipt?.requested!=null?ledgerQuantity(receipt.requested,'L'):event.detail==='Refill to full'?null:event.amount.replace(/^\+/, '');
      if(requested)detail=[detail,`${requested} requested`].filter(Boolean).join(' · ');
    }
  }
  // An unplaced event is a request, not a timed transaction. The ledger's
  // end-of-day scenario cannot establish its actual fulfillment or capacity.
  // Preserve configuration, unknown quantities, and source/treatment warnings.
  if(event.stopId===null){
    amountNote='';
    if(event.category==='water'&&event.label==='Refill'){
      amount=event.detail==='Refill to full'?'':event.amount;
      detail=event.detail;
    }
    for(const issue of issues){
      if(/^(Water|Fuel|Food|Supply) (use not fully covered|refill or receipt incomplete|supply unavailable)$/.test(issue)||
         ['Container capacity exceeded','Insufficient food stock','Estimated water may run out before the next stop','Estimated water shortage for cooking or camp use','Estimated clean water below reserve'].includes(issue))issues.delete(issue);
    }
  }
  // Availability is already visible in the water stop header; avoid repeating it in a normal refill row.
  if(issues.has('Water source reported unavailable'))issues.delete('Water refill or receipt incomplete');
  if(event.treatmentName&&event.category==='water'&&event.label==='Refill')detail=[detail,`Treatment: ${event.treatmentName}`].filter(Boolean).join(' · ');
  if(event.category==='water'&&entries.some(e=>e.origin==='water-fuel')){const fuel=entries.find(e=>e.origin==='water-fuel')!;detail=[detail,fuel.requested==null?'Fuel unspecified':`Fuel: ${ledgerQuantity(fuel.requested,'g')}`].filter(Boolean).join(' · ');}
  if(event.category==='water'){const compact=(value:string)=>value.replace(/(\d+\.\d{3,})(?= L)/g,match=>{const n=Number(match);return n>0&&n<.01?match:String(Number(n.toFixed(2)));});amount=compact(amount);amountNote=compact(amountNote);}
  return {label,detail,amount,amountNote,issues:[...issues]};
}



/** Refill summaries use the projected accepted volume, not the requested volume. */
export function refillProjection(event:ModeEvent){
  if(event.category!=='water'||event.label!=='Refill'||event.derived||event.stopId===null)return null;
  const entry=event.outcome??event.transactions?.find(e=>e.category==='water'&&e.kind==='add');
  if(!entry||entry.kind!=='add'||entry.evidence==='unknown'||entry.fulfilled==null||!Number.isFinite(entry.fulfilled))return null;
  const quantity=(n:number)=>`${Number(n.toFixed(n>0&&n<.01?3:2))} L`;
  const partial=entry.requested!=null&&entry.requested>entry.fulfilled+1e-6;
  return {amount:`+${quantity(entry.fulfilled)}`,requested:entry.requested==null?null:quantity(entry.requested),accepted:quantity(entry.fulfilled),partial,empty:entry.fulfilled===0};
}

/** Group identical warnings within a card, retaining distinct refill outcomes. */
export function itineraryEventWarnings(rows:readonly ModeEvent[],filter:ResourceFilter){
  const result=new Map<string,{id:string;title:string;detail?:string;informational?:boolean;advisory?:boolean}>();
  for(const event of rows){
    const {issues}=presentItineraryEvent(event,filter);
    const refill=refillProjection(event);
    for(const issue of issues){
      let title=issue,detail:string|undefined;
      let informational=false;
      if(issue==='Container capacity exceeded'){
        const treatmentLimited=issues.some(i=>['Check remaining filter capacity','Insufficient treatment supplies','Treatment coverage not set','Treatment equipment missing'].includes(i));
        title=!treatmentLimited&&refill?.partial&&refill.empty?'No refill capacity remaining':'Container capacity reached';
        detail=!treatmentLimited&&refill?.partial&&refill.requested?`${refill.accepted} of ${refill.requested} requested can fit (est.).`:'Requested refill exceeds available container capacity.';
      }else if(issue==='Water refill or receipt incomplete'&&issues.includes('Container capacity exceeded')){
        // The capacity warning describes the same shortfall for this event.
        continue;
      }else if(issue==='Water refill or receipt incomplete'){
        title='Refill incomplete';
        detail=refill?.partial&&refill.requested?`${refill.accepted} of ${refill.requested} requested is projected to be added.`:'The planned refill could not be fully applied.';
      }else if(issue==='Water source reported unavailable'){
        detail='No water is credited from this refill.';
      }else if(issue==='Refill based on mapped flow'){
        title='Likely year-round water source';
        detail='OpenStreetMap suggests this source flows year-round. Current availability has not been verified.';
        informational=true;
      }else if(issue==='Verify water availability'){
        title='Water availability unverified';detail='This refill is conditional on finding accessible water.';
      }else if(issue==='Seasonal source may be dry'){
        detail='This refill is conditional on seasonal water availability.';
      }else if(issue==='Filter capacity not tracked'){
        detail='Rated capacity is not checked for this refill. Check equipment condition and suitability.';informational=true;
      }else if(issue==='Check remaining filter capacity'){
        detail='Review the recorded remaining rated capacity of the selected filter.';
      }else if(issue==='Treatment coverage not set'){
        detail='Record the rated coverage in Inventory. No treated water is credited from this supply.';
      }else if(issue==='Insufficient treatment supplies'){
        detail='Recorded treatment supplies cannot cover the full planned refill.';
      }else if(issue==='Treatment equipment missing'){
        detail='The linked treatment record is missing. No refill water is credited.';
      }else if(issue===refillTreatmentNotices.missing.title){
        detail=refillTreatmentNotices.missing.detail;
      }else if(issue==='Estimated water may run out before the next stop'){
        title='Water may run out before the next stop';detail='Review the projected shortage and refill plan.';
      }else if(issue==='Water use not fully covered'){
        title='Insufficient water for this event';detail='The projected supply does not cover the planned use.';
      }
      const id=JSON.stringify([title,detail]);
      if(!result.has(id))result.set(id,{id,title,detail,...(informational?{informational:true}:{})});
    }
  }
  if(rows.some(event=>event.stopId===null)){
    const id='unplaced-timing';
    const hasWater=rows.some(event=>event.stopId===null&&(event.category==='water'||filteredLedgerTransactions(event,filter).some(entry=>entry.category==='water')));
    result.set(id,{id,title:'Event timing unknown',detail:hasWater?'Water events are assumed to occur at day end until scheduled.':'Assign events to stops to include them in route-specific supply estimates.'});
  }
  return [...result.values()];
}


