import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** One step up or down the list — the chevron half of the reorder control. */
export function POST(request: Request, context: Context) {
  return handle("departments.position", request, context);
}
