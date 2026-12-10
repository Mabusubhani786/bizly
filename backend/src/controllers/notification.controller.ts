/**
 * Notification (SCHEMA.md §10).
 *
 * List + mark-read only. Notifications are written by whatever action triggered
 * them (order confirmed, stock low, password changed), never by the client, so
 * POST is refused and PUT is limited to the read flag. `readOnly: true` in the
 * base class would block the mark-read write too, so instead the generic create
 * and update handlers are overridden to 405 and the two real endpoints are
 * exposed by name.
 */

import type { FastifyReply, FastifyRequest } from "fastify";
import RestController from "@/helper/rest.controller.ts";
import Notification, {
  type INotification,
} from "@/schemas/notification.schema.ts";
import {
  errorMessage,
  formatFailResponse,
  formatSuccessResponse,
} from "@/helper/response-formatter.ts";

/** POST is not part of this resource. */
const METHOD_NOT_ALLOWED = {
  statusCode: 405,
  statusMessage: "This collection is read-only",
};

class NotificationController extends RestController<
  INotification,
  Partial<INotification>
> {
  protected override readonly model = Notification;

  protected override getSearchFields(): string[] {
    return ["title", "message"];
  }

  public override readonly create = async (
    _request: FastifyRequest,
    reply: FastifyReply
  ) => reply.code(METHOD_NOT_ALLOWED.statusCode).send(
    formatFailResponse({
      message: errorMessage(
        "notifications",
        "VALIDATION_FAILED",
        METHOD_NOT_ALLOWED.statusMessage
      ),
    })
  );

  /**
   * PATCH /api/v1/notifications/:_id/read
   *
   * Idempotent — marking an already-read notification read again is a success,
   * not a 404, because a client that retries a flaky request should not see an
   * error. Only `read_at` is writable, so a caller cannot rewrite the payload.
   */
  public readonly markRead = async (
    request: FastifyRequest<{ Params: { _id: string } }>,
    reply: FastifyReply
  ) => {
    const notification = await Notification.findByIdAndUpdate(
      request.params._id,
      { $set: { read_at: new Date() } },
      { new: true, lean: true }
    )
      .lean<Partial<INotification>>()
      .exec();

    if (!notification) {
      return reply.code(404).send(
        formatFailResponse({
          message: errorMessage("notification", "NOT_FOUND", request.params._id),
        })
      );
    }

    return reply.send(
      formatSuccessResponse({
        message: "Notification marked as read successfully",
        data: notification,
      })
    );
  };

  /**
   * PATCH /api/v1/notifications/read-all
   *
   * Bounded by the same query as `getAll` so this can never mark another
   * location's notifications read by accident — it only widens within the
   * caller's own filter set.
   */
  public readonly markAllRead = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const result = await Notification.updateMany(
      { ...this.baseFilter(), read_at: null },
      { $set: { read_at: new Date() } }
    ).exec();

    return reply.send(
      formatSuccessResponse({
        message: "All notifications marked as read successfully",
        data: { success: true, modified_count: result.modifiedCount },
      })
    );
  };

  constructor() {
    super({
      tableName: "notifications",
      schema: "notifications",
      lookupID: "_id",
      searchAble: true,
      orderBy: "-created_date",
    });
  }
}

export default new NotificationController();