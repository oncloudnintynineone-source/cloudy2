import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** The user form's own-department row: the live ACL level for one email. */
export function GET(request: Request, context: Context) {
  return handle("departments.accessRole", request, context);
}
