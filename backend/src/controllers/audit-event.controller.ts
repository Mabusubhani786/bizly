import RestController from "@/helper/rest.controller.ts";
import { auditEvents } from "../../drizzle/schema.ts";

export default new RestController(auditEvents, {
  resource: "audit_events",
  searchable: ["action", "entity"],
  order: ["-created_time"],
});
