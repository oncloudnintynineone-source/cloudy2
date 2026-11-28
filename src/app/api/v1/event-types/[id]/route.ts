import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * No `GET /event-types/{id}`: the settings page reads the whole list at once and
 * the editor opens from that row, so a single-row read is not something the UI
 * can do — and an endpoint the UI cannot reach is one this surface will not add.
 */
export function PUT(request: Request, context: Context) {
  return handle("eventTypes.update", request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle("eventTypes.delete", request, context);
}
