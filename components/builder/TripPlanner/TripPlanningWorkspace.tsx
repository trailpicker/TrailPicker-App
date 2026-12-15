"use client";

import type { PlannerDay } from "@/lib/trip-planner";
import type { PackLine } from "@/lib/pack-analysis";

import type { WeatherPoint } from "@/lib/weather/locations";
import DayStopsItinerary from "./DayStopsItinerary";
import TripRoute from "./TripRoute";

type Props = {
  tripStart?: string;
  tripEnd?: string;
  buildId: string;
  days: PlannerDay[];
  waypoints: unknown;
  lat: number | null;
  lng: number | null;
  weatherPoints: WeatherPoint[];
  readOnly?: boolean;
  buildName: string;
  people: number;
  tripLogistics: unknown;
  packLines: PackLine[];
  draftEpoch?: string;
  editTokens?: import("@/lib/build-edit-tokens").BuildEditTokens;
};

export default function TripPlanningWorkspace({
  tripStart, tripEnd, buildId, days, waypoints, lat, lng,
  weatherPoints, readOnly = false, buildName, people, tripLogistics, packLines, editTokens, draftEpoch,
}: Props) {
  const sortedDays = [...days].sort((a, b) => +new Date(a.date) - +new Date(b.date));

  return (
    <TripRoute
        header={<div>
          <h2 className="text-xl font-bold text-gray-950">Route & itinerary</h2>
          <p className="mt-1 text-sm text-gray-500">Plan each day, add its stops, and see everything on the map.</p>
        </div>}
        buildId={buildId}
        value={waypoints}
        lat={lat}
        lng={lng}
        readOnly={readOnly}
        buildName={buildName}
        people={people}
        tripLogistics={tripLogistics}
        packLines={packLines}
        editTokens={editTokens} draftEpoch={draftEpoch}
        days={sortedDays}
        weatherPoints={weatherPoints} tripStart={tripStart} tripEnd={tripEnd}
        renderItinerary={(route) => (
          <DayStopsItinerary
            route={route}
            buildId={buildId}
            days={sortedDays}
            weatherPoints={weatherPoints}
            people={people} packLines={packLines} tripLogistics={tripLogistics} waterEditToken={editTokens?.water} bookingEditToken={editTokens?.bookings} logisticsEditToken={editTokens?.logistics} draftEpoch={draftEpoch}
          />
        )}
      />
  );
}



