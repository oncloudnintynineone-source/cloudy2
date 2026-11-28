import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export function POST(request: Request, context: Context) {
  return handle("eventTypeGroups.position", request, context);
}
