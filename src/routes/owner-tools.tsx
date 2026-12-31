import { createFileRoute } from "@tanstack/react-router";
import { OwnerPreparation } from "@/components/owner-tools/OwnerPreparation";
import { useAuth } from "@/components/auth/AuthProvider";
export const Route = createFileRoute("/owner-tools")({
  head: () => ({
    meta: [{ title: "屋主刊登準備｜ARELVONI 寓序里" }, { name: "robots", content: "noindex" }],
  }),
  component: Owner,
});
function Owner() {
  const { user, isLoading } = useAuth();
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 pb-32">
      {isLoading ? <p>確認狀態中…</p> : <OwnerPreparation key={user?.id ?? "guest"} />}
    </main>
  );
}
