import { eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import { auditActor, isObject, RequestError, respondToError } from "@/helper/rest.controller.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { business } from "../../drizzle/schema.ts";

const editable = [
  "name", "business_description", "logo_url", "address", "phone", "email", "country", "timezone", "currency_code",
  "currency_exponent", "tax_registration_number", "receipt_header", "receipt_footer",
  "week_starts_on", "negative_stock_policy", "return_window_days", "setup_completed",
] as const;

const numericFields: string[] = ["currency_exponent", "week_starts_on", "return_window_days"];

function settings(body: unknown) {
  if (!isObject(body)) throw new RequestError("Expected business settings");
  const changes = editable.flatMap((key) => {
    if (!Object.hasOwn(body, key)) return [];
    const value = body[key];
    if (numericFields.includes(key)) {
      if (!Number.isSafeInteger(value)) throw new RequestError("Invalid " + key);
      return [[key, value]];
    }
    if (key === "setup_completed") {
      if (typeof value !== "boolean") throw new RequestError("Invalid " + key);
      return [[key, value]];
    }
    if (value === null && !business[key].notNull) return [[key, null]];
    if (typeof value !== "string" || (business[key].notNull && !value.trim())) {
      throw new RequestError("Invalid " + key);
    }
    const trimmed = value.trim();
    if (key === "business_description" && trimmed.length > 500) {
      throw new RequestError("Business description must be at most 500 characters.");
    }
    if (key === "logo_url" && trimmed && !/^https?:\/\/[^\s]+$/i.test(trimmed)) {
      throw new RequestError("Invalid logo URL");
    }
    if (key === "country" || key === "currency_code") return [[key, trimmed.toUpperCase()]];
    if (key === "email") return [[key, trimmed.toLowerCase()]];
    return [[key, trimmed]];
  });
  if (!changes.length) throw new RequestError("Request contains no editable fields");
  return Object.fromEntries(changes) as Partial<typeof business.$inferInsert>;
}

class BusinessController {
  readonly get = async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      const [record] = await getTradingDatabase().select().from(business).where(eq(business.business_key, "business")).limit(1);
      if (!record) throw new RequestError("Business not found", 404);
      return reply.send(formatSuccessResponse({ message: "Business fetched successfully", data: record }));
    } catch (error) {
      return respondToError(reply, "business", error);
    }
  };

  readonly update = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const changes = settings(request.body);
      const actor = auditActor(request);
      const [record] = await getTradingDatabase().insert(business).values({ ...changes, created_by: actor, updated_by: actor })
        .onConflictDoUpdate({ target: business.business_key, set: { ...changes, updated_by: actor } }).returning();
      return reply.send(formatSuccessResponse({ message: "Business updated successfully", data: record }));
    } catch (error) {
      return respondToError(reply, "business", error);
    }
  };
}

export default new BusinessController();
