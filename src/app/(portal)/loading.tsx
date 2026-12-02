import { PageSkeleton } from "@/components/ui/skeleton";

/** While a portal page reads on the server: the shape most pages land in. */
export default function Loading() {
  return <PageSkeleton />;
}
