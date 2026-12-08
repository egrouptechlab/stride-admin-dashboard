"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";

export function ProposalAvailabilityAlert({
  message,
  messageId,
  tone,
}: {
  message: string;
  messageId: string;
  tone: "danger" | "warning";
}) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed)
    return (
      <p id={messageId} className="sr-only">
        {message}
      </p>
    );

  return (
    <div className="mb-3">
      <AlertBanner
        tone={tone}
        action={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Dismiss source warning"
            onClick={() => setDismissed(true)}
          >
            <X aria-hidden="true" />
          </Button>
        }
      >
        <p id={messageId}>{message}</p>
      </AlertBanner>
    </div>
  );
}
