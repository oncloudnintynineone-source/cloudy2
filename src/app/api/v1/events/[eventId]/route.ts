import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ eventId: string }> };

export function GET(request: Request, context: Context) {
  return handle("events.read", request, context);
}

export function PUT(request: Request, context: Context) {
  return handle("events.update", request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle("events.delete", request, context);
}
