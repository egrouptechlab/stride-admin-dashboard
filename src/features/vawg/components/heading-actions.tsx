"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/ui/export-button";
import { FormBanner } from "@/components/ui/form-banner";
import { OpenCaseDialog } from "./case-dialogs";
import { OpenMediationDialog } from "./mediation-dialogs";
import { exportCases } from "./case-register";
import { LogCounsellingButton } from "./counselling-dialogs";

/**
 * VAWG case actions ("Open legal case", optionally CSV and logging counselling), placed in
 * the case register toolbar. A case type that usually starts with mediation can hand over
 * to opening a mediation instead.
 */
export function VawgHeadingActions({
  currentUserId,
  canExport,
  canOpenCase,
  canLogCounselling = false,
  canOpenMediation = false,
  children,
}: {
  /** The signed-in user, so a staff counsellor is the default counsellor. */
  currentUserId: number | null;
  canExport: boolean;
  canOpenCase: boolean;
  canLogCounselling?: boolean;
  /** May open a mediation, which the Open legal case dialog then suggests. */
  canOpenMediation?: boolean;
  /** Other heading actions, e.g. enrolling a participant in the pillar. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mediation, setMediation] = useState<{
    enrollmentId?: number;
    caseTypeId?: number;
  } | null>(null);
  const [feedback, setFeedback] = useState("");
  const done = (message: string) => {
    setOpen(false);
    setMediation(null);
    setFeedback(message);
    router.refresh();
  };
  return (
    <>
      {canExport && <ExportButton exportAction={() => exportCases()} />}
      {children}
      {canLogCounselling && <LogCounsellingButton currentUserId={currentUserId} />}
      {canOpenCase && (
        <Button onClick={() => setOpen(true)}>
          <Plus />
          Open legal case
        </Button>
      )}
      <FormBanner tone="success">{feedback}</FormBanner>
      <OpenCaseDialog
        key={open ? "open" : "closed"}
        open={open}
        onClose={() => setOpen(false)}
        onDone={done}
        onSuggestMediation={
          canOpenMediation
            ? (choice) => {
                setOpen(false);
                setMediation(choice);
              }
            : undefined
        }
      />
      <OpenMediationDialog
        key={mediation ? "mediation-open" : "mediation-closed"}
        open={mediation !== null}
        defaults={mediation ?? undefined}
        onClose={() => setMediation(null)}
        onDone={done}
      />
    </>
  );
}
