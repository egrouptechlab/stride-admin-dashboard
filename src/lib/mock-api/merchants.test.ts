import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiRequest } from "../api/transport";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { SAMPLE_PDF_BASE64 } from "./seed-merchants";
import { getMockStore, issueMockToken, resetMockStore } from "./store";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
// Seeded merchants (seed-merchants.ts): 1 Acme (live), 3 Jua Kali (configuring), 6 Tausi
// (captured), 7 Simba (rejected), 8 Zawadi (in review, captured by achieng), 9 Kilele (blocked).
const ACME = 1;
const JUA_KALI = 3;
const TAUSI = 6;
const SIMBA = 7;
const ZAWADI = 8;
const KILELE = 9;

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
function call(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  options: { body?: unknown; query?: Record<string, string>; key?: string } = {}
): Promise<Reply> {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "merchants-test",
    token: issueMockToken(idOf(as)),
    body: options.body,
    query: options.query,
    idempotencyKey: options.key,
  }) as Promise<Reply>;
}
type Profile = {
  id: number;
  stage: string;
  effective_status: string;
  kyb_status: string;
  status: string;
  updated_at: string;
  people: { person_id: number; link_id: number }[];
  documents: { id: number; status: string; updated_at: string }[];
  features: { feature: string; status: string; synced: boolean }[];
  created_by: { id: number } | null;
};
const profile = async (id: number, as = "brian.otieno") =>
  (await call(as, "GET", `/merchants/${id}`, "/merchants/:id")).data as Profile;

const capture = {
  legal_name: "Nyota Bakery Limited",
  trading_name: "Nyota Bakery",
  organisation_type: "PRIVATE_COMPANY",
  registration_number: "PVT-2026-030001",
  tax_number: "P051239999Z",
  email: "Orders@Nyota.Example",
  phone_number: "0722 111 222",
  website: "https://nyota.example",
  country_code: "KE",
  addresses: [
    {
      address_type: "REGISTERED",
      address_line1: "1 Kimathi Street",
      city: "Nairobi",
      country_code: "KE",
    },
  ],
  people: [
    {
      relationship: "DIRECTOR",
      position_title: "Director",
      first_name: "Imani",
      last_name: "Wekesa",
      id_type: "NATIONAL_ID",
      id_number: "ab 1234 567",
      phone_number: "0733 444 555",
      email: "Imani.Wekesa@Mail.Example",
    },
  ],
};
const pdf = {
  name: "cr12.pdf",
  mime_type: "application/pdf",
  size_bytes: 611,
  content_base64: SAMPLE_PDF_BASE64,
};

beforeEach(() => resetMockStore());
afterEach(() => vi.useRealTimers());

describe("merchant list and board (ONB-01)", () => {
  it("derives each merchant's stage from KYB, documents and features", async () => {
    expect((await profile(ACME)).stage).toBe("LIVE");
    expect((await profile(JUA_KALI)).stage).toBe("CONFIGURING");
    expect((await profile(TAUSI)).stage).toBe("CAPTURED");
    expect((await profile(SIMBA)).stage).toBe("KYB_REJECTED");
    expect((await profile(KILELE)).stage).toBe("KYB_IN_REVIEW");
  });

  it("filters by stage, newest first, and groups the board by stage", async () => {
    const list = await call("brian.otieno", "GET", "/merchants", "/merchants", {
      query: { stage: "KYB_IN_REVIEW" },
    });
    expect((list.data as { items: { id: number }[] }).items.map((row) => row.id)).toEqual([
      KILELE,
      ZAWADI,
    ]);
    const board = (await call("brian.otieno", "GET", "/merchants/board", "/merchants/board"))
      .data as {
      stages: { stage: string; total: number }[];
    };
    expect(board.stages.map((column) => column.stage)).toEqual([
      "CAPTURED",
      "KYB_IN_REVIEW",
      "KYB_REJECTED",
      "APPROVED",
      "CONFIGURING",
      "LIVE",
    ]);
    expect(board.stages.find((column) => column.stage === "LIVE")!.total).toBe(4);
  });

  it("filters by feature, and counts each merchant's people, users and documents to review", async () => {
    type Row = {
      id: number;
      features: { feature: string }[];
      documents_awaiting_review: number;
      people_count: number;
      user_count: number;
      created_by: { id: number } | null;
    };
    const payout = (
      await call("brian.otieno", "GET", "/merchants", "/merchants", {
        query: { feature: "PAYOUT", pageSize: "100" },
      })
    ).data as { items: Row[] };
    expect(payout.items.length).toBeGreaterThan(0);
    expect(payout.items.every((row) => row.features.some((f) => f.feature === "PAYOUT"))).toBe(
      true
    );
    const all = (
      await call("brian.otieno", "GET", "/merchants", "/merchants", {
        query: { pageSize: "100" },
      })
    ).data as { items: Row[] };
    const zawadi = all.items.find((row) => row.id === ZAWADI)!;
    expect(zawadi.people_count).toBeGreaterThan(0);
    expect(all.items.some((row) => row.documents_awaiting_review > 0)).toBe(true);
    expect(typeof zawadi.user_count).toBe("number");
    expect(zawadi.created_by).toMatchObject({ id: idOf("achieng.odera") });
  });

  it("is for holders of psp.merchant.view only", async () => {
    expect((await call("john.doe", "GET", "/merchants", "/merchants")).resultCode).toBe(403);
    expect((await call("samuel.kariuki", "GET", "/merchants", "/merchants")).resultCode).toBe(200);
  });
});

describe("merchant profile (ONB-02)", () => {
  it("shows the effective status the way identity computes it", async () => {
    expect((await profile(ACME)).effective_status).toBe("ACTIVE");
    expect((await profile(TAUSI)).effective_status).toBe("PENDING");
  });

  it("names who captured the merchant, from the audit log", async () => {
    expect((await profile(ZAWADI)).created_by).toMatchObject({ id: idOf("achieng.odera") });
  });
});

describe("capture (ONB-03)", () => {
  it("creates a pending merchant with normalised details and records who captured it", async () => {
    const reply = await call("brian.otieno", "POST", "/merchants", "/merchants", {
      body: capture,
      key: "c-1",
    });
    expect(reply.resultCode).toBe(201);
    const created = reply.data as Profile & {
      email: string;
      phone_number: string;
      people: { id_number: string; phone_number: string; email: string }[];
    };
    expect(created).toMatchObject({ kyb_status: "PENDING", stage: "CAPTURED", status: "PENDING" });
    expect(created.email).toBe("orders@nyota.example");
    expect(created.phone_number).toBe("254722111222");
    expect(created.people[0]).toMatchObject({
      id_number: "AB1234567",
      phone_number: "254733444555",
      email: "imani.wekesa@mail.example",
    });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({
      action: "MERCHANT_CREATED",
      user_account_id: idOf("brian.otieno"),
      entity_type: "organisation",
      entity_id: created.id,
    });
  });

  it("opens the existing merchant instead of capturing a duplicate registration", async () => {
    const reply = await call("brian.otieno", "POST", "/merchants", "/merchants", {
      body: { ...capture, registration_number: "PVT-2019-001234" },
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE", data: { id: ACME } });
  });

  it("reuses a person already known by ID document, phone or email", async () => {
    const people = getMockStore().person.length;
    await call("brian.otieno", "POST", "/merchants", "/merchants", {
      body: {
        ...capture,
        people: [{ ...capture.people[0], id_number: "23456781", phone_number: "", email: "" }],
      },
    });
    expect(getMockStore().person.length).toBe(people);
  });

  it("refuses two addresses of one type, an unknown country and a merchant without people", async () => {
    const twice = { ...capture, addresses: [capture.addresses[0], capture.addresses[0]] };
    expect(
      (await call("brian.otieno", "POST", "/merchants", "/merchants", { body: twice })).resultCode
    ).toBe(422);
    const nowhere = { ...capture, country_code: "XX" };
    expect(
      (await call("brian.otieno", "POST", "/merchants", "/merchants", { body: nowhere })).errors
    ).toEqual([expect.objectContaining({ field: "country_code" })]);
    const alone = { ...capture, people: [] };
    expect(
      (await call("brian.otieno", "POST", "/merchants", "/merchants", { body: alone })).resultCode
    ).toBe(422);
  });

  it("applies a retried capture once, and needs psp.merchant.edit", async () => {
    const before = getMockStore().organisation.length;
    await call("brian.otieno", "POST", "/merchants", "/merchants", { body: capture, key: "c-2" });
    await call("brian.otieno", "POST", "/merchants", "/merchants", { body: capture, key: "c-2" });
    expect(getMockStore().organisation.length).toBe(before + 1);
    expect(
      (await call("samuel.kariuki", "POST", "/merchants", "/merchants", { body: capture }))
        .resultCode
    ).toBe(403);
  });
});

describe("editing a merchant (ONB-02, ONB-03)", () => {
  it("refuses an edit based on an old version, returning the fresh profile", async () => {
    const { updated_at } = await profile(TAUSI);
    const edit = (body: Record<string, unknown>) =>
      call("brian.otieno", "PATCH", `/merchants/${TAUSI}`, "/merchants/:id", { body });
    expect((await edit({ trading_name: "Tausi Chemists", updated_at })).resultCode).toBe(200);
    expect(await edit({ trading_name: "Again", updated_at })).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
      data: { trading_name: "Tausi Chemists" },
    });
  });

  it("keeps one address of each type: saving a type replaces it", async () => {
    const save = (line: string) =>
      call("brian.otieno", "POST", `/merchants/${TAUSI}/addresses`, "/merchants/:id/addresses", {
        body: {
          address_type: "OPERATING",
          address_line1: line,
          city: "Mombasa",
          country_code: "KE",
        },
      });
    await save("1 Nkrumah Road");
    await save("2 Nkrumah Road");
    const operating = getMockStore().organisation_address.filter(
      (row) => row.organisation_id === TAUSI && row.address_type === "OPERATING" && !row.is_deleted
    );
    expect(operating.map((row) => row.address_line1)).toEqual(["2 Nkrumah Road"]);
  });

  it("links a person once per role, and keeps at least one person", async () => {
    const director = (await profile(TAUSI)).people[0];
    const add = await call(
      "brian.otieno",
      "POST",
      `/merchants/${TAUSI}/people`,
      "/merchants/:id/people",
      {
        body: {
          relationship: "DIRECTOR",
          first_name: "Neema",
          last_name: "Mollel",
          id_type: "NATIONAL_ID",
          id_number: "28123456",
        },
      }
    );
    expect(add).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE" });
    const remove = await call(
      "brian.otieno",
      "DELETE",
      `/merchants/${TAUSI}/people/${director.link_id}`,
      "/merchants/:id/people/:linkId"
    );
    expect(remove.resultCode).toBe(422);
  });
});

describe("documents and checks (ONB-04)", () => {
  const upload = (merchant: number, body: Record<string, unknown>) =>
    call("brian.otieno", "POST", `/merchants/${merchant}/documents`, "/merchants/:id/documents", {
      body,
    });

  it("uploads a document, which puts a captured merchant in review", async () => {
    const reply = await upload(TAUSI, {
      owner_type: "ORGANISATION",
      document_type: "CR12",
      file: pdf,
    });
    expect(reply.resultCode).toBe(201);
    expect((await profile(TAUSI)).stage).toBe("KYB_IN_REVIEW");
    const file = await call(
      "brian.otieno",
      "GET",
      `/merchants/${TAUSI}/documents/1/file`,
      "/merchants/:id/documents/:docId/file"
    );
    expect(file.resultCode).toBe(404);
  });

  it("refuses files that aren't PDF, JPEG or PNG, or are over 10 MB", async () => {
    expect(
      (
        await upload(TAUSI, {
          owner_type: "ORGANISATION",
          document_type: "CR12",
          file: { ...pdf, mime_type: "text/html" },
        })
      ).resultCode
    ).toBe(422);
    expect(
      (
        await upload(TAUSI, {
          owner_type: "ORGANISATION",
          document_type: "CR12",
          file: { ...pdf, size_bytes: 10 * 1024 * 1024 + 1 },
        })
      ).resultCode
    ).toBe(422);
  });

  it("only takes a person's document for one of the merchant's people", async () => {
    const stranger = (await profile(ACME)).people[0].person_id;
    const reply = await upload(TAUSI, {
      owner_type: "PERSON",
      person_id: stranger,
      document_type: "NATIONAL_ID",
      file: pdf,
    });
    expect(reply.resultCode).toBe(422);
  });

  it("reviews an uploaded document once; a rejection needs a reason; a stale review is refused", async () => {
    const doc = (await profile(KILELE)).documents.find((row) => row.status === "UPLOADED")!;
    const review = (body: Record<string, unknown>) =>
      call(
        "achieng.odera",
        "POST",
        `/merchants/${KILELE}/documents/${doc.id}/review`,
        "/merchants/:id/documents/:docId/review",
        { body }
      );
    expect(
      (await review({ decision: "REJECTED", reason: " ", updated_at: doc.updated_at })).resultCode
    ).toBe(422);
    expect(
      (await review({ decision: "ACCEPTED", updated_at: "2020-01-01T00:00:00Z" })).errorCode
    ).toBe("STALE_VERSION");
    expect((await review({ decision: "ACCEPTED", updated_at: doc.updated_at })).resultCode).toBe(
      200
    );
    const again = (await profile(KILELE)).documents.find((row) => row.id === doc.id)!;
    expect(
      (await review({ decision: "REJECTED", reason: "Blurred", updated_at: again.updated_at }))
        .resultCode
    ).toBe(422);
  });

  it("needs psp.kyb.review to review or check", async () => {
    const doc = (await profile(KILELE)).documents.find((row) => row.status === "UPLOADED")!;
    const reply = await call(
      "samuel.kariuki",
      "POST",
      `/merchants/${KILELE}/documents/${doc.id}/review`,
      "/merchants/:id/documents/:docId/review",
      {
        body: { decision: "ACCEPTED", updated_at: doc.updated_at },
      }
    );
    expect(reply.resultCode).toBe(403);
  });

  it("records checks with exactly one subject of this merchant; manual ones need a result and a note", async () => {
    const check = (body: Record<string, unknown>) =>
      call("brian.otieno", "POST", `/merchants/${KILELE}/checks`, "/merchants/:id/checks", {
        body,
      });
    expect(
      (await check({ subject_type: "ORGANISATION", subject_id: KILELE, mode: "RUN" })).resultCode
    ).toBe(201);
    expect(
      (await check({ subject_type: "ORGANISATION", subject_id: ACME, mode: "RUN" })).resultCode
    ).toBe(404);
    expect(
      (
        await check({
          subject_type: "ORGANISATION",
          subject_id: KILELE,
          mode: "MANUAL",
          result: "PASS",
        })
      ).resultCode
    ).toBe(422);
    expect(
      (
        await check({
          subject_type: "ORGANISATION",
          subject_id: KILELE,
          mode: "MANUAL",
          result: "PASS",
          note: "Checked at the registry counter",
        })
      ).resultCode
    ).toBe(201);
  });
});

describe("KYB decision (ONB-05)", () => {
  const decide = (as: string, merchant: number, body: Record<string, unknown>) =>
    call(as, "POST", `/merchants/${merchant}/kyb`, "/merchants/:id/kyb", { body });

  it("never lets the person who captured a merchant approve it", async () => {
    const { updated_at } = await profile(ZAWADI);
    expect(
      await decide("achieng.odera", ZAWADI, { decision: "APPROVE", updated_at })
    ).toMatchObject({
      resultCode: 403,
      errorCode: "KYB_MAKER_CHECKER",
    });
    expect(
      (await decide("kevin.mutua", ZAWADI, { decision: "APPROVE", updated_at })).resultCode
    ).toBe(200);
    const approved = await profile(ZAWADI);
    expect(approved).toMatchObject({ kyb_status: "ACTIVE", status: "ACTIVE", stage: "APPROVED" });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({
      action: "KYB_APPROVED",
      user_account_id: idOf("kevin.mutua"),
    });
  });

  it("blocks approval while a document is unreviewed or a subject's latest check isn't a pass", async () => {
    const { updated_at } = await profile(KILELE);
    const blocked = await decide("achieng.odera", KILELE, { decision: "APPROVE", updated_at });
    expect(blocked).toMatchObject({ resultCode: 422, errorCode: "KYB_BLOCKED" });
    expect(blocked.errors!.map((error) => error.field).sort()).toEqual(["checks", "documents"]);

    const doc = (await profile(KILELE)).documents.find((row) => row.status === "UPLOADED")!;
    await call(
      "brian.otieno",
      "POST",
      `/merchants/${KILELE}/documents/${doc.id}/review`,
      "/merchants/:id/documents/:docId/review",
      {
        body: { decision: "ACCEPTED", updated_at: doc.updated_at },
      }
    );
    await call("brian.otieno", "POST", `/merchants/${KILELE}/checks`, "/merchants/:id/checks", {
      body: {
        subject_type: "ORGANISATION",
        subject_id: KILELE,
        mode: "MANUAL",
        result: "PASS",
        note: "Registry confirmed by phone",
      },
    });
    const fresh = await profile(KILELE);
    expect(
      (await decide("achieng.odera", KILELE, { decision: "APPROVE", updated_at: fresh.updated_at }))
        .resultCode
    ).toBe(200);
  });

  it("needs a reason to reject, only decides pending merchants, and needs psp.kyb.approve", async () => {
    const { updated_at } = await profile(KILELE);
    expect(
      (await decide("achieng.odera", KILELE, { decision: "REJECT", updated_at })).resultCode
    ).toBe(422);
    expect(
      (
        await decide("achieng.odera", KILELE, {
          decision: "REJECT",
          reason: "Registry mismatch",
          updated_at,
        })
      ).resultCode
    ).toBe(200);
    expect((await profile(KILELE)).stage).toBe("KYB_REJECTED");
    const simba = await profile(SIMBA);
    expect(
      (await decide("achieng.odera", SIMBA, { decision: "APPROVE", updated_at: simba.updated_at }))
        .resultCode
    ).toBe(422);
    expect(
      // The COO reads merchants but makes no KYB decision.
      (await decide("faith.njeri", TAUSI, { decision: "APPROVE", updated_at })).resultCode
    ).toBe(403);
  });
});

describe("PSP features (ONB-06)", () => {
  const feature = (as: string, merchant: number, body: Record<string, unknown>) =>
    call(as, "POST", `/merchants/${merchant}/features`, "/merchants/:id/features", { body });

  it("only switches features on for a KYB-approved, active merchant", async () => {
    expect(
      await feature("achieng.odera", TAUSI, { feature: "COLLECTION", action: "ENABLE" })
    ).toMatchObject({
      resultCode: 422,
      errorCode: "FEATURE_NOT_ALLOWED",
    });
    expect(
      (
        await feature("faith.njeri", ACME, {
          feature: "COLLECTION",
          action: "SUSPEND",
          reason: "x",
        })
      ).resultCode
    ).toBe(403);
  });

  it("waits for the service to sync a new feature, then moves the merchant to configuring", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-12T08:00:00Z"));
    const { updated_at } = await profile(ZAWADI);
    await call("kevin.mutua", "POST", `/merchants/${ZAWADI}/kyb`, "/merchants/:id/kyb", {
      body: { decision: "APPROVE", updated_at },
    });
    expect(
      (await feature("achieng.odera", ZAWADI, { feature: "PAYOUT", action: "ENABLE" })).resultCode
    ).toBe(200);
    expect((await profile(ZAWADI)).features).toEqual([
      expect.objectContaining({ feature: "PAYOUT", status: "ACTIVE", synced: false }),
    ]);
    expect(
      (await feature("achieng.odera", ZAWADI, { feature: "PAYOUT", action: "ENABLE" })).errorCode
    ).toBe("DUPLICATE");
    vi.setSystemTime(new Date("2026-11-12T08:00:05Z"));
    const synced = await profile(ZAWADI);
    expect(synced.features[0].synced).toBe(true);
    expect(synced.stage).toBe("CONFIGURING");
  });

  it("suspends and reactivates with a reason; every feature suspended makes the merchant suspended", async () => {
    expect(
      (await feature("achieng.odera", JUA_KALI, { feature: "COLLECTION", action: "SUSPEND" }))
        .resultCode
    ).toBe(422);
    expect(
      (
        await feature("achieng.odera", JUA_KALI, {
          feature: "COLLECTION",
          action: "SUSPEND",
          reason: "Chargeback review",
        })
      ).resultCode
    ).toBe(200);
    expect((await profile(JUA_KALI)).effective_status).toBe("SUSPENDED");
    expect(
      (
        await feature("achieng.odera", JUA_KALI, {
          feature: "COLLECTION",
          action: "REACTIVATE",
          reason: "Review closed",
        })
      ).resultCode
    ).toBe(200);
    expect((await profile(JUA_KALI)).effective_status).toBe("ACTIVE");
  });
});

describe("merchant history (X-05)", () => {
  it("is readable with psp.merchant.view, without the audit code", async () => {
    const reply = await call("brian.otieno", "GET", "/audit-logs", "/audit-logs", {
      query: { entity_type: "organisation", entity_id: String(ZAWADI) },
    });
    expect(reply.resultCode).toBe(200);
  });
});

describe("sorting and totals for the stat tiles (CREAW lists)", () => {
  it("sorts merchants by trading name and refuses a field it doesn't sort by", async () => {
    const reply = await call("brian.otieno", "GET", "/merchants", "/merchants", {
      query: { sort: "trading_name:asc", pageSize: "100" },
    });
    const names = (reply.data as { items: { trading_name: string }[] }).items.map(
      (row) => row.trading_name
    );
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(
      (
        await call("brian.otieno", "GET", "/merchants", "/merchants", {
          query: { sort: "tax_number:asc" },
        })
      ).resultCode
    ).toBe(422);
  });

  it("counts merchants by stage over the whole list, whatever the filter", async () => {
    const reply = await call("brian.otieno", "GET", "/merchants", "/merchants", {
      query: { stage: "LIVE" },
    });
    const data = reply.data as { totals: Record<string, number>; totalItems: number };
    expect(data.totals.LIVE).toBe(data.totalItems);
    expect(Object.values(data.totals).reduce((a, b) => a + b, 0)).toBeGreaterThan(data.totalItems);
  });
});
