import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { withPhotoRuntime } from "./lib/photo-runtime.server";
import { legacyRedirect } from "./lib/legacy-redirect.server";
import { secureResponse } from "./lib/security-headers.server";
import { applyIndexPolicy } from "./lib/data5/index-policy";
import { guardMultipart } from "./lib/multipart-limit.server";

if (process.env["RENDER"] === "true" && process.env["HOMEHUB_PHOTO_RELEASE"] === "raster-v1") {
  void import("./lib/photo-health.server")
    .then((m) => m.reportPhotoHealth())
    .catch(() => console.warn("ARELVONI_PHOTO_BOOT unavailable"));
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const redirect = legacyRedirect(
        request,
        typeof process !== "undefined" && process.env["ARELVONI_LEGACY_REDIRECT"] === "1",
      );
      if (redirect) return secureResponse(redirect);
      if (new URL(request.url).pathname.startsWith("/api/listing-photos/")) {
        const { handlePublicPhoto } = await import("./lib/public-photo-runtime.server");
        return secureResponse(applyIndexPolicy(request, await handlePublicPhoto(request)));
      }
      const path = new URL(request.url).pathname;
      const data5 =
        path === "/sitemap.xml" ||
        path === "/market-report" ||
        path.startsWith("/market-report/") ||
        path.startsWith("/api/data5/");
      if (data5) {
        const { handleData5 } = await import("./lib/data5/http.server");
        const handled = await handleData5(request);
        if (handled) return secureResponse(handled, import.meta.env.PROD);
      }
      const handler = await getServerEntry();
      const response = await guardMultipart(request, async (bounded) =>
        withPhotoRuntime(env, () => handler.fetch(bounded, env, ctx)),
      );
      return secureResponse(
        applyIndexPolicy(request, await normalizeCatastrophicSsrResponse(response)),
        import.meta.env.PROD,
      );
    } catch (error) {
      console.error(error);
      return secureResponse(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        import.meta.env.PROD,
      );
    }
  },
};
