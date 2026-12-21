/** The page sizes a list offers. Kept out of the client-only pager so server pages can read them. */
export const PAGE_SIZES = [10, 15, 25, 30, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
