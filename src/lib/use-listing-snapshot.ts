import { useEffect, useState } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { canDisplayPublicData, PUBLIC_REFRESH_MS } from "./public-cache";

// Public listings only. Revalidate slightly early, never extend the original
// 30-second window, and never bridge mount, invalidation, offline or failure.
export const LISTING_RECHECK_MS = PUBLIC_REFRESH_MS - 2000;
export function useListingSnapshot<T>(q: UseQueryResult<T>, key: readonly unknown[]) {
  const client = useQueryClient();
  const [, tick] = useState(0);
  const deadline = q.dataUpdatedAt + PUBLIC_REFRESH_MS;
  const refreshing =
    q.isRefetching &&
    q.isSuccess &&
    q.isFetchedAfterMount &&
    !q.isPlaceholderData &&
    q.fetchStatus === "fetching";
  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => tick((n) => n + 1), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline, refreshing]);
  if (canDisplayPublicData(q)) return q.data;
  if (
    !refreshing ||
    Date.now() >= deadline ||
    typeof navigator === "undefined" ||
    !navigator.onLine
  )
    return;
  const entry = client.getQueryState(key);
  if (entry && entry.data === q.data && !entry.isInvalidated) return q.data;
  return undefined;
}
