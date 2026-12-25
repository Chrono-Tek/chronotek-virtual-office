import { loadFreshSession } from "@/lib/auth-session";
import { appendSetCookies, clearSessionCookies, sessionCookies } from "@/lib/cookies";
import { takeOperatorSlot } from "@/lib/command/limit";
import { operatorScope } from "@/lib/command/scope";
import { openRef } from "@/lib/command/opaque";
import { McpClientError } from "@/lib/mcp";
import { buildOfficeSnapshot } from "@/lib/office/snapshot";
import { buildSampleSnapshot } from "@/lib/office/sample";
import { resolveOrigin } from "@/lib/origin";
import { sealSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = resolveOrigin(request);
  const loaded = await loadFreshSession(request.headers.get("cookie"));
  const url = new URL(request.url);
  const forceSample = url.searchParams.get("sample") === "1";

  if (!loaded || forceSample) {
    return Response.json(buildSampleSnapshot(), {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const slot = takeOperatorSlot(`snapshot:${operatorScope(loaded.session.accessToken)}`);
  if (!slot.ok) {
    return new Response(
      JSON.stringify({
        error: "rate_limited",
        message: "The virtual office is refreshing too quickly. Try again in a moment.",
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "private, no-store",
          "Retry-After": String(slot.retryAfterSeconds),
        },
      },
    );
  }

  const teamKey = url.searchParams.get("team");
  const teamRef = openRef(teamKey);
  const teamIds = teamRef?.kind === "team" ? [teamRef.id] : null;
  const force = url.searchParams.get("refresh") === "1";

  try {
    const snapshot = await buildOfficeSnapshot({
      accessToken: loaded.session.accessToken,
      teamIds,
      force,
    });
    const headers = new Headers({
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    });
    if (loaded.rotated) {
      appendSetCookies(
        headers,
        sessionCookies(sealSession(loaded.session), loaded.session.origin, request.headers.get("cookie")),
      );
    }
    if (snapshot.sync.retryAfterSeconds) {
      headers.set("Retry-After", String(snapshot.sync.retryAfterSeconds));
    }
    return new Response(JSON.stringify(snapshot), { status: 200, headers });
  } catch (error) {
    const status = error instanceof McpClientError ? error.status : 502;
    const headers = new Headers({
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    });
    if (status === 401 || status === 403) {
      appendSetCookies(headers, clearSessionCookies(origin, request.headers.get("cookie")));
    }
    return new Response(
      JSON.stringify({
        error: "office_snapshot_failed",
        message: error instanceof Error ? error.message : "The virtual office could not refresh.",
      }),
      { status: status === 401 || status === 403 ? 401 : 502, headers },
    );
  }
}
