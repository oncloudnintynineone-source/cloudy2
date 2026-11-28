import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** One chunk walks a month range across every department calendar. */
export const maxDuration = 60;

/**
 * The chunked rename migration, one POST per chunk with the previous chunk's
 * `cursor` echoed back — the same loop the Migrate-events dialog runs.
 */
export function POST(request: Request) {
  return handle("eventTypeMigrations.run", request);
}
