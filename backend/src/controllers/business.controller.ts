/**
 * Business — the single-tenant settings record (SCHEMA.md §3.1).
 *
 * Not a `RestController`: there is no list and no create. The document is seeded
 * once by `db:post-install` with a fixed `_id`, and only settings are editable.
 * So two endpoints, no id in the path, no DELETE.
 *
 * Field names here are the schema's, not the old Customer's — `currency_code`
 * (not `default_currency`), `address` (not a `city`/`state`/`postal_code`
 * triple), `receipt_header`/`receipt_footer`. `locations` and `payment_methods`
 * are intentionally NOT in the update body: a location is an embedded subdocument
 * and the stock/order state hanging off it, so adding one belongs in the
 * location-management flow, not a blanket settings PUT.
 */

import type { FastifyReply, FastifyRequest } from "fastify";
import Business, {
  BUSINESS_ID,
  type IBusiness,
} from "@/schemas/business.schema.ts";
import {
  errorMessage,
  formatFailResponse,
  formatSuccessResponse,
} from "@/helper/response-formatter.ts";

/** The one document. `findById` on the constant id — no query shape to get wrong. */
const findBusiness = () =>
  Business.findById(BUSINESS_ID).lean<Partial<IBusiness>>().exec();

/**
 * PUT body — the editable half of the record. `_id` is absent by design: the
 * singleton key is not something a client gets to choose.
 */
export interface BusinessUpdateRequestBody {
  name?: string;
  logo_url?: string;
  address?: string;
  phone?: string;
  email?: string;
  country?: string;
  timezone?: string;
  currency_code?: string;
  currency_exponent?: number;
  tax_registration_number?: string;
  receipt_header?: string;
  receipt_footer?: string;
  week_starts_on?: number;
  negative_stock_policy?: "block" | "allow";
  return_window_days?: number;
  setup_completed?: boolean;
}

/** Required fields a freshly seeded document must have to pass validation. */
const SEED_DEFAULTS = {
  name: "Bizly",
  country: "IN",
  timezone: "Asia/Kolkata",
  currency_code: "INR",
  currency_exponent: 2,
};

class BusinessController {
  /**
   * GET /api/v1/business
   *
   * Explicit projection, for the same reason the old customer controller used
   * one: a field added to the schema later must not start appearing in the
   * settings response without anyone choosing to send it.
   */
  public readonly get = async (_request: FastifyRequest, reply: FastifyReply) => {
    const business = await findBusiness();

    if (!business) {
      return reply.code(404).send(
        formatFailResponse({
          message: errorMessage("business", "NOT_FOUND", BUSINESS_ID),
        })
      );
    }

    const {
      _id,
      name,
      logo_url,
      address,
      phone,
      email,
      country,
      timezone,
      currency_code,
      currency_exponent,
      tax_registration_number,
      receipt_header,
      receipt_footer,
      week_starts_on,
      negative_stock_policy,
      return_window_days,
      setup_completed,
      payment_methods,
      locations,
      created_date,
      updated_date,
    } = business;

    return reply.send(
      formatSuccessResponse({
        message: "Business fetched successfully",
        data: {
          _id,
          name,
          logo_url: logo_url ?? null,
          address: address ?? null,
          phone: phone ?? null,
          email: email ?? null,
          country,
          timezone,
          currency_code,
          currency_exponent,
          tax_registration_number: tax_registration_number ?? null,
          receipt_header: receipt_header ?? null,
          receipt_footer: receipt_footer ?? null,
          week_starts_on,
          negative_stock_policy,
          return_window_days,
          setup_completed,
          payment_methods: payment_methods ?? [],
          locations: locations ?? [],
          created_date,
          updated_date,
        },
      })
    );
  };

  /**
   * PUT /api/v1/business
   *
   * `$set` only the keys actually present, so a partial body cannot null out a
   * field the caller never mentioned. `runValidators` so a bad `currency_exponent`
   * or a non-http `logo_url` is rejected here rather than surfacing as broken
   * receipts later.
   */
  public readonly update = async (
    request: FastifyRequest<{ Body: BusinessUpdateRequestBody }>,
    reply: FastifyReply
  ) => {
    const body = request.body ?? {};
    const changes = Object.fromEntries(
      Object.entries(body).filter(([, value]) => value !== undefined)
    );

    if (Object.keys(changes).length === 0) {
      return reply.code(400).send(
        formatFailResponse({
          message: errorMessage(
            "business",
            "VALIDATION_FAILED",
            "body contained no editable fields"
          ),
        })
      );
    }

    // Self-healing: makes this work even if `db:post-install` never ran.
    await Business.updateOne(
      { _id: BUSINESS_ID },
      { $setOnInsert: { ...SEED_DEFAULTS, locations: [], payment_methods: [] } },
      { upsert: true }
    ).exec();

    const business = await Business.findByIdAndUpdate(
      BUSINESS_ID,
      { $set: changes },
      { new: true, runValidators: true, lean: true }
    )
      .lean<Partial<IBusiness>>()
      .exec();

    if (!business) {
      return reply.code(404).send(
        formatFailResponse({
          message: errorMessage("business", "NOT_FOUND", BUSINESS_ID),
        })
      );
    }

    return reply.send(
      formatSuccessResponse({
        message: "Business updated successfully",
        data: business,
      })
    );
  };
}

export default new BusinessController();