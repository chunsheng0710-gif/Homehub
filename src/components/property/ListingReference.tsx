import { Copy } from "lucide-react";
import { toast } from "sonner";
import { listingRef } from "@/lib/listing-reference";
export function ListingReference({ id }: { id: string }) {
  const ref = listingRef(id);
  if (!ref) return null;
  return (
    <button
      type="button"
      className="flex min-h-11 max-w-full items-center gap-2 text-left text-xs text-muted-foreground"
      aria-label={"複製物件編號 " + ref}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(ref);
          toast.success("編號已複製，可貼到買屋或租屋的關鍵字欄");
        } catch {
          window.prompt("複製物件編號", ref);
        }
      }}
    >
      <Copy className="size-4 shrink-0" />
      <span>
        物件編號 <span className="block break-all font-mono tracking-tight">{ref}</span>
      </span>
    </button>
  );
}
