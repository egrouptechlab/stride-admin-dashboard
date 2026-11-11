import { describe, expect, it } from "vitest";
import { actionResult, apiActionResult } from "./action-result";

describe("actionResult", () => {
  it("marks codes below 400 as successful and carries the created row ID", () => {
    expect(actionResult(201, "Created", 7)).toEqual({
      resultCode: 201,
      success: true,
      message: "Created",
      data: { id: 7 },
    });
  });

  it("marks error codes as unsuccessful with no data", () => {
    expect(actionResult(403, "Permission denied")).toEqual({
      resultCode: 403,
      success: false,
      message: "Permission denied",
      data: null,
    });
  });
});

describe("service refusals (spec rule 15)", () => {
  it("show the plain message with the service's code", () => {
    expect(
      apiActionResult(
        {
          resultCode: 403,
          message: "The approver cannot be the maker",
          errorCode: "ck_appr_four_eyes",
        },
        {}
      )
    ).toMatchObject({
      success: false,
      message: "The approver cannot be the maker (ck_appr_four_eyes)",
    });
  });

  it("leave field problems on their fields without a code in the message", () => {
    expect(
      apiActionResult(
        {
          resultCode: 422,
          message: "Some details are already in use",
          errorCode: "DUPLICATE",
          errors: [{ field: "username", message: "Already in use" }],
        },
        { username: "username" }
      )
    ).toMatchObject({
      message: "Some details are already in use",
      fieldErrors: { username: "Already in use" },
    });
  });

  it("explain a stale edit in the user's terms", () => {
    expect(
      apiActionResult({ resultCode: 409, message: "Changed", errorCode: "STALE_VERSION" }, {})
    ).toMatchObject({
      resultCode: 409,
      message: "Changed by someone else. Review the latest details and try again.",
    });
  });
});
