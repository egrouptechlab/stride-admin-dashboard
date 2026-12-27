"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { ExportButton } from "@/components/ui/export-button";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceRead } from "@/features/collections/service/api";
import { STATUS_LOOKS } from "@/features/collections/service/model";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  merchantCollectionsHref,
  MERCHANT_RECEIPT_STATUSES,
  type MerchantCollectionAccount,
  type MerchantReceiptPage,
  type MerchantReceiptQuery,
  type MerchantService,
} from "../model";
import { exportMerchantCollectionsAction } from "../export-actions";
import { searchMerchantCollectionsAction } from "../actions";
import { receiptColumns } from "./receipt-table";
import { RequestPushButton } from "./request-push-dialog";

/**
 * The Collections tab's full history (MER-03), laid out like the rest of the module: the toolbar
 * (a transaction-code search, a mobile-number filter, status, Columns and Export), the table on a
 * plain white card with sortable columns and a ⋮ menu per row, pagination underneath. Status, the
 * transaction code, page and page size all carry in the URL and can be shared; the mobile number
 * does not (rule 2 keeps a phone search out of the URL) and is read through
 * `searchMerchantCollectionsAction` instead, re-asked as its own filters change.
 */
export function MerchantCollectionsView({
  query,
  page,
  canRequestPush,
  pushServices,
  pushAccounts,
}: {
  query: MerchantReceiptQuery;
  page: ServiceRead<MerchantReceiptPage>;
  canRequestPush: boolean;
  pushServices: MerchantService[];
  pushAccounts: MerchantCollectionAccount[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const columns = useColumnChoice("merchant-collections", receiptColumns);
  const [reference, setReference] = useState(query.providerTransactionId);
  const [msisdn, setMsisdn] = useState("");
  const [phonePage, setPhonePage] = useState(1);
  const [phoneResult, setPhoneResult] = useState<ServiceRead<MerchantReceiptPage> | null>(null);
  const searching = Boolean(msisdn.trim());
  const shown = searching && phoneResult ? phoneResult : page;
  const sorted = useClientSort(shown.ok ? shown.data.records : [], columns.visible);
  const filtered = Boolean(query.status || query.providerTransactionId || searching);

  const go = (change: Partial<MerchantReceiptQuery>) =>
    startTransition(() =>
      router.replace(merchantCollectionsHref({ ...query, page: 1, ...change }))
    );

  // A new phone number, or a change to the filters it combines with, starts again from page 1.
  const changeMsisdn = (value: string) => {
    setMsisdn(value);
    setPhonePage(1);
    if (!value.trim()) setPhoneResult(null);
  };
  const changeStatus = (value: string) => {
    setPhonePage(1);
    go({ status: value });
  };
  const changeSize = (size: PageSize) => {
    setPhonePage(1);
    go({ page: 1, size });
  };

  // The transaction-code search applies once typing pauses; the service does the matching.
  const typingReference = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (reference === query.providerTransactionId) return;
    if (typingReference.current) clearTimeout(typingReference.current);
    typingReference.current = setTimeout(() => {
      setPhonePage(1);
      go({ providerTransactionId: reference.trim() });
    }, 450);
    return () => {
      if (typingReference.current) clearTimeout(typingReference.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  // The mobile-number search applies once typing pauses, re-asked whenever it or another filter
  // changes; never read from the URL (rule 2).
  const typingPhone = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const value = msisdn.trim();
    if (!value) return;
    if (typingPhone.current) clearTimeout(typingPhone.current);
    typingPhone.current = setTimeout(() => {
      startTransition(async () => {
        setPhoneResult(
          await searchMerchantCollectionsAction({
            msisdn: value,
            status: query.status,
            providerTransactionId: query.providerTransactionId,
            page: phonePage,
            size: query.size,
          })
        );
      });
    }, 450);
    return () => {
      if (typingPhone.current) clearTimeout(typingPhone.current);
    };
  }, [msisdn, phonePage, query.status, query.providerTransactionId, query.size]);

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        search={{
          value: reference,
          onChange: setReference,
          label: "Find a payment by the provider's transaction ID",
          placeholder: "Transaction code",
        }}
        filters={
          <>
            <FilterSelect label="Status" value={query.status} onChange={changeStatus}>
              <option value="">Any status</option>
              {MERCHANT_RECEIPT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLook(STATUS_LOOKS.receipts, status).label}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Payer phone number"
              inputMode="tel"
              placeholder="Mobile number"
              value={msisdn}
              onChange={changeMsisdn}
              className="w-44"
            />
          </>
        }
        actions={
          <>
            {columns.menu}
            <ExportButton exportAction={() => exportMerchantCollectionsAction(query)} iconOnly />
            {canRequestPush && (
              <RequestPushButton services={pushServices} accounts={pushAccounts} />
            )}
          </>
        }
      />

      {!shown.ok && <ServiceErrorNotice error={shown.error} />}

      <section
        aria-label="Collections"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={columns.visible}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => row.publicId}
          label="Collections"
          error={!shown.ok ? "The payments could not be loaded." : undefined}
          filtered={filtered}
          empty={{
            title: "No payments received yet",
          }}
          onRowOpen={(row) => router.push(`/merchant/collections/${row.publicId}`)}
          rowOpenLabel={(row) =>
            `Open payment ${row.merchantBillRef ?? row.referenceCode ?? row.publicId}`
          }
          rowActions={(row) => (
            <RowActions
              label={row.merchantBillRef ?? row.referenceCode ?? row.publicId}
              actions={[
                {
                  label: "Open payment",
                  icon: ExternalLink,
                  onSelect: () => router.push(`/merchant/collections/${row.publicId}`),
                },
                {
                  label: "Copy public ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.publicId),
                },
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {shown.ok && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={searching ? phonePage : query.page}
              pageSize={query.size as PageSize}
              totalItems={shown.data.totalRecords}
              onPageChange={(to) => (searching ? setPhonePage(to) : go({ page: to }))}
              onPageSizeChange={changeSize}
            />
          </div>
        )}
      </section>
    </div>
  );
}
