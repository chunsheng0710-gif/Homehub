import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { DISTRICTS } from "@/data/districts";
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
  userId,
  listingId,
  initial,
  address,
  onClose,
  onSaved,
}: {
  userId: string;
  listingId: string | null;
  initial: Tables<"property_listings"> | undefined;
  address: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [transaction, setTransaction] = useState(initial?.transaction_type ?? "sale");
  const [city, setCity] = useState(initial?.city ?? "台中市");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const str = (key: string) => String(data.get(key) ?? "");
    const num = (key: string) => (str(key).trim() === "" ? NaN : Number(str(key)));
    const optional = (key: string) => (str(key).trim() === "" ? null : num(key));
    const optionalBoolean = (key: string) =>
      str(key) === "" ? null : str(key) === "yes";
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
        price_twd: num("price_twd"),
        area_ping: num("area_ping"),
        bedrooms: num("bedrooms"),
        living_rooms: num("living_rooms"),
        bathrooms: num("bathrooms"),
        floor: optional("floor"),
        total_floors: optional("total_floors"),
        building_age_years: optional("building_age_years"),
        has_parking: data.has("has_parking"),
        description: str("description"),
        main_area_ping: optional("main_area_ping"),
        ancillary_area_ping: optional("ancillary_area_ping"),
        shared_area_ping: optional("shared_area_ping"),
        parking_area_ping: optional("parking_area_ping"),
        management_fee_monthly: optional("management_fee_monthly"),
        deposit_months: transaction === "rent" ? optional("deposit_months") : null,
        minimum_lease_months: transaction === "rent" ? optional("minimum_lease_months") : null,
        pets_allowed: transaction === "rent" ? optionalBoolean("pets_allowed") : null,
        smoking_allowed: transaction === "rent" ? optionalBoolean("smoking_allowed") : null,
      },
    });
    if (!parsed.success) {
      setError("請確認必填欄位、價格、坪數、樓層及地址格式。");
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
          <input
            name="city"
            value={city}
            onChange={(event) => setCity(event.target.value)}
            required
            maxLength={50}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1">
          行政區
          {city === "台中市" || city === "臺中市" ? (
            <select
              name="district"
              defaultValue={initial?.district ?? ""}
              required
              className={inputClass}
            >
              <option value="">請選擇行政區</option>
              {initial?.district && !DISTRICTS.some((d) => d.name === initial.district) && (
                <option value={initial.district}>{initial.district}（既有資料）</option>
              )}
              {DISTRICTS.map((district) => (
                <option key={district.id} value={district.name}>
                  {district.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              name="district"
              defaultValue={initial?.district ?? ""}
              required
              maxLength={50}
              className={inputClass}
            />
          )}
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
        {(
          [
            [
              "price_twd",
              transaction === "sale" ? "總價（元）" : "月租（元）",
              1,
              100000000000,
              1,
              true,
            ],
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
        <h3 className="font-semibold sm:col-span-2">專業物件資訊（選填）</h3>
        {(
          [
            ["main_area_ping", "主建物（坪）", 0, 100000, 0.01],
            ["ancillary_area_ping", "附屬建物（坪）", 0, 100000, 0.01],
            ["shared_area_ping", "共有部分（坪）", 0, 100000, 0.01],
            ["parking_area_ping", "車位面積（坪）", 0, 100000, 0.01],
            ["management_fee_monthly", "每月管理費（元）", 0, 1000000, 1],
          ] as const
        ).map(([key, label, min, max, step]) => (
          <label key={key} className="grid gap-1">
            {label}
            <input
              name={key}
              type="number"
              min={min}
              max={max}
              step={step}
              defaultValue={initial?.[key] ?? ""}
              className={inputClass}
            />
          </label>
        ))}
        {transaction === "rent" && (
          <>
            <h3 className="font-semibold sm:col-span-2">租賃條件（選填）</h3>
            <label className="grid gap-1">
              押金（月）
              <input
                name="deposit_months"
                type="number"
                min={0}
                max={2}
                step={0.1}
                defaultValue={initial?.deposit_months ?? ""}
                className={inputClass}
              />
            </label>
            <label className="grid gap-1">
              最短租期（月）
              <input
                name="minimum_lease_months"
                type="number"
                min={1}
                max={120}
                defaultValue={initial?.minimum_lease_months ?? ""}
                className={inputClass}
              />
            </label>
            {(
              [
                ["pets_allowed", "可養寵物"],
                ["smoking_allowed", "可吸菸"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="grid gap-1">
                {label}
                <select
                  name={key}
                  defaultValue={initial?.[key] == null ? "" : initial[key] ? "yes" : "no"}
                  className={inputClass}
                >
                  <option value="">未提供</option>
                  <option value="yes">可以</option>
                  <option value="no">不可以</option>
                </select>
              </label>
            ))}
          </>
        )}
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
        <Button type="submit" disabled={busy}>
          {busy ? "儲存中…" : "儲存物件"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          取消
        </Button>
      </div>
    </form>
  );
}
