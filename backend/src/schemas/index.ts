/**
 * The parent-side barrel. Importing this registers ONLY the six platform models
 * on the default connection: customer, user, role, user_auth_token, audit_event.
 *
 * Client schemas are deliberately NOT re-exported here. A client has its own
 * database, so its schemas are compiled per connection by
 * `src/db/client/index.ts` + `src/db/client-db.ts`. If this file imported them,
 * mongoose `autoIndex` would create all 14 client collections inside the parent
 * database the moment anything connected.
 *
 * Layout:
 *   parent/  — customer, user, role, user_auth_token, audit_event, plan
 *   client/  — location, category, product, menu, pricing_rule, order, payment,
 *              cancellation, return, stock_ledger, notification, counter, job,
 *              import_batch
 *   shared/  — field helpers shared by both sides
 */

export * from "./parent/index.ts";
export * from "./shared/fields.ts";
export { immutableDocument } from "./shared/immutable.ts";