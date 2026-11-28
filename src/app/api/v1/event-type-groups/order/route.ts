import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The whole-list renumber from a drag; static, so it outranks `/event-type-groups/{id}`. */
export function PUT(request: Request) {
  return handle("eventTypeGroups.order", request);
}
