/**
 * Role, permission and module codes: a capital letter, then capitals, digits and underscores
 * ("PROGRAMME_OFFICER"). The API keeps them unique ignoring case and never lets them change.
 */
export const CODE_PATTERN = /^[A-Z][A-Z0-9_]+$/;

export const CODE_FORMAT_MESSAGE =
  "Start with a letter; use capital letters, digits and underscores";

/** A code as it's typed: upper case, spaces and dashes as underscores, anything else dropped. */
export function toCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Z0-9_]/g, "");
}
