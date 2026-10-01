/**
 * Customer — the PARENT-database tenant record. Read-only here: customers are
 * created by onboarding (`db:post-install` seeds the default), not by the API.
 *
 * Both endpoints resolve against the same filtered lookup, so "does this code
 * exist?" and "give me this customer" can never disagree about what counts as
 * live.
 */

import type { FastifyReply, FastifyRequest } from "fastify";
import {
  CUSTOMER_CODE_PATTERN,
  type CustomerDocument,
} from "@/schemas/parent/customer.schema.ts";
import Customer from "@/schemas/parent/customer.schema.ts";
import { clientDbName } from "@/db/client-db.ts";
import {
  errorMessage,
  formatFailResponse,
  formatSuccessResponse,
} from "@/helper/response-formatter.ts";

/**
 * Soft-deleted customers are invisible to every read (FR-058). `purged` is
 * excluded too: the row survives for audit but is no longer a usable tenant.
 */
const LIVE_CUSTOMER = { is_deleted: false, status: { $ne: "purged" } } as const;

/** The shared lookup. One definition, so both endpoints agree. */
const findLiveCustomer = (customerCode: string) =>
  Customer.findOne({ customer_code: customerCode, ...LIVE_CUSTOMER })
    .lean<Partial<CustomerDocument>>()
    .exec();

/**
 * POST body for `validate`. Same convention as `JwtUserTokenRequestBody` in
 * jwt_user.controller.ts: one exported interface per body, read defensively.
 */
export interface CustomerValidateRequestBody {
  customer_code: string;
}

class CustomerController {
  /**
   * POST /api/v1/customers/validate   body: { customer_code }
   *
   * 200 when the code resolves to a live customer, 404 otherwise. Returns a
   * deliberate SUBSET of `getByCode` — just enough to confirm the code and the
   * derived database name. Anything that needs the full record calls
   * `getByCode`, which already 404s for an unknown code, so `validate` is a
   * convenience probe, not a second source of truth.
   */
  public readonly validate = async (
    request: FastifyRequest<{ Body: CustomerValidateRequestBody }>,
    reply: FastifyReply
  ) => {
    const customerCode = request.body?.customer_code?.trim();

    if (!customerCode || !CUSTOMER_CODE_PATTERN.test(customerCode)) {
      return reply.code(400).send(
        formatFailResponse({
          message: errorMessage(
            "customers",
            "VALIDATION_FAILED",
            `customer_code must be 8-20 characters and match ${CUSTOMER_CODE_PATTERN.source}`
          ),
        })
      );
    }

    const customer = await findLiveCustomer(customerCode);

    if (!customer) {
      return reply.code(404).send(
        formatFailResponse({
          message: errorMessage("customer", "NOT_FOUND", customerCode),
        })
      );
    }

    return reply.send(
      formatSuccessResponse({
        message: "Customer code is valid",
        data: {
          customer_code: customer.customer_code,
          status: customer.status,
          // Confirms the derived database name, so onboarding can provision it.
          client_db: clientDbName(customerCode),
          is_deleted: customer.is_deleted,
        },
      })
    );
  };

  /**
   * GET /api/v1/customers/:customer_code
   *
   * Public-safe fields only. Nothing secret lives on the customer row today, but
   * the projection is explicit so a future field can't leak by accident.
   */
  public readonly getByCode = async (
    request: FastifyRequest<{ Params: { customer_code: string } }>,
    reply: FastifyReply
  ) => {
    const customerCode = request.params.customer_code?.trim();

    if (!customerCode || !CUSTOMER_CODE_PATTERN.test(customerCode)) {
      return reply.code(400).send(
        formatFailResponse({
          message: errorMessage("customers", "VALIDATION_FAILED", "malformed customer_code"),
        })
      );
    }

    const customer = await findLiveCustomer(customerCode);

    if (!customer) {
      return reply.code(404).send(
        formatFailResponse({
          message: errorMessage("customer", "NOT_FOUND", customerCode),
        })
      );
    }

    const { business_name, legal_name, logo_url, status, owner_name, owner_email,
            owner_phone, country, timezone, default_currency, currency_exponent,
            plan_expires_at, is_read_only, is_deleted } = customer;

    return reply.send(
      formatSuccessResponse({
        message: "Customer fetched successfully",
        data: {
          customer_code: customer.customer_code,
          business_name,
          legal_name,
          logo_url: logo_url ?? null,
          status,
          owner_name,
          owner_email,
          owner_phone,
          country,
          timezone,
          default_currency,
          currency_exponent,
          plan_expires_at,
          is_read_only,
          is_deleted,
          client_db: clientDbName(customerCode),
        },
      })
    );
  };
}

export default new CustomerController();