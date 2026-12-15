import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { founderKey, memberStatusChange, requireFounderSession } from "@/lib/founder";
import { changeFounderMemberStatus } from "@/lib/founder.functions";
import { invalidatePublicListings } from "@/lib/public-cache";

type Status = "active" | "suspended";

export function MemberStatusControl({
  userId,
  memberId,
  status,
}: {
  userId: string;
  memberId: string;
  status: Status;
}) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const to = status === "active" ? "suspended" : "active";
  const action = status === "active" ? "停權會員" : "恢復會員";
  const input = memberStatusChange.safeParse({
    expectedOwner: userId,
    targetId: memberId,
    from: status,
    to,
    reason,
  });

  async function submit() {
    if (!input.success || !confirmed || busy) return;
    setBusy(true);
    try {
      const result = await changeFounderMemberStatus({ data: input.data });
      requireFounderSession(userId, result.ownerId, result.changed);
      toast.success("會員狀態已更新");
      setReason("");
      setConfirmed(false);
    } catch {
      toast.error("會員狀態異動失敗，請重新確認");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: founderKey(userId) });
        await invalidatePublicListings(client);
      } finally {
        setBusy(false);
      }
    }
  }

  if (userId === memberId) return null;
  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs text-muted-foreground">
        停權會限制會員功能；恢復後，原有權限與符合公開條件的物件可能重新生效。
      </p>
      <label className="block">
        狀態異動原因
        <textarea
          className="mt-1 w-full rounded-lg border bg-background p-2"
          maxLength={500}
          value={reason}
          disabled={busy}
          onChange={(event) => {
            setReason(event.target.value);
            setConfirmed(false);
          }}
        />
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        確認會員身分及狀態異動
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={!input.success || !confirmed || busy}
        onClick={() => void submit()}
      >
        {action}
      </Button>
    </div>
  );
}
