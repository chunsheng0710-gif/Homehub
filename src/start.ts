import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { setResponseHeader } from "@tanstack/react-start/server";
import { createCspNonce, noncePolicy } from "./lib/security-headers.server";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const cspMiddleware = createMiddleware().server(({ next }) => {
  if (!import.meta.env.PROD) return next();
  const cspNonce = createCspNonce();
  setResponseHeader(
    "Content-Security-Policy",
    noncePolicy(cspNonce, import.meta.env["VITE_SUPABASE_URL"]),
  );
  return next({ context: { cspNonce } });
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [cspMiddleware, errorMiddleware, csrfMiddleware],
}));
