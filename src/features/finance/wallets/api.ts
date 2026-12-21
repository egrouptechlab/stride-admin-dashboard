import "server-only";
import { z } from "zod";
import type { ApiClient } from "@/lib/api/client";
import { withFinanceServiceApi } from "@/lib/api/finance-service";
import type { ApiRouteTemplate } from "@/lib/api/transport";
import { envelope, read, type ServiceRead } from "@/features/collections/service/api";
import { refusal, type RefundWrite } from "../refunds-api";
import {
  approveResultSchema,
  platformPaymentSchema,
  type ProposePlatformPaymentBody,
} from "../platform-payments-api";
import type { PlatformPayment } from "../platform-payments";
import { periodParams } from "../service/model";
import type {
  Wallet,
  WalletAllocation,
  WalletBalance,
  WalletPage,
  WalletStatement,
  WalletStatementQuery,
  WalletStatus,
} from "./model";

/*
 * finance-service's department wallet routes (`/wallets/**`). Finance accepts only Identity's
 * signed grants for these (a Finance-team user), so every call carries the signed-in user's
 * session token and the transport exchanges it at Identity (lib/api/finance-service.ts). The
 * actor is whoever Identity signs, never an input. The routes answer 404 while Finance has
 * wallets switched off.
 */

const LABEL = "wallets";

const walletSchema = z.object({
  walletId: z.string(),
  ownerId: z.string(),
  currency: z.string(),
  purposeCode: z.string(),
  displayName: z.string(),
  status: z.string(),
  statusDescription: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  createdAt: z.string(),
}) satisfies z.ZodType<unknown>;

const balanceSchema = z.object({
  walletId: z.string(),
  currency: z.string(),
  available: z.string(),
  reserved: z.string(),
  balanceAsOf: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
});

const allocationSchema = z.object({
  allocationId: z.string(),
  walletId: z.string(),
  kind: z.string(),
  status: z.string(),
  reference: z.string(),
  amount: z.string(),
  currency: z.string(),
  reason: z.string(),
  proposedBy: z
    .number()
    .nullish()
    .transform((value) => value ?? null),
  approvedBy: z
    .number()
    .nullish()
    .transform((value) => value ?? null),
  rejectedBy: z
    .number()
    .nullish()
    .transform((value) => value ?? null),
  rejectionReason: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  createdAt: z.string(),
  decidedAt: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
});

const nullable = <T extends z.ZodType>(value: T) =>
  value.nullish().transform((found) => found ?? null);

const statementLineSchema = z.object({
  movementId: z.number(),
  movementType: z.string(),
  effectiveAt: z.string(),
  amount: z.string(),
  availableAfter: z.string(),
  reservedAfter: z.string(),
  allocationId: nullable(z.string()),
  paymentId: nullable(z.string()),
  reference: nullable(z.string()),
  payoutId: nullable(z.string()),
  actorId: nullable(z.number()),
});

const page = <T extends z.ZodType>(row: T) =>
  z.object({
    records: z.array(row),
    pageNumber: z.number(),
    pageSize: z.number(),
    totalRecords: z.number(),
    totalPages: z.number(),
  });

const statementSchema = z.object({
  walletId: z.string(),
  currency: z.string(),
  from: z.string(),
  to: z.string(),
  openingAvailable: z.string(),
  openingReserved: z.string(),
  closingAvailable: z.string(),
  closingReserved: z.string(),
  lines: page(statementLineSchema),
});

export type WalletListQuery = {
  status?: WalletStatus;
  currency?: string;
  /** The department's reference. */
  ownerId?: string;
  purposeCode?: string;
  page: number;
  pageSize: number;
};

export type OpenWalletBody = {
  departmentId: string;
  currency: string;
  purposeCode: string;
  displayName: string;
};

/** The body of an allocation or a return: `reference` is the idempotency key for the wallet. */
export type AllocationBody = {
  reference: string;
  amount: string;
  currency: string;
  reason: string;
};

export type WalletApproveResult = z.infer<typeof approveResultSchema>;

/** Wallet calls bound to a client and the signed-in user's session token. */
export function createWalletsApi(client: ApiClient, token: string) {
  const get = <T>(
    routeTemplate: ApiRouteTemplate,
    path: string,
    schema: z.ZodType<T>,
    query?: Record<string, string | number>
  ): Promise<ServiceRead<T>> =>
    read(`GET ${routeTemplate}`, async () => {
      const reply = await client.request(
        { method: "GET", path, routeTemplate, token, query },
        envelope(schema)
      );
      return reply.payload as T;
    });

  const post = async <T>(
    routeTemplate: ApiRouteTemplate,
    path: string,
    body: Record<string, unknown>,
    schema: z.ZodType<T>
  ): Promise<RefundWrite<T>> => {
    try {
      const reply = await client.request(
        { method: "POST", path, routeTemplate, token, body },
        envelope(schema)
      );
      return { ok: true, data: reply.payload };
    } catch (error) {
      return refusal(error, routeTemplate, LABEL);
    }
  };

  const at = (walletId: string) => `/wallets/${encodeURIComponent(walletId)}`;

  return {
    list: (query: WalletListQuery): Promise<ServiceRead<WalletPage<Wallet>>> =>
      get("/wallets", "/wallets", page(walletSchema), {
        // The service counts pages from 0.
        page: query.page - 1,
        size: query.pageSize,
        ...(query.status ? { status: query.status } : {}),
        ...(query.currency ? { currency: query.currency } : {}),
        ...(query.ownerId ? { ownerId: query.ownerId } : {}),
        ...(query.purposeCode ? { purposeCode: query.purposeCode } : {}),
      }),
    wallet: (walletId: string): Promise<ServiceRead<Wallet>> =>
      get("/wallets/:walletId", at(walletId), walletSchema),
    balance: (walletId: string): Promise<ServiceRead<WalletBalance>> =>
      get("/wallets/:walletId/balance", `${at(walletId)}/balance`, balanceSchema),
    /** The wallet's budget movements for EAT days (sent as UTC instants), oldest first. */
    statement: (query: WalletStatementQuery): Promise<ServiceRead<WalletStatement>> =>
      get("/wallets/:walletId/statement", `${at(query.walletId)}/statement`, statementSchema, {
        ...periodParams(query),
        page: query.page - 1,
        size: query.pageSize,
      }),
    allocations: (
      walletId: string,
      query: { kind?: string; status?: string; page: number; pageSize: number }
    ): Promise<ServiceRead<WalletPage<WalletAllocation>>> =>
      get("/wallets/:walletId/allocations", `${at(walletId)}/allocations`, page(allocationSchema), {
        page: query.page - 1,
        size: query.pageSize,
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.status ? { status: query.status } : {}),
      }),
    payments: (
      walletId: string,
      query: { status?: string; page: number; pageSize: number }
    ): Promise<ServiceRead<WalletPage<PlatformPayment>>> =>
      get("/wallets/:walletId/payments", `${at(walletId)}/payments`, page(platformPaymentSchema), {
        page: query.page - 1,
        size: query.pageSize,
        ...(query.status ? { status: query.status } : {}),
      }),

    open: (body: OpenWalletBody) => post("/wallets", "/wallets", body, walletSchema),
    changeStatus: (walletId: string, change: "suspend" | "activate" | "close", reason: string) =>
      post(`/wallets/:walletId/${change}`, `${at(walletId)}/${change}`, { reason }, walletSchema),
    proposeAllocation: (walletId: string, body: AllocationBody) =>
      post("/wallets/:walletId/allocations", `${at(walletId)}/allocations`, body, allocationSchema),
    decideAllocation: (walletId: string, allocationId: string, reason?: string) =>
      post(
        reason === undefined
          ? "/wallets/:walletId/allocations/:allocationId/approve"
          : "/wallets/:walletId/allocations/:allocationId/reject",
        `${at(walletId)}/allocations/${encodeURIComponent(allocationId)}/${reason === undefined ? "approve" : "reject"}`,
        reason === undefined ? {} : { reason },
        allocationSchema
      ),
    returnBudget: (walletId: string, body: AllocationBody) =>
      post(
        "/wallets/:walletId/allocation-returns",
        `${at(walletId)}/allocation-returns`,
        body,
        allocationSchema
      ),
    proposePayment: (walletId: string, body: ProposePlatformPaymentBody) =>
      post("/wallets/:walletId/payments", `${at(walletId)}/payments`, body, platformPaymentSchema),
    approvePayment: (walletId: string, paymentId: string) =>
      post(
        "/wallets/:walletId/payments/:paymentId/approve",
        `${at(walletId)}/payments/${encodeURIComponent(paymentId)}/approve`,
        {},
        approveResultSchema
      ),
    rejectPayment: (walletId: string, paymentId: string, reason: string) =>
      post(
        "/wallets/:walletId/payments/:paymentId/reject",
        `${at(walletId)}/payments/${encodeURIComponent(paymentId)}/reject`,
        { reason },
        platformPaymentSchema
      ),
  };
}

export type WalletsApi = ReturnType<typeof createWalletsApi>;

export const walletsApi = () => withFinanceServiceApi(createWalletsApi);
