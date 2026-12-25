import { resolveOrigin } from "@/lib/origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return Response.json({
    ok: true,
    app: "chronotek-virtual-office",
    origin: resolveOrigin(request),
  });
}
