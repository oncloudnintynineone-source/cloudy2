import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** A POST rather than a DELETE-with-body: the rule being removed is named by an email, not an id. */
export function POST(request: Request, context: Context) {
  return handle("departments.accessRevoke", request, context);
}
