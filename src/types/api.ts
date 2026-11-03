/** A field the API rejected, e.g. `{ field: "username" }` for a duplicate or `colour` for an unknown field. */
export interface ApiFieldError {
  field: string;
  message?: string;
}

export interface ApiEnvelope<T> {
  resultCode: number;
  success: boolean;
  message: string;
  data: T;
  /** Why a request failed, when the API says, e.g. `DUPLICATE`. */
  errorCode?: string;
  /** The fields a 422 is about. */
  errors?: ApiFieldError[];
}

export interface PaginatedData<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** Counts per value of the fields named by `facet=`, when asked for. */
  facets?: Record<string, Record<string, number>>;
}
