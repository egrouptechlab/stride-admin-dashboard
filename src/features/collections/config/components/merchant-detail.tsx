"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  BadgePercent,
  Hash,
  Landmark,
  Link2,
  Pencil,
  Plus,
  Power,
  Receipt,
  Settings2,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import type { DataColumn } from "@/components/data-table/data-table";
import { RowActions } from "@/components/data-table/row-actions";
import { textSortValue } from "@/components/data-table/sorting";
import { Button } from "@/components/ui/button";
import { FormBanner } from "@/components/ui/form-banner";
import { statusLook } from "@/lib/status";
import type { ServiceRead } from "../../service/api";
import { ServiceErrorNotice, showTime } from "../../service/components/parts";
import { formatAmount, formatCount } from "../../service/model";
import {
  assignChargeAction,
  createServiceAction,
  createWebhookAction,
  linkPaybillAction,
  saveMerchantSettingsAction,
  setLinkStatusAction,
  updateServiceAction,
  updateWebhookAction,
} from "../actions";
import {
  DEFAULT_EVENT_GROUP,
  DEFAULT_PAYOUT_EVENT_GROUP,
  IDENTITY_STATUS_LOOKS,
  ON_OFF_LOOKS,
  PAID_BY,
  PAID_BY_LABELS,
  paybillLabel,
  type ConfigMerchant,
  type MerchantService,
  type Paybill,
  type PaybillLink,
  type ServiceCharge,
  type WebhookEndpoint,
} from "../model";
import {
  CheckboxField,
  FormDialog,
  SelectField,
  Status,
  StatusFields,
  TextField,
  checked,
  idOf,
  textOf,
} from "./form-kit";
import { dateColumns } from "./columns";
import { LocalList, optionsOf, type LocalFilter } from "./list-kit";
import { useConfigService } from "./config-service";

export type ServiceWithCharges = MerchantService & { charges: ServiceRead<ServiceCharge[]> };

/** What the forms pick from: names for ids, and the choices a select offers. */
export interface MerchantOptions {
  chargeTypes: { id: number; code: string; name: string | null; status: string }[];
  feePlans: {
    id: number;
    code: string;
    name: string;
    currencyCode: string | null;
    status: string;
  }[];
  paybills: Paybill[];
}

type Dialog =
  | { kind: "settings" }
  | { kind: "service"; service: MerchantService | null }
  | { kind: "charge"; service: MerchantService }
  | { kind: "link" }
  | { kind: "linkStatus"; link: PaybillLink }
  | { kind: "webhook"; endpoint: WebhookEndpoint | null }
  | null;

/**
 * One merchant's configuration in collection-service: its code and MCC, the services it collects
 * for with the charges in force on each, the paybills it collects through, and where its webhooks
 * go. Under Payouts the same page reads payout-service: services are read-only there (with their
 * daily limit and approval threshold) and there are no paybills (`links` is null). Identity's
 * fields show read-only: onboarding and identity own them.
 */
export function MerchantDetail({
  merchant,
  services,
  links,
  webhooks,
  options,
  can,
}: {
  merchant: ConfigMerchant;
  services: ServiceRead<ServiceWithCharges[]>;
  /** collection-service only; null under Payouts. */
  links: ServiceRead<PaybillLink[]> | null;
  webhooks: ServiceRead<WebhookEndpoint[]>;
  options: MerchantOptions;
  can: { edit: boolean; fees: boolean; paybills: boolean };
}) {
  const config = useConfigService();
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState("");
  const close = () => setDialog(null);
  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    router.refresh();
  };
  const merchantId = merchant.id;
  const { payout } = config;
  // payout-service's merchant services are read-only: onboarding sets them up.
  const editServices = can.edit && !payout;
  const eventGroup = payout ? DEFAULT_PAYOUT_EVENT_GROUP : DEFAULT_EVENT_GROUP;

  const chargeCode = new Map(options.chargeTypes.map((item) => [item.id, item.code]));
  const planCode = new Map(options.feePlans.map((item) => [item.id, item.code]));
  const active = (status: string) => status === "ACTIVE";
  const of = <T,>(read: ServiceRead<T[]>, keep: (item: T) => boolean) =>
    read.ok
      ? `${formatCount(read.data.filter(keep).length)} of ${formatCount(read.data.length)}`
      : "—";

  const serviceColumns: DataColumn<ServiceWithCharges>[] = [
    {
      id: "code",
      header: "Service",
      cell: (service) => (
        <span className="font-mono text-note font-semibold text-psp-ink">
          {service.serviceCode}
        </span>
      ),
      sortValue: (service) => textSortValue(service.serviceCode),
    },
    {
      id: "limits",
      header: "Amount limits",
      className: "figures whitespace-nowrap text-right",
      cell: limits,
      sortValue: (service) => Number(service.maxAmount),
    },
    ...(payout
      ? [
          {
            id: "daily",
            header: "Daily limit",
            className: "figures whitespace-nowrap text-right",
            cell: (service: ServiceWithCharges) =>
              service.dailyLimit ? formatAmount(service.dailyLimit) : "No limit",
            sortValue: (service: ServiceWithCharges) =>
              service.dailyLimit ? Number(service.dailyLimit) : null,
          },
          {
            id: "approval",
            header: "Needs approval from",
            className: "figures whitespace-nowrap text-right",
            cell: (service: ServiceWithCharges) =>
              service.approvalThreshold ? (
                formatAmount(service.approvalThreshold)
              ) : (
                <span className="text-psp-muted">No approval step</span>
              ),
            sortValue: (service: ServiceWithCharges) =>
              service.approvalThreshold ? Number(service.approvalThreshold) : null,
          },
        ]
      : [
          {
            id: "sms",
            header: "Customer SMS",
            cell: (service: ServiceWithCharges) => (service.notifyCustomer ? "Sent" : "Not sent"),
            sortValue: (service: ServiceWithCharges) => service.notifyCustomer,
          },
        ]),
    {
      id: "charges",
      header: "Charges in force",
      cell: (service) =>
        !service.charges.ok ? (
          <span className="text-note text-psp-danger">
            Couldn&apos;t read charges: {service.charges.error.message}
          </span>
        ) : service.charges.data.length === 0 ? (
          <span className="text-note text-psp-muted">None</span>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {service.charges.data.map((charge) => (
              <li key={charge.id} className="text-note">
                <span className="font-mono font-semibold text-psp-ink">
                  {chargeCode.get(charge.chargeTypeId) ?? `Charge type ${charge.chargeTypeId}`}
                </span>{" "}
                on{" "}
                <span className="font-mono">
                  {planCode.get(charge.feePlanId) ?? `plan ${charge.feePlanId}`}
                </span>
                , paid by {PAID_BY_LABELS[charge.paidBy] ?? charge.paidBy}
                <span className="block text-caption text-psp-muted">
                  From {config.showTime(charge.effectiveFrom)}
                  {charge.effectiveTo ? ` to ${config.showTime(charge.effectiveTo)}` : ", no end"}
                </span>
              </li>
            ))}
          </ul>
        ),
      sortValue: (service) => (service.charges.ok ? service.charges.data.length : -1),
    },
    {
      id: "status",
      header: "Status",
      cell: (service) => (
        <span className="flex flex-col items-start gap-0.5">
          <Status value={service.status} />
          {service.statusDescription && (
            <span className="text-caption text-psp-muted">{service.statusDescription}</span>
          )}
        </span>
      ),
      sortValue: (service) => service.status,
    },
    ...dateColumns<ServiceWithCharges>(
      (service) => service.createdAt,
      (service) => service.updatedAt
    ),
  ];

  const linkColumns: DataColumn<PaybillLink>[] = [
    {
      id: "paybill",
      header: "Paybill",
      cell: (link) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-mono text-note font-semibold text-psp-ink">
            {paybillLabel(link)}
          </span>
          <span className="truncate text-caption text-psp-muted">{link.accountName ?? "—"}</span>
        </span>
      ),
      sortValue: (link) => textSortValue(paybillLabel(link)),
    },
    {
      id: "currency",
      header: "Currency",
      cell: (link) => link.currencyCode ?? "—",
      sortValue: (link) => textSortValue(link.currencyCode),
    },
    {
      id: "paybillStatus",
      header: "Paybill status",
      cell: (link) => (link.accountStatus ? <Status value={link.accountStatus} /> : "—"),
      sortValue: (link) => textSortValue(link.accountStatus),
    },
    {
      id: "status",
      header: "Link status",
      cell: (link) => (
        <span className="flex flex-col items-start gap-0.5">
          <Status value={link.status} />
          {link.statusDescription && (
            <span className="text-caption text-psp-muted">{link.statusDescription}</span>
          )}
        </span>
      ),
      sortValue: (link) => link.status,
    },
    ...dateColumns<PaybillLink>(
      (link) => link.createdAt,
      (link) => link.updatedAt
    ),
  ];

  const webhookColumns: DataColumn<WebhookEndpoint>[] = [
    {
      id: "group",
      header: "Event group",
      cell: (endpoint) => (
        <span className="font-mono text-note font-semibold text-psp-ink">
          {endpoint.eventGroup}
        </span>
      ),
      sortValue: (endpoint) => textSortValue(endpoint.eventGroup),
    },
    {
      id: "url",
      header: "Address",
      cell: (endpoint) => <span className="break-all font-mono text-note">{endpoint.url}</span>,
      sortValue: (endpoint) => textSortValue(endpoint.url),
    },
    {
      id: "status",
      header: "Status",
      cell: (endpoint) => <Status value={endpoint.status} />,
      sortValue: (endpoint) => endpoint.status,
    },
    ...dateColumns<WebhookEndpoint>(
      (endpoint) => endpoint.createdAt,
      (endpoint) => endpoint.updatedAt
    ),
  ];

  const statusFilter = <T,>(rows: readonly T[], value: (row: T) => string): LocalFilter<T> => ({
    id: "status",
    label: "Status",
    options: optionsOf(rows, value, (status) => statusLook(ON_OFF_LOOKS, status).label),
    value,
  });

  return (
    <div className="flex flex-col gap-4">
      <FormBanner tone="success">{notice}</FormBanner>
      {merchant.deleted && (
        <p role="status" className="rounded-xl bg-psp-warning-soft px-4 py-3 text-body">
          This merchant is deleted in {config.label}. Its services and links can&apos;t be read or
          changed.
        </p>
      )}

      <section
        aria-label="Merchant"
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-psp-line surface-card px-5 py-4"
      >
        <Status value={merchant.identityStatus} looks={IDENTITY_STATUS_LOOKS} />
        {payout && merchant.system && (
          <span className="rounded-full bg-psp-info-soft px-2.5 py-0.5 text-note font-medium text-psp-ink">
            System merchant
          </span>
        )}
        <span className="text-body text-psp-body">{merchant.countryName ?? "No country"}</span>
        {merchant.email && <span className="text-body text-psp-body">{merchant.email}</span>}
        <span className="text-note text-psp-muted">
          Organisation {merchant.organisationId} · settings changed {showTime(merchant.updatedAt)} ·
          name, email, country and status are managed in onboarding
        </span>
        {can.edit && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => setDialog({ kind: "settings" })}
          >
            <Pencil aria-hidden="true" />
            Edit code and MCC
          </Button>
        )}
      </section>

      <PeriodStatement
        label="Merchant figures"
        figures={[
          {
            id: "code",
            icon: Hash,
            hue: "blue",
            label: "Merchant code",
            value: merchant.merchantCode ?? "Not set",
            note: merchant.industryMcc ? `Industry MCC ${merchant.industryMcc}` : "No MCC set",
            warn: !merchant.merchantCode,
          },
          {
            id: "services",
            icon: Receipt,
            hue: "teal",
            label: "Active services",
            value: of(services, (service) => active(service.status)),
            note: services.ok
              ? payout
                ? "What payouts name"
                : "What payment requests name"
              : "Unavailable",
            warn: !services.ok,
          },
          links
            ? {
                id: "links",
                icon: Landmark,
                hue: "violet",
                label: "Active paybill links",
                value: of(links, (link) => active(link.status)),
                note:
                  links.ok && !links.data.some((link) => active(link.status))
                    ? "Can't collect without one"
                    : "Payments route through these",
                warn: !links.ok || !links.data.some((link) => active(link.status)),
              }
            : {
                id: "approval",
                icon: ShieldCheck,
                hue: "violet",
                label: "Services with an approval step",
                value: of(services, (service) => service.approvalThreshold != null),
                note: "Larger payouts wait for a checker",
              },
          {
            id: "webhooks",
            icon: Webhook,
            hue: "orange",
            label: "Active webhooks",
            value: of(webhooks, (endpoint) => active(endpoint.status)),
            note: webhooks.ok ? "One per event group" : "Unavailable",
            warn: !webhooks.ok,
          },
        ]}
      />

      <Block
        title="Services"
        note={
          payout
            ? "What the merchant pays out through; each payout names one by its code. Set up in onboarding, so read-only here. Charges shown are those in force now."
            : "What the merchant collects for; payment requests name one by its code. Charges shown are those in force now."
        }
      >
        {!services.ok ? (
          <ServiceErrorNotice error={services.error} />
        ) : (
          <LocalList
            label="Services"
            empty={{
              title: "No services",
              body: payout
                ? "This merchant can't pay out until onboarding sets up a service."
                : "Add one before this merchant can collect.",
            }}
            rows={services.data}
            columns={serviceColumns}
            getRowId={(service) => service.id}
            search={{
              label: "Search services",
              placeholder: "Service code",
              text: (service) => service.serviceCode,
            }}
            filters={[statusFilter(services.data, (service) => service.status)]}
            actions={
              editServices && (
                <Button onClick={() => setDialog({ kind: "service", service: null })}>
                  <Plus aria-hidden="true" />
                  Add a service
                </Button>
              )
            }
            rowActions={
              editServices || can.fees
                ? (service) => (
                    <RowActions
                      label={service.serviceCode}
                      actions={[
                        ...(can.fees
                          ? [
                              {
                                label: "Assign a charge",
                                icon: BadgePercent,
                                onSelect: () => setDialog({ kind: "charge", service }),
                              },
                            ]
                          : []),
                        ...(editServices
                          ? [
                              {
                                label: "Edit",
                                icon: Pencil,
                                onSelect: () => setDialog({ kind: "service", service }),
                              },
                            ]
                          : []),
                      ]}
                    />
                  )
                : undefined
            }
          />
        )}
      </Block>

      {links && (
        <Block
          title="Paybills"
          note="Payments route only through an active link to an active paybill. Links are never deleted; switch one off instead."
        >
          {!links.ok ? (
            <ServiceErrorNotice error={links.error} />
          ) : (
            <LocalList
              label="Paybill links"
              empty={{
                title: "No paybill linked",
                body: "This merchant can’t collect until one is linked.",
              }}
              rows={links.data}
              columns={linkColumns}
              getRowId={(link) => link.id}
              filters={[statusFilter(links.data, (link) => link.status)]}
              actions={
                can.paybills && (
                  <Button onClick={() => setDialog({ kind: "link" })}>
                    <Plus aria-hidden="true" />
                    Link a paybill
                  </Button>
                )
              }
              rowActions={
                can.paybills
                  ? (link) => (
                      <RowActions
                        label={`Paybill ${paybillLabel(link)}`}
                        actions={[
                          {
                            label: "Change status",
                            icon: Power,
                            onSelect: () => setDialog({ kind: "linkStatus", link }),
                          },
                        ]}
                      />
                    )
                  : undefined
              }
            />
          )}
        </Block>
      )}

      <Block
        title="Webhook endpoints"
        note={`Where ${config.label} posts this merchant's events, one address per event group`}
      >
        {!webhooks.ok ? (
          <ServiceErrorNotice error={webhooks.error} />
        ) : (
          <LocalList
            label="Webhook endpoints"
            empty={{ title: "No webhook endpoints", body: "This merchant receives no webhooks." }}
            rows={webhooks.data}
            columns={webhookColumns}
            getRowId={(endpoint) => endpoint.id}
            filters={[statusFilter(webhooks.data, (endpoint) => endpoint.status)]}
            actions={
              can.edit && (
                <Button onClick={() => setDialog({ kind: "webhook", endpoint: null })}>
                  <Plus aria-hidden="true" />
                  Add endpoint
                </Button>
              )
            }
            rowActions={
              can.edit
                ? (endpoint) => (
                    <RowActions
                      label={`${endpoint.eventGroup} endpoint`}
                      actions={[
                        {
                          label: "Edit",
                          icon: Pencil,
                          onSelect: () => setDialog({ kind: "webhook", endpoint }),
                        },
                      ]}
                    />
                  )
                : undefined
            }
          />
        )}
      </Block>

      <FormDialog
        open={dialog?.kind === "settings"}
        onClose={close}
        onDone={done}
        icon={Settings2}
        title={payout ? "Payout settings" : "Collection settings"}
        description="Merchants quote their code in payment references, so change it with care. Both fields are saved together."
        submitLabel="Save settings"
        successMessage="Merchant settings saved"
        submit={(form) =>
          saveMerchantSettingsAction({
            ...config.tag,
            merchantId,
            merchantCode: textOf(form, "merchantCode"),
            industryMcc: textOf(form, "industryMcc"),
            ...(payout && { system: checked(form, "system") }),
          })
        }
      >
        {(errors) => (
          <>
            <TextField
              label="Merchant code"
              name="merchantCode"
              errors={errors}
              defaultValue={merchant.merchantCode}
              required
              mono
              maxLength={8}
              hint="3 to 8 capitals and digits, starting with a letter"
            />
            <TextField
              label="Industry (MCC)"
              name="industryMcc"
              errors={errors}
              defaultValue={merchant.industryMcc}
              required
              inputMode="numeric"
              maxLength={4}
              hint="Four digits, e.g. 5411"
            />
            {payout && (
              <CheckboxField
                label="System merchant"
                name="system"
                defaultChecked={merchant.system}
                hint="Finance's reversals, refunds and platform payments are sent as this merchant. Only one merchant can be the system merchant: untick the current one first."
              />
            )}
          </>
        )}
      </FormDialog>

      <ServiceDialog
        open={dialog?.kind === "service"}
        service={dialog?.kind === "service" ? dialog.service : null}
        merchantId={merchantId}
        onClose={close}
        onDone={done}
      />

      <ChargeDialog
        service={dialog?.kind === "charge" ? dialog.service : null}
        merchantId={merchantId}
        options={options}
        onClose={close}
        onDone={done}
      />

      <FormDialog
        open={dialog?.kind === "link"}
        onClose={close}
        onDone={done}
        icon={Link2}
        title="Link a paybill"
        description="The link starts active. A paybill already linked to this merchant isn't offered."
        submitLabel="Link paybill"
        successMessage="Paybill linked"
        submit={(form) =>
          linkPaybillAction({
            ...config.tag,
            merchantId,
            collectionAccountId: idOf(form, "collectionAccountId"),
          })
        }
      >
        {(errors) => (
          <SelectField
            label="Paybill"
            name="collectionAccountId"
            errors={errors}
            required
            wide
            options={options.paybills
              .filter(
                (paybill) =>
                  !(links?.ok && links.data.some((l) => l.collectionAccountId === paybill.id))
              )
              .map((paybill) => ({
                value: paybill.id,
                label: `${paybillLabel(paybill)} — ${paybill.name}${paybill.status === "ACTIVE" ? "" : ` (${paybill.status.toLowerCase()})`}`,
              }))}
            hint="Register a new paybill under Collections → Paybills"
          />
        )}
      </FormDialog>

      <FormDialog
        open={dialog?.kind === "linkStatus"}
        onClose={close}
        onDone={done}
        icon={Link2}
        title={`Paybill ${dialog?.kind === "linkStatus" ? (dialog.link.shortcode ?? "") : ""}`}
        description="Links are never deleted, since receipts point at them; switch one off instead."
        submitLabel="Save"
        successMessage="Link saved"
        submit={(form) =>
          setLinkStatusAction({
            ...config.tag,
            merchantId,
            linkId: dialog?.kind === "linkStatus" ? dialog.link.id : 0,
            status: textOf(form, "status"),
            statusDescription: textOf(form, "statusDescription"),
          })
        }
      >
        {(errors) =>
          dialog?.kind === "linkStatus" && (
            <StatusFields
              errors={errors}
              status={dialog.link.status}
              note={dialog.link.statusDescription}
            />
          )
        }
      </FormDialog>

      <FormDialog
        open={dialog?.kind === "webhook"}
        onClose={close}
        onDone={done}
        icon={Webhook}
        title={
          dialog?.kind === "webhook" && dialog.endpoint
            ? `Edit ${dialog.endpoint.eventGroup} endpoint`
            : "Add a webhook endpoint"
        }
        description={
          payout
            ? "The address must start with https://. The event group can't change later. The signing secret stays in the vault: give its reference, never the secret."
            : "The address must start with https://. The event group can't change later."
        }
        submitLabel={
          dialog?.kind === "webhook" && dialog.endpoint ? "Save endpoint" : "Add endpoint"
        }
        successMessage="Webhook endpoint saved"
        size="wide"
        submit={(form) => {
          const endpoint = dialog?.kind === "webhook" ? dialog.endpoint : null;
          return endpoint
            ? updateWebhookAction({
                ...config.tag,
                merchantId,
                endpointId: endpoint.id,
                url: textOf(form, "url"),
                status: textOf(form, "status"),
                ...(payout
                  ? { signingSecretRef: textOf(form, "signingSecretRef") || undefined }
                  : {}),
              })
            : createWebhookAction({
                ...config.tag,
                merchantId,
                eventGroup: textOf(form, "eventGroup"),
                url: textOf(form, "url"),
                ...(payout
                  ? { signingSecretRef: textOf(form, "signingSecretRef") || undefined }
                  : {}),
              });
        }}
      >
        {(errors) => {
          const endpoint = dialog?.kind === "webhook" ? dialog.endpoint : null;
          return (
            <>
              {endpoint ? (
                <StatusFields errors={errors} status={endpoint.status} withNote={false} />
              ) : (
                <TextField
                  label="Event group"
                  name="eventGroup"
                  errors={errors}
                  defaultValue={
                    webhooks.ok && webhooks.data.some((e) => e.eventGroup === eventGroup)
                      ? ""
                      : eventGroup
                  }
                  required
                  mono
                  maxLength={40}
                  hint={`One endpoint per group; ${payout ? "payouts are PAYOUTS" : "collections are COLLECTIONS"}`}
                />
              )}
              <TextField
                label="Address"
                name="url"
                type="url"
                errors={errors}
                defaultValue={endpoint?.url}
                required
                wide
                inputMode="url"
                maxLength={500}
                placeholder="https://"
              />
              {payout && (
                <TextField
                  label="Signing secret reference"
                  name="signingSecretRef"
                  errors={errors}
                  wide
                  mono
                  maxLength={200}
                  placeholder="vault://payout/webhooks/…"
                  hint="Where the secret that signs this merchant's webhooks is kept. Leave blank to keep the current one."
                />
              )}
            </>
          );
        }}
      </FormDialog>
    </div>
  );
}

/** A titled list on the merchant's page. */
function Block({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  const id = `${title.toLowerCase().replace(/\W+/g, "-")}-heading`;
  return (
    <section aria-labelledby={id} className="mt-2 flex flex-col gap-2.5">
      <div>
        <h2 id={id} className="font-heading text-title font-bold text-psp-ink">
          {title}
        </h2>
        <p className="text-note text-psp-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

const limits = (service: MerchantService) =>
  `${formatAmount(service.minAmount)} – ${formatAmount(service.maxAmount)}`;

function ServiceDialog({
  open,
  service,
  merchantId,
  onClose,
  onDone,
}: {
  open: boolean;
  service: MerchantService | null;
  merchantId: number;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onDone={onDone}
      title={service ? `Edit ${service.serviceCode}` : "Add a service"}
      description={
        service
          ? "The service code can't change: merchants send it on every payment request."
          : "The service starts active. Limits are whole amounts from 1 up; the maximum is at least the minimum."
      }
      submitLabel={service ? "Save service" : "Add service"}
      successMessage={service ? "Service saved" : "Service added"}
      size="wide"
      submit={(form) => {
        const shared = {
          merchantId,
          notifyCustomer: checked(form, "notifyCustomer"),
          minAmount: textOf(form, "minAmount"),
          maxAmount: textOf(form, "maxAmount"),
        };
        return service
          ? updateServiceAction({
              ...config.tag,
              ...shared,
              serviceId: service.id,
              status: textOf(form, "status"),
              statusDescription: textOf(form, "statusDescription"),
            })
          : createServiceAction({
              ...config.tag,
              ...shared,
              serviceCode: textOf(form, "serviceCode"),
            });
      }}
    >
      {(errors) => (
        <>
          {!service && (
            <TextField
              label="Service code"
              name="serviceCode"
              errors={errors}
              required
              wide
              mono
              maxLength={40}
              hint="e.g. SALES or INVOICES; fixed once created"
            />
          )}
          <TextField
            label="Minimum amount"
            name="minAmount"
            errors={errors}
            defaultValue={service ? formatAmount(service.minAmount) : ""}
            required
            inputMode="numeric"
            hint="Whole units, at least 1"
          />
          <TextField
            label="Maximum amount"
            name="maxAmount"
            errors={errors}
            defaultValue={service ? formatAmount(service.maxAmount) : ""}
            required
            inputMode="numeric"
            hint="Whole units"
          />
          <CheckboxField
            label="Send the customer an SMS"
            name="notifyCustomer"
            defaultChecked={service?.notifyCustomer ?? true}
          />
          {service && (
            <StatusFields
              errors={errors}
              status={service.status}
              note={service.statusDescription}
            />
          )}
        </>
      )}
    </FormDialog>
  );
}

export function ChargeDialog({
  service,
  merchantId,
  options,
  onClose,
  onDone,
}: {
  service: MerchantService | null;
  merchantId: number;
  options: MerchantOptions;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const config = useConfigService();
  return (
    <FormDialog
      open={service !== null}
      onClose={onClose}
      onDone={onDone}
      icon={BadgePercent}
      title={`Assign a charge to ${service?.serviceCode ?? "service"}`}
      description="The charge prices every payment on this service from its start, by the fee plan's bands. It can't be changed or ended here afterwards, so check the dates."
      submitLabel="Assign charge"
      successMessage="Charge assigned"
      size="wide"
      submit={(form) =>
        assignChargeAction({
          ...config.tag,
          merchantId,
          serviceId: service?.id ?? 0,
          chargeTypeId: idOf(form, "chargeTypeId"),
          feePlanId: idOf(form, "feePlanId"),
          paidBy: textOf(form, "paidBy"),
          payeeRef: textOf(form, "payeeRef"),
          effectiveFrom: textOf(form, "effectiveFrom"),
          effectiveTo: textOf(form, "effectiveTo"),
        })
      }
    >
      {(errors) => (
        <>
          <SelectField
            label="Charge type"
            name="chargeTypeId"
            errors={errors}
            required
            options={options.chargeTypes
              .filter((item) => item.status === "ACTIVE")
              .map((item) => ({
                value: item.id,
                label: item.name ? `${item.code} — ${item.name}` : item.code,
              }))}
          />
          <SelectField
            label="Fee plan"
            name="feePlanId"
            errors={errors}
            required
            options={options.feePlans
              .filter((item) => item.status === "ACTIVE")
              .map((item) => ({
                value: item.id,
                label: `${item.code} — ${item.name}${item.currencyCode ? ` (${item.currencyCode})` : ""}`,
              }))}
          />
          <SelectField
            label="Paid by"
            name="paidBy"
            errors={errors}
            required
            defaultValue="MERCHANT"
            options={PAID_BY.map((value) => ({ value, label: PAID_BY_LABELS[value] }))}
            hint="A customer charge is added to what the customer pays"
          />
          <TextField
            label="Payee reference"
            name="payeeRef"
            errors={errors}
            maxLength={100}
            hint="Who receives a payable charge (optional)"
          />
          <TextField
            label="Starts"
            name="effectiveFrom"
            type="datetime-local"
            errors={errors}
            required
            hint="East Africa Time"
          />
          <TextField
            label="Ends"
            name="effectiveTo"
            type="datetime-local"
            errors={errors}
            hint="East Africa Time; leave empty for no end"
          />
        </>
      )}
    </FormDialog>
  );
}
