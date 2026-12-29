import { listingPriceTwd, priceInput } from "@/lib/listing-price";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
import { Button } from "@/components/ui/button";
import { readDraft, saveDraft } from "@/lib/listing-draft.functions";
import { saveDraftInput } from "@/lib/listing-draft";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import type { Tables } from "@/integrations/supabase/types";

export function ListingEditor({
  userId,
  listingId,
  onClose,
  onSaved,
}: {
  userId: string;
  listingId: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const query = useQuery({
    queryKey: [...privateQueryKey("listing-editor", userId), listingId],
    queryFn: async () => {
      if (!listingId) throw new Error("No listing");
      const result = await readDraft({ data: { listingId } });
      assertSessionOwner(userId, result.ownerId);
      return result;
    },
    enabled: listingId !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (listingId && query.isPending) return <p>讀取草稿中…</p>;
  if (listingId && query.isError)
    return (
      <div>
        <p role="alert">無法讀取草稿或權限不足。</p>
        <Button onClick={onClose}>返回</Button>
      </div>
    );
  return (
    <DraftForm
      userId={userId}
      listingId={listingId}
      initial={query.data?.listing}
      address={query.data?.exactAddress ?? ""}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function DraftForm({
  preview = false,
  userId,
  listingId,
  initial,
  address,
  onClose,
  onSaved,
}: {
  userId: string;
  listingId: string | null;
  preview?: boolean;
  initial: Tables<"property_listings"> | undefined;
  address: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [transaction, setTransaction] = useState(initial?.transaction_type ?? "sale");
  const [city, setCity] = useState(normalizeCity(initial?.city ?? "台中市"));
  const [district, setDistrict] = useState(normalizeDistrict(initial?.district ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview || busy) return;
    const data = new FormData(event.currentTarget);
    const str = (key: string) => String(data.get(key) ?? "");
    const num = (key: string) => (str(key).trim() === "" ? NaN : Number(str(key)));
    const optional = (key: string) => (str(key).trim() === "" ? null : num(key));
    const parsed = saveDraftInput.safeParse({
      listingId,
      expectedOwner: userId,
      exactAddress: str("exact_address"),
      fields: {
        title: str("title"),
        transaction_type: transaction,
        property_type: str("property_type"),
        city: str("city"),
        district: str("district"),
        street_label: str("street_label"),
        price_twd: listingPriceTwd(str("price_twd"), transaction),
        area_ping: num("area_ping"),
        bedrooms: num("bedrooms"),
        living_rooms: num("living_rooms"),
        bathrooms: num("bathrooms"),
        floor: optional("floor"),
        total_floors: optional("total_floors"),
        building_age_years: optional("building_age_years"),
        has_parking: data.has("has_parking"),
        description: str("description"),
      },
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues.find((issue) => issue.message.includes("外站連結"))?.message ??
          "請確認必填欄位、價格、坪數、樓層及地址格式。",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await saveDraft({ data: parsed.data });
      assertSessionOwner(userId, result.ownerId);
      await onSaved();
    } catch {
      setError("儲存失敗，請確認房仲資格及物件狀態。");
    } finally {
      setBusy(false);
    }
  }
  const inputClass = "min-h-11 w-full rounded-lg border border-border bg-background px-3";
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border p-4">
      <h2 className="text-xl font-bold">{listingId ? "編輯物件" : "新增物件草稿"}</h2>
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1">
          交易類型
          <select
            value={transaction}
            onChange={(event) => setTransaction(event.target.value === "rent" ? "rent" : "sale")}
            className={inputClass}
          >
            <option value="sale">買賣</option>
            <option value="rent">租賃</option>
          </select>
        </label>
        <label className="grid gap-1">
          房屋類型
          <select
            name="property_type"
            defaultValue={initial?.property_type ?? "apartment"}
            className={inputClass}
          >
            <option value="apartment">公寓</option>
            <option value="elevator_building">電梯大樓</option>
            <option value="townhouse">透天</option>
            <option value="walkup">無電梯住宅</option>
            <option value="studio">套房</option>
          </select>
        </label>
        {(
          [
            ["title", "物件標題", 120],
            ["street_label", "公開路段（勿填門牌）", 120],
          ] as const
        ).map(([key, label, max]) => (
          <label key={key} className="grid gap-1">
            {label}
            <input
              name={key}
              defaultValue={initial?.[key] ?? ""}
              required
              maxLength={max}
              className={inputClass}
            />
          </label>
        ))}
        <label className="grid gap-1">
          縣市
          <select
            name="city"
            value={city}
            onChange={(event) => {
              setCity(event.target.value);
              setDistrict("");
            }}
            required
            className={inputClass}
          >
            <option value="">請選擇縣市</option>
            {ADMINISTRATIVE_CITIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          行政區
          <select
            name="district"
            value={district}
            onChange={(event) => setDistrict(event.target.value)}
            required
            className={inputClass}
          >
            <option value="">請選擇行政區</option>
            {districtsForCity(city).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 sm:col-span-2">
          完整地址（非公開）
          <input
            name="exact_address"
            defaultValue={address}
            required
            maxLength={300}
            className={inputClass}
          />
        </label>
        <label key={transaction} className="grid gap-1">
          {transaction === "sale" ? "總價（萬元）" : "月租（元）"}
          <input
            name="price_twd"
            required
            inputMode={transaction === "sale" ? "decimal" : "numeric"}
            pattern={transaction === "sale" ? "[0-9]+([.][0-9]{1,4})?" : "[0-9]+"}
            placeholder={
              transaction === "sale" ? "例如 1280.5，最多 4 位小數" : "例如 20000 元／月"
            }
            defaultValue={
              initial?.transaction_type === transaction
                ? priceInput(initial.price_twd, transaction)
                : ""
            }
            className={inputClass}
          />
        </label>
        {(
          [
            ["area_ping", "坪數", 0.01, 100000, 0.01, true],
            ["bedrooms", "房", 0, 100, 1, true],
            ["living_rooms", "廳", 0, 100, 1, true],
            ["bathrooms", "衛", 0, 100, 1, true],
            ["floor", "所在樓層", -20, 200, 1, false],
            ["total_floors", "總樓層", 1, 200, 1, false],
            ["building_age_years", "屋齡", 0, 300, 1, false],
          ] as const
        ).map(([key, label, min, max, step, required]) => (
          <label key={key} className="grid gap-1">
            {label}
            <input
              name={key}
              type="number"
              min={min}
              max={max}
              step={step}
              required={required}
              defaultValue={initial?.[key] ?? (min === 0 && required ? 0 : "")}
              className={inputClass}
            />
          </label>
        ))}
        <label>
          <input name="has_parking" type="checkbox" defaultChecked={initial?.has_parking} /> 有車位
        </label>
        <label className="grid gap-1 sm:col-span-2">
          物件介紹（勿填私人地址或聯絡資料）
          <textarea
            name="description"
            maxLength={10000}
            defaultValue={initial?.description ?? ""}
            className="min-h-28 rounded-lg border p-3"
          />
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={preview || busy}>
          {preview ? "儲存物件（預覽停用）" : busy ? "儲存中…" : "儲存物件"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          取消
        </Button>
      </div>
    </form>
  );
}

/** Reuse the real form without its loader or any database write. */
export function ListingEditorPreview({
  userId,
  editing,
  onClose,
}: {
  userId: string;
  editing: boolean;
  onClose: () => void;
}) {
  const example: Tables<"property_listings"> = {
    id: "00000000-0000-4000-8000-000000000001",
    agent_id: userId,
    title: "【預覽示意】住宅草稿",
    transaction_type: "sale",
    property_type: "elevator_building",
    city: "台中市",
    district: "西屯區",
    street_label: "示意路段",
    price_twd: 10000000,
    area_ping: 30,
    bedrooms: 3,
    living_rooms: 2,
    bathrooms: 2,
    floor: 5,
    total_floors: 12,
    building_age_years: 10,
    has_parking: true,
    description: "僅供創辦人預覽，不是真實物件。",
    status: "draft",
    created_at: "2000-01-01T00:00:00Z",
    updated_at: "2000-01-01T00:00:00Z",
    published_at: null,
  };
  return (
    <DraftForm
      preview
      userId={userId}
      listingId={editing ? example.id : null}
      initial={editing ? example : undefined}
      address={editing ? "非真實地址（預覽）" : ""}
      onClose={onClose}
      onSaved={() => Promise.resolve()}
    />
  );
}
