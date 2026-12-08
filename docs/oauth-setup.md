# MCP OAuth setup

The `/mcp` endpoint uses OAuth 2.1 authorization-code flow with PKCE. The Worker issues MCP access tokens and uses Google sign-in to restrict authorization to one Google account. The OAuth provider stores clients, authorization codes, and tokens in Cloudflare KV.

Use the custom domain `https://time-keeper.chames.dev/mcp` when configuring Claude or Gemini. The OAuth resource identifier is tied to this URL.

## 1. Create the OAuth KV namespace

```sh
npx wrangler kv namespace create OAUTH_KV
```

Copy the returned namespace ID into the `OAUTH_KV` binding in `wrangler.jsonc`, replacing `REPLACE_WITH_OAUTH_KV_NAMESPACE_ID`.

## 2. Create a Google OAuth client

In Google Cloud Console:

1. Configure the OAuth consent screen and add the Google account that should be allowed to authorize the MCP server as a test user if the app remains in testing mode.
2. Create an OAuth client ID of type **Web application**.
3. Add this exact authorized redirect URI:

   ```text
   https://time-keeper.chames.dev/callback
   ```

The Worker requests only the `openid` and `email` scopes. It does not retain Google's access token. These Google credentials are for the Worker only; do not enter them as the OAuth client credentials in Gemini.

## 3. Configure Worker secrets

Use the Google OAuth client ID and secret from the previous step. `ALLOWED_GOOGLE_EMAIL` must be the one account permitted to authorize clients.

```sh
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ALLOWED_GOOGLE_EMAIL
```

For local development, create `.dev.vars` with the same names and values. Do not commit that file. OAuth redirects must use the exact callback URI registered with Google; the deployed custom domain is the supported setup for Claude/Gemini connections.

## 4. Deploy and connect a client

Set a separate admin token to protect one-time Gemini client provisioning:

```sh
openssl rand -hex 32
npx wrangler secret put OAUTH_ADMIN_TOKEN
```

For Claude, connect directly to `https://time-keeper.chames.dev/mcp`; it can register itself through OAuth discovery.

For Gemini's manual OAuth client fields:

1. In Gemini, copy the redirect URI shown for the MCP connection.
2. Register that URI with the Worker, using an admin token:

   ```sh
   curl -sS -X POST https://time-keeper.chames.dev/admin/oauth-clients \
     -H "Authorization: Bearer $OAUTH_ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     --data '{"client_name":"Gemini","redirect_uri":"PASTE_GEMINI_REDIRECT_URI"}'
   ```

3. Enter the returned `client_id` and `client_secret` in Gemini. The MCP OAuth provider generates these credentials and stores only a hash of the secret. The secret is returned only once; store it securely.
4. Leave the Google client ID and secret in the Worker secrets configured above. Do not reuse those values in Gemini.
5. After provisioning, remove `OAUTH_ADMIN_TOKEN` with `npx wrangler secret delete OAUTH_ADMIN_TOKEN` if you do not expect to register more manual clients.

```sh
npm run typecheck
npm test
npm run deploy
```

For clients that support dynamic registration, configure the MCP server URL:

```text
https://time-keeper.chames.dev/mcp
```

The server publishes OAuth discovery metadata and supports dynamic client registration and Client ID Metadata Documents. Users must approve the client, then sign in with the configured Google account. Other Google accounts are denied.

The Quickshell widget continues to use the legacy `API_TOKEN` check for `/agenda`; that token is separate from MCP OAuth. Set it with `npx wrangler secret put API_TOKEN` if you use the widget. The current Worker allows `/agenda` requests when `API_TOKEN` is unset, so configure the token if that endpoint should not be public.
