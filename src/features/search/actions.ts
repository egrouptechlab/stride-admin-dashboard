"use server";
/**
 * Global search (spec X-03). The input is detected here first, so an invalid reference is refused
 * without a request; everything else goes to the BFF in a POST body, which limits the results to
 * what the caller may view.
 */
import { z } from "zod";
import { withSessionApi } from "@/lib/api/session-api";
import { requireSession } from "@/lib/auth/session-server";
import { createSearchApi } from "./api";
import { detectSearch } from "./detect";
import type { SearchOutcome } from "./model";

type SearchResult = { success: boolean; message: string; data: SearchOutcome | null };

const queryInput = z.string().max(100);

export async function searchAction(input: unknown): Promise<SearchResult> {
  await requireSession();
  const parsed = queryInput.safeParse(input);
  if (!parsed.success) return { success: false, message: "Enter up to 100 characters", data: null };
  const detected = detectSearch(parsed.data);
  if (detected.invalidReference)
    return {
      success: true,
      message: "That isn't a valid reference code. Check the digits and try again.",
      data: { detected: [], invalidReference: true, results: [] },
    };
  if (!detected.kinds.length)
    return {
      success: true,
      message: "OK",
      data: { detected: [], invalidReference: false, results: [] },
    };
  try {
    const reply = await (await withSessionApi(createSearchApi)).search(parsed.data);
    if (!reply.success) return { success: false, message: reply.message, data: null };
    return {
      success: true,
      message: "OK",
      data: { detected: detected.kinds, invalidReference: false, results: reply.results },
    };
  } catch {
    return { success: false, message: "Search is unavailable. Please try again.", data: null };
  }
}
