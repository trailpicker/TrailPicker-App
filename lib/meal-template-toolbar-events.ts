import type { MealLibrary } from "./meal-planning";

/** v140: Toolbar access to the reusable meal library without duplicating storage. */
export const MEAL_TEMPLATE_IMPORT = "trailpicker:meal-template-import";
export const MEAL_TEMPLATE_EXPORT_REQUEST = "trailpicker:meal-template-export-request";
export const MEAL_TEMPLATE_PENDING_PREFIX = "trailpicker:meal-template-pending:";

export type MealTemplateImportRequest = { fileName: string; text: string };
export type MealTemplateExportRequest = { respond: (library: MealLibrary) => void };
