import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ eventId: string }> };

/**
 * Self-registration, as two verbs on one path rather than two paths: the detail
 * modal shows one toggle, and `DELETE …/registration` is the same shape as
 * `DELETE …/events/{id}` — a resource being removed.
 */
export function POST(request: Request, context: Context) {
  return handle("events.register", request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle("events.deregister", request, context);
}
