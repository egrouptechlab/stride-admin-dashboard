"use client";
import { Mail, Pencil, Phone, Power, PowerOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordDrawer } from "@/components/ui/record-drawer";
import { RecordSection } from "@/components/ui/record-section";
import { FieldGrid, SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/format";
import { providerTypeLabel, type ProviderView, type WorkloadGroup } from "../model";

export interface ProviderPermissions {
  manage: boolean;
  export: boolean;
}

const RECENT_LIMIT = 5;

const workGroups: [string, keyof ProviderView["workload"]][] = [
  ["Sessions facilitated", "sessions"],
  ["Counselling sessions", "counselling"],
  ["Trainees", "trainees"],
  ["Legal cases", "cases"],
];

function WorkGroup({ title, group }: { title: string; group: WorkloadGroup }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle note={`${group.count} in total`}>{title}</SectionTitle>
      {group.recent.slice(0, RECENT_LIMIT).map((item) => (
        <div
          key={item.id}
          className="flex items-center justify-between gap-3 rounded-xl border border-creaw-line bg-white px-3.5 py-3 text-sm"
        >
          <span className="font-semibold">
            {item.label}
            {item.pillar && <span className="font-normal text-creaw-faint"> · {item.pillar}</span>}
          </span>
          <span className="whitespace-nowrap text-[12.5px] text-creaw-faint">
            {formatDate(item.date)}
          </span>
        </div>
      ))}
      {group.recent.length === 0 && <p className="text-[13.5px] text-creaw-faint">None yet</p>}
    </section>
  );
}

/** A contact as a card: a call or email link when there is a value, a dash otherwise. */
function ContactCard({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null;
  href: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-[14px] border border-creaw-line bg-white px-4 py-3">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-creaw-orange-soft text-primary"
      >
        <Icon size={17} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-[12.5px] text-creaw-faint">{label}</span>
        {value ? (
          <a
            href={href}
            className="truncate text-[14.5px] font-semibold text-creaw-ink underline-offset-[3px] hover:text-primary hover:underline"
          >
            {value}
          </a>
        ) : (
          <span className="text-[14.5px] font-semibold">—</span>
        )}
      </div>
    </div>
  );
}

/** A partner professional as a wide record panel: profile, contacts and record, then linked work. */
export function ProviderDrawer({
  provider,
  can,
  busy = false,
  onClose,
  onEdit,
  onDeactivate,
  onReactivate,
}: {
  provider: ProviderView | null;
  can: ProviderPermissions;
  /** A status change is in flight, so the lifecycle buttons wait. */
  busy?: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  if (!provider) return null;
  const fields: [string, React.ReactNode][] = [
    ["Profession", providerTypeLabel(provider.type)],
    ["Institution", provider.institution],
    ["Service", provider.service ?? "—"],
  ];
  return (
    <RecordDrawer
      open
      onClose={onClose}
      initials={`${provider.firstName.charAt(0)}${provider.lastName.charAt(0)}`.toUpperCase()}
      kind="Partner professional"
      size="wide"
      title={provider.name}
      subtitle={`${providerTypeLabel(provider.type)} · ${provider.institution}`}
      status={
        <StatusBadge tone={provider.active ? "success" : "neutral"}>
          {provider.active ? "Active" : "Inactive"}
        </StatusBadge>
      }
      actions={
        <>
          <Button variant="outline" size="sm" disabled={!can.manage} onClick={onEdit}>
            <Pencil />
            Edit
          </Button>
          {provider.active ? (
            <Button variant="outline" size="sm" disabled={!can.manage} onClick={onDeactivate}>
              <PowerOff />
              Deactivate
            </Button>
          ) : (
            <Button size="sm" disabled={!can.manage || busy} onClick={onReactivate}>
              <Power />
              Reactivate
            </Button>
          )}
        </>
      }
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: (
            <div className="grid gap-[22px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="flex flex-col gap-[22px]">
                <section className="flex flex-col gap-2.5">
                  <SectionTitle>Profile</SectionTitle>
                  <FieldGrid fields={fields} />
                </section>
                <section className="flex flex-col gap-2.5">
                  <SectionTitle>Contact</SectionTitle>
                  <div className="grid gap-2.5">
                    <ContactCard
                      icon={Phone}
                      label="Phone number"
                      value={provider.phone}
                      href={`tel:${(provider.phone ?? "").replace(/[^\d+]/g, "")}`}
                    />
                    <ContactCard
                      icon={Mail}
                      label="Email"
                      value={provider.email}
                      href={`mailto:${provider.email ?? ""}`}
                    />
                  </div>
                </section>
              </div>
              <RecordSection
                status={provider.active ? "ACTIVE" : "INACTIVE"}
                statusDescription={provider.statusDescription}
                created={provider.created}
                updated={provider.updated}
                notes={[["Notes", provider.notes ?? "—"]]}
              />
            </div>
          ),
        },
        {
          id: "work",
          label: provider.linkedWork ? `Linked work (${provider.linkedWork})` : "Linked work",
          content: (
            <div className="grid gap-5 lg:grid-cols-2">
              {workGroups.map(([title, key]) => (
                <WorkGroup key={key} title={title} group={provider.workload[key]} />
              ))}
            </div>
          ),
        },
      ]}
    />
  );
}
