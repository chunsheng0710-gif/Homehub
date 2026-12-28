import { Heart, History } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { changeMemberFavorite, recordMemberView } from "@/lib/member-workspace.functions";
import { useMemberWorkspace, useWorkspaceAction } from "./useMemberWorkspace";

export function ListingMemberActions({
  listingId,
  compact = false,
}: {
  listingId: string;
  compact?: boolean;
}) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user && compact)
    return (
      <Link className="av-love" aria-label="登入以收藏" to="/login">
        <Heart size={20} />
      </Link>
    );
  if (!user)
    return (
      <Link to="/login" className="text-sm underline">
        登入後收藏物件
      </Link>
    );
  return <MemberActions compact={compact} key={user.id} userId={user.id} listingId={listingId} />;
}

function MemberActions({
  userId,
  listingId,
  compact,
}: {
  userId: string;
  listingId: string;
  compact: boolean;
}) {
  const { query, data } = useMemberWorkspace(userId);
  const { busy, run } = useWorkspaceAction(userId);
  const saved = data?.favorites.some((f) => f.reference.listing_id === listingId) ?? false;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        aria-label={saved ? "取消收藏" : "收藏物件"}
        className={compact ? "av-love" : undefined}
        variant="outline"
        aria-pressed={saved}
        disabled={busy || !data}
        onClick={() => {
          if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            navigator.vibrate?.(8);
          void run(
            () =>
              changeMemberFavorite({ data: { expectedOwner: userId, listingId, save: !saved } }),
            saved ? "已取消收藏" : "已收藏物件",
          );
        }}
      >
        <Heart className={saved ? "fill-current" : ""} />
        {!compact && (saved ? "取消收藏" : "收藏物件")}
      </Button>
      {!compact && (
        <Button
          variant="outline"
          disabled={busy || !data}
          onClick={() =>
            void run(
              () => recordMemberView({ data: { expectedOwner: userId, listingId } }),
              "已記錄瀏覽",
            )
          }
        >
          <History /> 記錄此次瀏覽
        </Button>
      )}
      {!compact && query.isError && (
        <Button onClick={() => void query.refetch()}>重試會員功能</Button>
      )}
    </div>
  );
}
