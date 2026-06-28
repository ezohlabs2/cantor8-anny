// ============================================================
// auth.ts — Keycloak client-credentials token fetcher
// ============================================================
import fs   from "fs";
import path from "path";
import { AUTH_BASE_URL, CLIENT_ID, SECRET_FILE } from "./config";

function readClientSecret(): string {
  const secretPath = path.resolve(__dirname, "..", SECRET_FILE);
  return fs.readFileSync(secretPath, "utf-8").trim();
}

/**
 * Fetches a fresh JWT access token from Keycloak using client_credentials flow.
 * Returns the raw token string.
 */
export async function getToken(): Promise<string> {
  const secret = readClientSecret();

  const body = new URLSearchParams({
    grant_type:    "client_credentials",
    client_id:     CLIENT_ID,
    client_secret: secret,
  });

  const res = await fetch(
    `${AUTH_BASE_URL}/realms/master/protocol/openid-connect/token`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body:    body.toString(),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Auth failed (${res.status}): ${text}`);
  }

  const json = (await res.json()) as { access_token: string };
  return json.access_token;
}

// ── Quick smoke-test when run directly ──────────────────────
if (require.main === module) {
  (async () => {
    try {
      const token = await getToken();
      console.log("✅  Token obtained successfully.");
      console.log(`    First 40 chars: ${token.slice(0, 40)}…`);
    } catch (err) {
      console.error("❌  Failed to obtain token:", err);
      process.exit(1);
    }
  })();
}
