import { ReceiptIssue } from "./sync-stock.ts";

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function invalid(key: string): never { throw new ReceiptIssue("invalid_payload", "Invalid " + key + "."); }
export function object(value: unknown, key = "payload"): Record<string, unknown> {
  if (typeof value !== "object" || !value || Array.isArray(value)) invalid(key);
  return value as Record<string, unknown>;
}
export function text(value: unknown, key: string, length = 128): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > length) invalid(key);
  return value.trim();
}
export function int(value: unknown, key: string, min = 0, max = 2147483647): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) invalid(key);
  return value;
}
export function uuid(value: unknown, key: string): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) invalid(key);
  return value.toLowerCase();
}
export function list(value: unknown, key: string, limit = 250): unknown[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > limit) invalid(key);
  return value;
}
export function boolean(value: unknown, key: string): boolean {
  if (typeof value !== "boolean") invalid(key);
  return value;
}
