"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { changeWalletStatusAction } from "../actions";

type Change = "suspend" | "activate" | "close";

const WORDS: Record<
  Change,
  { button: string; question: (name: string) => string; effect: string; placeholder: string }
> = {
  suspend: {
    button: "Suspend",
    question: (name) => `Suspend ${name}?`,
    effect:
      "New allocations and payments are blocked. Budget can still be returned, and payments already in flight still settle.",
    placeholder: "e.g. Quarter-end freeze",
  },
  activate: {
    button: "Reactivate",
    question: (name) => `Reactivate ${name}?`,
    effect: "The wallet can take allocations and payments again.",
    placeholder: "e.g. Freeze lifted",
  },
  close: {
    button: "Close wallet",
    question: (name) => `Close ${name}?`,
    effect:
      "Closing is final. The wallet must hold no available or reserved budget and no payment or allocation waiting; its history stays for audit.",
    placeholder: "e.g. Department wound up",
  },
};

/** Suspend, reactivate and close for one wallet, each confirmed with a required reason. */
export function WalletStatusControls({
  walletId,
  name,
  allowed,
}: {
  walletId: string;
  name: string;
  allowed: Record<Change, boolean>;
}) {
  const router = useRouter();
  const [change, setChange] = useState<Change | null>(null);
  const words = change ? WORDS[change] : null;
  const shown = (["suspend", "activate", "close"] as const).filter((item) => allowed[item]);
  if (shown.length === 0) return null;
  return (
    <>
      {shown.map((item) => (
        <Button
          key={item}
          variant={item === "close" ? "destructive" : "outline"}
          onClick={() => setChange(item)}
        >
          {WORDS[item].button}
        </Button>
      ))}
      <ConfirmActionDialog
        open={change !== null}
        onClose={() => setChange(null)}
        question={words ? words.question(name) : ""}
        effect={words?.effect}
        confirmLabel={words?.button ?? ""}
        tone={change === "close" ? "danger" : "default"}
        reason={{ label: "Reason", placeholder: words?.placeholder, maxLength: 200 }}
        onConfirm={({ reason }) =>
          changeWalletStatusAction({ walletId, change: change ?? "suspend", reason: reason ?? "" })
        }
        onDone={(message) => {
          toast.success(message);
          setChange(null);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
    </>
  );
}
