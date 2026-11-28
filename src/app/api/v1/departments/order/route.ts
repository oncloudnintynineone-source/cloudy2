import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The whole-list renumber from a drag. A static segment, so Next ranks it above
 * `/departments/{id}` and an id of `"order"` can never reach the addressed
 * handler — which matters because ids are UUIDs and `"order"` is not one.
 */
export function PUT(request: Request) {
  return handle("departments.order", request);
}
