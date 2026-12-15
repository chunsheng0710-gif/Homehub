import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { getMemberWorkspace } from "@/lib/member-workspace.functions";
import { workspaceQueryKey } from "@/lib/member-workspace";
import { assertSessionOwner } from "@/lib/private-cache";
import { publicFreshness, canDisplayPublicData } from "@/lib/public-cache";

export function useMemberWorkspace(userId: string) {
  const query = useQuery({
    ...publicFreshness,
    queryKey: workspaceQueryKey(userId),
    queryFn: async () => {
      const result = await getMemberWorkspace({ data: { expectedOwner: userId } });
      assertSessionOwner(userId, result.ownerId);
      return result;
    },
  });
  return { query, data: canDisplayPublicData(query) ? query.data : undefined };
}

export function useWorkspaceAction(userId: string) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<{ ownerId: string }>, message: string) {
    setBusy(true);
    try {
      const result = await action();
      assertSessionOwner(userId, result.ownerId);
      toast.success(message);
    } catch {
      toast.error("操作失敗，請確認登入狀態及物件資格");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: workspaceQueryKey(userId) });
      } finally {
        setBusy(false);
      }
    }
  }
  return { busy, run };
}
