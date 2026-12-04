// Quiet session status probe for client components (sidebar AccountEntry, experience-forum).
// Always responds 200 OK with private, no-store so anonymous visitors do not trigger 401 console noise,
// while preserving /api/member/me's strict 401 API contract.
import type { Route } from "./+types/account-session";
import { apiGet, ApiError } from "../lib/api.server";

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie",
};

export async function loader({ request }: Route.LoaderArgs) {
  const cookie = request.headers.get("cookie") ?? "";
  if (!/(?:^|;\s*)seuwiki_member=[^;]+/.test(cookie)) {
    return new Response(JSON.stringify({ authenticated: false, member: null }), {
      status: 200,
      headers: HEADERS,
    });
  }
  try {
    const me = await apiGet<{ member: { name?: string | null; email?: string | null } }>("/api/member/me", {
      signal: request.signal,
      headers: { cookie },
    });
    return new Response(
      JSON.stringify({
        authenticated: true,
        member: { name: me.member.name ?? null, email: me.member.email ?? null },
      }),
      { status: 200, headers: HEADERS },
    );
  } catch (error) {
    if (request.signal.aborted) throw error;
    if (error instanceof ApiError && error.status === 401) {
      return new Response(JSON.stringify({ authenticated: false, member: null }), {
        status: 200,
        headers: HEADERS,
      });
    }
    return new Response(JSON.stringify({ authenticated: false, unavailable: true, member: null }), {
      status: 200,
      headers: HEADERS,
    });
  }
}
