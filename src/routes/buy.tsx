import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { searchPublicListings } from "@/lib/public-listings";
import { validateSearchParams, type SearchParams } from "@/lib/search-params";
import { SearchPage } from "@/components/search/SearchPage";

const listQuery = (s: SearchParams) =>
  queryOptions({
    queryKey: ["public-listings", "sale", s],
    queryFn: () => searchPublicListings(s, "sale"),
  });

export const Route = createFileRoute("/buy")({
  validateSearch: (raw: Record<string, unknown>): SearchParams => validateSearchParams(raw),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(listQuery(deps)),
  head: () => ({
    meta: [
      { title: "買屋搜尋｜HOMEHUB 房域" },
      { name: "description", content: "依行政區、總價、坪數與房數搜尋出售公開物件。" },
      { property: "og:title", content: "買屋搜尋｜HOMEHUB 房域" },
      { property: "og:description", content: "依行政區、總價、坪數與房數搜尋台中出售公開物件。" },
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
      mode="sale"
      title="買屋"
      search={search}
      listings={data.listings}
      total={data.total}
      page={data.page}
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
