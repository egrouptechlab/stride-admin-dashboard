import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { formatAmount, rowMessage, rowTime, type LookupRow } from "../model";
import { RecordFields, showTime, statusBadge } from "./parts";
import { RECORD_HREF } from "./service-register";

/**
 * One payment request or C2B receipt as collection-service returns it: the headline figures, every
 * field the service sent, and the response itself. Nothing the service doesn't send is shown.
 */
export function ServiceRecord({ item, body }: { item: LookupRow; body: string }) {
  const message = rowMessage(item);
  const linked =
    item.source === "receipts" && item.row.paymentRequestPublicId
      ? item.row.paymentRequestPublicId
      : null;
  return (
    <div className="flex flex-col gap-5">
      <section
        aria-label="Summary"
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-psp-line surface-card px-5 py-4"
      >
        {statusBadge(item.source, item.row.status)}
        <span className="figures text-figure font-bold text-psp-ink">
          {formatAmount(item.row.amount)}
        </span>
        <span className="text-body text-psp-body">{showTime(rowTime(item))}</span>
        {message && <span className="text-body font-semibold text-psp-ink">{message}</span>}
        {linked && (
          <Link
            href={RECORD_HREF.requests(linked)}
            className="text-body font-semibold text-primary hover:underline"
          >
            Open its payment request
          </Link>
        )}
      </section>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Fields" note="In the service's own names; times in EAT with the value sent">
          <RecordFields item={item} />
        </Panel>
        <Panel title="Response" note="As collection-service sent it; amounts as exact strings">
          <pre className="max-h-[70vh] overflow-auto rounded-xl border border-psp-line bg-psp-canvas p-4 font-mono text-caption text-psp-ink">
            {body}
          </pre>
        </Panel>
      </div>
    </div>
  );
}
