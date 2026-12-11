import { and, eq, isNull, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import RestController, { auditActor, isUuid, recordIdentity, RequestError, respondToError } from "@/helper/rest.controller.ts";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { notifications } from "../../drizzle/schema.ts";

function ownNotifications(request: FastifyRequest) {
  const userId = (request as AuthedRequest).auth?.sub;
  if (!isUuid(userId)) throw new RequestError("Invalid session", 401);
  return and(
    eq(notifications.user_id, userId),
    sql`${notifications.created_time} >= now() - interval '90 days'`,
  );
}

class NotificationController extends RestController<typeof notifications> {
  constructor() {
    super(notifications, {
      resource: "notifications",
      searchable: ["text"],
      order: ["-created_time"],
      scope: ownNotifications,
    });
  }

  readonly markRead = async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    try {
      const { id } = request.params;
      const identity = recordIdentity(notifications, id);
      const [row] = await getTradingDatabase().update(notifications).set({ read_at: sql`coalesce(${notifications.read_at}, now())`, updated_by: auditActor(request) })
        .where(and(ownNotifications(request), identity)).returning();
      if (!row) throw new RequestError("Notification not found", 404);
      return reply.send(formatSuccessResponse({ message: "Notification marked as read successfully", data: row }));
    } catch (error) {
      return respondToError(reply, "notifications", error);
    }
  };

  readonly markAllRead = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const rows = await getTradingDatabase().update(notifications).set({ read_at: new Date(), updated_by: auditActor(request) })
        .where(and(ownNotifications(request), isNull(notifications.read_at))).returning({ id: notifications.id });
      return reply.send(formatSuccessResponse({
        message: "All notifications marked as read successfully",
        data: { success: true, modified_count: rows.length },
      }));
    } catch (error) {
      return respondToError(reply, "notifications", error);
    }
  };
}

export default new NotificationController();
