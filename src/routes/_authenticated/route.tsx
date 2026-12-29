import { useEffect } from "react";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    return { verifiedId: error ? null : (data.user?.id ?? null) };
  },
  component: VerifiedAccount,
});

function VerifiedAccount() {
  const { verifiedId } = Route.useRouteContext();
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const allowed = !!verifiedId && user?.id === verifiedId;

  // Wait for the client-only route to mount before replacing its history entry.
  // Redirecting during hydration can invalidate WebKit's current route match.
  useEffect(() => {
    if (!isLoading && !allowed) void navigate({ to: "/login", replace: true });
  }, [isLoading, allowed, navigate]);

  if (isLoading || !allowed) return <p role="status">確認登入身分中…</p>;
  return <Outlet />;
}
