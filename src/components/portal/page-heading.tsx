"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { useSetHeaderTitle } from "./page-title";
import { breadcrumbFor } from "./workspaces";

/** The text of a page heading; feature screens take this and add their own actions. */
export interface PageHeadingText {
  title: string;
  section: string;
  description?: string;
}

/**
 * Puts the page's title in the portal header and keeps it as the page's (screen-reader)
 * heading. The page itself shows only the breadcrumb (its workspace links home), plus its own
 * action buttons as a slim right-aligned row, so content gets the room.
 */
export function PageHeading({
  title,
  section,
  actions,
}: {
  title: string;
  section: string;
  /** Kept for callers that describe the page; the header shows only the title. */
  description?: string;
  actions?: ReactNode;
}) {
  useSetHeaderTitle(title);
  return (
    <div
      data-page-heading
      className="mb-[22px] flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
    >
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-x-1.5 text-note text-psp-muted">
          {breadcrumbFor(section).map((crumb) => (
            <li key={crumb.label} className="flex items-center gap-1.5">
              {crumb.href ? (
                <Link
                  href={crumb.href}
                  className="text-psp-body hover:text-primary hover:underline"
                >
                  {crumb.label}
                </Link>
              ) : (
                crumb.label
              )}
              <span aria-hidden="true">/</span>
            </li>
          ))}
          <li aria-current="page" className="font-semibold text-psp-ink">
            {title}
          </li>
        </ol>
      </nav>
      <h1 className="sr-only">{title}</h1>
      {actions && <div className="flex flex-wrap justify-end gap-2.5">{actions}</div>}
    </div>
  );
}
