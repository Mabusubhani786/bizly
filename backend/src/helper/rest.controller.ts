import type { FastifyReply, FastifyRequest } from "fastify";
import mongoose, { type Model } from "mongoose";
import {
  buildPagination,
  errorMessage,
  formatFailResponse,
  formatSuccessResponse,
  omitPageParams,
  parsePage,
  successMessage,
  type Action,
} from "@/helper/response-formatter.ts";

type SaveOperation = "create" | "update";

interface HttpError extends Error {
  statusCode: number;
  details?: unknown;
}

export interface RestControllerConfig {
  tableName: string;
  schema: string;
  lookupID: string;
  searchAble?: boolean;
  orderBy?: string;
}

const isHttpError = (error: unknown): error is HttpError => {
  if (!(error instanceof Error)) {
    return false;
  }

  return typeof (error as Partial<HttpError>).statusCode === "number";
};

const createHttpError = (
  statusCode: number,
  message: string,
  details?: unknown
): HttpError => {
  const error = new Error(message) as HttpError;
  error.statusCode = statusCode;
  error.details = details;
  return error;
};

export default abstract class RestController<
  TCreate extends object,
  TUpdate extends Partial<TCreate> = Partial<TCreate>,
> {
  protected readonly tableName: string;
  protected readonly schema: string;
  protected readonly lookupID: string;
  protected readonly searchAble: boolean;
  protected readonly orderBy: string | undefined;

  /** Wording derived from tableName, so every subclass stays consistent. */
  protected msg(action: Action): string {
    return successMessage(this.tableName, action);
  }

  protected abstract readonly model: Model<any>;

  protected constructor(config: RestControllerConfig) {
    this.tableName = config.tableName;
    this.schema = config.schema;
    this.lookupID = config.lookupID;
    this.searchAble = config.searchAble ?? false;
    this.orderBy = config.orderBy;
  }

  protected async preSave(
    payload: TCreate | TUpdate,
    _request: FastifyRequest,
    _operation: SaveOperation
  ): Promise<TCreate | TUpdate> {
    return payload;
  }

  protected async postSave(
    response: unknown,
    _request: FastifyRequest,
    _operation: SaveOperation
  ): Promise<unknown> {
    return response;
  }

  /**
   * Runs on records returned by getAll/getById, after the query has resolved.
   * For controllers that enrich reads with a second lookup (e.g. User resolving
   * `role_name` from `role_code`). Default is a pass-through, so controllers that
   * do not need it stay unchanged.
   */
  protected async postFind(
    records: unknown[],
    _request: FastifyRequest
  ): Promise<unknown[]> {
    return records;
  }

  /**
   * A filter merged into every read, so a soft-deleted record is invisible
   * without every list endpoint remembering to add it.
   */
  protected baseFilter(): Record<string, unknown> {
    return this.hasSoftDelete ? { is_deleted: false } : {};
  }

  /** True when the collection has `is_deleted`, so DELETE soft-deletes (FR-058). */
  protected get hasSoftDelete(): boolean {
    return false;
  }

  /**
   * Read-only collections (stock_ledger, audit_event) refuse create/update/delete
   * outright: their schema already blocks it at the model, and refusing at the
   * controller turns a 500 into a 405.
   */
  protected get readOnly(): boolean {
    return false;
  }

  protected getSearchFields(): string[] {
    return [];
  }

  public readonly create = async (
    request: FastifyRequest<{ Body: TCreate }>,
    reply: FastifyReply
  ) => {
    return this.withErrorHandling(reply, async () => {
      this.assertWritable();

      const payload = (await this.preSave(
        request.body as TCreate,
        request,
        "create"
      )) as TCreate;

      const created = await this.model.create(payload);
      const response = await this.postSave(created, request, "create");
      return reply.code(201).send(
        formatSuccessResponse({
          data: response,
          message: this.msg("created"),
          pagination: {
            count: 1,
            current_page: 1,
            total_page_count: 1,
            total_record_count: 1,
          },
        })
      );
    });
  };

  public readonly getAll = async (request: FastifyRequest, reply: FastifyReply) => {
    return this.withErrorHandling(reply, async () => {
      const query = this.buildSearchQuery(request);
      const pageReq = parsePage(request.query as Record<string, unknown>);
      const { page, limit: pageCount, skip, requested: hasPagination } = pageReq;
      const queryBuilder = this.model
        .find({ ...this.baseFilter(), ...query })
        .lean();

      if (hasPagination) {
        queryBuilder.skip(skip).limit(pageCount);
      }

      if (this.orderBy) {
        queryBuilder.sort(this.orderBy);
      }

      const records = await this.postFind(await queryBuilder.exec(), request);

      if (!hasPagination) {
        return reply.send(
          formatSuccessResponse({
            data: records,
            message: this.msg("fetched"),
            totalRecordCount: records.length,
            keyValue: this.extractKeyValueFilters(request),
          })
        );
      }

      const totalCount = await this.model
        .countDocuments({ ...this.baseFilter(), ...query })
        .exec();


      return reply.send(
        formatSuccessResponse({
          data: records,
          message: this.msg("fetched"),
          pagination: buildPagination(pageReq, totalCount),
        })
      );
    });
  };

  public readonly getById = async (
    request: FastifyRequest<{ Params: Record<string, string> }>,
    reply: FastifyReply
  ) => {
    return this.withErrorHandling(reply, async () => {
      const lookupValue = this.getLookupValue(request);
      const identifierFilter = {
        ...this.baseFilter(),
        ...this.buildIdentifierFilter(lookupValue),
      };
      const record = await this.model
        .findOne(identifierFilter)
        .lean()
        .exec();

      if (!record) {
        throw createHttpError(404, "Record not found", {
          [this.lookupID]: lookupValue,
        });
      }

      return reply.send(
        formatSuccessResponse({
          data: (await this.postFind([record], request))[0],
          message: this.msg("fetched"),
          pagination: {
            count: 1,
            current_page: 1,
            total_page_count: 1,
            total_record_count: 1,
          },
        })
      );
    });
  };

  public readonly update = async (
    request: FastifyRequest<{ Params: Record<string, string>; Body: TUpdate }>,
    reply: FastifyReply
  ) => {
    return this.withErrorHandling(reply, async () => {
      this.assertWritable();

      const lookupValue = this.getLookupValue(request);
      const identifierFilter = {
        ...this.baseFilter(),
        ...this.buildIdentifierFilter(lookupValue),
      };
      const payload = (await this.preSave(
        request.body as TUpdate,
        request,
        "update"
      )) as TUpdate;

      const updated = await this.model
        .findOneAndUpdate(identifierFilter, payload, {
          new: true,
          runValidators: true,
          lean: true,
        })
        .exec();

      if (!updated) {
        throw createHttpError(404, "Record not found", {
          [this.lookupID]: lookupValue,
        });
      }

      const response = await this.postSave(updated, request, "update");
      return reply.send(
        formatSuccessResponse({
          data: response,
          message: this.msg("updated"),
          pagination: {
            count: 1,
            current_page: 1,
            total_page_count: 1,
            total_record_count: 1,
          },
        })
      );
    });
  };

  public readonly remove = async (
    request: FastifyRequest<{ Params: Record<string, string> }>,
    reply: FastifyReply
  ) => {
    return this.withErrorHandling(reply, async () => {
      this.assertWritable();

      const lookupValue = this.getLookupValue(request);
      const identifierFilter = {
        ...this.baseFilter(),
        ...this.buildIdentifierFilter(lookupValue),
      };

      // FR-058: a soft-deletable collection flips the flag. A hard delete here
      // would orphan every `{_id, name}` snapshot pointing at it and rewrite
      // history — SCHEMA.md §4's delete rule.
      if (this.hasSoftDelete) {
        const updated = await this.model
          .findOneAndUpdate(identifierFilter, { $set: { is_deleted: true } }, {
            new: true,
            lean: true,
          })
          .exec();

        if (!updated) {
          throw createHttpError(404, "Record not found", {
            [this.lookupID]: lookupValue,
          });
        }

        return reply.send(
          formatSuccessResponse({
            data: { success: true, [this.lookupID]: lookupValue, is_deleted: true },
            message: this.msg("deleted"),
            pagination: {
              count: 1,
              current_page: 1,
              total_page_count: 1,
              total_record_count: 1,
            },
          })
        );
      }

      const deleted = await this.model
        .findOneAndDelete(identifierFilter)
        .lean()
        .exec();

      if (!deleted) {
        throw createHttpError(404, "Record not found", {
          [this.lookupID]: lookupValue,
        });
      }

      return reply.send(
        formatSuccessResponse({
          data: { success: true, [this.lookupID]: lookupValue },
          message: this.msg("deleted"),
          pagination: {
            count: 1,
            current_page: 1,
            total_page_count: 1,
            total_record_count: 1,
          },
        })
      );
    });
  };

  /** 405 for a collection that is append-only or otherwise not writable. */
  private assertWritable(): void {
    if (this.readOnly) {
      throw createHttpError(405, "This collection is read-only");
    }
  }

  private getLookupValue(
    request: FastifyRequest<{ Params: Record<string, string> }>
  ): string {
    const lookupValue = request.params[this.lookupID] ?? request.params.id;
    if (!lookupValue) {
      throw createHttpError(400, `Missing route param '${this.lookupID}'`);
    }

    return lookupValue;
  }

  private buildSearchQuery(request: FastifyRequest): Record<string, unknown> {
    const query = omitPageParams(
      this.normalizeQueryFilters(request.query as Record<string, unknown>)
    );
    const idParam = query.id;
    delete query.id;
    delete query.q;

    const queryParts: Record<string, unknown>[] = [];
    if (Object.keys(query).length > 0) {
      queryParts.push(query);
    }

    if (idParam !== undefined && idParam !== null && idParam !== "") {
      const idValue = Array.isArray(idParam) ? idParam[0] : idParam;
      queryParts.push(this.buildIdentifierFilter(String(idValue)));
    }

    if (!this.searchAble) {
      return this.combineQueryParts(queryParts);
    }

    const searchText = (request.query as Record<string, unknown>).q;
    if (typeof searchText !== "string" || !searchText.trim()) {
      return this.combineQueryParts(queryParts);
    }

    const fields = this.getSearchFields();
    if (!fields.length) {
      return this.combineQueryParts(queryParts);
    }

    queryParts.push({
      $or: fields.map((field) => ({
        [field]: { $regex: searchText.trim(), $options: "i" },
      })),
    });

    return this.combineQueryParts(queryParts);
  }

  private buildIdentifierFilter(lookupValue: string): Record<string, unknown> {
    const filters: Record<string, unknown>[] = [];
    const trimmedLookupValue = lookupValue.trim();

    if (trimmedLookupValue) {
      filters.push({ [this.lookupID]: trimmedLookupValue });
      filters.push({ id: trimmedLookupValue });

      if (mongoose.Types.ObjectId.isValid(trimmedLookupValue)) {
        filters.push({ _id: new mongoose.Types.ObjectId(trimmedLookupValue) });
      }

      const numericValue = Number(trimmedLookupValue);
      if (Number.isInteger(numericValue)) {
        filters.push({ id: numericValue });
      }
    }

    if (!filters.length) {
      return { [this.lookupID]: lookupValue };
    }

    return { $or: filters };
  }

  private normalizeQueryFilters(
    queryParams: Record<string, unknown>
  ): Record<string, unknown> {
    const normalizedQuery: Record<string, unknown> = {};

    Object.entries(queryParams).forEach(([key, rawValue]) => {
      if (rawValue === undefined || rawValue === null || rawValue === "") {
        return;
      }

      if (Array.isArray(rawValue)) {
        const normalizedArray = rawValue.map((value) =>
          this.normalizeQueryValue(key, value)
        );
        normalizedQuery[key] = normalizedArray;
        return;
      }

      normalizedQuery[key] = this.normalizeQueryValue(key, rawValue);
    });

    return normalizedQuery;
  }

  private normalizeQueryValue(key: string, value: unknown): unknown {
    if (typeof value !== "string") {
      return value;
    }

    const trimmedValue = value.trim();
    if (!trimmedValue) {
      return trimmedValue;
    }

    if (key === "_id" && mongoose.Types.ObjectId.isValid(trimmedValue)) {
      return new mongoose.Types.ObjectId(trimmedValue);
    }

    if (key === "id") {
      const numericValue = Number(trimmedValue);
      if (Number.isInteger(numericValue)) {
        return numericValue;
      }
    }

    return trimmedValue;
  }

  private combineQueryParts(
    parts: Record<string, unknown>[]
  ): Record<string, unknown> {
    if (parts.length === 0) {
      return {};
    }

    if (parts.length === 1) {
      return parts[0]!;
    }

    return { $and: parts };
  }

  private extractKeyValueFilters(
    request: FastifyRequest
  ): Record<string, unknown> {
    const query = omitPageParams(
      this.normalizeQueryFilters(request.query as Record<string, unknown>)
    );

    delete query.q;

    return query;
  }

  private async withErrorHandling(
    reply: FastifyReply,
    executor: () => Promise<FastifyReply>
  ): Promise<FastifyReply> {
    try {
      return await executor();
    } catch (error) {
      if (isHttpError(error)) {
        return reply.code(error.statusCode).send(
          formatFailResponse({
            message: error.message,
            data: error.details ? [error.details] : [],
          })
        );
      }

      if (error instanceof mongoose.Error.ValidationError) {
        return reply.code(400).send(
          formatFailResponse({
            message: errorMessage(this.tableName, "VALIDATION_FAILED"),
            data: [error.errors],
          })
        );
      }

      // A unique-index violation is a conflict, not a server fault. It used to
      // fall through to the 500 below, which told the caller "something broke"
      // and invited a retry — and retrying a request that was rejected for
      // being a duplicate is how duplicates get made. `E11000` also reads as
      // opaque to a client, so the offending index is surfaced as the detail.
      if (isDuplicateKeyError(error)) {
        const field = duplicateKeyField(error);
        return reply.code(409).send(
          formatFailResponse({
            message: errorMessage(this.tableName, "ALREADY_EXISTS", field),
            data: field ? [{ field }] : [],
          })
        );
      }

      // Log before responding. The generic branch swallows the error entirely,
      // so without this an unhandled fault is invisible: the response says
      // "internal error" and nothing anywhere says why. Never leak the raw
      // message to the caller — it can carry index names and field values.
      console.error(`[${this.tableName}] unhandled error:`, error);

      return reply.code(500).send(
        formatFailResponse({
          message: errorMessage(this.tableName, "INTERNAL_ERROR"),
        })
      );
    }
  }
}

/**
 * Mongo's duplicate-key error, matched on `code` rather than `instanceof`.
 *
 * The driver surfaces E11000 as a `MongoServerError` and mongoose wraps it
 * differently across versions, so the constructor is not a reliable test — the
 * numeric code is.
 */
const isDuplicateKeyError = (error: unknown): error is { code: number } =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: unknown }).code === 11000;

/**
 * The offending field, parsed from the server's message.
 *
 * E11000 reads like `... index: name_1 dup key: { name: "Soup" }`. Only the
 * field name is extracted — never the value, which is caller-supplied and
 * belongs in neither a response nor a log.
 */
const duplicateKeyField = (error: unknown): string | undefined => {
  const message =
    typeof error === "object" && error !== null
      ? (error as { message?: unknown }).message
      : undefined;
  if (typeof message !== "string") return undefined;

  // The field names come from the `dup key: { ... }` object, NOT from the index
  // name. An index name is `field_direction` pairs glued together, so
  // `created_date_1` and `kind_1_name_1` are indistinguishable once parsed —
  // stripping the trailing `_1` turns both into `created_date` and `kind_name`,
  // and a field that genuinely contains an underscore cannot be recovered.
  // The dup key object lists the real fields.
  //
  // ponytail: a dup-key value is a scalar (enum, number, short string), so the
  // key scan below cannot be fooled by nested braces. If a value ever becomes a
  // document, swap this for a brace-depth scan.
  const dupKey = message.match(/dup key:\s*\{(.*)\}/s)?.[1];
  if (dupKey === undefined) return undefined;

  const fields = [
    ...dupKey.matchAll(/([A-Za-z_$][\w.$]*)\s*:\s*(?:"[^"]*"|[^,}]*)/g),
  ].map((m) => m[1]!);

  const unique = [...new Set(fields)];
  return unique.length ? unique.join(".") : undefined;
};
