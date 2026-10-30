import { titleCase } from "@/lib/format";
import type { DataColumn } from "@/components/data-table/data-table";
import { withSortValues } from "@/components/data-table/sorting";
import { updatedColumn } from "@/components/data-table/record-columns";
import { StatusBadge } from "@/components/ui/status-badge";
import type { UserView } from "../api";
import { roleNamesOf, scopesOf, staffSortValues, type StaffLookups } from "./sort-values";

export const statusLabel = titleCase;

/**
 * Staff columns from the design. Contacts arrive masked and stay that way.
 * Roles and scope come from active user_role rows, or the API's derived names.
 * With `onOpen`, the staff member's name is a link that opens their account.
 */
export function staffColumns(
  lookups: StaffLookups,
  onOpen?: (user: UserView) => void
): DataColumn<UserView>[] {
  return withSortValues(staffSortValues(lookups), [
    {
      id: "staff",
      header: "Staff name",
      cell: (user) => (
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FDEFD9] text-[11.5px] font-bold text-[#8C4A0E]">
            {user.first_name[0]}
            {user.last_name[0]}
          </span>
          {onOpen ? (
            <button
              type="button"
              onClick={() => onOpen(user)}
              className="whitespace-nowrap text-left font-semibold text-creaw-ink underline decoration-creaw-line-strong underline-offset-[3px] hover:text-primary hover:decoration-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
              {user.first_name} {user.last_name}
            </button>
          ) : (
            <strong className="whitespace-nowrap font-semibold">
              {user.first_name} {user.last_name}
            </strong>
          )}
        </div>
      ),
    },
    {
      id: "username",
      header: "Username",
      cell: (user) => (
        <span className="whitespace-nowrap font-mono text-[13px] text-creaw-ink-soft">
          {user.username}
        </span>
      ),
    },
    {
      id: "email",
      header: "Email",
      cell: (user) => (
        <span className="whitespace-nowrap text-[13.5px] text-creaw-ink-soft">
          {user.email ?? "—"}
        </span>
      ),
    },
    {
      id: "phone",
      header: "Phone number",
      cell: (user) => (
        <span className="whitespace-nowrap font-mono text-[13px] text-creaw-ink-soft">
          {user.phone_number ?? "—"}
        </span>
      ),
    },
    {
      id: "roles",
      header: "Roles",
      cell: (user) => <RoleChips names={roleNamesOf(user, lookups)} />,
    },
    {
      id: "scope",
      header: "Pillar scope",
      cell: (user) => (
        <span className="whitespace-nowrap text-sm text-creaw-ink-soft">
          {scopesOf(user, lookups)}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (user) => (
        <StatusBadge dot tone={user.status === "ACTIVE" ? "success" : "warning"}>
          {statusLabel(user.status)}
        </StatusBadge>
      ),
    },
    updatedColumn((user) => user.updated_at),
  ]);
}

/** Role chips shown in a row before the rest fold into "+N more". */
const SHOWN_ROLES = 2;

/** The first roles as chips, the rest folded into a "+N more" chip that names them on hover. */
function RoleChips({ names }: { names: string[] }) {
  if (!names.length) return <span className="text-creaw-faint">—</span>;
  const rest = names.slice(SHOWN_ROLES);
  return (
    <div className="flex gap-1.5">
      {names.slice(0, SHOWN_ROLES).map((name, index) => (
        <span
          key={`${name}-${index}`}
          className="whitespace-nowrap rounded-md bg-creaw-orange-soft px-2 py-0.5 text-[12.5px] font-medium text-[#8A3F20]"
        >
          {name}
        </span>
      ))}
      {rest.length > 0 && (
        <span
          title={rest.join(", ")}
          className="whitespace-nowrap rounded-md border border-creaw-line px-2 py-0.5 text-[12.5px] font-medium text-creaw-body"
        >
          +{rest.length} more
          <span className="sr-only">: {rest.join(", ")}</span>
        </span>
      )}
    </div>
  );
}
