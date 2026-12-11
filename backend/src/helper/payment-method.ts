import { PAYMENT_METHODS } from "../../drizzle/schema.ts";

export function parsePaymentMethod(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  return PAYMENT_METHODS.find((method) => method.toLowerCase() === normalized);
}
