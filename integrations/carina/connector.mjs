// Trusted connector process ONLY. Bind these two methods as tools. Never expose
// the environment, fetch, endpoint selection or credential generation to a model.
import { createHash, randomBytes } from "node:crypto";

export function provision(storeSecret) {
  const token = "carina_" + randomBytes(32).toString("hex");
  return Promise.resolve(storeSecret(token)).then(
    () => "carina-sha256:" + createHash("sha256").update(token).digest("hex"),
  );
}
export function carina({ projectRef, publishableKey, secret }) {
  if (
    !/^[a-z0-9]{20}$/.test(projectRef) ||
    !publishableKey.startsWith("sb_publishable_") ||
    !/^carina_[0-9a-f]{64}$/.test(secret)
  )
    throw new Error("Invalid connector configuration");
  const endpoint = "https://" + projectRef + ".supabase.co/rest/v1/rpc/carina_review";
  async function request(body) {
    try {
      const result = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        headers: {
          apikey: publishableKey,
          "content-type": "application/json",
          "x-arelvoni-carina": secret,
        },
        body: JSON.stringify(body),
      });
      if (result.ok) return await result.json();
    } catch {
      /* Don't serialize requests, traces or secrets. Never automatically retry. */
    }
    throw new Error("Review unavailable or unconfirmed. Check the queue before retrying.");
  }
  return Object.freeze({
    pending: () => request({ _action: "pending" }),
    decide({ id, revision, decision, reason }) {
      if (
        !["approved", "rejected", "needs_revision"].includes(decision) ||
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.length > 1000 ||
        typeof id !== "string" ||
        typeof revision !== "string"
      )
        throw new Error("Invalid review");
      return request({
        _action: decision,
        _application: id,
        _revision: revision,
        _reason: reason.trim(),
      });
    },
  });
}
