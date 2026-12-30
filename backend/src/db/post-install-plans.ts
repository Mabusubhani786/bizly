import { DatabaseSetupError, validateVendorCode } from "./database-address.ts";

export function configObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new DatabaseSetupError("Expected an object at post-install.json " + path + ".");
  }
  return value as Record<string, unknown>;
}

export function configText(value: unknown, path: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new DatabaseSetupError("Invalid text at post-install.json " + path + ".");
  }
  return value.trim();
}

export function configInteger(value: unknown, path: string, min: number, max = 2147483647) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new DatabaseSetupError("Invalid integer at post-install.json " + path + ".");
  }
  return value;
}

function optionalPrice(value: unknown, path: string) {
  return value == null ? null : configInteger(value, path, 0, Number.MAX_SAFE_INTEGER);
}

export function readPostInstallPlans(input: unknown) {
  if (!Array.isArray(input) || !input.length) {
    throw new DatabaseSetupError("List at least one plan in drizzle/post-install.json.");
  }
  const planList = input.map((input: unknown, index) => {
    const path = "plans[" + index + "]";
    const entry = configObject(input, path);
    const monthly_price_minor = optionalPrice(entry.monthly_price_minor, path + ".monthly_price_minor");
    const quarterly_price_minor = optionalPrice(entry.quarterly_price_minor, path + ".quarterly_price_minor");
    const yearly_price_minor = optionalPrice(entry.yearly_price_minor, path + ".yearly_price_minor");
    const rate_currency = entry.rate_currency == null ? null : configText(entry.rate_currency, path + ".rate_currency", 3).toUpperCase();
    const hasPrices = [monthly_price_minor, quarterly_price_minor, yearly_price_minor].some(price => price !== null);
    if (hasPrices !== (rate_currency !== null) || (rate_currency !== null && !/^[A-Z]{3}$/.test(rate_currency))) {
      throw new DatabaseSetupError("Set a three-letter rate_currency when period prices are present at post-install.json " + path + ".");
    }
    return {
      code: validateVendorCode(configText(entry.code, path + ".code", 24)),
      name: configText(entry.name, path + ".name", 150),
      staff_limit: configInteger(entry.staff_limit, path + ".staff_limit", 0),
      location_limit: configInteger(entry.location_limit, path + ".location_limit", 1),
      monthly_price_minor, quarterly_price_minor, yearly_price_minor, rate_currency,
      discount_bps: configInteger(entry.discount_bps ?? 0, path + ".discount_bps", 0, 10000),
      tax_bps: configInteger(entry.tax_bps ?? 0, path + ".tax_bps", 0, 10000),
    };
  });
  const planCodes = new Set(planList.map(plan => plan.code));
  if (planCodes.size !== planList.length || new Set(planList.map(plan => plan.name)).size !== planList.length) {
    throw new DatabaseSetupError("Post-install plan codes and names must be unique.");
  }
  return planList;
}
