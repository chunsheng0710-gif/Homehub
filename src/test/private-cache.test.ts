import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { assertSessionOwner, clearPrivateQueries, privateQueryKey } from "@/lib/private-cache";

describe("private member cache", () => {
  it("separates two identities", () => {
    const client = new QueryClient();
    client.setQueryData(privateQueryKey("account", "a"), { email: "a@example.test" });
    expect(client.getQueryData(privateQueryKey("account", "b"))).toBeUndefined();
  });

  it("removes member and admin data without removing public data", () => {
    const client = new QueryClient();
    client.setQueryData(privateQueryKey("account", "a"), 1);
    client.setQueryData(privateQueryKey("admin-review", "a"), 2);
    client.setQueryData(privateQueryKey("agent-progress", "a"), 3);
    client.setQueryData(["public"], 4);
    clearPrivateQueries(client);
    expect(client.getQueriesData({ queryKey: ["private"] })).toEqual([]);
    expect(client.getQueryData(["public"])).toBe(4);
  });

  it("rejects a response belonging to another session", () => {
    expect(() => assertSessionOwner("a", "b")).toThrow();
    expect(() => assertSessionOwner("a", "a")).not.toThrow();
  });
});
