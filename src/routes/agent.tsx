import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { ListingDashboard } from "@/components/agent/ListingDashboard";

export const Route = createFileRoute("/agent")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "房仲物件後台｜HOMEHUB 房域" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AgentPage,
});

function AgentPage() {
  const { user, isLoading } = useAuth();
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <h1 className="text-3xl font-bold text-primary">房仲物件管理</h1>
      {isLoading ? (
        <p>確認登入身分中…</p>
      ) : user ? (
        <ListingDashboard key={user.id} userId={user.id} />
      ) : (
        <Link to="/auth">請先登入房仲帳號</Link>
      )}
    </section>
  );
}
