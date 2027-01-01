import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearPrivateQueries } from "@/lib/private-cache";

type AuthContextValue = {
  user: User | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    let observed = false;
    let currentId: string | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active || observed) return;
      currentId = data.session?.user.id ?? null;
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      observed = true;
      const nextId = session?.user.id ?? null;
      const sameSessionUser = currentId !== null && currentId === nextId;
      if (
        currentId !== nextId ||
        event === "SIGNED_OUT" ||
        (event === "USER_UPDATED" && !sameSessionUser)
      ) {
        clearPrivateQueries(queryClient);
      } else if (event === "USER_UPDATED") {
        // Recheck the same member's mounted forms in place. Evict other sensitive snapshots immediately.
        queryClient.removeQueries({
          queryKey: ["private"],
          predicate: (q) =>
            q.queryKey[1] !== nextId ||
            !q.isActive() ||
            !["account", "listing-editor", "listing-dashboard", "agent-progress"].includes(
              String(q.queryKey[2]),
            ),
        });
      }
      currentId = nextId;
      setUser(session?.user ?? null);
      setIsLoading(false);
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") queryClient.clear();
      else if ((event === "SIGNED_IN" || event === "USER_UPDATED") && sameSessionUser) {
        // Refetch active public results without evicting an in-window snapshot.
        // Private queries still follow the full invalidation path.
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] !== "public-listings",
        });
        void queryClient.refetchQueries(
          { queryKey: ["public-listings"], type: "active" },
          { cancelRefetch: false },
        );
      } else void queryClient.invalidateQueries();
      // Supabase can repeat SIGNED_IN on tab focus. Preserve the active route,
      // while queries above still revalidate ownership and signed privileges.
      if (!sameSessionUser || event === "SIGNED_OUT") void router.invalidate();
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      signOut: async () => {
        await queryClient.cancelQueries();
        queryClient.clear();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        await navigate({ to: "/auth", replace: true });
      },
    }),
    [isLoading, navigate, queryClient, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
