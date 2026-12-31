import { useAuth } from "@/components/auth/AuthProvider";
import { AgentWorkbench } from "./AgentWorkbench";

// Mount only from the existing agent workspace; no alternate publishing route.
export function AgentWorkbenchEntry({
  openListing,
}: {
  openListing?:
    | ((id: string, filter: "all" | "draft" | "published" | "unlisted", page: number) => void)
    | undefined;
}) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p role="status">確認登入身分中…</p>;
  if (!user) return <p>請先登入房仲帳號。</p>;
  return <AgentWorkbench key={user.id} userId={user.id} openListing={openListing} />;
}
