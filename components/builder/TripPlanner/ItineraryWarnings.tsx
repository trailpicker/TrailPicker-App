import { AlertTriangle, Info, Sunrise } from "lucide-react";

export type ItineraryWarningRow = { id: string; title: string; detail?: string | null; advisory?: boolean; informational?: boolean; sunrise?: boolean };

/** The existing itinerary warning presentation, shared with Consumables. */
export default function ItineraryWarnings({ warnings }: { warnings: readonly ItineraryWarningRow[] }) {
  if (!warnings.length) return null;
  return <div className="space-y-2 border-t border-gray-100 px-3 py-2" role="status">
    {warnings.map(warning => <div key={warning.id} className="flex items-start gap-2 py-0.5">
      {warning.sunrise ? <Sunrise className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" /> :
        warning.informational ? <Info className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" /> :
        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${warning.advisory ? "text-gray-500" : "text-amber-700"}`} aria-hidden="true" />}
      <div className="min-w-0">
        <p className={`text-xs font-semibold ${warning.sunrise ? "text-gray-700" : warning.informational ? "text-green-800" : warning.advisory ? "text-gray-700" : "text-amber-900"}`}>{warning.title}</p>
        {warning.detail && <p className="mt-0.5 text-xs leading-5 text-gray-600">{warning.detail}</p>}
      </div>
    </div>)}
  </div>;
}
