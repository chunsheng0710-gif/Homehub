import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { viewingRequestMessage, taiwanDate, viewingSlots } from "@/lib/viewing-request";
import { inquiryCreate } from "@/lib/inquiries";
import { createInquiry } from "@/lib/inquiries.functions";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";

export function ListingInquiry({ listingId }: { listingId: string }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) {
    return (
      <section className="rounded-xl border p-4">
        <h2 className="font-semibold">詢問物件</h2>
        <Link to="/login" hash={"property-" + listingId} className="underline">
          登入後詢問房仲
        </Link>
      </section>
    );
  }
  return <InquiryForm key={user.id + listingId} userId={user.id} listingId={listingId} />;
}

function InquiryForm({ userId, listingId }: { userId: string; listingId: string }) {
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const [viewing, setViewing] = useState(false);
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const now = new Date();
  const request = viewing ? viewingRequestMessage(date, slot, now) : null;
  const [expired, setExpired] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"sent" | "error" | null>(null);
  const input = inquiryCreate.safeParse({
    expectedOwner: userId,
    listingId,
    message: viewing ? (request ?? "") : message,
    ...(viewing ? { viewing: { day: date, slot: viewingSlots.findIndex((v) => v === slot) } } : {}),
    consent: consent ? "inquiry-v1" : "",
  });

  async function submit() {
    if (!input.success || busy) return;
    if (viewing && !viewingRequestMessage(date, slot, new Date())) {
      setExpired(true);
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const response = await createInquiry({ data: input.data });
      assertSessionOwner(userId, response.ownerId);
      setMessage("");
      setViewing(false);
      setDate("");
      setSlot("");
      setConsent(false);
      setResult("sent");
      await client.invalidateQueries({ queryKey: privateQueryKey("inquiries-consumer", userId) });
    } catch {
      setResult("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="物件詢問" className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">聯絡房仲與預約看房</h2>
      <p className="text-sm text-muted-foreground">
        可提出看房時段或物件問題。送出後仍需房仲確認，並非已完成預約。
      </p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-wrap gap-2" aria-label="詢問範本">
          <Button
            type="button"
            variant="outline"
            disabled={busy || message.length > 0}
            onClick={() => setViewing(true)}
          >
            預約看房
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || message.length > 0}
            onClick={() => {
              setViewing(false);
              setMessage("您好，我想了解這間物件的詳細資訊。");
            }}
          >
            詢問詳情
          </Button>
        </div>
        {viewing && (
          <div className="space-y-3 rounded-2xl bg-secondary p-4">
            <ol aria-label="看房申請進度" className="grid grid-cols-3 gap-1 text-center text-sm">
              {["選日期", "選時段", "確認送出"].map((label, i) => (
                <li
                  key={label}
                  aria-current={i === (!date ? 0 : !request ? 1 : 2) ? "step" : undefined}
                  className="rounded-xl py-3 aria-current:bg-primary aria-current:text-primary-foreground"
                >
                  {label}
                </li>
              ))}
            </ol>
            <p className="text-sm">可選今天起 30 天內尚未開始的時段。</p>
            {(expired ||
              (date && !viewingSlots.some((item) => viewingRequestMessage(date, item, now)))) && (
              <p role="alert">請重新選擇可用日期與時段。</p>
            )}
            <label className="block text-sm">
              希望看房日期（台灣時間）
              <input
                type="date"
                className="mt-1 block w-full min-w-0 rounded-lg border bg-background p-2"
                min={taiwanDate(now)}
                max={taiwanDate(new Date(now.getTime() + 30 * 86400000))}
                value={date}
                disabled={busy}
                onChange={(event) => {
                  setDate(event.target.value);
                  setSlot("");
                  setExpired(false);
                }}
              />
            </label>
            <label className="block text-sm">
              希望看房時段
              <select
                className="mt-1 block w-full rounded-lg border bg-background p-2"
                value={slot}
                disabled={busy}
                onChange={(event) => {
                  setSlot(event.target.value);
                  setExpired(false);
                }}
              >
                <option value="">請選擇</option>
                {viewingSlots.map((item) => (
                  <option
                    key={item}
                    value={item}
                    disabled={!viewingRequestMessage(date, item, now)}
                  >
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setViewing(false)}
            >
              改為一般詢問
            </Button>
          </div>
        )}
        <label className="block text-sm">
          詢問內容
          <textarea
            className="mt-1 w-full rounded-lg border bg-background p-3"
            maxLength={1000}
            value={viewing ? (request ?? "") : message}
            disabled={busy || viewing}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          請勿填寫身分證、付款資訊或其他敏感資料。每小時最多5筆、每日20筆。
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(event) => setConsent(event.target.checked)}
          />
          同意將詢問內容提供給此物件負責房仲，可在會員中心撤回。
        </label>
        <Button type="submit" disabled={!input.success || busy}>
          送出詢問
        </Button>
      </form>
      {result === "sent" && <p role="status">詢問已送出，可至會員中心查詢。</p>}
      {result === "error" && <p role="alert">無法送出詢問，請確認物件狀態、帳號資格及詢問額度。</p>}
    </section>
  );
}
