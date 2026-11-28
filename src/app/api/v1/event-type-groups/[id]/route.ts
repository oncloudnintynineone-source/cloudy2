import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * `PUT` is the rename (name only — that is the whole form); `PATCH` is the
 * `collapsible` switch, which the panel toggles on its own without a submit.
 */
export function PUT(request: Request, context: Context) {
  return handle("eventTypeGroups.update", request, context);
}

export function PATCH(request: Request, context: Context) {
  return handle("eventTypeGroups.collapsible", request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle("eventTypeGroups.delete", request, context);
}
