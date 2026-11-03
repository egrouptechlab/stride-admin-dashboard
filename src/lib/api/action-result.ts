import type { ZodError } from "zod";

/**
 * The envelope every Server Action returns to the browser. It mirrors the API
 * envelope so client components handle action and API errors the same way.
 */
export interface ActionResult {
  resultCode: number;
  success: boolean;
  message: string;
  data: { id: number } | null;
  /** Messages keyed by the form's field names, for errors that belong to one field. */
  fieldErrors?: Record<string, string>;
}

/** Builds an {@link ActionResult}; `id` is the created or updated row, when there is one. */
export function actionResult(
  resultCode: number,
  message: string,
  id?: number,
  fieldErrors?: Record<string, string>
): ActionResult {
  return {
    resultCode,
    success: resultCode < 400,
    message,
    data: id ? { id } : null,
    ...(fieldErrors && Object.keys(fieldErrors).length ? { fieldErrors } : {}),
  };
}

/** What a field-level API error says when the API gives no message of its own. */
const errorCodeMessages: Record<string, string> = { DUPLICATE: "Already in use" };

/**
 * An action result for an API reply. `fields` maps the API's field names to the form's
 * (e.g. `{ first_name: "firstName" }`); errors on fields the form doesn't show stay in
 * `message`.
 */
export function apiActionResult(
  response: {
    resultCode: number;
    message: string;
    data?: { id: number } | null;
    errorCode?: string | null;
    errors?: { field: string; message?: string | null }[] | null;
  },
  fields: Record<string, string>,
  resultCode = response.resultCode
): ActionResult {
  const fieldErrors: Record<string, string> = {};
  for (const error of response.errors ?? []) {
    const name = fields[error.field];
    if (!name || fieldErrors[name]) continue;
    fieldErrors[name] =
      error.message ||
      (response.errorCode && errorCodeMessages[response.errorCode]) ||
      "Check this field";
  }
  return actionResult(resultCode, response.message, response.data?.id, fieldErrors);
}

/** A 422 for input the action's own schema rejected, with each issue on its field. */
export function invalidInput(error: ZodError, message: string): ActionResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const name = issue.path[0];
    if (typeof name === "string" && !fieldErrors[name]) fieldErrors[name] = issueMessage(issue);
  }
  return actionResult(422, message, undefined, fieldErrors);
}

function issueMessage(issue: ZodError["issues"][number]): string {
  switch (issue.code) {
    case "too_small":
      return issue.minimum === 1 ? "Required" : `Use at least ${issue.minimum} characters`;
    case "too_big":
      return `Use at most ${issue.maximum} characters`;
    case "invalid_format":
      if (issue.format === "email") return "Enter a valid email address";
      // A pattern the schema explained (e.g. a code's format) keeps its own message.
      return issue.format === "regex" && !issue.message.startsWith("Invalid")
        ? issue.message
        : "Check the format";
    case "custom":
      return issue.message;
    default:
      return "Check this field";
  }
}
