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
  searchable?: boolean;
  orderBy?: string;
  oederBy?: string;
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
    this.searchAble = config.searchAble ?? config.searchable ?? false;
    this.orderBy = config.orderBy ?? config.oederBy;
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
   * `role_name` from `role_id`). Default is a pass-through, so controllers that
   * do not need it stay unchanged.
   */
  protected async postFind(
    records: unknown[],
    _request: FastifyRequest
  ): Promise<unknown[]> {
    return records;
  }

  protected getSearchFields(): string[] {
    return [];
  }

  public readonly create = async (
    request: FastifyRequest<{ Body: TCreate }>,
    reply: FastifyReply
  ) => {
    return this.withErrorHandling(reply, async () => {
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
      const queryBuilder = this.model.find(query).lean();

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

      const totalCount = await this.model.countDocuments(query).exec();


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
      const identifierFilter = this.buildIdentifierFilter(lookupValue);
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
      const lookupValue = this.getLookupValue(request);
      const identifierFilter = this.buildIdentifierFilter(lookupValue);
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
      const lookupValue = this.getLookupValue(request);
      const identifierFilter = this.buildIdentifierFilter(lookupValue);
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

      return reply.code(500).send(
        formatFailResponse({
          message: errorMessage(this.tableName, "INTERNAL_ERROR"),
        })
      );
    }
  }
}
