"use client";
import { useState } from "react";
import { Braces, Check, Copy } from "lucide-react";
import { Button } from "./button";
import { Dialog, DialogBand, DialogContent, DialogDescription } from "./dialog";

/** Pretty JSON for a payload; a raw string that isn't JSON is shown exactly as received. */
function pretty(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value, null, 2) ?? "null";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/**
 * A read-only view of a raw provider or webhook payload (spec X-07): a button that opens the JSON
 * in a dialog, monospace, with copy. Values are shown as received, never edited or reformatted
 * beyond indentation, and rendered as text only.
 */
export function JsonViewer({
  value,
  title = "Raw payload",
  label = "View payload",
}: {
  value: unknown;
  title?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = pretty(value);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Braces aria-hidden="true" />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-3rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[760px]">
          <DialogBand
            title={title}
            icon={Braces}
            aside={
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            }
          />
          <div className="flex min-h-0 flex-1 flex-col gap-3 bg-white p-5">
            <DialogDescription>Read-only, exactly as received.</DialogDescription>
            <pre
              tabIndex={0}
              aria-label={title}
              className="min-h-24 overflow-auto rounded-[10px] bg-psp-ink p-4 font-mono text-caption leading-relaxed whitespace-pre-wrap break-words text-psp-line focus-visible:outline-2 focus-visible:outline-ring"
            >
              {text}
            </pre>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
