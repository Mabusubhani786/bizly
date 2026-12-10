import type { FastifyRequest } from "fastify";
import RestController from "@/helper/rest.controller.ts";
import PricingRule, { type IPricingRule } from "@/schemas/pricing-rule.schema.ts";

class PricingRuleController extends RestController<
  IPricingRule,
  Partial<IPricingRule>
> {
  protected override readonly model = PricingRule;
  protected override get hasSoftDelete(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["name"];
  }

  /**
   * RULE-06: a rule edit must bump `version`, or an order's `rules[]` snapshot
   * points at a version that never existed in the audit trail.
   *
   * Deliberately not auto-incrementing on every save — only when the value itself
   * or its definition changes. A rename is not a pricing change.
   */
  protected override async preSave(
    payload: IPricingRule | Partial<IPricingRule>,
    request: FastifyRequest,
    operation: "create" | "update"
  ): Promise<IPricingRule | Partial<IPricingRule>> {
    const result = await super.preSave(payload, request, operation);

    if (operation === "create") {
      return result;
    }

    const next = result as Partial<IPricingRule>;
    // `params` is `{}` on an untyped FastifyRequest, so read the id off the
    // generic record. `getLookupValue` in the base class does the same lookup
    // with the 400-if-missing check already handled before preSave runs.
    const params = request.params as Record<string, string>;
    const existing = await PricingRule.findById(params._id ?? params.id)
      .lean<Partial<IPricingRule>>()
      .exec();

    if (!existing) {
      return next;
    }

    const DEFINITION_FIELDS = [
      "kind",
      "value_type",
      "value",
      "scope",
      "applies_to",
      "targets",
      "order_types",
      "is_inclusive",
      "is_taxable",
    ] as const;

    const changed = DEFINITION_FIELDS.some(
      (field) => JSON.stringify(next[field]) !== JSON.stringify(existing[field])
    );

    return changed ? { ...next, version: (existing.version ?? 1) + 1 } : next;
  }

  constructor() {
    super({
      tableName: "pricing_rules",
      schema: "pricing_rules",
      lookupID: "_id",
      searchAble: true,
      orderBy: "name",
    });
  }
}

export default new PricingRuleController();
