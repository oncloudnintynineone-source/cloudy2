import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * `PATCH` is the activate/deactivate toggle the roster row offers; `PUT` is the
 * whole-form submit of the edit dialog. There is no `DELETE` — the UI has no
 * delete-user control, so the API has none either, and a route file that did not
 * export the verb is the cheapest way to keep it that way.
 */
export function GET(request: Request, context: Context) {
  return handle("users.read", request, context);
}

export function PUT(request: Request, context: Context) {
  return handle("users.update", request, context);
}

export function PATCH(request: Request, context: Context) {
  return handle("users.status", request, context);
}
