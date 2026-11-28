import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** The finalize write also rewrites every saved dashboard tab that names the old type. */
export const maxDuration = 60;

export function POST(request: Request) {
  return handle("eventTypeMigrations.finalize", request);
}
