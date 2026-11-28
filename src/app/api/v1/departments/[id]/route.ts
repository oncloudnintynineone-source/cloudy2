import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, context: Context) {
  return handle("departments.read", request, context);
}

export function PUT(request: Request, context: Context) {
  return handle("departments.update", request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle("departments.delete", request, context);
}
