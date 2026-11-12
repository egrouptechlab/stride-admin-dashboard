/**
 * Values read from a page's query string, e.g. a dashboard figure's link to its filtered list.
 * Query strings are untrusted: anything not in the expected form is ignored, never passed on.
 */
type Param = string | string[] | undefined;
const single = (value: Param) => (typeof value === "string" ? value : undefined);

/** An East Africa day, `YYYY-MM-DD`. */
export const dayParam = (value: Param) => {
  const text = single(value);
  return text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
};

/** One of the allowed values, exactly. */
export const enumParam = <T extends string>(value: Param, allowed: readonly T[]) => {
  const text = single(value);
  return allowed.find((option) => option === text);
};

/** A positive whole id. */
export const idParam = (value: Param) => {
  const text = single(value);
  return text && /^[1-9]\d{0,9}$/.test(text) ? Number(text) : undefined;
};

/** Free text, cut to `max` characters. */
export const textParam = (value: Param, max: number) => single(value)?.slice(0, max);
