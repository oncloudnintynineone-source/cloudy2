import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * A POST, not a GET: reading a department's access reconciles its assigned
 * readers into Google's live ACLs, so the call writes. The surface has no
 * side-effect-free read because the page has none.
 */
export function POST(request: Request, context: Context) {
  return handle("departments.accessSync", request, context);
}
