import { taipeiDay, type AnonymousEvent } from "./analytics";
const KEY = "av-data5-consent-v1";
const SESSION = "av-data5-ephemeral-v1";
export const enabled = import.meta.env["VITE_DATA5_ANALYTICS"] === "1";
export function analyticsConsent() {
  try {
    return enabled && sessionStorage.getItem(KEY) === "yes";
  } catch {
    return false;
  }
}
export function setAnalyticsConsent(value: boolean) {
  try {
    if (value) sessionStorage.setItem(KEY, "yes");
    else {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(SESSION);
    }
  } catch {
    /* blocked storage means no analytics */
  }
}
function mayCollect() {
  return (
    analyticsConsent() &&
    !navigator.webdriver &&
    navigator.doNotTrack !== "1" &&
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl !== true
  );
}
function visitor() {
  const day = taipeiDay();
  let id = sessionStorage.getItem(SESSION);
  if (!id?.startsWith(day + ":")) {
    id = day + ":" + crypto.randomUUID();
    sessionStorage.setItem(SESSION, id);
  }
  return id.slice(day.length + 1);
}
function source(): AnonymousEvent["source"] {
  if (!document.referrer) return "direct";
  try {
    const hostname = new URL(document.referrer).hostname.toLowerCase();
    if (hostname === location.hostname) return "direct";
    if (
      /^(www\.)?(google\.(com|com\.tw)|bing\.com|search\.yahoo\.com|duckduckgo\.com)$/.test(
        hostname,
      )
    )
      return "search";
    if (
      /^(www\.|m\.|l\.)?(facebook\.com|instagram\.com|threads\.net|t\.co|x\.com|line\.me)$/.test(
        hostname,
      )
    )
      return "social";
  } catch {
    return "other";
  }
  return "other";
}
export function recordAnonymous(event: AnonymousEvent["event"], city: string | null = null) {
  if (!mayCollect()) return;
  try {
    const data: AnonymousEvent = {
      event,
      city,
      visitor: visitor(),
      id: crypto.randomUUID(),
      source: source(),
      consent: true,
    };
    // Same-origin, no cookies, no referrer, no URL or search text. No retries or offline queue.
    void fetch("/api/data5/analytics", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* storage/network failure does not interrupt the product */
  }
}

// Count once per property per tab/day, not every periodic visibility refetch.
// Listing ID is only a bounded in-memory deduplication key, never sent.
let propertyDay = "";
const viewed = new Set<string>();
export function recordPropertyView(id: string, city: string) {
  if (!mayCollect()) return;
  const day = taipeiDay();
  if (day !== propertyDay) {
    propertyDay = day;
    viewed.clear();
  }
  if (viewed.has(id) || viewed.size >= 256) return;
  viewed.add(id);
  recordAnonymous("property-view", city);
}
