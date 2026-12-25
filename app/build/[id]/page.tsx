import { WorkspaceTableHeader } from "@/components/builder/WorkspaceTable";
import { getBuildViewAccess } from "@/lib/build-visibility";
import PrivateBuildNotice from "@/components/builder/PrivateBuildNotice";
import PublicBuildView from "@/components/builder/PublicBuildView";
import { claimCurrentBuild } from "@/app/build/actions";
import { currentBuildUserId } from "@/lib/build-access";

import { prisma } from "@/lib/prisma";
import { buildEditTokens } from "@/lib/build-edit-tokens";
import { notFound } from "next/navigation";
import { calculateWeightBreakdown, calculateTotalCost } from "@/lib/calculations";
import { type BuildForCompat, type CompatItem } from "@/lib/compatibility";
import WeightSummary from "@/components/builder/WeightSummary";
import { readFoodPlan } from "@/lib/food-plan";
import { readWaypoints } from "@/lib/trip-planner";
import { createConsumablesReport } from "@/lib/consumables-report";
import { analyzePack } from "@/lib/pack-analysis";
import { reconcileFuelBuilder } from "@/lib/fuel-builder-links";
import BuildRow from "@/components/builder/BuildRow";
import BuildHeader from "@/components/builder/BuildHeader";
import CostSummary from "@/components/builder/CostSummary";
import ShareBar from "@/components/builder/ShareBar";
import CompatibilityBar from "@/components/builder/CompatibilityBar";
import CompatibilityDetails from "@/components/builder/CompatibilityDetails";
import {
  evaluateCompatibility,
} from "@/lib/compatibility";
import ExperimentalWorkspace from "@/components/builder/workspace/ExperimentalWorkspace";
import { initialWorkspace } from "@/components/builder/workspace/workspace-navigation";
import ExperimentalEntry from "@/components/builder/workspace/ExperimentalEntry";
import TripPlanner from "@/components/builder/TripPlanner/TripPlanner";
import { evaluatePackIntelligence, type IntelligenceItem } from "@/lib/pack-intelligence";

// Header-only formatting: preserve the full saved destination and UTC trip dates.
function compactTripLocation(location: string | null | undefined) {
  const parts = location?.split(",").map(part => part.trim()).filter(Boolean) ?? [];
  if (parts.length < 2) return parts[0] ?? null;
  const provinces: Record<string, string> = { "British Columbia": "BC", Alberta: "AB", Saskatchewan: "SK", Manitoba: "MB", Ontario: "ON", Quebec: "QC", "Québec": "QC", "New Brunswick": "NB", "Nova Scotia": "NS", "Prince Edward Island": "PE", "Newfoundland and Labrador": "NL", Yukon: "YT", "Northwest Territories": "NT", Nunavut: "NU" };
  const province = parts.find(part => Object.prototype.hasOwnProperty.call(provinces, part));
  const region = province ? provinces[province] : parts[parts.length - 1];
  return region === parts[0] ? parts[0] : `${parts[0]}, ${region}`;
}

function compactTripDates(start: Date | null, end: Date | null) {
  if (!start) return null;
  const month = new Intl.DateTimeFormat("en-CA", { month: "short", timeZone: "UTC" });
  const short = (date: Date) => `${month.format(date)} ${date.getUTCDate()}`;
  const full = (date: Date) => `${short(date)}, ${date.getUTCFullYear()}`;
  if (!end || start.toISOString().slice(0, 10) === end.toISOString().slice(0, 10)) return full(start);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) return `${full(start)} – ${full(end)}`;
  if (start.getUTCMonth() === end.getUTCMonth()) return `${short(start)}–${end.getUTCDate()}, ${end.getUTCFullYear()}`;
  return `${short(start)} – ${full(end)}`;
}

export default async function BuildPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; workspace?: string; view?: string }>;
}) {
  const { id } = await params;
  const view = await getBuildViewAccess(id);
  if (view.status === "missing") notFound();
  if (view.status === "private") return <PrivateBuildNotice buildId={id} />;
  const access = view.access;
  const canClaim = view.canEdit && access?.userId === null && !!(await currentBuildUserId());
  const { tab, workspace, view: requestedView } = await searchParams;

  const activeTab = tab === "trip" ? "trip" : "gear";

  const build = await prisma.build.findUnique({
    where: view.canEdit && access ? { id, userId: access.userId } : { id, isPublic: true },
    include: {
      items: {
        include: {
          gear: {
            include: {
              brand: true,
              category: true,
              subcategory: true,
              images: true,
              specifications: true, // For explicitly labelled shelter sleeping capacity.
            },
          },
        },
      },
      days: { orderBy: { date: "asc" } },
    },
  });

  if (!build) notFound();

  const { base, consumable, worn, total } = calculateWeightBreakdown(build.items);
  const totalCost = calculateTotalCost(build.items);
  const savedFood = readFoodPlan(build.tripLogistics);
  const pack = analyzePack(build.items);
  const plannedFood = view.canEdit ? reconcileFuelBuilder(savedFood, pack.lines) : savedFood;
  // Use the canonical initial inventory snapshot, including retained packaging
  // and individual fuel inclusion overrides. Never project private resources for public views.
  const initialMass = view.canEdit ? createConsumablesReport(plannedFood, build.days.map(day => day.id), readWaypoints(build.routeWaypoints), pack,{days:build.days,logistics:build.tripLogistics,people:build.people}).mass.initial : null;
  const plannedConsumables = initialMass ? Math.round((initialMass.knownGrams - initialMass.components["builder-base"] - initialMass.components["builder-consumables"]) * 100) / 100 : 0;
  const plannedUnknown = Boolean(initialMass?.incomplete);
  // Ownership belongs to the signed-in build owner, not the public viewer.
  const ownedGearIds = view.canEdit && access?.userId
    ? new Set((await prisma.ownedGear.findMany({
      where: { userId: access.userId, gearId: { in: build.items.flatMap(item => item.gearId ? [item.gearId] : []) } },
      select: { gearId: true },
    })).map(item => item.gearId))
    : new Set<string>();
  const costToBuy = calculateTotalCost(build.items.filter(item => !item.gearId || !ownedGearIds.has(item.gearId)));

  const compatBuild: BuildForCompat = {
    people: build.people,
    minTemperature: build.minTemperature,
    conditions: build.conditions,
    startDate: build.startDate,
    endDate: build.endDate,
  };

  const compatItems: CompatItem[] = build.items.map((item) => ({
    id: item.id,
    quantity: item.quantity,
    isConsumable: item.isConsumable,
    isWorn: item.isWorn,
    customCategory: item.customCategory,
    gearNameSnapshot: item.gearNameSnapshot,
    weightSnapshot: item.weightSnapshot,
    priceSnapshot: item.priceSnapshot,
    gear: item.gear
      ? {
        id: item.gear.id,
        name: item.gear.name,
        weight_g: item.gear.weight_g,
        price_cad: item.gear.price_cad,
        capacity_l: item.gear.capacity_l,
        specifications: item.gear.specifications.map(spec => ({ key: spec.key, value: spec.value, unit: spec.unit })),
        frame_type: item.gear.frame_type,
        waterproof: item.gear.waterproof,
        temperature_rating: item.gear.temperature_rating,
        season: item.gear.season,
        category: { name: item.gear.category.name },
        subcategory: item.gear.subcategory
          ? { name: item.gear.subcategory.name, slug: item.gear.subcategory.slug }
          : null,
      }
      : null,
  }));
  const issues = evaluateCompatibility(compatBuild, compatItems, build.days);
  const intelligenceFindings = evaluatePackIntelligence(build, compatItems as IntelligenceItem[], build.days, null, undefined, view.canEdit?plannedFood:undefined).findings;
  const analysisReviewCount = intelligenceFindings.filter(f => f.level === "critical" || f.level === "review").length;

  if (!view.canEdit) {
    const publicBuild = {
      id: build.id, name: build.name,
      location: build.location, locationLat: build.locationLat, locationLng: build.locationLng,
      startDate: build.startDate, endDate: build.endDate,
      people: build.people, minTemperature: build.minTemperature, conditions: build.conditions,
      // Hide new free-text resource annotations on public build pages.
      // Booking references stay in private tripLogistics and never enter routeWaypoints.
      routeWaypoints: Array.isArray(build.routeWaypoints) ? build.routeWaypoints.map(point => {
        if (!point || typeof point !== "object" || Array.isArray(point)) return point;
        const { resource: _privateResource, ...publicPoint } = point as Record<string, unknown>;
        void _privateResource;
        return publicPoint;
      }) : build.routeWaypoints,
      days: build.days.map(day => ({
        id: day.id, date: day.date, minTemperature: day.minTemperature,
        conditions: day.conditions, notes: null,
        startLocation: day.startLocation, endLocation: day.endLocation,
        distanceKm: day.distanceKm, elevationGainM: day.elevationGainM,
        elevationLossM: day.elevationLossM, durationMinutes: day.durationMinutes,
        campsite: day.campsite, reservation: null, waterSource: day.waterSource,
        waterCarryL: day.waterCarryL, trailConditions: day.trailConditions,
        activities: day.activities,
      })),
      items: build.items.map(item => ({
        id: item.id, quantity: item.quantity, isWorn: item.isWorn,
        isConsumable: item.isConsumable, customCategory: item.customCategory,
        gearNameSnapshot: item.gearNameSnapshot, weightSnapshot: item.weightSnapshot,
        priceSnapshot: item.priceSnapshot,
        gear: item.gear ? {
          id: item.gear.id, name: item.gear.name, weight_g: item.gear.weight_g,
          price_cad: item.gear.price_cad, category: { name: item.gear.category.name },
        } : null,
      })),
    };
    return <PublicBuildView build={publicBuild} activeTab={activeTab}
      compatBuild={compatBuild} compatItems={compatItems}
      issueCount={analysisReviewCount} />;
  }

  const experimental = workspace === "experimental";
  const claim = canClaim && (
        <form action={claimCurrentBuild} className="mx-5 mt-4 flex items-center justify-between gap-3 max-md:flex-wrap rounded-md border border-green-200 bg-green-50 p-3 text-sm">
          <input type="hidden" name="buildId" value={build.id} />
          <span>This guest build is saved in this browser for 30 days.</span>
          <button type="submit" className="rounded-md bg-green-800 px-3 py-2 font-medium text-white">Save to my account</button>
        </form>
  );
  const compatibility = (
          <CompatibilityBar
            buildId={build.id}
            trip={build}
            items={compatItems}
            totalWeight={total}
            foodPlan={plannedFood}
          />
  );
  const toolbar = (
            <ShareBar
              buildId={build.id}
              buildName={build.name}
              isPublic={build.isPublic}
              createdAt={build.createdAt}
              updatedAt={build.updatedAt}
              activeTab={experimental ? "trip" : activeTab}
              gpxDays={build.days.map(day => ({ id: day.id, date: day.date }))}
            />
  );
  const compatibilityDetails = (
            <CompatibilityDetails
              buildId={build.id}
              trip={build}
              items={compatItems}
              foodPlan={plannedFood}
            />
  );
  const trip = (
<TripPlanner
            build={{
              id: build.id,
              name: build.name,
              draftEpoch: build.draftEpoch,
              editTokens: buildEditTokens(build),
              destinationId: build.destinationId,
              location: build.location,
              locationLat: build.locationLat,
              locationLng: build.locationLng,
              startDate: build.startDate,
              endDate: build.endDate,
              people: build.people,
              minTemperature: build.minTemperature,
              conditions: build.conditions,
              days: build.days,
              routeWaypoints: build.routeWaypoints,
              tripLogistics: build.tripLogistics,
            }}
            issues={issues}
            items={compatItems}
            compatibilityDetails={experimental ? compatibilityDetails : undefined}
          />
  );
  const gear = (
<>
            <div className="mt-10 overflow-hidden rounded-xl bg-white">
              <WorkspaceTableHeader className="grid-cols-[180px_minmax(0,1fr)_100px_100px_100px] p-3 bg-gray-50">
                <div>Component</div>
                <div>Selection</div>
                <div className="text-center pr-5">Weight</div>
                <div className="text-center pr-5">Price</div>
                <div></div>
              </WorkspaceTableHeader>

              <BuildRow name="Backpack" gearLink="/gear/packs" selectCategory="packs" categoryName="Packs" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Packs" || i.customCategory === "Packs")} />
              <BuildRow name="Shelter" gearLink="/gear/shelter" selectCategory="shelter" categoryName="Shelter" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Shelter" || i.customCategory === "Shelter")} />
              <BuildRow name="Sleep System" gearLink="/gear/sleep" selectCategory="sleep" categoryName="Sleep" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Sleep" || i.customCategory === "Sleep")} />
              <BuildRow name="Cooking" gearLink="/gear/cooking" selectCategory="cooking" categoryName="Cooking" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Cooking" || i.customCategory === "Cooking")} />
              <BuildRow name="Water" gearLink="/gear/water" selectCategory="water" categoryName="Water" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Water" || i.customCategory === "Water")} />
              <BuildRow name="Clothing" gearLink="/gear/clothing" selectCategory="clothing" categoryName="Clothing" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Clothing" || i.customCategory === "Clothing")} />
              <BuildRow name="Electronics" gearLink="/gear/electronics" selectCategory="electronics" categoryName="Electronics" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Electronics" || i.customCategory === "Electronics")} />
              <BuildRow name="Miscellaneous" gearLink="/gear/misc" selectCategory="misc" categoryName="Misc" buildId={build.id} ownedGearIds={ownedGearIds}
                items={build.items.filter((i) => i.gear?.category.name === "Misc" || i.customCategory === "Misc")} />

              <CostSummary totalCost={totalCost} costToBuy={costToBuy} />
            </div>

            <WeightSummary
              base={base}
              consumable={consumable}
              worn={worn}
              total={total}
              plannedConsumables={plannedConsumables}
              plannedUnknown={plannedUnknown}
            />

            {!experimental && compatibilityDetails}
          </>
  );

  if (experimental) return <ExperimentalWorkspace key={build.id} buildId={build.id} name={build.name}
    hasLocation={Boolean(compactTripLocation(build.location))}
    description={[compactTripLocation(build.location), compactTripDates(build.startDate, build.endDate), build.days.length ? `${build.days.length} ${build.days.length === 1 ? "day" : "days"}` : "Gear-only build", `${build.people} ${build.people === 1 ? "participant" : "participants"}`].filter(Boolean).join(" · ")}
    initialView={initialWorkspace(tab, requestedView)} compatibility={compatibility} toolbar={toolbar} claim={claim} gear={gear} trip={trip} />;

  return <div className="min-h-screen bg-gray-50">
    {claim}
    <BuildHeader buildId={build.id} name={build.name} active={activeTab} issueCount={analysisReviewCount} />
    <div className="mx-auto mt-4 max-w-screen-2xl px-4">
      <div className="relative overflow-visible rounded-2xl border border-gray-200 bg-white shadow-sm">
        {compatibility}
        <div className="border-t border-gray-100">{toolbar}</div>
      </div>
      <div className="mt-2 flex justify-end"><ExperimentalEntry buildId={build.id} tab={activeTab}/></div>
    </div>
    <main className="max-w-screen-2xl mx-auto p-2">{activeTab === "trip" ? trip : gear}</main>
  </div>;
}

