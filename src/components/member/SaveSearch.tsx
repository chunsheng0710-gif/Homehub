import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { savedFilters } from "@/lib/member-workspace";
import { saveMemberSearch } from "@/lib/member-workspace.functions";
import type { SearchParams } from "@/lib/search-params";
import type { TransactionType } from "@/types/listing";
import { useWorkspaceAction } from "./useMemberWorkspace";

export function SaveSearch({ search, mode }: { search: SearchParams; mode: TransactionType }) {
  const { user, isLoading } = useAuth();
  if (isLoading || !user) return null;
  return <SaveForm key={user.id} userId={user.id} search={search} mode={mode} />;
}

function SaveForm({
  userId,
  search,
  mode,
}: {
  userId: string;
  search: SearchParams;
  mode: TransactionType;
}) {
  const [label, setLabel] = useState("");
  const { busy, run } = useWorkspaceAction(userId);
  const { page: _page, ...filters } = search;
  const parsed = savedFilters.safeParse(filters);
  return (
    <form
      className="my-4 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed.success || !label.trim() || busy) return;
        void run(
          () =>
            saveMemberSearch({
              data: { expectedOwner: userId, label, mode, filters: parsed.data },
            }),
          "搜尋條件已儲存",
        );
      }}
    >
      <label className="min-w-0 flex-1 text-sm">
        搜尋名稱
        <input
          className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          maxLength={80}
          required
        />
      </label>
      <Button type="submit" disabled={busy || !parsed.success || !label.trim()}>
        儲存搜尋
      </Button>
    </form>
  );
}
