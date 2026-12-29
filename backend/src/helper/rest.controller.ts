import type { FastifyReply, FastifyRequest } from "fastify";
import { and, asc, desc, eq, getTableColumns, inArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { databaseErrorCode } from "../db/database-address.ts";
import type { AuthedRequest } from "./auth.guard.ts";
import { RequestError } from "./request-error.ts";
import {
  buildPagination, errorMessage, formatFailResponse, formatSuccessResponse,
  omitPageParams, parsePage, successMessage,
} from "./response-formatter.ts";

export { RequestError } from "./request-error.ts";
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
  reply.log.error({
    event: "db.request.failed", databaseCode: code, resource,
    method: reply.request.method, route: reply.request.routeOptions.url,
  }, "Database request failed");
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
type Mutation = "create" | "update" | "delete";
type Transaction = Parameters<Parameters<ReturnType<typeof getTradingDatabase>["transaction"]>[0]>[0];
type SaveContext<T extends DbTable> = {
  request: FastifyRequest;
  existing?: T["$inferSelect"];
  tx: Transaction;
};

interface ResourceOptions<T extends DbTable> {
  resource: string;
  searchable?: string[];
  order?: string[];
  writable?: (keyof T["$inferInsert"] & string)[];
  softDelete?: PgColumn;
  writeFilter?: SQL;
  filter?: (request: FastifyRequest) => SQL | undefined;
  listFilter?: (filters: Record<string, unknown>) => SQL | undefined;
  singleton?: { upsertOn: PgColumn };
  preSave?: (values: T["$inferInsert"], operation: Mutation, context: SaveContext<T>) =>
    T["$inferInsert"] | void | Promise<T["$inferInsert"] | void>;
  // Runs before commit so writes made through context.tx roll back together.
  postSave?: (row: T["$inferSelect"], operation: Mutation, context: SaveContext<T>) => void | Promise<void>;
  present?: (row: T["$inferSelect"]) => unknown;
  readColumns?: (request: FastifyRequest) => Record<string, SQL>;
  summary?: Record<string, SQL<number>>;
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

  protected filter(request: FastifyRequest) {
    return and(
      this.options.softDelete ? eq(this.options.softDelete, false) : undefined,
      this.options.filter?.(request),
    );
  }

  protected byId(request: FastifyRequest) {
    if (this.options.singleton) return this.filter(request);
    const id = (request.params as { id?: string } | undefined)?.id;
    return and(this.filter(request), recordIdentity(this.table, id));
  }

  protected async run(reply: FastifyReply, action: () => Promise<FastifyReply>) {
    try {
      return await action();
    } catch (error) {
      return respondToError(reply, this.options.resource, error);
    }
  }

  protected parseValues(body: unknown) {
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

  protected async prepareValues(values: T["$inferInsert"], operation: Mutation, context: SaveContext<T>) {
    return await this.options.preSave?.(values, operation, context) ?? values;
  }

  private readResult(reply: FastifyReply, row: T["$inferSelect"] | undefined, action: "created" | "updated" | "fetched") {
    if (!row) throw new RequestError(this.options.singleton ? errorMessage(this.options.resource, "NOT_FOUND") : "Record not found", 404);
    return reply.code(action === "created" ? 201 : 200).send(formatSuccessResponse({
      data: this.present(row),
      message: successMessage(this.options.resource, action),
      ...(this.options.singleton ? {} : { pagination: pageOfOne }),
    }));
  }

  readonly getAll = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const page = parsePage(query);
    const filters = omitPageParams(query);
    const search = typeof filters.q === "string" ? filters.q.trim() : "";
    delete filters.q;
    const summary = filters.summary === "true" ? this.options.summary : undefined;
    if (this.options.summary) delete filters.summary;
    const listFilter = this.options.listFilter?.(filters);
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
    const readColumns = this.options.readColumns?.(request);
    const terms = search ? this.options.searchable?.map((key) =>
      sql`strpos(lower((${readColumns?.[key] ?? this.columns[key]})::text), lower(${search})) > 0`,
    ) : undefined;
    const where = and(this.filter(request), listFilter, ...conditions, terms?.length ? or(...terms) : undefined);
    const ordering = (this.options.order ?? ["id"]).map((key) => {
      const column = this.columns[key.replace(/^-/, "")]!;
      return key.startsWith("-") ? sql`${desc(column)} nulls last` : asc(column);
    });
    const db = getTradingDatabase();
    const selection = readColumns ? db.select({ ...this.columns, ...readColumns }) : db.select();
    const rows = selection.from(this.table as PgTable).where(where).orderBy(...ordering, asc(this.table.id));
    const records = (await rows.limit(page.limit).offset(page.skip)) as T["$inferSelect"][];
    const result = {
      data: records.map((row) => this.present(row)),
      message: successMessage(this.options.resource, "fetched"),
    };
    const [metrics] = summary ? await db.select({ total: sql<number>`count(*)::integer`, ...summary })
      .from(this.table as PgTable).where(where) : [];
    const total = metrics?.total ?? await db.$count(this.table, where);
    return reply.send(formatSuccessResponse({ ...result, pagination: buildPagination(page, total),
      ...(metrics ? { keyValue: { summary: metrics } } : {}) }));
  });

  readonly getById = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const db = getTradingDatabase();
    const readColumns = this.options.readColumns?.(request);
    const selection = readColumns ? db.select({ ...this.columns, ...readColumns }) : db.select();
    const [row] = await selection.from(this.table as PgTable).where(this.byId(request)).limit(1);
    return this.readResult(reply, row as T["$inferSelect"] | undefined, "fetched");
  });

  private async save(request: FastifyRequest, operation: Mutation) {
    if (!this.options.writable || (this.options.singleton && operation !== "update")) {
      throw new RequestError("This resource is read-only", 405);
    }
    const where = operation === "create" ? undefined : and(this.byId(request), this.options.writeFilter);
    const input = operation === "delete" ? {} as T["$inferInsert"] : this.parseValues(request.body);
    const actor = auditActor(request);
    return getTradingDatabase().transaction(async (tx) => {
      const context: SaveContext<T> = { request, tx };
      if (operation !== "create") {
        const [existing] = await tx.select().from(this.table as PgTable).where(where).limit(1).for("update");
        if (existing) context.existing = existing as T["$inferSelect"];
        else if (!this.options.singleton) {
          throw new RequestError(operation === "update" ? "Editable record not found" : "Record not found", 404);
        }
      }

      const values = await this.prepareValues(input, operation, context);
      const updates = { ...values, updated_by: actor };
      let row: T["$inferSelect"] | undefined;
      if (operation === "create") {
        [row] = await tx.insert(this.table).values({ ...updates, created_by: actor }).returning();
      } else if (this.options.singleton && !context.existing) {
        [row] = await tx.insert(this.table).values({ ...updates, created_by: actor })
          .onConflictDoUpdate({ target: this.options.singleton.upsertOn, set: updates, ...(where ? { setWhere: where } : {}) }).returning();
      } else if (operation === "update" || this.options.softDelete) {
        const changes = operation === "delete" ? { ...updates, is_deleted: true } : updates;
        [row] = await tx.update(this.table).set(changes).where(where).returning();
      } else {
        [row] = await tx.delete(this.table).where(where).returning();
      }
      if (!row) throw new RequestError("Record not found", 404);
      await this.options.postSave?.(row, operation, context);
      return row;
    });
  }

  readonly create = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () =>
    this.readResult(reply, await this.save(request, "create"), "created"));

  readonly update = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () =>
    this.readResult(reply, await this.save(request, "update"), "updated"));

  readonly remove = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const row = await this.save(request, "delete");
    return reply.send(formatSuccessResponse({
      data: { success: true, id: row.id, ...(this.options.softDelete ? { is_deleted: true } : {}) },
      message: successMessage(this.options.resource, "deleted"),
      pagination: pageOfOne,
    }));
  });
}
