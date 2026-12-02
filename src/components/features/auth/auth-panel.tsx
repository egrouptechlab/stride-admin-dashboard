import { ChevronDown, Coins, ListFilter, MoreHorizontal, Send } from "lucide-react";

/**
 * The preview chart's bars: each one's height as a share of the chart, and which stand out. A
 * shape only; no amounts, so nothing on the page reads as a real figure before sign-in.
 */
const MONTHS = [
  { month: "Jan", share: 0.3 },
  { month: "Feb", share: 0.24 },
  { month: "Mar", share: 0.36 },
  { month: "Apr", share: 0.62, lit: true },
  { month: "May", share: 0.86, lit: true },
  { month: "Jun", share: 0.72, lit: true },
  { month: "Jul", share: 0.34 },
  { month: "Aug", share: 0.28 },
  { month: "Sep", share: 0.4 },
] as const;

/**
 * The sign-in page's right half (wide screens only): a warm stone panel with what the portal is
 * for, and below it the outline of its dashboards: two figure tiles and a monthly chart. The outline
 * carries no amounts (placeholder bars stand in for them), so no one takes it for live data; it is
 * decoration, hidden from assistive tech.
 */
export function AuthPanel() {
  return (
    <section
      aria-label="About the Stride Pay back office"
      className="hidden flex-col rounded-xl bg-psp-sidebar px-12 pt-20 pb-12 lg:flex"
    >
      {/* Not a heading: each step's own h1 stays the page's one top heading. */}
      <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 text-center">
        <p className="font-heading text-display font-semibold text-balance text-psp-ink">
          Every payment, one stride ahead
        </p>
        <p className="text-title text-balance text-psp-ink-soft">
          Collect, pay out and reconcile for every merchant from one secure back office, so your
          team keeps striding forward.
        </p>
      </div>

      <div aria-hidden="true" className="mt-auto flex flex-col gap-4 pt-12 select-none">
        <div className="grid grid-cols-2 gap-4">
          <Tile icon={Coins} label="Collected" />
          <Tile icon={Send} label="Paid out" />
        </div>
        <Chart />
      </div>
    </section>
  );
}

/** A figure tile with placeholder bars where the amount and its change would be. */
function Tile({ icon: Icon, label }: { icon: typeof Coins; label: string }) {
  return (
    <div className="rounded-xl bg-white px-5 py-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-note font-medium text-psp-ink-soft">
          <span className="grid size-7 place-items-center rounded-full bg-psp-accent-soft text-psp-accent-strong">
            <Icon size={14} />
          </span>
          {label}
        </span>
        <MoreHorizontal size={16} className="text-psp-faint" />
      </div>
      <div className="mt-5 flex items-end justify-between gap-3">
        <span className="h-7 w-32 rounded-lg bg-psp-shade" />
        <span className="h-4 w-16 rounded-full bg-psp-success-soft" />
      </div>
    </div>
  );
}

function Chart() {
  const width = 460;
  const height = 150;
  const slot = width / MONTHS.length;
  const bar = slot * 0.66;
  return (
    <div className="rounded-xl bg-white px-5 pt-4 pb-3">
      <div className="flex items-center justify-between">
        <span className="text-body font-semibold text-psp-ink">Collections overview</span>
        <span className="flex gap-2 text-caption text-psp-ink-soft">
          <span className="flex items-center gap-1 rounded-lg border border-psp-line px-2.5 py-1">
            Monthly
            <ChevronDown size={12} />
          </span>
          <span className="flex items-center gap-1 rounded-lg border border-psp-line px-2.5 py-1">
            Filter
            <ListFilter size={12} />
          </span>
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height + 26}`} className="mt-3 w-full">
        {MONTHS.map(({ month, share, ...rest }, index) => {
          const lit = "lit" in rest;
          const x = index * slot + (slot - bar) / 2;
          const h = share * height;
          return (
            <g key={month}>
              <rect
                x={x}
                y={height - h}
                width={bar}
                height={h}
                rx={8}
                className={lit ? "fill-psp-login-navy" : "fill-psp-shade"}
              />
              <text
                x={x + bar / 2}
                y={height + 18}
                textAnchor="middle"
                fontSize={11}
                className={lit ? "fill-psp-ink font-semibold" : "fill-psp-faint"}
              >
                {month}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
