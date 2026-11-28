import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * Additional access on a department calendar: `POST` adds a rule, `PUT` changes
 * an existing one's level. Both take `{email, role}`, matching the two dialogs
 * the access panel opens.
 */
export function POST(request: Request, context: Context) {
  return handle("departments.accessGrant", request, context);
}

export function PUT(request: Request, context: Context) {
  return handle("departments.accessUpdate", request, context);
}
