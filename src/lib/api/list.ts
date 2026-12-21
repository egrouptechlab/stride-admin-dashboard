/**
 * What a server-paged register asks of the API: one page, already filtered.
 */
export interface ListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  /** Exact-match filters on returned fields; empty values are dropped. */
  filters?: Record<string, string | number | boolean | null | undefined>;
}

/** The result a Server Action hands to `usePagedList`. */
export interface ListResult<T> {
  success: boolean;
  message: string;
  data: {
    items: T[];
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  } | null;
}

/** Rows per page when nothing else is chosen: every list opens on ten. */
export const DEFAULT_PAGE_SIZE = 10;

/** A page size the API accepts (1–100). */
export const clampPageSize = (value: number | undefined, fallback = DEFAULT_PAGE_SIZE) =>
  Number.isInteger(value) && value! >= 1 && value! <= 100 ? value! : fallback;

/**
 * A list query from the browser, made safe: a valid page and page size, a bounded
 * search, and only the exact-match filters the register offers.
 */
export function cleanListQuery(
  input: ListQuery | undefined,
  allowed: { filters?: readonly string[]; pageSize?: number }
): ListQuery {
  const filters = Object.fromEntries(
    Object.entries(input?.filters ?? {}).filter(
      ([key, value]) =>
        allowed.filters?.includes(key) && ["string", "number", "boolean"].includes(typeof value)
    )
  );
  // A page or size that is present but out of range is a malformed request, not a default.
  if (input?.page !== undefined && !(Number.isInteger(input.page) && input.page >= 1))
    throw new Error("Invalid pagination");
  if (input?.pageSize !== undefined && clampPageSize(input.pageSize, 0) === 0)
    throw new Error("Invalid pagination");
  return {
    page: input?.page ?? 1,
    pageSize: input?.pageSize ?? allowed.pageSize ?? DEFAULT_PAGE_SIZE,
    search: typeof input?.search === "string" ? input.search.slice(0, 120) : undefined,
    filters: Object.keys(filters).length ? filters : undefined,
  };
}
