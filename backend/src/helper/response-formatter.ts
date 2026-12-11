export type ResponseStatus = "success" | "fail";

export interface ResponsePagination {
  count: number;
  current_page: number;
  total_page_count: number;
  total_record_count: number;
}

export interface ResponsePayload<T> {
  status: ResponseStatus;
  data: T[];
  message: string;
  pagination?: ResponsePagination;
  total_record_count?: number;
  key_value?: Record<string, unknown>;
}

interface SuccessFormatterInput<T> {
  data: T | T[];
  message: string;
  pagination?: Partial<ResponsePagination>;
  totalRecordCount?: number;
  keyValue?: Record<string, unknown>;
}

interface FailFormatterInput {
  message: string;
  data?: unknown[];
  pagination?: Partial<ResponsePagination>;
  keyValue?: Record<string, unknown>;
}

const DEFAULT_PAGINATION: ResponsePagination = {
  count: 0,
  current_page: 0,
  total_page_count: 0,
  total_record_count: 0,
};

const withPaginationDefaults = (
  pagination?: Partial<ResponsePagination>
): ResponsePagination => ({
  ...DEFAULT_PAGINATION,
  ...pagination,
});

export const formatSuccessResponse = <T>({
  data,
  message,
  pagination,
  totalRecordCount,
  keyValue,
}: SuccessFormatterInput<T>): ResponsePayload<T> => {
  const response: ResponsePayload<T> = {
    status: "success",
    data: Array.isArray(data) ? data : [data],
    message,
  };

  if (pagination) {
    response.pagination = withPaginationDefaults(pagination);
  }

  if (typeof totalRecordCount === "number") {
    response.total_record_count = totalRecordCount;
  }

  if (keyValue && Object.keys(keyValue).length > 0) {
    response.key_value = keyValue;
  }

  return response;
};

export const formatFailResponse = ({
  message,
  data = [],
  pagination,
  keyValue,
}: FailFormatterInput): ResponsePayload<unknown> => {
  const response: ResponsePayload<unknown> = {
    status: "fail",
    data,
    message,
  };

  if (pagination) {
    response.pagination = withPaginationDefaults(pagination);
  }

  if (keyValue && Object.keys(keyValue).length > 0) {
    response.key_value = keyValue;
  }

  return response;
};

// ---------------------------------------------------------------------------
// Dynamic messages
//
// Pass these as `message` so the wording is derived from the resource and the
// action instead of being retyped at every call site:
//
//   formatSuccessResponse({ data: user, message: successMessage("users", "created") })
//   formatFailResponse({ message: errorMessage("users", "ALREADY_EXISTS") })
// ---------------------------------------------------------------------------

/** Actions a resource can be the subject of. */
export const ACTIONS = [
  "created",
  "fetched",
  "updated",
  "deleted",
  "listed",
  "searched",
  "restored",
  "activated",
  "deactivated",
] as const;

export type Action = (typeof ACTIONS)[number];

/** Failure kinds. Each renders a sentence naming the resource. */
export const ERROR_TYPES = [
  "NOT_FOUND",
  "ALREADY_EXISTS",
  "CREATION_FAILED",
  "UPDATE_FAILED",
  "DELETE_FAILED",
  "FETCH_FAILED",
  "VALIDATION_FAILED",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "INTERNAL_ERROR",
] as const;

export type ErrorType = (typeof ERROR_TYPES)[number];

// ponytail: naive `s` stripper — "address" singularises to "addres". Fine for the
// current collection names (users, roles, orders, locations). Swap for a real
// singulariser if a collection name ever ends in s but isn't plural.
const singular = (resource: string): string => resource.replace(/s$/, "");

const title = (resource: string): string => {
  const s = singular(resource);
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** "Users created successfully" */
export const successMessage = (resource: string, action: Action = "fetched"): string => {
  const name = title(resource);
  // "listed" and "fetched" are the same thing to a caller reading a response.
  const verb = action === "listed" ? "fetched" : action;
  return `${name} ${verb} successfully`;
};

const FAIL_PHRASE: Record<ErrorType, (name: string, lower: string) => string> = {
  NOT_FOUND: (name) => `${name} not found`,
  ALREADY_EXISTS: (name) => `${name} already exists`,
  CREATION_FAILED: (_name, lower) => `Failed to create ${lower}`,
  UPDATE_FAILED: (_name, lower) => `Failed to update ${lower}`,
  DELETE_FAILED: (_name, lower) => `Failed to delete ${lower}`,
  FETCH_FAILED: (_name, lower) => `Failed to fetch ${lower}`,
  VALIDATION_FAILED: (name) => `${name} validation failed`,
  UNAUTHORIZED: (_name, lower) => `Unauthorized to access ${lower}`,
  FORBIDDEN: (_name, lower) => `Access to ${lower} is forbidden`,
  INTERNAL_ERROR: (_name, lower) => `Internal error processing ${lower}`,
};

/** "User not found", optionally suffixed: "User not found: unknown code" */
export const errorMessage = (
  resource: string,
  type: ErrorType,
  details?: string
): string => {
  const name = title(resource);
  const base = FAIL_PHRASE[type](name, name.toLowerCase());
  return details ? `${base}: ${details}` : base;
};

// ---------------------------------------------------------------------------
// Pagination, driven by the URL
//
//   GET /api/v1/orders?page=2&limit=20
//
// `limit` is also accepted as `page_count`. Values come straight off the query
// string, so they are untrusted input: non-numeric and out-of-range values fall
// back to the defaults rather than reaching the database.
// ---------------------------------------------------------------------------

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;

/** Ceiling on `limit`, so one request can't ask for the whole table. */
export const MAX_LIMIT = 100;

const PAGE_PARAMS = ["page", "limit", "page_count"] as const;

const positiveInt = (value: unknown): number | undefined => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export interface PageRequest {
  page: number;
  limit: number;
  /** Documents to skip, for `.skip()`. */
  skip: number;
  /** True when the caller actually asked for a page in the URL. */
  requested: boolean;
}

/** Read `?page=&limit=` (alias `?page_count=`) out of a query object. */
export const parsePage = (query: Record<string, unknown> = {}): PageRequest => {
  const page = positiveInt(query.page) ?? DEFAULT_PAGE;
  const limit = Math.min(positiveInt(query.limit ?? query.page_count) ?? DEFAULT_LIMIT, MAX_LIMIT);

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    requested: PAGE_PARAMS.some((key) => query[key] !== undefined),
  };
};

/** The response `pagination` block for a page of `totalRecordCount` records. */
export const buildPagination = (
  { page, limit }: PageRequest,
  totalRecordCount: number
): ResponsePagination => ({
  count: limit,
  current_page: page,
  total_page_count: totalRecordCount > 0 ? Math.ceil(totalRecordCount / limit) : 0,
  total_record_count: totalRecordCount,
});

/**
 * Drop pagination params from a query object. Without this they leak into the
 * database filter and match nothing, so every list endpoint silently returns empty.
 */
export const omitPageParams = <T extends Record<string, unknown>>(
  query: T
): Omit<T, (typeof PAGE_PARAMS)[number]> => {
  const copy = { ...query };
  for (const key of PAGE_PARAMS) {
    delete copy[key];
  }
  return copy;
};
