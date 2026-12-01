/**
 * `Promise.all` over `items`, but with at most `limit` calls in flight: for pages that fan out
 * one service call per record, so a long list never floods the service. Results keep `items`'
 * order. A rejection rejects the whole map, as `Promise.all` would.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await run(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

/** How many collection-service reads one page may have in flight at once. */
export const SERVICE_FAN_OUT = 6;
