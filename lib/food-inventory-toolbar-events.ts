import type { FoodItem } from "./food-plan";

/** v139: Bridge the Builder toolbar to the live, potentially unsaved food editor. */
export const FOOD_INVENTORY_IMPORT = "trailpicker:food-inventory-import";
export const FOOD_INVENTORY_EXPORT_REQUEST = "trailpicker:food-inventory-export-request";
export const FOOD_INVENTORY_PENDING_PREFIX = "trailpicker:food-inventory-pending:";

export type FoodInventoryImportRequest = {
  buildId: string;
  fileName: string;
  text: string;
};

export type FoodInventoryExportRequest = {
  buildId: string;
  respond: (foods: FoodItem[]) => void;
};
