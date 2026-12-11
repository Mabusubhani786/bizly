import type { FastifyReply, FastifyRequest } from "fastify";
import { and, asc, desc, eq, getTableColumns, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { databaseErrorCode } from "../db/database-address.ts";
import type { AuthedRequest } from "./auth.guard.ts";
import {
  buildPagination, errorMessage, formatFailResponse, formatSuccessResponse,
  omitPageParams, parsePage, successMessage,
} from "./response-formatter.ts";

export class RequestError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

export { databaseErrorCode } from "../db/database-address.ts";

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function respondToError(reply: FastifyReply, resource: string, error: unknown) {
  if (error instanceof RequestError) {
    return reply.code(error.statusCode).send(formatFailResponse({ message: error.message }));
  }
  const code = databaseErrorCode(error);
  if (code === "23505") {
    return reply.code(409).send(formatFailResponse({ message: errorMessage(resource, "ALREADY_EXISTS") }));
  }
  if (code?.startsWith("22") || code?.startsWith("23")) {
    return reply.code(400).send(formatFailResponse({ message: errorMessage(resource, "VALIDATION_FAILED") }));
  }
  reply.log.error({ event: "db.request.failed", databaseCode: code }, "Database request failed");
  return reply.code(500).send(formatFailResponse({ message: errorMessage(resource, "INTERNAL_ERROR") }));
}

type DbTable = PgTable & { id: PgColumn; uuid: PgColumn };

export const isSequentialId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;

export const isRecordReference = (value: unknown): value is number | string =>
  isSequentialId(value) || isUuid(value);

export function recordIdentity(table: DbTable, value: string | undefined) {
  if (isUuid(value)) return eq(table.uuid, value);
  const id = value && /^\d+$/.test(value) ? Number(value) : undefined;
  if (isSequentialId(id)) return eq(table.id, id);
  throw new RequestError("Record not found", 404);
}

export const auditActor = (request: FastifyRequest) =>
  (request as AuthedRequest).auth?.sub ?? "system";
type Mutation = "create" | "update";
type Context = { request: FastifyRequest; existing?: Record<string, unknown> };
type Transaction = Parameters<Parameters<ReturnType<typeof getTradingDatabase>["transaction"]>[0]>[0];

interface ResourceOptions<T extends DbTable> {
  resource: string;
  searchable?: string[];
  order?: string[];
  writable?: (keyof T["$inferInsert"] & string)[];
  softDelete?: PgColumn;
  writeFilter?: SQL;
  scope?: (request: FastifyRequest) => SQL | undefined;
  prepare?: (values: T["$inferInsert"], operation: Mutation, context: Context) => Promise<T["$inferInsert"]> | T["$inferInsert"];
  present?: (row: T["$inferSelect"]) => unknown;
}

const pageOfOne = {
  count: 1,
  current_page: 1,
  total_page_count: 1,
  total_record_count: 1,
};

export default class RestController<T extends DbTable> {
  private readonly columns: Record<string, PgColumn>;

  constructor(private readonly table: T, private readonly options: ResourceOptions<T>) {
    this.columns = getTableColumns(table);
  }

  private present(row: T["$inferSelect"]) {
    return this.options.present ? this.options.present(row) : row;
  }

  private filter(request: FastifyRequest) {
    return and(
      this.options.softDelete ? eq(this.options.softDelete, false) : undefined,
      this.options.scope?.(request),
    );
  }

  private byId(request: FastifyRequest) {
    const id = (request.params as { id?: string }).id;
    return and(this.filter(request), recordIdentity(this.table, id));
  }

  private async run(reply: FastifyReply, action: () => Promise<FastifyReply>) {
    try {
      return await action();
    } catch (error) {
      return respondToError(reply, this.options.resource, error);
    }
  }

  private prepare(body: unknown) {
    if (!this.options.writable) throw new RequestError("This resource is read-only", 405);
    if (!isObject(body)) throw new RequestError("Expected an object body");
    const entries = this.options.writable.flatMap((key) => {
      if (!Object.hasOwn(body, key)) return [];
      const value = body[key];
      const column = this.columns[key]!;
      if (value === null && !column.notNull) return [[key, value]];
      if (column.dataType === "string" && typeof value === "string") {
        const trimmed = key === "password" ? value : value.trim();
        if (column.notNull && !trimmed) throw new RequestError(key + " is required");
        return [[key, trimmed]];
      }
      if (column.dataType === "number" && Number.isSafeInteger(value)) return [[key, value]];
      if (column.dataType === "boolean" && typeof value === "boolean") return [[key, value]];
      if (column.dataType === "array" && Array.isArray(value) && value.every((item) => typeof item === "string")) return [[key, value]];
      if (column.dataType === "json" && (Array.isArray(value) || isObject(value))) return [[key, value]];
      throw new RequestError("Invalid value for " + key);
    });
    if (!entries.length) throw new RequestError("Request contains no editable fields");
    return Object.fromEntries(entries) as T["$inferInsert"];
  }

  private readResult(reply: FastifyReply, row: T["$inferSelect"] | undefined, action: "created" | "updated" | "fetched") {
    if (!row) throw new RequestError("Record not found", 404);
    return reply.code(action === "created" ? 201 : 200).send(formatSuccessResponse({
      data: this.present(row),
      message: successMessage(this.options.resource, action),
      pagination: pageOfOne,
    }));
  }

  readonly getAll = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const page = parsePage(query);
    const filters = omitPageParams(query);
    const search = typeof filters.q === "string" ? filters.q.trim() : "";
    delete filters.q;
    const conditions = Object.entries(filters).map(([key, raw]) => {
      const column = this.columns[key];
      if (!column || !["string", "number", "boolean"].includes(column.dataType) ||
          ["password", "one_time_token"].includes(key)) {
        throw new RequestError("Unknown filter: " + key);
      }
      const values = (Array.isArray(raw) ? raw : [raw]).map((value) => {
        if (column.dataType === "boolean" && (value === "false" || value === "true")) return value === "true";
        if (column.dataType === "number" && typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
        return value;
      });
      if (key === "id" && !values.every(isSequentialId)) return sql`false`;
      if (column.getSQLType() === "uuid" && !values.every(isUuid)) return sql`false`;
      return inArray(column, values);
    });
    const terms = search ? this.options.searchable?.map((key) =>
      sql`strpos(lower(${this.columns[key]}::text), lower(${search})) > 0`,
    ) : undefined;
    const where = and(this.filter(request), ...conditions, terms?.length ? or(...terms) : undefined);
    const ordering = (this.options.order ?? ["id"]).map((key) => {
      const column = this.columns[key.replace(/^-/, "")]!;
      return key.startsWith("-") ? sql`${desc(column)} nulls last` : asc(column);
    });
    const rows = getTradingDatabase().select().from(this.table as PgTable).where(where).orderBy(...ordering, asc(this.table.id));
    const records = (await (page.requested ? rows.limit(page.limit).offset(page.skip) : rows)) as T["$inferSelect"][];
    const result = {
      data: records.map((row) => this.present(row)),
      message: successMessage(this.options.resource, "fetched"),
    };
    if (!page.requested) return reply.send(formatSuccessResponse({ ...result, totalRecordCount: records.length, keyValue: filters }));
    const total = await getTradingDatabase().$count(this.table, where);
    return reply.send(formatSuccessResponse({ ...result, pagination: buildPagination(page, total) }));
  });

  readonly getById = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const [row] = await getTradingDatabase().select().from(this.table as PgTable).where(this.byId(request)).limit(1);
    return this.readResult(reply, row as T["$inferSelect"] | undefined, "fetched");
  });

  readonly create = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const input = this.prepare(request.body);
    const values = await this.options.prepare?.(input, "create", { request }) ?? input;
    const actor = auditActor(request);
    const [row] = await getTradingDatabase().insert(this.table).values({ ...values, created_by: actor, updated_by: actor }).returning();
    return this.readResult(reply, row, "created");
  });

  private async updateRecord(tx: Transaction, request: FastifyRequest) {
    const where = and(this.byId(request), this.options.writeFilter);
    const input = this.prepare(request.body);
    const [existing] = await tx.select().from(this.table as PgTable).where(where).limit(1).for("update");
    if (!existing) throw new RequestError("Editable record not found", 404);
    const values = await this.options.prepare?.(input, "update", { request, existing }) ?? input;
    const [row] = await tx.update(this.table).set({ ...values, updated_by: auditActor(request) }).where(where).returning();
    return row;
  }

  readonly update = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const row = await getTradingDatabase().transaction((tx) => this.updateRecord(tx, request));
    return this.readResult(reply, row, "updated");
  });

  readonly remove = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    if (!this.options.writable) throw new RequestError("This resource is read-only", 405);
    const where = and(this.byId(request), this.options.writeFilter);
    const [row] = this.options.softDelete
      ? await getTradingDatabase().update(this.table).set({ is_deleted: true, updated_by: auditActor(request) } as T["$inferInsert"]).where(where).returning({ id: this.table.id })
      : await getTradingDatabase().delete(this.table).where(where).returning({ id: this.table.id });
    if (!row) throw new RequestError("Record not found", 404);
    return reply.send(formatSuccessResponse({
      data: { success: true, id: row.id, ...(this.options.softDelete ? { is_deleted: true } : {}) },
      message: successMessage(this.options.resource, "deleted"),
      pagination: pageOfOne,
    }));
  });
}
