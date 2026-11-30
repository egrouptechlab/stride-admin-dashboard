import { notFound } from "next/navigation";

/**
 * Hidden while Collections reads collection-service live: the service has no route for
 * providers and paybills yet. The screen's code stays in features/collections for when it does.
 */
export default function HiddenCollectionsPage(): never {
  notFound();
}
