import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { searchListings } from "@/lib/listings";
import { toFilters, validateSearchParams, type SearchParams } from "@/lib/search-params";
import { SearchPage } from "@/components/search/SearchPage";

const listQuery = (s: SearchParams) =>
  queryOptions({
    queryKey: ["listings", "rent", s],
    queryFn: () => searchListings(toFilters(s, "rent")),
  });

export const Route = createFileRoute("/rent")({
  validateSearch: (raw: Record<string, unknown>): SearchParams => validateSearchParams(raw),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(listQuery(deps)),
  head: () => ({
    meta: [
      { title: "台中租屋搜尋｜HOMEHUB 房域" },
      { name: "description", content: "依行政區、月租金、坪數與房數搜尋台中出租範例物件。" },
      { property: "og:title", content: "台中租屋搜尋｜HOMEHUB 房域" },
      { property: "og:description", content: "依行政區、月租金、坪數與房數搜尋台中出租範例物件。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(listQuery(search));
  return (
    <SearchPage
      mode="rent"
      title="台中租屋"
      search={search}
      listings={data}
      onChange={(patch) =>
        navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })
      }
      onClear={() => navigate({ search: {}, replace: true, resetScroll: false })}
    />
  );
}
