"use server";
import { requireBuildAccess, requireTripDayAccess } from "@/lib/build-access";
import { revalidatePath } from "next/cache";
import { getDestination } from "@/lib/destinations";
import { getDateRange } from "@/lib/trip";
import { dayTextFields, emptyLogistics, nullableNumber, parseDates } from "@/lib/trip-planner";
import { mutateBuildWithRevision } from "@/lib/build-history";
import { guardBuildEdit, currentBuildEditTokens, withEditConflictResult, BuildEditConflict } from "@/lib/build-edit-tokens";
import { validatedRoute } from "@/lib/itinerary-links";
import { consolidateOvernightStops } from "@/lib/overnight-handoffs";
import { routeDaySummaryUpdates } from "@/lib/route-metrics";
import { validatePrivateResources, readPrivateResources } from "@/lib/trip-resources";
import { reconcileItineraryBookings, assertUniqueCampsiteBooking } from "@/lib/itinerary-bookings";
import { validateArrangements } from "@/lib/trip-arrangements";
import { validateFoodPlan, readFoodPlan, MEAL_SLOTS, type MealSlot } from "@/lib/food-plan";
import { assignMealLocation, mealLocationChoices, mealRouteConflict } from "@/lib/meal-itinerary";
import { applyMealRecipe, validateMealLibrary } from "@/lib/meal-planning";
import { fuelRouteConflict, pickupRouteConflict } from "@/lib/itinerary-consumables";
import { readFuelPlan } from "@/lib/fuel-system";
import { readResupplyPlan } from "@/lib/resupply-plan";
import { reconcileResupplyRoute } from "@/lib/resupply-edit";
import { assertResupplyLedgerLinks } from "@/lib/resupply-ledger";
import { readWaterPlan, validateWaterPlan } from "@/lib/water-system";
import { alignWaterEventsToItinerary, reconcileWaterRoute } from "@/lib/water-itinerary";
import { planTripDateChange, orderedDateMoves } from "@/lib/trip-date-change";
import { ROUTE_TIMING_KEY, validateRouteTimingPreferences } from "@/lib/route-timing-preferences";
const text = (f: FormData, key: string, max = 5000) => { const v = f.get(key); if (v != null && typeof v !== "string") throw new Error(`Invalid ${key}.`); const s = (v ?? "").trim(); if (s.length > max) throw new Error(`${key} is too long (maximum ${max} characters).`); return s || null; };
const number = (f: FormData, key: string, min: number, max: number, integer = false) => nullableNumber(f.get(key),key,min,max,integer);
const condition = (f: FormData) => { const v = text(f,"conditions",20); if (v && !["dry","rain","snow"].includes(v)) throw new Error("Choose a valid weather condition."); return v; };
export async function saveTripDetails(f: FormData) {
  const buildId = text(f,"buildId",200)!;
  const access = await requireBuildAccess(buildId);
  const dates = parseDates(text(f,"startDate",10) ?? "", text(f,"endDate",10) ?? "");
  const selected = getDestination(text(f,"destinationId",200));
  const lat = selected?.latitude ?? number(f,"locationLat",-90,90), lng = selected?.longitude ?? number(f,"locationLng",-180,180);
  if ((lat == null) !== (lng == null)) throw new Error("Provide both location coordinates.");
  const data = { ...dates, destinationId: selected?.id ?? null, location: selected ? `${selected.name}, ${selected.park}` : text(f,"location",500), locationLat: lat, locationLng: lng, people: number(f,"people",1,100,true) ?? 1, ...(f.has("minTemperature")?{minTemperature:number(f,"minTemperature",-100,60,true)}:{}), ...(f.has("conditions")?{conditions:condition(f)}:{}) };
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "trip", "Updated trip details", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "details", f);
    const old = await tx.tripDay.findMany({ where: { buildId }, orderBy:{date:"asc"} });
    const range = dates.startDate && dates.endDate ? getDateRange(dates.startDate,dates.endDate) : [];
    const ordered=[...old].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
    const changed=ordered.length!==range.length||ordered.some((d,i)=>new Date(d.date).toISOString().slice(0,10)!==range[i]?.toISOString().slice(0,10));
    if(changed){
      const build = await tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { routeWaypoints: true, tripLogistics: true } });
      if(!build)throw Error("Trip not found.");
      const change=planTripDateChange({...build,days:old},range);
      if((change.impact.requiresConfirmation||f.has("dateChangeConfirmation"))&&f.get("dateChangeConfirmation")!==change.impact.token)throw Error("Trip shortening needs confirmation. The affected plans may have changed; review the current impact and try again.");
      // Delete only surplus day IDs, then move surviving rows in collision-free order.
      if(change.removedIds.length)await tx.tripDay.deleteMany({where:{buildId,id:{in:change.removedIds}}});
      for(const move of orderedDateMoves(change.moves))await tx.tripDay.update({where:{id:move.id,buildId},data:{date:move.to}});
      if(change.newDates.length)await tx.tripDay.createMany({data:change.newDates.map(date=>({buildId,date}))});
      const linked=change.linked;
      const previousPoints=validatedRoute(build.routeWaypoints)??[];
      if(JSON.stringify(previousPoints)!==JSON.stringify(linked.points??[])) for(const {dayId,values} of routeDaySummaryUpdates(previousPoints,linked.points??[],change.retained,old)) {
        await tx.tripDay.update({where:{id:dayId,buildId},data:values});
      }
      await tx.build.update({where:{id:buildId,userId:access.userId},data:{...data,
        ...(linked.logistics!==null?{tripLogistics:JSON.parse(JSON.stringify(linked.logistics))}:{}),
        ...(linked.points!==null?{routeWaypoints:JSON.parse(JSON.stringify(linked.points))}:{}),
      }});
    }else await tx.build.update({ where: { id: buildId, userId: access.userId }, data });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).details};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}
export async function saveTripDay(f: FormData) {
  const buildId = text(f,"buildId",200)!, dayId = text(f,"dayId",200)!;
  const day = await requireTripDayAccess(buildId,dayId);
  // Compact day editor omits notes; do not overwrite independently edited day notes.
  const strings = Object.fromEntries(dayTextFields.filter(key => f.has(key)).map(key => [key,text(f,key)]));
  const data = { ...strings, conditions: condition(f), minTemperature: number(f,"minTemperature",-100,60,true), distanceKm: number(f,"distanceKm",0,1000), elevationGainM: number(f,"elevationGainM",0,20000,true), elevationLossM: number(f,"elevationLossM",0,20000,true), durationMinutes: number(f,"durationMinutes",0,1440,true), waterCarryL: number(f,"waterCarryL",0,100) };
  await mutateBuildWithRevision(buildId, day.accessUserId, "itinerary", "Updated itinerary day", async tx => {
    await tx.tripDay.update({ where: { id: dayId, buildId, build: { userId: day.accessUserId } }, data });
  });
  revalidatePath(`/build/${buildId}`);
}
export async function saveTripDaySummary(f: FormData) {
  const buildId = text(f, "buildId", 200)!, dayId = text(f, "dayId", 200)!;
  const day = await requireTripDayAccess(buildId, dayId);
  const summary = text(f, "summary", 100);
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, day.accessUserId, "itinerary", "Updated day summary", async tx => {
    const current = await tx.tripDay.findUnique({where:{id:dayId,buildId,build:{userId:day.accessUserId}},select:{activities:true}});
    if (!current || f.get("expectedValue") !== (current.activities ?? "")) throw new BuildEditConflict();
    await tx.tripDay.update({ where: { id: dayId, buildId, build: { userId: day.accessUserId } }, data: { activities: summary } });
    return {ok:true as const};
  }));
  if (!("editConflict" in result)) revalidatePath(`/build/${buildId}`);
  return result;
}
export async function saveTripDayNote(f: FormData) {
  const buildId = text(f,"buildId",200)!, dayId = text(f,"dayId",200)!;
  const day = await requireTripDayAccess(buildId, dayId);
  const note = text(f, "note", 5000);
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, day.accessUserId, "itinerary", "Updated day note", async tx => {
    const current = await tx.tripDay.findUnique({where:{id:dayId,buildId,build:{userId:day.accessUserId}},select:{notes:true}});
    if (!current || f.get("expectedValue") !== (current.notes ?? "")) throw new BuildEditConflict();
    await tx.tripDay.update({ where: { id: dayId, buildId, build: { userId: day.accessUserId } }, data: { notes: note } });
    return {ok:true as const};
  }));
  if (!("editConflict" in result)) revalidatePath(`/build/${buildId}`);
  return result;
}
export async function saveTripRoute(f: FormData) {
  const buildId = text(f,"buildId",200)!, access = await requireBuildAccess(buildId);
  const raw: unknown = JSON.parse(text(f,"waypoints",1500000) ?? "[]");
  const validatedPoints = validatedRoute(raw);
  if (!validatedPoints) throw new Error("Route must be a list of stops.");
  const detachRaw: unknown = JSON.parse(text(f,"detachWaterEventIds",250000) ?? "[]");
  if(!Array.isArray(detachRaw)||detachRaw.length>2000||!detachRaw.every((id):id is string=>typeof id==="string"&&id.length>0&&id.length<=100))throw Error("Invalid water event resolution.");
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "route", "Updated trip route", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "route", f);
    const tripDays = await tx.tripDay.findMany({ where:{ buildId }, select:{ id:true,date:true,distanceKm:true,elevationGainM:true,elevationLossM:true,durationMinutes:true } });
    const merged = consolidateOvernightStops(validatedPoints, tripDays);
    const points = validatedRoute(merged.points);
    if (!points) throw new Error("Cannot save the merged overnight route.");
    const { replacedIds } = merged;
    const assignedIds = [...new Set(points.map(p => p.dayId).filter((v): v is string => typeof v === "string"))];
    if (assignedIds.length) {
      const matchingDays = await tx.tripDay.findMany({
        where: { buildId, id: { in: assignedIds } }, select: { id: true },
      });
      if (matchingDays.length !== assignedIds.length) {
        throw new Error("One or more route stops refer to a removed trip day. Reassign those stops and try again.");
      }
    }
    const existingBuild = await tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select:{ tripLogistics:true, routeWaypoints:true } });
    const previous = validatedRoute(existingBuild?.routeWaypoints) ?? [];
    const formerIds = consolidateOvernightStops(previous, tripDays).replacedIds;
    // The client submits a canonical one-pin route. Recover old foreign-key
    // mappings from the SAVED route so linked reservations are not orphaned.
    const bookingRedirects = { ...formerIds, ...replacedIds };
    const root = existingBuild?.tripLogistics && typeof existingBuild.tripLogistics === "object" && !Array.isArray(existingBuild.tripLogistics)
      ? existingBuild.tripLogistics as Record<string,unknown> : {};
    const previousCamps = readPrivateResources(root);
    const oldArrangements = Array.isArray(root.arrangements) ? validateArrangements(root.arrangements) : [];
    const reconciledBookings = reconcileItineraryBookings(oldArrangements, previousCamps.bookings, points, bookingRedirects);
    const phase6 = JSON.stringify(previousCamps.bookings)!==JSON.stringify(reconciledBookings.bookings) ? {...previousCamps,bookings:reconciledBookings.bookings} : undefined;
    const arrangements = JSON.stringify(oldArrangements)!==JSON.stringify(reconciledBookings.arrangements) ? reconciledBookings.arrangements : undefined;
    // The route and its water references must commit in the same locked transaction.
    // Preserve the other raw logistics fields, including old-format data.
    const rawPhase7 = root.phase7 && typeof root.phase7 === "object" && !Array.isArray(root.phase7)
      ? root.phase7 as Record<string,unknown> : undefined;
    const mealConflict=mealRouteConflict(readFoodPlan(root),previous,points,tripDays);
    if(mealConflict)throw Error(mealConflict);
    const conflict=fuelRouteConflict(readFuelPlan(rawPhase7?.fuelPlan),previous,points);
    if(conflict)throw Error(conflict);
    const previousWater = readWaterPlan(rawPhase7?.water);
    const pickupConflict=pickupRouteConflict(readResupplyPlan(rawPhase7?.resupplyPlan),previousWater?.events??[],readFuelPlan(rawPhase7?.fuelPlan),previous,points);
    if(pickupConflict)throw Error(pickupConflict);
    if(rawPhase7?.water!=null&&!previousWater)throw Error("Existing water plan could not be read. Review it before saving the route.");
    const dayIds=[...tripDays].sort((a,b)=>+a.date-+b.date).map(d=>d.id);
    const reconciled=previousWater?reconcileWaterRoute(previousWater,dayIds,points,detachRaw,bookingRedirects):undefined;
    const originalPlan=readFoodPlan(root);
    const routePlan={...originalPlan,water:reconciled};
    const pickupPlan=reconcileResupplyRoute(routePlan,dayIds,previous,points);
    const water=pickupPlan.water?validateWaterPlan(pickupPlan.water,dayIds,points,originalPlan.mealParticipants?.map(p=>p.id)??[]):undefined;
    const pickupChanged=pickupPlan!==routePlan;
    if(pickupChanged)assertResupplyLedgerLinks(pickupPlan.resupplyPlan,water,pickupPlan.fuelPlan,dayIds,points);
    const phase7=pickupChanged||water&&reconciled!==previousWater?{...rawPhase7,water,...(pickupChanged?{resupplyPlan:pickupPlan.resupplyPlan,fuelPlan:pickupPlan.fuelPlan}:{})}:undefined;
    await tx.build.update({
      where: { id: buildId, userId: access.userId },
      data: {
        routeWaypoints: points.map(p => ({ ...p, name: p.name.trim(), ...(p.dayId ? { dayId: p.dayId } : {}) })),
        ...(phase6 || arrangements || phase7 ? { tripLogistics: JSON.parse(JSON.stringify({ ...root, ...(phase6 ? { phase6 } : {}), ...(arrangements ? {arrangements} : {}), ...(phase7 ? {phase7} : {}) })) } : {}),
      },
    });
    // Reconcile derived summaries even when every stop was removed or unassigned.
    for (const {dayId,values} of routeDaySummaryUpdates(previous,points,tripDays)) {
      await tx.tripDay.update({where:{id:dayId,buildId},data:values});
    }
    const tokens = await currentBuildEditTokens(tx, buildId, access.userId);
    return {water,...(pickupChanged?{resupplyReconciled:true as const,resupplyPlan:pickupPlan.resupplyPlan,fuelPlan:pickupPlan.fuelPlan}:{}),points,dayIds,redirects:bookingRedirects,editToken:tokens.route,foodEditToken:tokens.food};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}
export async function saveTripLogistics(f: FormData) {
  const buildId = text(f,"buildId",200)!, access = await requireBuildAccess(buildId);
  const scope = text(f,"scope",20);
  if(scope && scope!=="notes") throw Error("Invalid logistics scope.");
  const fields = scope==="notes" ? ["notes","emergencyContact","emergencyPlan","transportation","parking"] : Object.keys(emptyLogistics);
  const value = Object.fromEntries(fields.map(key=>[key,scope==="notes"&&key!=="notes"?"":text(f,key)??""]));
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "logistics", "Updated trip notes", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "logistics", f);
    // Keep bookings, resource planning and other unrelated JSON fields intact.
    const existing = await tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true } });
    const root = existing?.tripLogistics && typeof existing.tripLogistics === "object" && !Array.isArray(existing.tripLogistics) ? existing.tripLogistics as Record<string, unknown> : {};
    await tx.build.update({ where: { id: buildId, userId: access.userId }, data: { tripLogistics: JSON.parse(JSON.stringify({ ...root, ...value })) } });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).logistics};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}



/** Private campsite booking tracker, stored inside the existing JSON field without a migration. */
export async function saveTripResources(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const raw = JSON.parse(text(f, "resources", 40000) ?? "null") as unknown;
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "logistics", "Updated campsites and water plan", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "resources", f);
    const [build, days] = await Promise.all([
      tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true, routeWaypoints: true } }),
      tx.tripDay.findMany({ where: { buildId }, select: { id: true } }),
    ]);
    if (!build) throw new Error("Trip not found.");
    const route = validatedRoute(build.routeWaypoints) ?? [];
    const phase6 = validatePrivateResources(raw, days.map(d => d.id), route.filter(p => p.kind === "camp").map(p => p.id));
    const root = build.tripLogistics && typeof build.tripLogistics === "object" && !Array.isArray(build.tripLogistics) ? build.tripLogistics as Record<string, unknown> : {};
    await tx.build.update({ where: { id: buildId, userId: access.userId }, data: { tripLogistics: JSON.parse(JSON.stringify({ ...root, phase6 })) } });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).resources};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}


/** Save only the water assumptions. Preserve campsite bookings managed by Logistics. */
export async function saveTripWaterSettings(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const raw = JSON.parse(text(f, "waterSettings", 2000) ?? "null") as unknown;
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "logistics", "Updated water carry settings", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "water", f);
    const build = await tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true } });
    if (!build) throw new Error("Trip not found.");
    const root = build.tripLogistics && typeof build.tripLogistics === "object" && !Array.isArray(build.tripLogistics) ? build.tripLogistics as Record<string, unknown> : {};
    // Validate only the incoming settings; preserve the *exact* existing
    // booking records, including older records that another UI may be editing.
    const incoming = validatePrivateResources({ settings: raw, bookings: [] }, [], []);
    const previous = root.phase6 && typeof root.phase6 === "object" && !Array.isArray(root.phase6)
      ? root.phase6 as Record<string, unknown> : {};
    await tx.build.update({ where: { id: buildId, userId: access.userId }, data: {
      tripLogistics: JSON.parse(JSON.stringify({ ...root, phase6: { bookings: [], ...previous, settings: incoming.settings } })),
    } });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).water};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}

/** Phase 7 manual consumables data. Saved privately with the existing logistics JSON. */
export async function saveTripFoodPlan(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const raw = JSON.parse(text(f, "foodPlan", 500000) ?? "null") as unknown;
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "logistics", "Updated consumables plan", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "food", f);
    const [build, days] = await Promise.all([
      tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true, routeWaypoints: true } }),
      tx.tripDay.findMany({ where: { buildId }, select: { id: true } }),
    ]);
    if (!build) throw new Error("Trip not found.");
    const points = validatedRoute(build.routeWaypoints) ?? [];
    const phase7 = validateFoodPlan(raw, days.map(d=>d.id), points);
    if(phase7.water)phase7.water=alignWaterEventsToItinerary(phase7.water,days.map(d=>d.id),points);
    const root = build.tripLogistics && typeof build.tripLogistics === "object" && !Array.isArray(build.tripLogistics) ? build.tripLogistics as Record<string, unknown> : {};
    await tx.build.update({ where: { id: buildId, userId: access.userId }, data: { tripLogistics: JSON.parse(JSON.stringify({ ...root, phase7 })) } });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).food,plan:phase7};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}


/** Attach an existing scheduled meal (or a new empty meal event) to a saved stop.
 * Mutates only phase7 and reloads its latest state in the transaction to avoid
 * overwriting unrelated inventory, water, fuel, or resupply edits.
 */
export async function assignTripMealLocation(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const dayId = text(f, "dayId", 200)!;
  const stopId = text(f, "stopId", 100);
  const mealEventId = text(f, "mealEventId", 100);
  const recipeId = text(f, "recipeId", 100);
  if(recipeId&&mealEventId)throw new Error("Choose an existing meal or a saved recipe, not both.");
  const slotText = text(f, "slot", 20);
  const label = text(f, "label", 80) ?? "";
  if (!dayId || (!mealEventId && !stopId)) throw new Error("Choose a day, meal, and stop.");
  if (!mealEventId && !recipeId && (!slotText || !MEAL_SLOTS.includes(slotText as MealSlot))) throw new Error("Choose a meal type.");
  const result = await mutateBuildWithRevision(buildId, access.userId, "logistics", "Assigned itinerary meal", async tx => {
    const [build, days] = await Promise.all([
      tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true, routeWaypoints: true, people: true } }),
      tx.tripDay.findMany({ where: { buildId }, select: { id: true, date: true }, orderBy: { date: "asc" } }),
    ]);
    if (!build) throw new Error("Trip not found.");
    if (!days.some(day => day.id === dayId)) throw new Error("This trip day no longer exists.");
    const points = validatedRoute(build.routeWaypoints) ?? [];
    if (stopId && !mealLocationChoices(points, days, dayId).some(point => point.id === stopId)) {
      throw new Error("Save your route first. This stop is not available on the selected day.");
    }
    const root = build.tripLogistics && typeof build.tripLogistics === "object" && !Array.isArray(build.tripLogistics)
      ? build.tripLogistics as Record<string, unknown> : {};
    const plan = readFoodPlan(build.tripLogistics);
    let updatedPlan = plan;
    let createdFoods:string[]=[];
    let selectedMealEventId=mealEventId;
    if(recipeId){
      if(!access.userId)throw new Error("Sign in to use saved recipes from My Meals.");
      const record=await tx.mealTemplateRecord.findUnique({where:{userId:access.userId},select:{data:true}});
      if(!record)throw new Error('No saved recipes found in My Meals.');
      const recipe=validateMealLibrary(record.data).recipes.find(row=>row.id===recipeId);
      if(!recipe)throw new Error('This saved recipe no longer exists. Reopen Assign meal.');
      const applied=applyMealRecipe(plan,recipe,dayId,()=>crypto.randomUUID());
      updatedPlan=applied.plan;createdFoods=applied.createdFoods;
      selectedMealEventId=updatedPlan.mealEvents?.[updatedPlan.mealEvents.length-1]?.id??null;
    }
    const assigned=assignMealLocation(updatedPlan,{dayId,stopId,mealEventId:selectedMealEventId??undefined,
      slot:slotText as MealSlot|undefined,label,people:build.people},()=>crypto.randomUUID());
    const phase7 = validateFoodPlan(assigned.plan, days.map(day => day.id), points);
    await tx.build.update({ where: { id: buildId, userId: access.userId },
      data: { tripLogistics: JSON.parse(JSON.stringify({ ...root, phase7 })) } });
    return { meal: assigned.meal, plan: phase7, createdFoods };
  });
  revalidatePath(`/build/${buildId}`);
  return result;
}

/** Save only hiking-time preferences; never save an in-progress route draft here. */
export async function saveRouteTimingPreferences(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const settings = validateRouteTimingPreferences(JSON.parse(text(f, "settings", 2500) ?? "null") as unknown);
  const result = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "route-timing", "Updated hiking settings", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "timing", f);
    const current = await tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true } });
    if (!current) throw new Error("Trip not found.");
    const root = current.tripLogistics && typeof current.tripLogistics === "object" && !Array.isArray(current.tripLogistics)
      ? current.tripLogistics as Record<string, unknown> : {};
    await tx.build.update({
      where: { id: buildId, userId: access.userId },
      data: { tripLogistics: JSON.parse(JSON.stringify({ ...root, [ROUTE_TIMING_KEY]: settings })) },
    });
    return {editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).timing};
  }));
  if ("editConflict" in result) return result;
  revalidatePath(`/build/${buildId}`);
  return result;
}


/** Save one permit, non-camp reservation, or the EXISTING phase6 campsite record.
 * Other logistics fields, water assumptions, and food data are untouched. */
export async function saveTripBooking(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const operation = text(f, "operation", 12);
  const source = text(f, "source", 20);
  if (!(["upsert", "delete"].includes(operation || "") && ["camp", "arrangement"].includes(source || ""))) throw new Error("Invalid booking operation.");
  const raw = text(f, "booking", 6000);
  if (!raw) throw new Error("Missing booking details.");
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { throw new Error("Invalid booking details."); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid booking details.");
  const incoming = payload as Record<string, unknown>;
  const id = incoming.id;
  if (typeof id !== "string" || !id || id.length > 100) throw new Error("Invalid booking ID.");
  const saved = await withEditConflictResult(() => mutateBuildWithRevision(buildId, access.userId, "logistics", "Updated permits and reservations", async tx => {
    await guardBuildEdit(tx, buildId, access.userId, "bookings", f);
    const [build, days] = await Promise.all([
      tx.build.findUnique({ where: { id: buildId, userId: access.userId }, select: { tripLogistics: true, routeWaypoints: true } }),
      tx.tripDay.findMany({ where: { buildId }, select: { id: true } }),
    ]);
    if (!build) throw new Error("Trip not found.");
    const root = build.tripLogistics && typeof build.tripLogistics === "object" && !Array.isArray(build.tripLogistics) ? build.tripLogistics as Record<string, unknown> : {};
    const dayIds = days.map(day => day.id);
    const savedPoints = validatedRoute(build.routeWaypoints) ?? [];
    const campIds = savedPoints.filter(point => point.kind === "camp").map(point => point.id);
    const stopIds = savedPoints.map(point=>point.id);
    const currentCamps = readPrivateResources(root);
    // Retain old bookings if a route stop or itinerary day was subsequently removed.
    // Clear only dangling links; do not discard the booking or confirmation details.
    currentCamps.bookings = currentCamps.bookings.map(booking => ({
      ...booking,
      dayId: booking.dayId && !dayIds.includes(booking.dayId) ? "" : booking.dayId,
      waypointId: booking.waypointId && !campIds.includes(booking.waypointId) ? "" : booking.waypointId,
    }));
    const currentArrangements = validateArrangements(root.arrangements ?? []).map(entry => ({
      ...entry, dayId: entry.dayId && !dayIds.includes(entry.dayId) ? "" : entry.dayId,
      ...(entry.waypointId && !stopIds.includes(entry.waypointId) ? {waypointId: ""} : {}),
    }));
    if (source === "camp") {
      if (operation === "upsert") {
        if (!Object.prototype.hasOwnProperty.call(incoming, "status")) throw new Error("Missing campsite booking status.");
        const next = currentCamps.bookings.filter(row => row.id !== id).concat(incoming as import("@/lib/trip-resources").CampBooking);
        const updated = validatePrivateResources({ ...currentCamps, bookings: next }, dayIds, campIds);
        assertUniqueCampsiteBooking(updated.bookings.find(row=>row.id===id)!,"camp",currentArrangements,currentCamps.bookings);
        currentCamps.bookings = updated.bookings;
      } else {
        if (!currentCamps.bookings.some(row => row.id === id)) throw new Error("Campsite booking not found.");
        currentCamps.bookings = currentCamps.bookings.filter(row => row.id !== id);
      }
    } else if (source === "arrangement") {
      const next = currentArrangements.filter(row => row.id !== id);
      if (operation === "upsert") {
        const entry = validateArrangements([incoming],dayIds,stopIds)[0];
        const stop = savedPoints.find(p=>p.id===entry.waypointId);
        assertUniqueCampsiteBooking(entry,"arrangement",currentArrangements,currentCamps.bookings);
        next.push({...entry,dayId:stop?.dayId??""});
      }
      else if (next.length === currentArrangements.length) throw new Error("Reservation not found.");
      const validated = validateArrangements(next, dayIds, stopIds);
      root.arrangements = validated;
    }
    // A separate field is used for these records. Keep water and food data;
    // obsolete freeform permit/reservation notes are intentionally cleared.
    const phase6 = { ...currentCamps, bookings: currentCamps.bookings };
    const arrangements = source === "arrangement" ? root.arrangements as import("@/lib/trip-arrangements").TripArrangement[] : currentArrangements;
    await tx.build.update({ where: { id: buildId, userId: access.userId }, data: {
      tripLogistics: JSON.parse(JSON.stringify({ ...root, permits:"", reservations:"", phase6, arrangements })),
    } });
    return { arrangements, bookings: phase6.bookings, editToken:(await currentBuildEditTokens(tx,buildId,access.userId)).bookings };
  }));
  if ("editConflict" in saved) return saved;
  revalidatePath(`/build/${buildId}`);
  return saved;
}


/** Add a real overnight stop from the booking editor without requiring a
 * trailhead or existing hiking route. Conflict-check the source snapshot so
 * a stale Logistics panel cannot overwrite newer map edits. */
export async function addBookingCampsiteStop(f: FormData) {
  const buildId = text(f, "buildId", 200)!;
  const access = await requireBuildAccess(buildId);
  const dayId = text(f, "dayId", 200);
  const name = text(f, "name", 200);
  const latitude = number(f, "lat", -90, 90);
  const longitude = number(f, "lng", -180, 180);
  const expectedRoute = text(f, "expectedRoute", 1500000) ?? "[]";
  if (!name || !dayId || latitude === null || longitude === null) throw new Error("Choose a campground and an itinerary day.");
  const id = crypto.randomUUID();
  const point = {id, name, kind: "camp" as const, lat: latitude, lng: longitude, elevationM: null, dayId};
  await mutateBuildWithRevision(buildId, access.userId, "route", "Added overnight campsite", async tx => {
    const [build, days] = await Promise.all([
      tx.build.findUnique({where:{id:buildId,userId:access.userId},select:{routeWaypoints:true}}),
      tx.tripDay.findMany({where:{buildId},select:{id:true,date:true}}),
    ]);
    if (!build) throw new Error("Trip not found.");
    const old = validatedRoute(build.routeWaypoints) ?? [];
    let expected: unknown;
    try { expected = JSON.parse(expectedRoute); } catch { throw new Error("Invalid itinerary snapshot."); }
    const normalizedExpected = validatedRoute(expected);
    if (!normalizedExpected || JSON.stringify(old) !== JSON.stringify(normalizedExpected)) throw new Error("The itinerary changed. Reload before adding a campground so your route edits are preserved.");
    if (old.length >= 200) throw new Error("The route already has 200 stops.");
    if (!days.some(day => day.id === dayId)) throw new Error("That trip day no longer exists.");
    const ordered = [...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
    const targetIndex = ordered.findIndex(day => day.id === dayId);
    let insertAt = old.length;
    for (let i=0;i<old.length;i++) {
      const dayIndex=ordered.findIndex(day => day.id === old[i].dayId);
      if (dayIndex > targetIndex) {insertAt=i;break;}
    }
    // Within the selected day, append after existing stops rather than
    // placing a campsite before the day's trailhead.
    const result = [...old.slice(0,insertAt),point,...old.slice(insertAt)];
    if (insertAt > 0) {
      result[insertAt-1] = {...result[insertAt-1], trailToNext:undefined, viaToNext:undefined};
    }
    const validated = validatedRoute(result);
    if (!validated) throw new Error("Could not add the campsite to this itinerary.");
    await tx.build.update({where:{id:buildId,userId:access.userId},data:{routeWaypoints:validated}});
  });
  revalidatePath(`/build/${buildId}`);
  return point;
}




