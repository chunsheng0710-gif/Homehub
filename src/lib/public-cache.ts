import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { getPublicListing, searchPublicListings } from "@/lib/public-listings";
import type { SearchParams } from "@/lib/search-params";
import type { TransactionType } from "@/types/listing";

export const PUBLIC_QUERY_KEY = ["public-listings"] as const;
export const PUBLIC_REFRESH_MS = 30000;
export const publicFreshness = {
  staleTime: 0,
  gcTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: "always",
  refetchOnReconnect: "always",
  refetchInterval: PUBLIC_REFRESH_MS,
  retry: false,
} as const;

export function publicSearchQuery(search: SearchParams, mode: TransactionType, limit = 20) {
  return queryOptions({
    ...publicFreshness,
    queryKey: [...PUBLIC_QUERY_KEY, "search", mode, search, limit],
    queryFn: ({ signal }) => searchPublicListings(search, mode, limit, signal),
  });
}

export function publicDetailQuery(id: string) {
  return queryOptions({
    ...publicFreshness,
    queryKey: [...PUBLIC_QUERY_KEY, "detail", id],
    queryFn: ({ signal }) => getPublicListing(id, signal),
  });
}

export async function invalidatePublicListings(client: QueryClient) {
  await client.cancelQueries({ queryKey: PUBLIC_QUERY_KEY });
  client.removeQueries({ queryKey: PUBLIC_QUERY_KEY, type: "inactive" });
  await client.invalidateQueries({ queryKey: PUBLIC_QUERY_KEY });
}

export function canDisplayPublicData(query: {
  isFetching: boolean;
  isError: boolean;
  isPending: boolean;
  fetchStatus: string;
  isFetchedAfterMount: boolean;
}) {
  return (
    !query.isFetching &&
    !query.isError &&
    !query.isPending &&
    query.fetchStatus === "idle" &&
    query.isFetchedAfterMount
  );
}
