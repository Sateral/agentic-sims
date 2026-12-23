/**
 * Optional password gate for a hosted dashboard. With DASHBOARD_PASSWORD unset (local use) it is off.
 * The session cookie holds an HMAC of a fixed label keyed by the password, so changing the
 * password signs everyone out. Uses Web Crypto so the proxy and server actions share it.
 */
export const SESSION_COOKIE = "reels_session";

export function authEnabled(): boolean {
  return Boolean(process.env.DASHBOARD_PASSWORD);
}

export async function sessionToken(password = process.env.DASHBOARD_PASSWORD ?? ""): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("reels-dashboard-session-v1"));
  return Buffer.from(sig).toString("base64url");
}

/** Constant-time comparison, so response timing does not leak how much of a guess matched. */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
