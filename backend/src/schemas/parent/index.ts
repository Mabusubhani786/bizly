/**
 * Parent (platform) models — these six, and only these, live in the `bizly`
 * database. Everything a client owns lives in that client's own database.
 *
 *   customer        the client record itself
 *   user            every login, parent or client, scoped by customer_id
 *   role            the RBAC catalogue, shared by everyone
 *   user_auth_token live sessions, so a reset does not sign everyone out
 *   audit_event     the accountable trail, never wiped
 *
 * Importing this module registers these models on the default connection.
 */

export { Customer, CUSTOMER_STATUS, type CustomerStatus } from "./customer.schema.ts";
export { User, USER_STATUS, type UserStatus } from "./user.schema.ts";
export { Role, ROLE_SCOPES, type RoleScope } from "./role.schema.ts";
export { UserAuthToken } from "./user-auth-token.schema.ts";
export { AuditEvent } from "./audit-event.schema.ts";
export { Plan } from "./plan.schema.ts";