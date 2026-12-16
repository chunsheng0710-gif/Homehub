import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { founderKey, listingModerationChange, requireFounderSession } from "@/lib/founder";
import { changeFounderListingBlock } from "@/lib/founder.functions";
import { invalidatePublicListings } from "@/lib/public-cache";

export function ListingModerationControl({
  userId,
  listingId,
  blocked,
}: {
  userId: string;
  listingId: string;
  blocked: boolean;
}) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = listingModerationChange.safeParse({
    expectedOwner: userId,
    listingId,
    block: !blocked,
    reason,
  });

  async function submit() {
    if (!input.success || !confirmed || busy) return;
    setBusy(true);
    try {
      const result = await changeFounderListingBlock({ data: input.data });
      requireFounderSession(userId, result.ownerId, true);
      toast.success(result.changed ? "物件處分已更新" : "物件處分沒有變更");
      setReason("");
      setConfirmed(false);
    } catch {
      toast.error("物件處分失敗，請重新確認");
    } finally {
      try {
        await client.invalidateQueries({ queryKey: founderKey(userId) });
        await invalidatePublicListings(client);
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="font-semibold">{blocked ? "刊登已封鎖" : "刊登未封鎖"}</p>
      <p className="text-xs text-muted-foreground">
        解除封鎖不會自動上架，房仲仍須符合原有刊登條件。
      </p>
      <label className="block">
        物件處分原因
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
        確認物件及處分內容
      </label>
      <Button
        type="button"
        variant={blocked ? "outline" : "destructive"}
        disabled={!input.success || !confirmed || busy}
        onClick={() => void submit()}
      >
        {blocked ? "解除刊登封鎖" : "強制下架並封鎖"}
      </Button>
    </div>
  );
}
