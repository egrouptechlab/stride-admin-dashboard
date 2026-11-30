/*
 * JSON without rounding money. `JSON.parse` turns every number into a float, so an amount like
 * `12345678901234567.50` would change on the way to the screen; these read each number's source
 * text instead (JSON.parse source access, Node 22+ and current browsers).
 */

type SourceReviver = (key: string, value: unknown, context?: { source?: string }) => unknown;
const parse = (text: string, reviver: SourceReviver) =>
  JSON.parse(text, reviver as (this: unknown, key: string, value: unknown) => unknown);

/** Parses JSON, keeping the numbers under `keys` as the exact decimal strings the sender wrote. */
export function parseExactJson(text: string, keys: ReadonlySet<string>): unknown {
  return parse(text, (key, value, context) =>
    keys.has(key) && typeof value === "number" ? (context?.source ?? String(value)) : value
  );
}

/**
 * A JSON body pretty-printed with every number written exactly as the sender wrote it. Text that
 * isn't JSON comes back unchanged.
 */
export function prettyExactJson(text: string): string {
  const MARK = "\u0000";
  try {
    const parsed = parse(text, (_key, value, context) =>
      typeof value === "number" ? `${MARK}${context?.source ?? String(value)}` : value
    );
    return JSON.stringify(parsed, null, 2).replace(/"\\u0000([^"]*)"/g, "$1");
  } catch {
    return text;
  }
}
