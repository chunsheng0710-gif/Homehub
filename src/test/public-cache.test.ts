import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  canDisplayPublicData,
  invalidatePublicListings,
  publicDetailQuery,
  publicSearchQuery,
  PUBLIC_REFRESH_MS,
} from "@/lib/public-cache";

describe("public query freshness", () => {
  it("unifies search, featured and detail cache keys", () => {
    expect(publicSearchQuery({}, "sale").queryKey[0]).toBe("public-listings");
    expect(publicSearchQuery({}, "rent", 3).queryKey[0]).toBe("public-listings");
    expect(publicDetailQuery("id").queryKey[0]).toBe("public-listings");
  });

  it("refreshes every thirty seconds and on reconnect", () => {
    const options = publicSearchQuery({}, "rent");
    expect(options.refetchInterval).toBe(PUBLIC_REFRESH_MS);
    expect(options.refetchOnReconnect).toBe("always");
    expect(options.staleTime).toBe(0);
  });

  it("evicts public cache without touching private data", async () => {
    const client = new QueryClient();
    const search = publicSearchQuery({}, "sale").queryKey;
    const detail = publicDetailQuery("id").queryKey;
    client.setQueryData(search, { listings: [], total: 0, page: 1, size: 20 });
    client.setQueryData(detail, null);
    client.setQueryData(["private", "owner"], "private");
    await invalidatePublicListings(client);
    expect(client.getQueryData(search)).toBeUndefined();
    expect(client.getQueryData(detail)).toBeUndefined();
    expect(client.getQueryData(["private", "owner"])).toBe("private");
    client.clear();
  });

  it("hides stale data while fetching, offline or before the mount recheck", () => {
    const ready = {
      isFetching: false,
      isError: false,
      isPending: false,
      fetchStatus: "idle",
      isFetchedAfterMount: true,
    };
    expect(canDisplayPublicData(ready)).toBe(true);
    expect(canDisplayPublicData({ ...ready, isFetching: true })).toBe(false);
    expect(canDisplayPublicData({ ...ready, isError: true })).toBe(false);
    expect(canDisplayPublicData({ ...ready, fetchStatus: "paused" })).toBe(false);
    expect(canDisplayPublicData({ ...ready, isFetchedAfterMount: false })).toBe(false);
  });
});
