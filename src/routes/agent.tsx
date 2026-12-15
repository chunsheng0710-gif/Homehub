import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "@/components/ComingSoon";

export const Route = createFileRoute("/agent")({
  head: () => ({
    meta: [
      { title: "經紀人後台｜HOMEHUB 房域" },
      { name: "description", content: "HOMEHUB 房域經紀人後台頁面，即將推出。" },
      { property: "og:title", content: "經紀人後台｜HOMEHUB 房域" },
      { property: "og:description", content: "HOMEHUB 房域經紀人後台頁面，即將推出。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingSoon title="經紀人後台" />,
});
