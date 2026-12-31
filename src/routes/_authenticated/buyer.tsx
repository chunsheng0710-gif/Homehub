import { createFileRoute } from "@tanstack/react-router";
import { BuyerCenter } from "@/buyer/BuyerCenter";

export const Route = createFileRoute("/_authenticated/buyer")({
  head: () => ({
    meta: [
      { title: "購屋決策中心｜ARELVONI 寓序里" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: BuyerRoute,
});
function BuyerRoute() {
  if (import.meta.env["VITE_BUYER_WORKSPACE"] !== "1") {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-bold">購屋決策中心</h1>
        <p>此服務尚未開放。</p>
      </main>
    );
  }
  return <BuyerCenter />;
}
