import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useListingSnapshot, LISTING_RECHECK_MS } from "@/lib/use-listing-snapshot";
import { publicSearchQuery } from "@/lib/public-cache";
import { validateSearchParams, type SearchParams } from "@/lib/search-params";
import { SearchPage } from "@/components/search/SearchPage";

const listQuery = (s: SearchParams) => publicSearchQuery(s, "rent");

export const Route = createFileRoute("/rent")({
  validateSearch: (raw: Record<string, unknown>): SearchParams => validateSearchParams(raw),
  head: () => ({
    links: [{ rel: "canonical", href: "https://arelvoni.onrender.com/rent" }],
    meta: [
      { property: "og:url", content: "https://arelvoni.onrender.com/rent" },
      { title: "租屋搜尋｜ARELVONI 寓序里" },
      { name: "description", content: "依行政區、月租金、坪數與房數搜尋出租公開物件。" },
      { property: "og:title", content: "租屋搜尋｜ARELVONI 寓序里" },
      { property: "og:description", content: "依行政區、月租金、坪數與房數搜尋全台出租公開物件。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const options = listQuery(search);
  const query = useQuery({ ...options, refetchInterval: LISTING_RECHECK_MS });
  const data = useListingSnapshot(query, options.queryKey);
  return (
    <SearchPage
      mode="rent"
      title="租屋"
      search={search}
      listings={data?.listings ?? []}
      total={data?.total ?? 0}
      page={data?.page ?? search.page ?? 1}
      loading={!data && !query.isError}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      onChange={(patch) =>
        navigate({
          search: (prev) => ({ ...prev, page: 1, ...patch }),
          replace: true,
          resetScroll: false,
        })
      }
      onClear={() => navigate({ search: {}, replace: true, resetScroll: false })}
    />
  );
}
