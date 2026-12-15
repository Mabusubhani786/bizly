import { RequestError } from "../helper/request-error.ts";

export const stockUnits = ["unit", "piece", "portion", "gram", "millilitre"] as const;
export const maxUnitsPerSale = 1_000_000;

export type SellableSize = {
  variant_name?: string | null | undefined;
  stock_unit?: typeof stockUnits[number] | undefined;
  units_per_sale?: number | undefined;
};

export function validateSellableSize(values: SellableSize, existing?: SellableSize) {
  if (values.variant_name && values.variant_name.length > 80) throw new RequestError("Size must be at most 80 characters.");
  if (values.stock_unit !== undefined && !stockUnits.includes(values.stock_unit)) throw new RequestError("Invalid stock unit.");
  if (values.units_per_sale !== undefined && (!Number.isInteger(values.units_per_sale) ||
      values.units_per_sale < 1 || values.units_per_sale > maxUnitsPerSale)) {
    throw new RequestError("Units per sale must be a whole number from 1 to 1,000,000.");
  }
  if (existing && ((values.stock_unit !== undefined && values.stock_unit !== existing.stock_unit) ||
      (values.units_per_sale !== undefined && values.units_per_sale !== existing.units_per_sale))) {
    throw new RequestError("Use a new SKU to change how a product is counted.");
  }
}

export function soldStockUnits(quantity: number, unitsPerSale: number) {
  const units = quantity * unitsPerSale;
  if (!Number.isSafeInteger(units) || units <= 0 || units > 2_147_483_647) {
    throw new RequestError("Stock quantity exceeds the supported limit.");
  }
  return units;
}

export function sellableName(product: { name: string; variant_name?: string | null }) {
  if (!product.variant_name) return product.name;
  const suffix = ` (${product.variant_name})`;
  return product.name.slice(0, 200 - suffix.length).trimEnd() + suffix;
}
