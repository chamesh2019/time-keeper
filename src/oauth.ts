import {
  AuthorizationError,
  OAuthProvider,
  authorizationErrorRedirect,
  type AuthRequest,
} from "@cloudflare/workers-oauth-provider";
import { getAgenda } from "./db";
import { handleMcpRequest } from "./mcp";
import type { Env } from "./types";

const MCP_RESOURCE = "https://time-keeper.chames.dev/mcp";
const MCP_SCOPE = "mcp";

interface GoogleTokenResponse {
  access_token: string;
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

function renderConsentPage(clientName: string, redirectHost: string, handle: string, loopback: boolean): string {
  const loopbackWarning = loopback
    ? "<p><strong>Warning:</strong> The client redirects to a local app on your device.</p>"
    : "";
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Authorize Time Keeper</title></head>
  <body>
    <main>
      <h1>Authorize ${escapeHtml(clientName)}</h1>
      <p>This client is requesting access to read and update your Time Keeper tasks.</p>
      <p>After Google sign-in, it will return to <strong>${escapeHtml(redirectHost)}</strong>.</p>
      ${loopbackWarning}
      <form method="post" action="/authorize">
        <input type="hidden" name="handle" value="${escapeHtml(handle)}">
        <button type="submit" name="decision" value="approve">Continue with Google</button>
        <button type="submit" name="decision" value="deny">Deny</button>
      </form>
    </main>
  </body>
</html>`;
}

function redirect(url: string, headers = new Headers()): Response {
  headers.set("Location", url);
  return new Response(null, { status: 302, headers });
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const bytes = Array.from(new Uint8Array(digest), (byte) => String.fromCharCode(byte)).join("");
  return btoa(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function requireGoogleCredentials(env: Env): { clientId: string; clientSecret: string; allowedEmail: string } {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.ALLOWED_GOOGLE_EMAIL) {
    throw new Error("OAuth is not configured: Google OAuth credentials and allowed email are required");
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    allowedEmail: env.ALLOWED_GOOGLE_EMAIL.trim().toLowerCase(),
  };
}

function handleAuthorizationError(error: unknown): Response {
  if (!(error instanceof AuthorizationError)) {
    throw error;
  }
  if (error.redirectTo) {
    return Response.redirect(error.redirectTo, 302);
  }
  return new Response(error.description, { status: 400 });
}

async function startGoogleAuthorization(
  request: Request,
  env: Env,
  authRequest: AuthRequest,
  headers: Headers,
): Promise<Response> {
  const { clientId } = requireGoogleCredentials(env);
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const upstream = await env.OAUTH_PROVIDER.beginUpstream(authRequest, {
    data: { verifier },
    headers,
  });
  const callbackUrl = new URL("/callback", request.url).toString();
  const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "openid email",
    state: upstream.state,
    code_challenge: await createCodeChallenge(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return redirect(googleUrl.toString(), upstream.headers);
}

async function handleAuthorize(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  if (request.method === "GET") {
    try {
      const authRequest = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(authRequest);
      const consent = await oauth.beginConsent(authRequest);
      consent.headers.set("Content-Type", "text/html; charset=utf-8");
      return new Response(
        renderConsentPage(details.clientName, details.redirectHost, consent.handle, details.redirectIsLoopback),
        { headers: consent.headers },
      );
    } catch (error) {
      return handleAuthorizationError(error);
    }
  }

  if (request.method === "POST") {
    try {
      const form = await request.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(request, handle);
        return redirect(denied.redirectTo, denied.headers);
      }

      const approved = await oauth.approveConsent(request, handle, { scope: [MCP_SCOPE] });
      return await startGoogleAuthorization(request, env, approved.request, approved.headers);
    } catch (error) {
      return handleAuthorizationError(error);
    }
  }

  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, POST" } });
}

async function exchangeGoogleCode(
  request: Request,
  env: Env,
  code: string,
  verifier: string,
): Promise<GoogleUserInfo> {
  const { clientId, clientSecret } = requireGoogleCredentials(env);
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: new URL("/callback", request.url).toString(),
    }),
  });
  if (!tokenResponse.ok) {
    throw new Error(`Google token exchange failed with HTTP ${tokenResponse.status}`);
  }

  const tokenBody: unknown = await tokenResponse.json();
  if (!isRecord(tokenBody) || typeof tokenBody.access_token !== "string") {
    throw new Error("Google token response did not contain an access token");
  }

  const userResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenBody.access_token}` },
  });
  if (!userResponse.ok) {
    throw new Error(`Google user-info request failed with HTTP ${userResponse.status}`);
  }
  const userBody: unknown = await userResponse.json();
  if (
    !isRecord(userBody) ||
    typeof userBody.sub !== "string" ||
    typeof userBody.email !== "string" ||
    userBody.email_verified !== true
  ) {
    throw new Error("Google user-info response was missing a verified identity");
  }
  return {
    sub: userBody.sub,
    email: userBody.email,
    email_verified: true,
  };
}

async function handleGoogleCallback(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  let resumed;
  try {
    resumed = await oauth.finishUpstream(request);
  } catch (error) {
    return handleAuthorizationError(error);
  }

  const params = new URL(request.url).searchParams;
  if (params.has("error")) {
    return redirect(authorizationErrorRedirect(resumed.request, "access_denied"), resumed.headers);
  }

  const code = params.get("code");
  if (!code || !isRecord(resumed.data) || typeof resumed.data.verifier !== "string") {
    return redirect(
      authorizationErrorRedirect(resumed.request, "server_error", "Google authorization could not be completed"),
      resumed.headers,
    );
  }

  const user = await exchangeGoogleCode(request, env, code, resumed.data.verifier);
  const { allowedEmail } = requireGoogleCredentials(env);
  if (user.email.toLowerCase() !== allowedEmail) {
    return redirect(
      authorizationErrorRedirect(resumed.request, "access_denied", "This Google account is not authorized"),
      resumed.headers,
    );
  }

  const result = await oauth.completeAuthorization({
    request: resumed.request,
    userId: user.sub,
    metadata: { email: user.email },
    scope: [MCP_SCOPE],
    props: { email: user.email },
  });
  return redirect(result.redirectTo, resumed.headers);
}

async function handleOAuthClientProvisioning(request: Request, env: Env): Promise<Response> {
  if (!env.OAUTH_ADMIN_TOKEN) {
    return Response.json({ error: "OAuth client provisioning is not configured" }, { status: 503 });
  }
  if (request.headers.get("Authorization") !== `Bearer ${env.OAUTH_ADMIN_TOKEN}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected a JSON request body" }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.redirect_uri !== "string" || typeof body.client_name !== "string") {
    return Response.json({ error: "redirect_uri and client_name are required" }, { status: 400 });
  }

  let redirectUri: URL;
  try {
    redirectUri = new URL(body.redirect_uri);
  } catch {
    return Response.json({ error: "redirect_uri must be a valid HTTPS URL" }, { status: 400 });
  }
  if (redirectUri.protocol !== "https:" || redirectUri.username || redirectUri.password || redirectUri.hash) {
    return Response.json({ error: "redirect_uri must be a valid HTTPS URL" }, { status: 400 });
  }
  const clientName = body.client_name.trim();
  if (clientName.length === 0 || clientName.length > 100) {
    return Response.json({ error: "client_name must be 1 to 100 characters" }, { status: 400 });
  }

  const client = await env.OAUTH_PROVIDER.createClient({
    clientName,
    redirectUris: [redirectUri.toString()],
    grantTypes: ["authorization_code", "refresh_token"],
    responseTypes: ["code"],
  });

  return Response.json(
    {
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: redirectUri.toString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function handleDefaultRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/authorize") {
    return handleAuthorize(request, env);
  }
  if (url.pathname === "/callback") {
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
    }
    return handleGoogleCallback(request, env);
  }
  if (url.pathname === "/admin/oauth-clients" && request.method === "POST") {
    return handleOAuthClientProvisioning(request, env);
  }
  if (url.pathname === "/admin/oauth-clients") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  }
  if (url.pathname === "/health") {
    return Response.json({ ok: true });
  }
  if (url.pathname === "/agenda" && request.method === "GET") {
    const auth = request.headers.get("Authorization");
    if (env.API_TOKEN && auth !== `Bearer ${env.API_TOKEN}`) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const limit = Number(url.searchParams.get("limit") ?? "5");
    const agenda = await getAgenda(env.DB, Number.isFinite(limit) && limit > 0 ? limit : 5);
    return Response.json(agenda);
  }
  return Response.json({ error: "Not Found" }, { status: 404 });
}

const oauthProvider = new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: {
    fetch(request, env) {
      return handleMcpRequest(request, env);
    },
  },
  defaultHandler: {
    fetch: handleDefaultRequest,
  },
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register",
  scopesSupported: [MCP_SCOPE],
  requiredScopes: [MCP_SCOPE],
  resourceMetadata: {
    resource: MCP_RESOURCE,
    authorization_servers: ["https://time-keeper.chames.dev"],
    bearer_methods_supported: ["header"],
    resource_name: "Time Keeper MCP",
  },
  clientIdMetadataDocumentEnabled: true,
});

export function handleOAuthRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  return oauthProvider.fetch(request, env, ctx);
}
