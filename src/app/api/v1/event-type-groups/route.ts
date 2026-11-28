import { handle } from "@/lib/api/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return handle("eventTypeGroups.list", request);
}

export function POST(request: Request) {
  return handle("eventTypeGroups.create", request);
}
