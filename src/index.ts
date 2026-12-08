import { getAgenda } from "./db";
import { handleMcpRequest } from "./mcp";
import { processDueReminders } from "./reminders";
import type { Env } from "./types";

function isAuthorized(request: Request, env: Env): boolean {
  if (!env.API_TOKEN) {
    return true;
  }
  const auth = request.headers.get("Authorization");
  return auth === `Bearer ${env.API_TOKEN}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true });
    }

    if (!isAuthorized(request, env)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (url.pathname === "/mcp") {
      return handleMcpRequest(request, env);
    }

    if (url.pathname === "/agenda" && request.method === "GET") {
      const limit = Number(url.searchParams.get("limit") ?? "5");
      const agenda = await getAgenda(env.DB, Number.isFinite(limit) && limit > 0 ? limit : 5);
      return Response.json(agenda);
    }

    return Response.json({ error: "Not Found" }, { status: 404 });
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(processDueReminders(env));
  },
};
