export const WORKSPACES = ["route", "gear", "supplies", "analysis"] as const;
export type Workspace = typeof WORKSPACES[number];
export type RoutePanel = "itinerary" | "terrain" | "weather";
export type WorkspaceTarget = { workspace: Workspace; panel?: RoutePanel; anchor?: string };

export function initialWorkspace(tab?: string, view?: string): Workspace {
  if (view === "info") return "route";
  return WORKSPACES.includes(view as Workspace) ? view as Workspace : tab === "trip" ? "route" : "gear";
}

export function workspaceForAnchor(hash: string): WorkspaceTarget | undefined {
  const anchor = hash.replace(/^#/, "");
  if (anchor === "compatibility-details") return {workspace:"analysis",anchor};
  if (anchor === "overview" || anchor === "trip-information") return {workspace:"route",panel:"itinerary",anchor:anchor === "overview" ? "itinerary" : anchor};
  if (anchor === "consumables" || anchor === "food-consumables-heading") return {workspace:"supplies",anchor};
  if (anchor === "carried-weight" || anchor === "consumable-analysis-heading") return {workspace:"analysis",anchor};
  if (anchor === "weather") return {workspace:"route",panel:"weather",anchor};
  if (anchor === "analysis") return {workspace:"route",panel:"terrain",anchor};
  if (anchor === "route" || anchor === "itinerary" || anchor === "meal-planning") return {workspace:"route",panel:"itinerary",anchor};
}

