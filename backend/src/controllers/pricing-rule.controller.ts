import RestController, { isObject, isRecordReference, RequestError } from "@/helper/rest.controller.ts";
import { sql } from "drizzle-orm";
import { pricingRules } from "../../drizzle/schema.ts";

const definition = ["kind", "value_type", "value", "scope", "applies_to", "targets", "order_types", "is_inclusive", "is_taxable"] as const;

export default new RestController(pricingRules, {
  resource: "pricing_rules",
  searchable: ["name"],
  order: ["name"],
  writable: ["name", ...definition, "is_active", "is_auto_apply"],
  softDelete: pricingRules.is_deleted,
  summary: {
    active: sql<number>`count(*) filter (where ${pricingRules.is_active})::integer`,
    automatic: sql<number>`count(*) filter (where ${pricingRules.is_active} and ${pricingRules.is_auto_apply})::integer`,
  },
  preSave(values, operation, { existing }) {
    if (values.targets !== undefined && (!Array.isArray(values.targets) ||
        !values.targets.every((target) => isObject(target) && isRecordReference(target.id) &&
          typeof target.name === "string" && ["category", "product"].includes(target.kind)))) {
      throw new RequestError("Invalid pricing rule targets");
    }
    if (operation === "update" && existing && definition.some((key) =>
      key in values && JSON.stringify(values[key]) !== JSON.stringify(existing[key]),
    )) return { ...values, version: existing.version + 1 };
    return values;
  },
});
