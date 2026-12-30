import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { ListingDashboard } from "@/components/agent/ListingDashboard";
import { PublicAgentCard } from "@/components/agent/PublicAgentCard";
import { z } from "zod";

export const Route = createFileRoute("/agent")({
  ssr: false,
  validateSearch: (raw: Record<string, unknown>): { card?: string; create?: boolean } => {
    const card = z.string().uuid().safeParse(raw["card"]);
    return card.success
      ? { card: card.data }
      : raw["create"] === true || raw["create"] === "true"
        ? { create: true }
        : {};
  },
  head: () => ({
    meta: [{ title: "房仲物件後台｜ARELVONI 寓序里" }, { name: "robots", content: "noindex" }],
  }),
  component: AgentPage,
});

function AgentPage() {
  const { user, isLoading } = useAuth();
  const { card, create } = Route.useSearch();
  if (card)
    return (
      <main className="mx-auto max-w-3xl px-5 py-8">
        <PublicAgentCard key={card} id={card} />
      </main>
    );
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-5 py-6 md:py-10">
      <div className={create ? "sr-only" : "av-page-heading"}>
        <p className="av-kicker text-sky-deep">AGENT WORKSPACE</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-primary">房仲物件管理</h1>
        <p className="mt-2 text-sm text-muted-foreground">管理授權物件、刊登額度與專業服務。</p>
      </div>
      {isLoading ? (
        <p>確認登入身分中…</p>
      ) : user ? (
        <ListingDashboard
          startNew={create === true}
          key={user.id + String(create)}
          userId={user.id}
        />
      ) : (
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          請先登入房仲帳號
        </Link>
      )}
    </section>
  );
}
