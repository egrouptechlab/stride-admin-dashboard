"use client";
import { createContext, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { customRangeProblem, type OverviewPreset, type OverviewSelection } from "@/lib/day-range";
import { loadMerchantActivityAction } from "../actions";
import type { MerchantActivity } from "../model";

interface MerchantActivityState {
  data: MerchantActivity | null;
  error: string | null;
  pending: boolean;
  /** The period switch's own value: "custom" shows the date picker before a range is loaded. */
  choice: OverviewPreset;
  range: { fromDay: string; toDay: string };
  reload: () => void;
  choose: (value: string) => void;
  pickRange: (picked: { from: string; to: string }) => void;
}

const MerchantActivityContext = createContext<MerchantActivityState | null>(null);

/**
 * The Overview tab's period filter and the data it loads (MER-01): shared between the filter bar,
 * which sits above the static balance cards so it's the first thing on the tab, and the period
 * cards and charts further down the page, so both stay in step with one choice of period.
 */
export function useMerchantActivity(): MerchantActivityState {
  const context = useContext(MerchantActivityContext);
  if (!context)
    throw new Error("useMerchantActivity must be used within a MerchantActivityProvider");
  return context;
}

export function MerchantActivityProvider({
  initial,
  initialError,
  children,
}: {
  initial: MerchantActivity | null;
  initialError: string | null;
  children: ReactNode;
}) {
  const [data, setData] = useState(initial);
  const [selection, setSelection] = useState<OverviewSelection>(
    initial?.preset === "custom"
      ? { preset: "custom", ...initial.period }
      : { preset: (initial?.preset as Exclude<OverviewPreset, "custom">) ?? "7" }
  );
  const [choice, setChoice] = useState<OverviewPreset>(selection.preset);
  const [range, setRange] = useState(initial?.period ?? { fromDay: "", toDay: "" });
  const [error, setError] = useState(initialError);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);

  const load = (next: OverviewSelection) => {
    setSelection(next);
    setChoice(next.preset);
    const ticket = ++latest.current;
    startTransition(async () => {
      const reply = await loadMerchantActivityAction(next);
      if (ticket !== latest.current) return;
      if (reply.success) {
        setData(reply.data);
        setRange(reply.data.period);
        setError(null);
      } else setError(reply.message);
    });
  };
  const reload = () => load(selection);

  const choose = (value: string) => {
    const next = value as OverviewPreset;
    if (next === "custom") {
      // Start from the days on screen; the range loads once both ends are picked.
      setChoice("custom");
      if (data) setRange(data.period);
      return;
    }
    load({ preset: next });
  };
  const pickRange = (picked: { from: string; to: string }) => {
    setRange({ fromDay: picked.from, toDay: picked.to });
    if (!picked.from || !picked.to) return;
    const problem = customRangeProblem({ fromDay: picked.from, toDay: picked.to });
    if (problem) setError(problem);
    else load({ preset: "custom", fromDay: picked.from, toDay: picked.to });
  };

  return (
    <MerchantActivityContext.Provider
      value={{ data, error, pending, choice, range, reload, choose, pickRange }}
    >
      {children}
    </MerchantActivityContext.Provider>
  );
}
