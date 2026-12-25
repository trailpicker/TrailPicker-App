# PROJECT STRUCTURE

> Generated automatically by Project Context Generator.

```text
├── .github/
│   └── workflows/
│       └── ci.yml
├── app/
│   ├── api/
│   │   ├── auth/
│   │   │   └── [...nextauth]/
│   │   │       └── route.ts
│   │   ├── trails/
│   │   │   ├── route/
│   │   │   │   └── route.ts
│   │   │   └── snap/
│   │   │       └── route.ts
│   │   ├── water-source/
│   │   │   └── route.ts
│   │   └── weather/
│   │       └── route.ts
│   ├── build/
│   │   ├── [id]/
│   │   │   └── page.tsx
│   │   ├── actions.ts
│   │   └── page.tsx
│   ├── community/
│   │   └── page.tsx
│   ├── dev/
│   │   └── page.tsx
│   ├── discover/
│   │   ├── community/
│   │   │   └── page.tsx
│   │   ├── destinations/
│   │   │   └── [id]/
│   │   │       └── page.tsx
│   │   ├── find/
│   │   │   └── page.tsx
│   │   ├── packs/
│   │   │   └── [id]/
│   │   │       └── page.tsx
│   │   ├── saved/
│   │   │   └── page.tsx
│   │   ├── search/
│   │   │   └── page.tsx
│   │   ├── trips/
│   │   │   └── [id]/
│   │   │       └── page.tsx
│   │   ├── actions.ts
│   │   ├── error.tsx
│   │   ├── loading.tsx
│   │   └── page.tsx
│   ├── gear/
│   │   ├── [id]/
│   │   │   ├── [subcategory]/
│   │   │   │   └── page.tsx
│   │   │   └── page.tsx
│   │   ├── compare/
│   │   │   ├── actions.ts
│   │   │   └── page.tsx
│   │   ├── page.tsx
│   │   └── review-actions.ts
│   ├── profile/
│   │   ├── builds/
│   │   │   └── page.tsx
│   │   ├── edit/
│   │   │   └── page.tsx
│   │   ├── favorites/
│   │   │   └── page.tsx
│   │   ├── food-meals/
│   │   │   └── page.tsx
│   │   ├── foods/
│   │   │   └── page.tsx
│   │   ├── gear/
│   │   │   ├── actions.ts
│   │   │   └── page.tsx
│   │   ├── meals/
│   │   │   └── page.tsx
│   │   ├── reviews/
│   │   │   └── page.tsx
│   │   ├── templates/
│   │   │   ├── food/
│   │   │   │   └── page.tsx
│   │   │   ├── gear/
│   │   │   │   └── page.tsx
│   │   │   ├── meals/
│   │   │   │   └── page.tsx
│   │   │   └── page.tsx
│   │   ├── actions.ts
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── settings/
│   │   ├── export/
│   │   │   └── route.ts
│   │   ├── actions.ts
│   │   └── page.tsx
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── build/
│   │   ├── CreateTripDetails.tsx
│   │   ├── DateRangePicker.tsx
│   │   ├── DestinationPicker.tsx
│   │   ├── LocationMap.tsx
│   │   └── LocationPicker.tsx
│   ├── builder/
│   │   ├── TripPlanner/
│   │   │   ├── ConsumableEventDialog.tsx
│   │   │   ├── ConsumablesItinerary.tsx
│   │   │   ├── DailyResourceSummary.tsx
│   │   │   ├── DayStopsItinerary.tsx
│   │   │   ├── EventAddMenu.tsx
│   │   │   ├── ItineraryWarnings.tsx
│   │   │   ├── PermitReservationManager.tsx
│   │   │   ├── ResizableElevationDock.tsx
│   │   │   ├── ResizableRouteLayout.tsx
│   │   │   ├── ResupplyPickupDialog.tsx
│   │   │   ├── RouteAnalysisSection.tsx
│   │   │   ├── RouteElevationPanel.tsx
│   │   │   ├── RouteMapInner.tsx
│   │   │   ├── RouteModeSwitchDialog.tsx
│   │   │   ├── RouteProfileDock.tsx
│   │   │   ├── StopSelectPicker.tsx
│   │   │   ├── StopTimePicker.tsx
│   │   │   ├── TerrainRoutePanel.tsx
│   │   │   ├── TripDateShorteningDialog.tsx
│   │   │   ├── TripEditForm.tsx
│   │   │   ├── TripInformation.tsx
│   │   │   ├── TripPlanner.tsx
│   │   │   ├── TripPlanningWorkspace.tsx
│   │   │   ├── TripRoute.tsx
│   │   │   ├── TripSummaryCard.tsx
│   │   │   ├── WaterWaypointPopup.tsx
│   │   │   ├── WaypointIcon.tsx
│   │   │   ├── WaypointSearch.tsx
│   │   │   └── WeatherPanel.tsx
│   │   ├── workspace/
│   │   │   ├── ExperimentalEntry.tsx
│   │   │   ├── ExperimentalWorkspace.tsx
│   │   │   ├── workspace-navigation.ts
│   │   │   ├── workspace.css
│   │   │   └── WorkspaceContext.tsx
│   │   ├── AddCustomItemForm.tsx
│   │   ├── AddGearButton.tsx
│   │   ├── AnalysisFindingCard.tsx
│   │   ├── build-data-utils.ts
│   │   ├── BuildDataTools.tsx
│   │   ├── BuildHeader.tsx
│   │   ├── BuildRow.tsx
│   │   ├── BuildSaveStatus.tsx
│   │   ├── BuildSettings.tsx
│   │   ├── CompatibilityBar.tsx
│   │   ├── CompatibilityDetails.tsx
│   │   ├── ConsumablesTimeline.tsx
│   │   ├── CostSummary.tsx
│   │   ├── FoodConsumablesPlanner.tsx
│   │   ├── FoodInventorySection.tsx
│   │   ├── FuelMealsSection.tsx
│   │   ├── FuelPlanningSection.tsx
│   │   ├── GearPicker.tsx
│   │   ├── InventoryEditorStyles.ts
│   │   ├── ItemCategoryToggle.tsx
│   │   ├── MealPlanningSection.tsx
│   │   ├── MyMealsTripPicker.tsx
│   │   ├── PrivateBuildNotice.tsx
│   │   ├── PublicBuildView.tsx
│   │   ├── QuantityStepper.tsx
│   │   ├── QuantityStepperControl.tsx
│   │   ├── RemoveGearButton.tsx
│   │   ├── RemoveItemControl.tsx
│   │   ├── ShareBar.tsx
│   │   ├── TripFoodDraft.tsx
│   │   ├── UnifiedCarriedWeight.tsx
│   │   ├── UnifiedInventory.tsx
│   │   ├── useIgnoredFindings.ts
│   │   ├── WaterRateSettings.tsx
│   │   ├── WaterSystemSection.tsx
│   │   ├── WeightSummary.tsx
│   │   ├── WorkspaceSidebar.tsx
│   │   └── WorkspaceTable.tsx
│   ├── dev/
│   │   └── DesignPlayground.tsx
│   ├── discover/
│   │   ├── AdventureFinder.tsx
│   │   ├── BergGuideNotes.tsx
│   │   ├── BergLakeItinerary.tsx
│   │   ├── BergLakeMap.tsx
│   │   ├── BergLakeMapInner.tsx
│   │   ├── BergLakeNetworkStatus.tsx
│   │   ├── BergOverview.tsx
│   │   ├── BergSeason.tsx
│   │   ├── CtrlWheelZoom.tsx
│   │   ├── DestinationDetail.tsx
│   │   ├── DestinationDetailHero.tsx
│   │   ├── DestinationSaveButton.tsx
│   │   ├── DestinationSeason.tsx
│   │   ├── DestinationTripForm.tsx
│   │   ├── DiscoverDestinationMapView.tsx
│   │   ├── DiscoverHeader.tsx
│   │   ├── DiscoverHome.tsx
│   │   ├── DiscoverLanding.tsx
│   │   ├── DiscoverLocationMap.tsx
│   │   ├── DiscoverLocationMapInner.tsx
│   │   ├── DiscoverResultsServer.tsx
│   │   ├── DiscoverSearchMap.tsx
│   │   ├── DiscoverSearchMapInner.tsx
│   │   ├── DiscoverSectionNav.tsx
│   │   ├── ExperimentalDestination.tsx
│   │   ├── PackActions.tsx
│   │   ├── PackExplore.tsx
│   │   ├── PublicPackDetail.tsx
│   │   ├── PublicTripDetail.tsx
│   │   ├── RelatedDiscover.tsx
│   │   ├── SavedLibrary.tsx
│   │   ├── SceneryIcon.tsx
│   │   ├── ShareDestinationButton.tsx
│   │   ├── TripActions.tsx
│   │   └── TripExplore.tsx
│   ├── filters/
│   │   ├── BrandFilter.tsx
│   │   ├── FilterSection.tsx
│   │   ├── RangeFilter.tsx
│   │   └── SortHeader.tsx
│   ├── gear/
│   │   ├── ComparisonActions.tsx
│   │   ├── ComparisonTable.tsx
│   │   ├── GearCompareSelection.tsx
│   │   ├── GearLibraryActions.tsx
│   │   ├── ProductBuildButton.tsx
│   │   ├── ProductDetails.tsx
│   │   ├── ProductGallery.tsx
│   │   └── ReviewEditor.tsx
│   ├── profile/
│   │   ├── BuildCard.tsx
│   │   ├── DeleteBuildButton.tsx
│   │   ├── GearLibraryCard.tsx
│   │   ├── MyFoodsLibrary.tsx
│   │   ├── MyMealsLibrary.tsx
│   │   ├── TemplateHeader.tsx
│   │   └── TemplateIndex.tsx
│   ├── settings/
│   │   ├── DisplayPreferencesProvider.tsx
│   │   └── SettingsClient.tsx
│   ├── ui/
│   │   ├── FormSelect.tsx
│   │   ├── PlannerDialog.tsx
│   │   ├── ResizeGrip.tsx
│   │   └── Select.tsx
│   ├── Navbar.tsx
│   ├── NavbarNavigation.tsx
│   └── ProfileDropdown.tsx
├── data/
│   ├── berg-lake-elevation.json
│   ├── berg-lake-network.json
│   ├── berg-lake-osm.json
│   ├── destination-coordinate-sources.json
│   ├── destination-verified-metrics.json
│   └── destinations.json
├── lib/
│   ├── weather/
│   │   ├── cache.ts
│   │   ├── canada.json
│   │   ├── client-cache.ts
│   │   ├── core.ts
│   │   ├── day-view.ts
│   │   ├── engine.ts
│   │   ├── locations.ts
│   │   ├── merge.ts
│   │   ├── model-forecast.ts
│   │   ├── presentation.ts
│   │   ├── service.ts
│   │   └── tz-lookup.d.ts
│   ├── automatic-water.ts
│   ├── berg-lake-guide.ts
│   ├── berg-lake-itinerary.ts
│   ├── berg-lake-network.ts
│   ├── berg-transfer.ts
│   ├── build-access.ts
│   ├── build-edit-tokens.ts
│   ├── build-history-actions.ts
│   ├── build-history.ts
│   ├── build-save-status.ts
│   ├── build-settings-actions.ts
│   ├── build-validation.ts
│   ├── build-visibility-actions.ts
│   ├── build-visibility.ts
│   ├── calculations.ts
│   ├── compatibility.ts
│   ├── consumables-findings.ts
│   ├── consumables-model.ts
│   ├── consumables-report.ts
│   ├── consumables-sources.ts
│   ├── daily-resource-summary.ts
│   ├── destination-detail.ts
│   ├── destinations.ts
│   ├── dev-access.ts
│   ├── discover-finder.ts
│   ├── discover-navigation.ts
│   ├── discover-packs-query.ts
│   ├── discover-packs.ts
│   ├── discover-photos.ts
│   ├── discover-public-route.ts
│   ├── discover-related-query.ts
│   ├── discover-related.ts
│   ├── discover-saved.ts
│   ├── discover-search-map.ts
│   ├── discover-trip.ts
│   ├── discover-trips.ts
│   ├── discover.ts
│   ├── finding-dismissals.ts
│   ├── food-inventory-toolbar-events.ts
│   ├── food-inventory.ts
│   ├── food-library-actions.ts
│   ├── food-library.ts
│   ├── food-plan.ts
│   ├── fuel-audit.ts
│   ├── fuel-builder-links.ts
│   ├── fuel-forecast.ts
│   ├── fuel-lifecycle.ts
│   ├── fuel-meals.ts
│   ├── fuel-planning.ts
│   ├── fuel-system.ts
│   ├── gear-comparison.ts
│   ├── gear-display.ts
│   ├── gear-selection-actions.ts
│   ├── gear-spec-display.ts
│   ├── geo-water-server.ts
│   ├── gpx-route.ts
│   ├── gpx-toolbar-events.ts
│   ├── guest-build-token.ts
│   ├── hiking-time.ts
│   ├── image-hosts.ts
│   ├── inventory-workspace.ts
│   ├── itinerary-bookings.ts
│   ├── itinerary-consumables.ts
│   ├── itinerary-event-anchor.ts
│   ├── itinerary-event-edit.ts
│   ├── itinerary-event-presentation.ts
│   ├── itinerary-ledger-view.ts
│   ├── itinerary-links.ts
│   ├── itinerary-stop-distance.ts
│   ├── itinerary-timing.ts
│   ├── meal-itinerary.ts
│   ├── meal-planning.ts
│   ├── meal-resources.ts
│   ├── meal-template-actions.ts
│   ├── meal-template-toolbar-events.ts
│   ├── ors-request-control.ts
│   ├── ors-request.ts
│   ├── osm-water-source.ts
│   ├── overnight-handoffs.ts
│   ├── pack-analysis.ts
│   ├── pack-intelligence.ts
│   ├── prisma.ts
│   ├── profile.ts
│   ├── request-budget.ts
│   ├── request-limits.ts
│   ├── resupply-audit.ts
│   ├── resupply-edit.ts
│   ├── resupply-food.ts
│   ├── resupply-ledger.ts
│   ├── resupply-logistics.ts
│   ├── resupply-plan.ts
│   ├── route-analysis-insights.ts
│   ├── route-analysis-scope.ts
│   ├── route-day-summary.ts
│   ├── route-explorer.ts
│   ├── route-leg-style.ts
│   ├── route-marker-clustering.ts
│   ├── route-metrics.ts
│   ├── route-mode-switch.ts
│   ├── route-profile-visual.ts
│   ├── route-request-planner.ts
│   ├── route-shaping.ts
│   ├── route-timing-preferences.ts
│   ├── route-visible-fit.ts
│   ├── route-water-events.ts
│   ├── shared-overnight-stop.ts
│   ├── terrain-gradient-summary.ts
│   ├── tracked-build-actions.ts
│   ├── trail-routing-server.ts
│   ├── trail-routing.ts
│   ├── trip-arrangements.ts
│   ├── trip-date-change-actions.ts
│   ├── trip-date-change.ts
│   ├── trip-export-actions.ts
│   ├── trip-export-events.ts
│   ├── trip-planner-actions.ts
│   ├── trip-planner.ts
│   ├── trip-reference-transform.ts
│   ├── trip-resources-export.ts
│   ├── trip-resources.ts
│   ├── trip.ts
│   ├── unified-consumables-mass.ts
│   ├── unified-consumables.ts
│   ├── unified-forecast-explain.ts
│   ├── unified-visual-analysis.ts
│   ├── use-build-autosave.ts
│   ├── user-preferences.ts
│   ├── water-advisory.ts
│   ├── water-assessment-view.ts
│   ├── water-compatibility.ts
│   ├── water-itinerary.ts
│   ├── water-source-draft.ts
│   ├── water-system.ts
│   ├── waypoint-map.ts
│   └── wilderness-location-label.ts
├── prisma/
│   ├── migrations/
│   │   └── migration_lock.toml
│   ├── schema.prisma
│   ├── seed-compatibility-specs.ts
│   └── seed.ts
├── tests/
│   ├── architecture/
│   │   ├── discovery.test.cjs
│   │   ├── module-boundaries.test.cjs
│   │   ├── shared-color-palette.test.cjs
│   │   ├── shared-select.test.cjs
│   │   └── workspace-style-isolation.test.cjs
│   ├── components/
│   │   ├── carried-weight.dom.test.mjs
│   │   ├── carried-weight.test.cjs
│   │   ├── consumable-event-dialog.test.cjs
│   │   ├── consumables.test.mjs
│   │   ├── draft.dom.test.mjs
│   │   ├── filter-inventory-advanced.test.cjs
│   │   ├── food.dom.test.mjs
│   │   ├── food.test.mjs
│   │   ├── fuel-inventory-simplification.test.cjs
│   │   ├── fuel.test.mjs
│   │   ├── inventory-consistency.test.cjs
│   │   ├── inventory-dialog.test.cjs
│   │   ├── inventory.dom.test.mjs
│   │   ├── inventory.test.mjs
│   │   ├── itinerary-presentation.test.cjs
│   │   ├── route-mode-switch.test.cjs
│   │   ├── select.dom.test.mjs
│   │   ├── trip-management.dom.test.mjs
│   │   ├── trip-notes-preview.test.cjs
│   │   ├── water-allowance.test.cjs
│   │   └── water-source-cleanup.test.cjs
│   ├── contracts/
│   │   ├── consumables-layout.test.cjs
│   │   ├── consumables.test.mjs
│   │   ├── design-foundation.test.cjs
│   │   ├── discover.test.mjs
│   │   ├── food.test.mjs
│   │   ├── fuel.test.mjs
│   │   ├── gear.test.mjs
│   │   ├── global-font.test.cjs
│   │   ├── inventory.test.mjs
│   │   ├── platform.test.mjs
│   │   ├── routing.test.mjs
│   │   ├── trip-management.test.mjs
│   │   ├── water.test.mjs
│   │   └── weather.test.mjs
│   ├── fixtures/
│   │   ├── weather/
│   │   │   ├── alerts.json
│   │   │   ├── city.json
│   │   │   ├── engine-v1-vancouver-daily.json
│   │   │   ├── engine-v1-vancouver-utc7-daily.json
│   │   │   ├── engine-v1.json
│   │   │   └── model.json
│   │   └── domain.mjs
│   ├── helpers/
│   │   ├── discovery.cjs
│   │   ├── dom.mjs
│   │   ├── edit-boundary.cjs
│   │   └── load-source.cjs
│   ├── integration/
│   │   ├── authorization.test.mjs
│   │   ├── berg-lake-draft.test.cjs
│   │   ├── consumables.test.mjs
│   │   ├── discover.test.mjs
│   │   ├── food.test.mjs
│   │   ├── fuel.test.mjs
│   │   ├── gear.test.mjs
│   │   ├── geo-engine-water.test.cjs
│   │   ├── inventory.test.mjs
│   │   ├── osm-water-source.test.cjs
│   │   ├── persistence-hardening.test.cjs
│   │   ├── postgres.db.test.mjs
│   │   ├── resource-accounting.test.mjs
│   │   ├── resupply.test.mjs
│   │   ├── routing.dom.test.mjs
│   │   ├── routing.test.mjs
│   │   ├── trip-date-change.test.cjs
│   │   ├── trip-management.test.mjs
│   │   ├── trip-reference-transform.test.cjs
│   │   ├── water.test.mjs
│   │   ├── weather-client-cache.test.ts
│   │   ├── weather-performance.test.ts
│   │   └── weather.test.ts
│   ├── unit/
│   │   ├── automatic-water.test.cjs
│   │   ├── berg-lake.test.mjs
│   │   ├── berg-transfer.test.mjs
│   │   ├── carried-weight.test.mjs
│   │   ├── compatibility.test.mjs
│   │   ├── consumables-findings.test.cjs
│   │   ├── consumables-ledger.test.mjs
│   │   ├── daily-resource-summary.test.cjs
│   │   ├── destination-picker-polish.test.cjs
│   │   ├── dev-access.test.cjs
│   │   ├── discover.test.mjs
│   │   ├── food-inventory.test.mjs
│   │   ├── forecast-report.test.cjs
│   │   ├── fuel-planning-integration.test.cjs
│   │   ├── fuel.test.mjs
│   │   ├── gear.test.mjs
│   │   ├── inventory.test.mjs
│   │   ├── itinerary-bookings.test.cjs
│   │   ├── itinerary-event-edit.test.cjs
│   │   ├── itinerary-stop-distance.test.cjs
│   │   ├── meal-planning.test.mjs
│   │   ├── meal-resources.test.cjs
│   │   ├── osm-water-source.test.cjs
│   │   ├── platform.test.mjs
│   │   ├── refill-treatment.test.cjs
│   │   ├── resupply-edit.test.cjs
│   │   ├── resupply-ledger.test.mjs
│   │   ├── resupply-planning.test.mjs
│   │   ├── route-analysis.test.mjs
│   │   ├── route-geometry.test.mjs
│   │   ├── route-map-polish.test.cjs
│   │   ├── trip-correctness.test.cjs
│   │   ├── trip-information.test.cjs
│   │   ├── trip-management.test.mjs
│   │   ├── trip-summary-hydration.test.cjs
│   │   ├── water-source-availability.test.cjs
│   │   ├── water.test.mjs
│   │   ├── weather-day-view.test.ts
│   │   ├── weather-engine.test.ts
│   │   ├── weather-ui.test.ts
│   │   ├── wilderness-location-label.test.cjs
│   │   └── workspace-navigation.test.cjs
│   ├── README.md
│   └── unified-forecast-explain-v136.test.mjs
├── tools/
│   ├── dev-with-weather.cjs
│   ├── generate-docs.ts
│   ├── run-tests.cjs
│   └── weather-smoke.ts
├── .gitignore
├── auth.ts
├── DESIGN.md
├── docs.config.json
├── eslint.config.mjs
├── next-env.d.ts
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── prisma.config.ts
├── README.md
└── tsconfig.json
```

## Files

- `.github/workflows/ci.yml` (1.2 KB, 40 lines)
- `.gitignore` (542 B, 47 lines)
- `app/api/auth/[...nextauth]/route.ts` (74 B, 2 lines)
- `app/api/trails/route/route.ts` (1.6 KB, 31 lines)
- `app/api/trails/snap/route.ts` (1.4 KB, 30 lines)
- `app/api/water-source/route.ts` (3.8 KB, 47 lines)
- `app/api/weather/route.ts` (2.0 KB, 46 lines)
- `app/build/[id]/page.tsx` (16.4 KB, 317 lines)
- `app/build/actions.ts` (22.4 KB, 478 lines)
- `app/build/page.tsx` (4.2 KB, 117 lines)
- `app/community/page.tsx` (207 B, 6 lines)
- `app/dev/page.tsx` (424 B, 15 lines)
- `app/discover/actions.ts` (8.9 KB, 211 lines)
- `app/discover/community/page.tsx` (727 B, 15 lines)
- `app/discover/destinations/[id]/page.tsx` (2.2 KB, 51 lines)
- `app/discover/error.tsx` (1.3 KB, 16 lines)
- `app/discover/find/page.tsx` (920 B, 20 lines)
- `app/discover/loading.tsx` (539 B, 9 lines)
- `app/discover/packs/[id]/page.tsx` (3.2 KB, 52 lines)
- `app/discover/page.tsx` (710 B, 18 lines)
- `app/discover/saved/page.tsx` (514 B, 13 lines)
- `app/discover/search/page.tsx` (544 B, 14 lines)
- `app/discover/trips/[id]/page.tsx` (1.9 KB, 35 lines)
- `app/gear/[id]/[subcategory]/page.tsx` (461 B, 10 lines)
- `app/gear/[id]/page.tsx` (1.8 KB, 26 lines)
- `app/gear/compare/actions.ts` (2.5 KB, 50 lines)
- `app/gear/compare/page.tsx` (10.9 KB, 123 lines)
- `app/gear/page.tsx` (409 B, 10 lines)
- `app/gear/review-actions.ts` (2.5 KB, 53 lines)
- `app/globals.css` (10.6 KB, 247 lines)
- `app/layout.tsx` (1.5 KB, 54 lines)
- `app/page.tsx` (2.1 KB, 121 lines)
- `app/profile/actions.ts` (3.0 KB, 67 lines)
- `app/profile/builds/page.tsx` (3.5 KB, 43 lines)
- `app/profile/edit/page.tsx` (2.8 KB, 26 lines)
- `app/profile/favorites/page.tsx` (3.3 KB, 42 lines)
- `app/profile/food-meals/page.tsx` (121 B, 4 lines)
- `app/profile/foods/page.tsx` (512 B, 10 lines)
- `app/profile/gear/actions.ts` (5.2 KB, 126 lines)
- `app/profile/gear/page.tsx` (5.7 KB, 77 lines)
- `app/profile/layout.tsx` (4.8 KB, 103 lines)
- `app/profile/meals/page.tsx` (513 B, 10 lines)
- `app/profile/page.tsx` (5.4 KB, 41 lines)
- `app/profile/reviews/page.tsx` (2.2 KB, 13 lines)
- `app/profile/templates/food/page.tsx` (1.4 KB, 25 lines)
- `app/profile/templates/gear/page.tsx` (1.7 KB, 28 lines)
- `app/profile/templates/meals/page.tsx` (939 B, 18 lines)
- `app/profile/templates/page.tsx` (2.3 KB, 41 lines)
- `app/settings/actions.ts` (3.9 KB, 100 lines)
- `app/settings/export/route.ts` (1.6 KB, 49 lines)
- `app/settings/page.tsx` (1.4 KB, 43 lines)
- `auth.ts` (345 B, 10 lines)
- `components/build/CreateTripDetails.tsx` (10.7 KB, 340 lines)
- `components/build/DateRangePicker.tsx` (15.0 KB, 213 lines)
- `components/build/DestinationPicker.tsx` (11.6 KB, 407 lines)
- `components/build/LocationMap.tsx` (2.9 KB, 123 lines)
- `components/build/LocationPicker.tsx` (11.0 KB, 270 lines)
- `components/builder/AddCustomItemForm.tsx` (2.5 KB, 79 lines)
- `components/builder/AddGearButton.tsx` (876 B, 51 lines)
- `components/builder/AnalysisFindingCard.tsx` (12.4 KB, 121 lines)
- `components/builder/build-data-utils.ts` (3.3 KB, 103 lines)
- `components/builder/BuildDataTools.tsx` (64.5 KB, 1220 lines)
- `components/builder/BuildHeader.tsx` (1.5 KB, 48 lines)
- `components/builder/BuildRow.tsx` (10.2 KB, 213 lines)
- `components/builder/BuildSaveStatus.tsx` (1.1 KB, 20 lines)
- `components/builder/BuildSettings.tsx` (5.8 KB, 119 lines)
- `components/builder/CompatibilityBar.tsx` (5.7 KB, 96 lines)
- `components/builder/CompatibilityDetails.tsx` (3.2 KB, 63 lines)
- `components/builder/ConsumablesTimeline.tsx` (19.7 KB, 458 lines)
- `components/builder/CostSummary.tsx` (839 B, 23 lines)
- `components/builder/FoodConsumablesPlanner.tsx` (10.3 KB, 150 lines)
- `components/builder/FoodInventorySection.tsx` (50.1 KB, 501 lines)
- `components/builder/FuelMealsSection.tsx` (12.9 KB, 130 lines)
- `components/builder/FuelPlanningSection.tsx` (6.0 KB, 66 lines)
- `components/builder/GearPicker.tsx` (12.9 KB, 248 lines)
- `components/builder/InventoryEditorStyles.ts` (375 B, 3 lines)
- `components/builder/ItemCategoryToggle.tsx` (2.6 KB, 91 lines)
- `components/builder/MealPlanningSection.tsx` (30.8 KB, 339 lines)
- `components/builder/MyMealsTripPicker.tsx` (3.4 KB, 28 lines)
- `components/builder/PrivateBuildNotice.tsx` (1008 B, 17 lines)
- `components/builder/PublicBuildView.tsx` (5.9 KB, 190 lines)
- `components/builder/QuantityStepper.tsx` (1.2 KB, 43 lines)
- `components/builder/QuantityStepperControl.tsx` (3.2 KB, 68 lines)
- `components/builder/RemoveGearButton.tsx` (503 B, 25 lines)
- `components/builder/RemoveItemControl.tsx` (759 B, 29 lines)
- `components/builder/ShareBar.tsx` (7.6 KB, 153 lines)
- `components/builder/TripFoodDraft.tsx` (14.2 KB, 215 lines)
- `components/builder/TripPlanner/ConsumableEventDialog.tsx` (57.2 KB, 310 lines)
- `components/builder/TripPlanner/ConsumablesItinerary.tsx` (31.2 KB, 247 lines)
- `components/builder/TripPlanner/DailyResourceSummary.tsx` (11.3 KB, 108 lines)
- `components/builder/TripPlanner/DayStopsItinerary.tsx` (55.8 KB, 972 lines)
- `components/builder/TripPlanner/EventAddMenu.tsx` (3.1 KB, 19 lines)
- `components/builder/TripPlanner/ItineraryWarnings.tsx` (1.3 KB, 20 lines)
- `components/builder/TripPlanner/PermitReservationManager.tsx` (14.9 KB, 100 lines)
- `components/builder/TripPlanner/ResizableElevationDock.tsx` (4.1 KB, 110 lines)
- `components/builder/TripPlanner/ResizableRouteLayout.tsx` (5.0 KB, 135 lines)
- `components/builder/TripPlanner/ResupplyPickupDialog.tsx` (23.3 KB, 174 lines)
- `components/builder/TripPlanner/RouteAnalysisSection.tsx` (5.2 KB, 89 lines)
- `components/builder/TripPlanner/RouteElevationPanel.tsx` (23.5 KB, 308 lines)
- `components/builder/TripPlanner/RouteMapInner.tsx` (28.7 KB, 515 lines)
- `components/builder/TripPlanner/RouteModeSwitchDialog.tsx` (4.2 KB, 54 lines)
- `components/builder/TripPlanner/RouteProfileDock.tsx` (15.6 KB, 221 lines)
- `components/builder/TripPlanner/StopSelectPicker.tsx` (210 B, 6 lines)
- `components/builder/TripPlanner/StopTimePicker.tsx` (11.4 KB, 217 lines)
- `components/builder/TripPlanner/TerrainRoutePanel.tsx` (23.0 KB, 269 lines)
- `components/builder/TripPlanner/TripDateShorteningDialog.tsx` (4.3 KB, 24 lines)
- `components/builder/TripPlanner/TripEditForm.tsx` (15.0 KB, 499 lines)
- `components/builder/TripPlanner/TripInformation.tsx` (6.3 KB, 86 lines)
- `components/builder/TripPlanner/TripPlanner.tsx` (7.5 KB, 159 lines)
- `components/builder/TripPlanner/TripPlanningWorkspace.tsx` (2.1 KB, 67 lines)
- `components/builder/TripPlanner/TripRoute.tsx` (81.9 KB, 1717 lines)
- `components/builder/TripPlanner/TripSummaryCard.tsx` (6.7 KB, 208 lines)
- `components/builder/TripPlanner/WaterWaypointPopup.tsx` (2.5 KB, 26 lines)
- `components/builder/TripPlanner/WaypointIcon.tsx` (463 B, 8 lines)
- `components/builder/TripPlanner/WaypointSearch.tsx` (5.0 KB, 81 lines)
- `components/builder/TripPlanner/WeatherPanel.tsx` (46.8 KB, 615 lines)
- `components/builder/UnifiedCarriedWeight.tsx` (18.5 KB, 154 lines)
- `components/builder/UnifiedInventory.tsx` (31.2 KB, 317 lines)
- `components/builder/useIgnoredFindings.ts` (2.4 KB, 52 lines)
- `components/builder/WaterRateSettings.tsx` (12.0 KB, 123 lines)
- `components/builder/WaterSystemSection.tsx` (12.1 KB, 132 lines)
- `components/builder/WeightSummary.tsx` (3.5 KB, 95 lines)
- `components/builder/workspace/ExperimentalEntry.tsx` (677 B, 9 lines)
- `components/builder/workspace/ExperimentalWorkspace.tsx` (5.6 KB, 86 lines)
- `components/builder/workspace/workspace-navigation.ts` (1.4 KB, 22 lines)
- `components/builder/workspace/workspace.css` (28.9 KB, 315 lines)
- `components/builder/workspace/WorkspaceContext.tsx` (668 B, 17 lines)
- `components/builder/WorkspaceSidebar.tsx` (1.6 KB, 10 lines)
- `components/builder/WorkspaceTable.tsx` (1.1 KB, 16 lines)
- `components/dev/DesignPlayground.tsx` (12.3 KB, 124 lines)
- `components/discover/AdventureFinder.tsx` (16.2 KB, 129 lines)
- `components/discover/BergGuideNotes.tsx` (7.8 KB, 171 lines)
- `components/discover/BergLakeItinerary.tsx` (9.8 KB, 281 lines)
- `components/discover/BergLakeMap.tsx` (430 B, 6 lines)
- `components/discover/BergLakeMapInner.tsx` (7.2 KB, 239 lines)
- `components/discover/BergLakeNetworkStatus.tsx` (5.8 KB, 169 lines)
- `components/discover/BergOverview.tsx` (12.6 KB, 123 lines)
- `components/discover/BergSeason.tsx` (3.5 KB, 13 lines)
- `components/discover/CtrlWheelZoom.tsx` (1.2 KB, 29 lines)
- `components/discover/DestinationDetail.tsx` (16.8 KB, 197 lines)
- `components/discover/DestinationDetailHero.tsx` (2.1 KB, 36 lines)
- `components/discover/DestinationSaveButton.tsx` (1.9 KB, 31 lines)
- `components/discover/DestinationSeason.tsx` (3.9 KB, 15 lines)
- `components/discover/DestinationTripForm.tsx` (6.3 KB, 80 lines)
- `components/discover/DiscoverDestinationMapView.tsx` (7.7 KB, 104 lines)
- `components/discover/DiscoverHeader.tsx` (2.3 KB, 25 lines)
- `components/discover/DiscoverHome.tsx` (12.3 KB, 180 lines)
- `components/discover/DiscoverLanding.tsx` (30.6 KB, 328 lines)
- `components/discover/DiscoverLocationMap.tsx` (638 B, 11 lines)
- `components/discover/DiscoverLocationMapInner.tsx` (3.2 KB, 38 lines)
- `components/discover/DiscoverResultsServer.tsx` (9.1 KB, 169 lines)
- `components/discover/DiscoverSearchMap.tsx` (743 B, 26 lines)
- `components/discover/DiscoverSearchMapInner.tsx` (5.7 KB, 110 lines)
- `components/discover/DiscoverSectionNav.tsx` (1001 B, 14 lines)
- `components/discover/ExperimentalDestination.tsx` (25.4 KB, 639 lines)
- `components/discover/PackActions.tsx` (1.3 KB, 20 lines)
- `components/discover/PackExplore.tsx` (11.0 KB, 62 lines)
- `components/discover/PublicPackDetail.tsx` (9.6 KB, 69 lines)
- `components/discover/PublicTripDetail.tsx` (10.4 KB, 72 lines)
- `components/discover/RelatedDiscover.tsx` (3.2 KB, 75 lines)
- `components/discover/SavedLibrary.tsx` (7.3 KB, 85 lines)
- `components/discover/SceneryIcon.tsx` (609 B, 18 lines)
- `components/discover/ShareDestinationButton.tsx` (847 B, 24 lines)
- `components/discover/TripActions.tsx` (1.5 KB, 29 lines)
- `components/discover/TripExplore.tsx` (11.6 KB, 90 lines)
- `components/filters/BrandFilter.tsx` (2.6 KB, 99 lines)
- `components/filters/FilterSection.tsx` (1.2 KB, 51 lines)
- `components/filters/RangeFilter.tsx` (2.1 KB, 109 lines)
- `components/filters/SortHeader.tsx` (1.4 KB, 78 lines)
- `components/gear/ComparisonActions.tsx` (3.2 KB, 56 lines)
- `components/gear/ComparisonTable.tsx` (3.5 KB, 39 lines)
- `components/gear/GearCompareSelection.tsx` (6.0 KB, 115 lines)
- `components/gear/GearLibraryActions.tsx` (2.3 KB, 25 lines)
- `components/gear/ProductBuildButton.tsx` (1.1 KB, 13 lines)
- `components/gear/ProductDetails.tsx` (9.9 KB, 56 lines)
- `components/gear/ProductGallery.tsx` (1.9 KB, 23 lines)
- `components/gear/ReviewEditor.tsx` (3.4 KB, 25 lines)
- `components/Navbar.tsx` (1.3 KB, 36 lines)
- `components/NavbarNavigation.tsx` (7.3 KB, 111 lines)
- `components/profile/BuildCard.tsx` (3.5 KB, 35 lines)
- `components/profile/DeleteBuildButton.tsx` (462 B, 20 lines)
- `components/profile/GearLibraryCard.tsx` (5.9 KB, 32 lines)
- `components/profile/MyFoodsLibrary.tsx` (15.6 KB, 122 lines)
- `components/profile/MyMealsLibrary.tsx` (16.5 KB, 126 lines)
- `components/profile/TemplateHeader.tsx` (935 B, 22 lines)
- `components/profile/TemplateIndex.tsx` (5.1 KB, 84 lines)
- `components/ProfileDropdown.tsx` (7.5 KB, 252 lines)
- `components/settings/DisplayPreferencesProvider.tsx` (581 B, 24 lines)
- `components/settings/SettingsClient.tsx` (17.7 KB, 316 lines)
- `components/ui/FormSelect.tsx` (5.9 KB, 107 lines)
- `components/ui/PlannerDialog.tsx` (1.9 KB, 33 lines)
- `components/ui/ResizeGrip.tsx` (941 B, 15 lines)
- `components/ui/Select.tsx` (14.2 KB, 231 lines)
- `data/berg-lake-elevation.json` (10.3 KB, 2 lines)
- `data/berg-lake-network.json` (10.0 KB, 413 lines)
- `data/berg-lake-osm.json` (46.3 KB, 2 lines)
- `data/destination-coordinate-sources.json` (47.1 KB, 1194 lines)
- `data/destination-verified-metrics.json` (54.8 KB, 1496 lines)
- `data/destinations.json` (157.6 KB, 4929 lines)
- `DESIGN.md` (7.0 KB, 81 lines)
- `docs.config.json` (609 B, 20 lines)
- `eslint.config.mjs` (617 B, 21 lines)
- `lib/automatic-water.ts` (8.5 KB, 111 lines)
- `lib/berg-lake-guide.ts` (9.8 KB, 235 lines)
- `lib/berg-lake-itinerary.ts` (2.1 KB, 77 lines)
- `lib/berg-lake-network.ts` (4.0 KB, 57 lines)
- `lib/berg-transfer.ts` (4.1 KB, 129 lines)
- `lib/build-access.ts` (3.3 KB, 79 lines)
- `lib/build-edit-tokens.ts` (4.3 KB, 63 lines)
- `lib/build-history-actions.ts` (9.4 KB, 204 lines)
- `lib/build-history.ts` (12.9 KB, 324 lines)
- `lib/build-save-status.ts` (4.5 KB, 83 lines)
- `lib/build-settings-actions.ts` (991 B, 21 lines)
- `lib/build-validation.ts` (4.6 KB, 79 lines)
- `lib/build-visibility-actions.ts` (974 B, 23 lines)
- `lib/build-visibility.ts` (822 B, 21 lines)
- `lib/calculations.ts` (1.1 KB, 50 lines)
- `lib/compatibility.ts` (29.8 KB, 465 lines)
- `lib/consumables-findings.ts` (16.5 KB, 160 lines)
- `lib/consumables-model.ts` (1.3 KB, 38 lines)
- `lib/consumables-report.ts` (4.6 KB, 60 lines)
- `lib/consumables-sources.ts` (5.8 KB, 92 lines)
- `lib/daily-resource-summary.ts` (5.8 KB, 68 lines)
- `lib/destination-detail.ts` (5.9 KB, 135 lines)
- `lib/destinations.ts` (1.6 KB, 65 lines)
- `lib/dev-access.ts` (897 B, 23 lines)
- `lib/discover-finder.ts` (9.4 KB, 128 lines)
- `lib/discover-navigation.ts` (1.4 KB, 30 lines)
- `lib/discover-packs-query.ts` (4.0 KB, 63 lines)
- `lib/discover-packs.ts` (5.3 KB, 106 lines)
- `lib/discover-photos.ts` (4.0 KB, 91 lines)
- `lib/discover-public-route.ts` (1.4 KB, 25 lines)
- `lib/discover-related-query.ts` (1.7 KB, 54 lines)
- `lib/discover-related.ts` (1.3 KB, 38 lines)
- `lib/discover-saved.ts` (2.6 KB, 54 lines)
- `lib/discover-search-map.ts` (1.2 KB, 30 lines)
- `lib/discover-trip.ts` (4.1 KB, 84 lines)
- `lib/discover-trips.ts` (4.0 KB, 82 lines)
- `lib/discover.ts` (7.6 KB, 124 lines)
- `lib/finding-dismissals.ts` (2.6 KB, 65 lines)
- `lib/food-inventory-toolbar-events.ts` (588 B, 18 lines)
- `lib/food-inventory.ts` (9.3 KB, 164 lines)
- `lib/food-library-actions.ts` (2.4 KB, 47 lines)
- `lib/food-library.ts` (14.1 KB, 249 lines)
- `lib/food-plan.ts` (42.7 KB, 580 lines)
- `lib/fuel-audit.ts` (8.0 KB, 119 lines)
- `lib/fuel-builder-links.ts` (4.5 KB, 61 lines)
- `lib/fuel-forecast.ts` (8.3 KB, 139 lines)
- `lib/fuel-lifecycle.ts` (2.6 KB, 44 lines)
- `lib/fuel-meals.ts` (11.8 KB, 155 lines)
- `lib/fuel-planning.ts` (925 B, 17 lines)
- `lib/fuel-system.ts` (40.6 KB, 608 lines)
- `lib/gear-comparison.ts` (6.8 KB, 131 lines)
- `lib/gear-display.ts` (1.2 KB, 22 lines)
- `lib/gear-selection-actions.ts` (572 B, 16 lines)
- `lib/gear-spec-display.ts` (9.8 KB, 174 lines)
- `lib/geo-water-server.ts` (5.3 KB, 53 lines)
- `lib/gpx-route.ts` (8.9 KB, 134 lines)
- `lib/gpx-toolbar-events.ts` (654 B, 18 lines)
- `lib/guest-build-token.ts` (1.6 KB, 37 lines)
- `lib/hiking-time.ts` (5.6 KB, 110 lines)
- `lib/image-hosts.ts` (711 B, 11 lines)
- `lib/inventory-workspace.ts` (13.2 KB, 111 lines)
- `lib/itinerary-bookings.ts` (3.4 KB, 47 lines)
- `lib/itinerary-consumables.ts` (9.9 KB, 92 lines)
- `lib/itinerary-event-anchor.ts` (1.6 KB, 22 lines)
- `lib/itinerary-event-edit.ts` (4.8 KB, 50 lines)
- `lib/itinerary-event-presentation.ts` (13.2 KB, 179 lines)
- `lib/itinerary-ledger-view.ts` (4.7 KB, 58 lines)
- `lib/itinerary-links.ts` (1.8 KB, 46 lines)
- `lib/itinerary-stop-distance.ts` (1.3 KB, 27 lines)
- `lib/itinerary-timing.ts` (11.5 KB, 219 lines)
- `lib/meal-itinerary.ts` (3.4 KB, 55 lines)
- `lib/meal-planning.ts` (19.7 KB, 257 lines)
- `lib/meal-resources.ts` (4.9 KB, 62 lines)
- `lib/meal-template-actions.ts` (4.0 KB, 76 lines)
- `lib/meal-template-toolbar-events.ts` (543 B, 10 lines)
- `lib/ors-request-control.ts` (3.8 KB, 103 lines)
- `lib/ors-request.ts` (1.3 KB, 41 lines)
- `lib/osm-water-source.ts` (11.4 KB, 176 lines)
- `lib/overnight-handoffs.ts` (3.8 KB, 72 lines)
- `lib/pack-analysis.ts` (6.0 KB, 163 lines)
- `lib/pack-intelligence.ts` (17.4 KB, 210 lines)
- `lib/prisma.ts` (626 B, 26 lines)
- `lib/profile.ts` (1.5 KB, 44 lines)
- `lib/request-budget.ts` (3.2 KB, 47 lines)
- `lib/request-limits.ts` (1.1 KB, 22 lines)
- `lib/resupply-audit.ts` (5.3 KB, 95 lines)
- `lib/resupply-edit.ts` (13.6 KB, 177 lines)
- `lib/resupply-food.ts` (3.1 KB, 52 lines)
- `lib/resupply-ledger.ts` (13.6 KB, 179 lines)
- `lib/resupply-logistics.ts` (5.3 KB, 77 lines)
- `lib/resupply-plan.ts` (21.9 KB, 250 lines)
- `lib/route-analysis-insights.ts` (12.6 KB, 231 lines)
- `lib/route-analysis-scope.ts` (4.3 KB, 94 lines)
- `lib/route-day-summary.ts` (1.5 KB, 15 lines)
- `lib/route-explorer.ts` (4.6 KB, 115 lines)
- `lib/route-leg-style.ts` (1.7 KB, 41 lines)
- `lib/route-marker-clustering.ts` (5.0 KB, 115 lines)
- `lib/route-metrics.ts` (13.2 KB, 272 lines)
- `lib/route-mode-switch.ts` (607 B, 10 lines)
- `lib/route-profile-visual.ts` (3.6 KB, 65 lines)
- `lib/route-request-planner.ts` (604 B, 12 lines)
- `lib/route-shaping.ts` (3.8 KB, 94 lines)
- `lib/route-timing-preferences.ts` (2.5 KB, 54 lines)
- `lib/route-visible-fit.ts` (1.3 KB, 28 lines)
- `lib/route-water-events.ts` (230 B, 5 lines)
- `lib/shared-overnight-stop.ts` (1.6 KB, 32 lines)
- `lib/terrain-gradient-summary.ts` (3.8 KB, 98 lines)
- `lib/tracked-build-actions.ts` (4.4 KB, 48 lines)
- `lib/trail-routing-server.ts` (5.7 KB, 112 lines)
- `lib/trail-routing.ts` (8.4 KB, 172 lines)
- `lib/trip-arrangements.ts` (4.1 KB, 72 lines)
- `lib/trip-date-change-actions.ts` (1022 B, 22 lines)
- `lib/trip-date-change.ts` (6.2 KB, 62 lines)
- `lib/trip-export-actions.ts` (1.6 KB, 44 lines)
- `lib/trip-export-events.ts` (454 B, 12 lines)
- `lib/trip-planner-actions.ts` (33.2 KB, 482 lines)
- `lib/trip-planner.ts` (6.5 KB, 73 lines)
- `lib/trip-reference-transform.ts` (7.2 KB, 93 lines)
- `lib/trip-resources-export.ts` (27.7 KB, 343 lines)
- `lib/trip-resources.ts` (11.0 KB, 152 lines)
- `lib/trip.ts` (1.8 KB, 65 lines)
- `lib/unified-consumables-mass.ts` (22.6 KB, 309 lines)
- `lib/unified-consumables.ts` (17.8 KB, 220 lines)
- `lib/unified-forecast-explain.ts` (12.6 KB, 191 lines)
- `lib/unified-visual-analysis.ts` (7.5 KB, 110 lines)
- `lib/use-build-autosave.ts` (7.4 KB, 139 lines)
- `lib/user-preferences.ts` (2.9 KB, 71 lines)
- `lib/water-advisory.ts` (4.6 KB, 74 lines)
- `lib/water-assessment-view.ts` (4.2 KB, 71 lines)
- `lib/water-compatibility.ts` (7.9 KB, 83 lines)
- `lib/water-itinerary.ts` (8.7 KB, 150 lines)
- `lib/water-source-draft.ts` (1.6 KB, 24 lines)
- `lib/water-system.ts` (33.5 KB, 420 lines)
- `lib/waypoint-map.ts` (8.4 KB, 162 lines)
- `lib/weather/cache.ts` (4.6 KB, 110 lines)
- `lib/weather/canada.json` (1.5 MB, unknown lines)
- `lib/weather/client-cache.ts` (2.0 KB, 49 lines)
- `lib/weather/core.ts` (13.4 KB, 436 lines)
- `lib/weather/day-view.ts` (6.1 KB, 121 lines)
- `lib/weather/engine.ts` (11.8 KB, 152 lines)
- `lib/weather/locations.ts` (1.5 KB, 55 lines)
- `lib/weather/merge.ts` (4.7 KB, 71 lines)
- `lib/weather/model-forecast.ts` (8.8 KB, 160 lines)
- `lib/weather/presentation.ts` (2.8 KB, 44 lines)
- `lib/weather/service.ts` (16.7 KB, 250 lines)
- `lib/weather/tz-lookup.d.ts` (101 B, 4 lines)
- `lib/wilderness-location-label.ts` (2.1 KB, 32 lines)
- `next-env.d.ts` (296 B, 8 lines)
- `next.config.ts` (389 B, 13 lines)
- `package.json` (2.0 KB, 66 lines)
- `postcss.config.mjs` (94 B, 8 lines)
- `prisma/migrations/migration_lock.toml` (128 B, 4 lines)
- `prisma/schema.prisma` (9.0 KB, 433 lines)
- `prisma/seed-compatibility-specs.ts` (1.8 KB, 43 lines)
- `prisma/seed.ts` (23.4 KB, 338 lines)
- `prisma.config.ts` (283 B, 15 lines)
- `README.md` (139 B, 4 lines)
- `tests/architecture/discovery.test.cjs` (2.1 KB, 31 lines)
- `tests/architecture/module-boundaries.test.cjs` (3.5 KB, 71 lines)
- `tests/architecture/shared-color-palette.test.cjs` (2.9 KB, 33 lines)
- `tests/architecture/shared-select.test.cjs` (1.7 KB, 21 lines)
- `tests/architecture/workspace-style-isolation.test.cjs` (1.1 KB, 22 lines)
- `tests/components/carried-weight.dom.test.mjs` (4.8 KB, 49 lines)
- `tests/components/carried-weight.test.cjs` (7.5 KB, 58 lines)
- `tests/components/consumable-event-dialog.test.cjs` (31.5 KB, 123 lines)
- `tests/components/consumables.test.mjs` (31.1 KB, 206 lines)
- `tests/components/draft.dom.test.mjs` (4.0 KB, 37 lines)
- `tests/components/filter-inventory-advanced.test.cjs` (3.1 KB, 12 lines)
- `tests/components/food.dom.test.mjs` (3.7 KB, 40 lines)
- `tests/components/food.test.mjs` (12.3 KB, 79 lines)
- `tests/components/fuel-inventory-simplification.test.cjs` (6.8 KB, 64 lines)
- `tests/components/fuel.test.mjs` (13.6 KB, 149 lines)
- `tests/components/inventory-consistency.test.cjs` (5.4 KB, 23 lines)
- `tests/components/inventory-dialog.test.cjs` (7.6 KB, 66 lines)
- `tests/components/inventory.dom.test.mjs` (8.1 KB, 71 lines)
- `tests/components/inventory.test.mjs` (25.7 KB, 206 lines)
- `tests/components/itinerary-presentation.test.cjs` (21.1 KB, 157 lines)
- `tests/components/route-mode-switch.test.cjs` (24.4 KB, 168 lines)
- `tests/components/select.dom.test.mjs` (6.3 KB, 74 lines)
- `tests/components/trip-management.dom.test.mjs` (4.9 KB, 59 lines)
- `tests/components/trip-notes-preview.test.cjs` (5.1 KB, 30 lines)
- `tests/components/water-allowance.test.cjs` (11.2 KB, 89 lines)
- `tests/components/water-source-cleanup.test.cjs` (10.5 KB, 94 lines)
- `tests/contracts/consumables-layout.test.cjs` (2.3 KB, 35 lines)
- `tests/contracts/consumables.test.mjs` (6.2 KB, 120 lines)
- `tests/contracts/design-foundation.test.cjs` (1.9 KB, 33 lines)
- `tests/contracts/discover.test.mjs` (29.6 KB, 613 lines)
- `tests/contracts/food.test.mjs` (18.0 KB, 297 lines)
- `tests/contracts/fuel.test.mjs` (8.0 KB, 108 lines)
- `tests/contracts/gear.test.mjs` (1.2 KB, 32 lines)
- `tests/contracts/global-font.test.cjs` (1.5 KB, 24 lines)
- `tests/contracts/inventory.test.mjs` (4.7 KB, 105 lines)
- `tests/contracts/platform.test.mjs` (1.9 KB, 45 lines)
- `tests/contracts/routing.test.mjs` (102.5 KB, 2066 lines)
- `tests/contracts/trip-management.test.mjs` (9.1 KB, 182 lines)
- `tests/contracts/water.test.mjs` (10.8 KB, 204 lines)
- `tests/contracts/weather.test.mjs` (15.2 KB, 294 lines)
- `tests/fixtures/domain.mjs` (1.3 KB, 13 lines)
- `tests/fixtures/weather/alerts.json` (3.9 KB, 1 lines)
- `tests/fixtures/weather/city.json` (34.8 KB, 1 lines)
- `tests/fixtures/weather/engine-v1-vancouver-daily.json` (8.4 KB, 2 lines)
- `tests/fixtures/weather/engine-v1-vancouver-utc7-daily.json` (11.0 KB, 435 lines)
- `tests/fixtures/weather/engine-v1.json` (109.3 KB, 1 lines)
- `tests/fixtures/weather/model.json` (649 B, 28 lines)
- `tests/helpers/discovery.cjs` (1.5 KB, 23 lines)
- `tests/helpers/dom.mjs` (1.4 KB, 20 lines)
- `tests/helpers/edit-boundary.cjs` (462 B, 5 lines)
- `tests/helpers/load-source.cjs` (3.3 KB, 67 lines)
- `tests/integration/authorization.test.mjs` (18.3 KB, 306 lines)
- `tests/integration/berg-lake-draft.test.cjs` (4.0 KB, 55 lines)
- `tests/integration/consumables.test.mjs` (20.0 KB, 233 lines)
- `tests/integration/discover.test.mjs` (9.3 KB, 193 lines)
- `tests/integration/food.test.mjs` (19.0 KB, 338 lines)
- `tests/integration/fuel.test.mjs` (17.2 KB, 285 lines)
- `tests/integration/gear.test.mjs` (3.3 KB, 70 lines)
- `tests/integration/geo-engine-water.test.cjs` (10.7 KB, 71 lines)
- `tests/integration/inventory.test.mjs` (1.6 KB, 28 lines)
- `tests/integration/osm-water-source.test.cjs` (5.7 KB, 43 lines)
- `tests/integration/persistence-hardening.test.cjs` (10.8 KB, 91 lines)
- `tests/integration/postgres.db.test.mjs` (4.5 KB, 45 lines)
- `tests/integration/resource-accounting.test.mjs` (9.8 KB, 169 lines)
- `tests/integration/resupply.test.mjs` (32.0 KB, 530 lines)
- `tests/integration/routing.dom.test.mjs` (1.4 KB, 14 lines)
- `tests/integration/routing.test.mjs` (20.7 KB, 468 lines)
- `tests/integration/trip-date-change.test.cjs` (12.2 KB, 65 lines)
- `tests/integration/trip-management.test.mjs` (29.2 KB, 427 lines)
- `tests/integration/trip-reference-transform.test.cjs` (14.7 KB, 122 lines)
- `tests/integration/water.test.mjs` (21.2 KB, 310 lines)
- `tests/integration/weather-client-cache.test.ts` (821 B, 25 lines)
- `tests/integration/weather-performance.test.ts` (11.1 KB, 156 lines)
- `tests/integration/weather.test.ts` (13.1 KB, 388 lines)
- `tests/README.md` (4.0 KB, 40 lines)
- `tests/unified-forecast-explain-v136.test.mjs` (13.7 KB, 185 lines)
- `tests/unit/automatic-water.test.cjs` (20.0 KB, 163 lines)
- `tests/unit/berg-lake.test.mjs` (3.9 KB, 69 lines)
- `tests/unit/berg-transfer.test.mjs` (2.1 KB, 50 lines)
- `tests/unit/carried-weight.test.mjs` (38.0 KB, 537 lines)
- `tests/unit/compatibility.test.mjs` (18.4 KB, 298 lines)
- `tests/unit/consumables-findings.test.cjs` (5.4 KB, 24 lines)
- `tests/unit/consumables-ledger.test.mjs` (30.7 KB, 347 lines)
- `tests/unit/daily-resource-summary.test.cjs` (6.2 KB, 47 lines)
- `tests/unit/destination-picker-polish.test.cjs` (3.9 KB, 32 lines)
- `tests/unit/dev-access.test.cjs` (4.4 KB, 73 lines)
- `tests/unit/discover.test.mjs` (42.9 KB, 792 lines)
- `tests/unit/food-inventory.test.mjs` (23.9 KB, 458 lines)
- `tests/unit/forecast-report.test.cjs` (1.5 KB, 19 lines)
- `tests/unit/fuel-planning-integration.test.cjs` (7.0 KB, 26 lines)
- `tests/unit/fuel.test.mjs` (44.7 KB, 697 lines)
- `tests/unit/gear.test.mjs` (13.1 KB, 261 lines)
- `tests/unit/inventory.test.mjs` (11.1 KB, 90 lines)
- `tests/unit/itinerary-bookings.test.cjs` (7.1 KB, 29 lines)
- `tests/unit/itinerary-event-edit.test.cjs` (5.8 KB, 17 lines)
- `tests/unit/itinerary-stop-distance.test.cjs` (4.0 KB, 27 lines)
- `tests/unit/meal-planning.test.mjs` (17.5 KB, 213 lines)
- `tests/unit/meal-resources.test.cjs` (8.2 KB, 29 lines)
- `tests/unit/osm-water-source.test.cjs` (9.0 KB, 38 lines)
- `tests/unit/platform.test.mjs` (5.1 KB, 110 lines)
- `tests/unit/refill-treatment.test.cjs` (13.2 KB, 69 lines)
- `tests/unit/resupply-edit.test.cjs` (14.4 KB, 72 lines)
- `tests/unit/resupply-ledger.test.mjs` (6.7 KB, 129 lines)
- `tests/unit/resupply-planning.test.mjs` (23.0 KB, 377 lines)
- `tests/unit/route-analysis.test.mjs` (35.4 KB, 690 lines)
- `tests/unit/route-geometry.test.mjs` (46.2 KB, 996 lines)
- `tests/unit/route-map-polish.test.cjs` (4.8 KB, 88 lines)
- `tests/unit/trip-correctness.test.cjs` (8.5 KB, 36 lines)
- `tests/unit/trip-information.test.cjs` (1.9 KB, 21 lines)
- `tests/unit/trip-management.test.mjs` (12.0 KB, 207 lines)
- `tests/unit/trip-summary-hydration.test.cjs` (2.2 KB, 41 lines)
- `tests/unit/water-source-availability.test.cjs` (7.7 KB, 65 lines)
- `tests/unit/water.test.mjs` (30.0 KB, 470 lines)
- `tests/unit/weather-day-view.test.ts` (8.3 KB, 139 lines)
- `tests/unit/weather-engine.test.ts` (8.6 KB, 121 lines)
- `tests/unit/weather-ui.test.ts` (2.1 KB, 34 lines)
- `tests/unit/wilderness-location-label.test.cjs` (2.8 KB, 26 lines)
- `tests/unit/workspace-navigation.test.cjs` (1.5 KB, 22 lines)
- `tools/dev-with-weather.cjs` (5.6 KB, 141 lines)
- `tools/generate-docs.ts` (16.1 KB, 428 lines)
- `tools/run-tests.cjs` (1.4 KB, 25 lines)
- `tools/weather-smoke.ts` (2.3 KB, 34 lines)
- `tsconfig.json` (834 B, 47 lines)
