import type { QueryClient } from "@tanstack/react-query";

export const privateQueryKey = (scope: string, userId: string) => ["private", userId, scope];

export function clearPrivateQueries(client: QueryClient) {
  void client.cancelQueries({ queryKey: ["private"] });
  client.removeQueries({ queryKey: ["private"] });
}

export function assertSessionOwner(expected: string, actual: string) {
  if (expected !== actual) throw new Error("登入身分已變更，請重新整理");
}

// Keep a mounted form only on transport errors. A failed identity/permission check must still close it.
export function isTransientRead(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" ||
      (error.name === "TypeError" &&
        /^(failed to fetch|load failed|networkerror when attempting to fetch resource\.?|network request failed)$/i.test(
          error.message,
        )))
  );
}
