import { isTransientRead } from "@/lib/private-cache";
import { ReportBadge } from "@/components/property/ListingReport";
import { type Facts } from "@/lib/listing-completeness";
import { ListingReference } from "@/components/property/ListingReference";
import { ListingArea } from "@/components/property/ListingArea";
import { ListingExtras } from "./ListingExtras";
import { composeDetails, splitDetails, validExtras, type Extras } from "@/lib/listing-area";
import { useBlocker } from "@tanstack/react-router";
import { listingPriceTwd, priceInput } from "@/lib/listing-price";
import { MOBILE_PHOTO_ACCEPT } from "@/lib/listing-photo";
import { ListingPhotos } from "./ListingPhotos";
import { readDraftInput } from "@/lib/listing-draft";
import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { normalizeCity, normalizeDistrict } from "@/lib/location";
import { Button } from "@/components/ui/button";
import { readDraft, saveDraft } from "@/lib/listing-draft.functions";
import { safeListingCopy, saveDraftInput } from "@/lib/listing-draft";
import { assertSessionOwner, privateQueryKey } from "@/lib/private-cache";
import type { Tables } from "@/integrations/supabase/types";

const requiredFields = {
  title: "標題",
  street_label: "路段",
  city: "縣市",
  district: "行政區",
  exact_address: "地址",
  price_twd: "價格",
  area_ping: "坪數",
  bedrooms: "房",
  living_rooms: "廳",
  bathrooms: "衛",
};
const fieldCount = Object.keys(requiredFields).length;
function incomplete(f: HTMLFormElement) {
  return Object.keys(requiredFields).filter((name) => {
    const el = f.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
    return (
      !el?.value.trim() || !el.validity.valid || (name === "price_twd" && Number(el.value) <= 0)
    );
  });
}
function locate(f: HTMLFormElement | null, name: string) {
  const input = f?.elements.namedItem(name);
  if (!(input instanceof HTMLElement)) return;
  const details = input.closest("details");
  if (details) details.open = true;
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: "center" });
}

export function ListingEditor({
  dashboardRetry,
  userId,
  copy = false,
  listingId,
  onClose,
  onSaved,
}: {
  userId: string;
  dashboardRetry?: (() => void) | undefined;
  copy?: boolean;
  listingId: string | null;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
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
  if (listingId && query.isError && (!query.data || !isTransientRead(query.error)))
    return (
      <div>
        <p role="alert">無法讀取草稿或權限不足。</p>
        <Button onClick={onClose}>返回</Button>
      </div>
    );
  return (
    <DraftForm
      retryRead={dashboardRetry ?? (query.isError ? () => void query.refetch() : undefined)}
      userId={userId}
      listingId={copy ? null : listingId}
      initial={
        copy && query.data
          ? { ...query.data.listing, title: "", street_label: "", description: "" }
          : query.data?.listing
      }
      address={copy ? "" : (query.data?.exactAddress ?? "")}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

// Read-only founder previews do not install router or window navigation guards.
function DraftExitGuard({
  hasEdits,
  confirmLeave,
}: {
  hasEdits: () => boolean;
  confirmLeave: () => boolean;
}) {
  useBlocker({
    enableBeforeUnload: hasEdits,
    shouldBlockFn: ({ current, next }) => {
      if (next.pathname === "/login" || next.pathname === "/auth") return false;
      if (
        current.pathname === next.pathname &&
        JSON.stringify(current.search) === JSON.stringify(next.search)
      )
        return false;
      return !confirmLeave();
    },
  });
  return null;
}

function DraftForm({
  retryRead,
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
  retryRead?: (() => void) | undefined;
  preview?: boolean;
  initial: Tables<"property_listings"> | undefined;
  address: string;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
}) {
  const [step, setStep] = useState(initial || preview ? 1 : 0);
  const [transaction, setTransaction] = useState(initial?.transaction_type ?? "sale");
  const [city, setCity] = useState(normalizeCity(initial?.city ?? "台中市"));
  const [district, setDistrict] = useState(normalizeDistrict(initial?.district ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draftId, setDraftId] = useState(listingId);
  const [queue, setQueue] = useState<File[]>([]);
  const [details] = useState(() => splitDetails(initial?.description ?? ""));
  const [facts, setFacts] = useState<Facts>({
    floor: initial?.floor ?? null,
    total_floors: initial?.total_floors ?? null,
    building_age_years: initial?.building_age_years ?? null,
    description: details.text,
  });
  function refreshFacts(f: HTMLFormElement) {
    const read = (key: string) => {
      const input = f.elements.namedItem(key);
      return input instanceof HTMLInputElement && input.validity.valid && input.value !== ""
        ? input.valueAsNumber
        : null;
    };
    const body = f.elements.namedItem("description");
    setFacts({
      area_ping: read("area_ping"),
      floor: read("floor"),
      total_floors: read("total_floors"),
      building_age_years: read("building_age_years"),
      description: body instanceof HTMLTextAreaElement ? body.value : "",
    });
  }
  const [extras, setExtras] = useState(details.extras);
  const [street, setStreet] = useState(initial?.street_label ?? "");
  function updateExtras(value: Extras) {
    changed.current = true;
    editEpoch.current++;
    setSummary("");
    setAutoStatus("有尚未儲存的修改");
    setError("");
    setExtras(value);
  }
  const editEpoch = useRef(0);
  const [autoStatus, setAutoStatus] = useState("");
  const [auto, setAuto] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [issue, setIssue] = useState("");
  const [summary, setSummary] = useState("");
  const [photosOpen, setPhotosOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!preview && form.current && form.current.getBoundingClientRect().top < 64) {
      form.current.scrollIntoView({ block: "start" });
    }
  }, [preview, step]);
  useEffect(() => {
    if (form.current && step === 1) setMissing(incomplete(form.current));
  }, [step, city, district, transaction]);
  const changed = useRef(false);
  const leaving = useRef(false);
  const hasEdits = () =>
    !leaving.current &&
    !preview &&
    (changed.current || queue.length > 0 || saving.current || photoBusy);
  const confirmLeave = () =>
    !hasEdits() || window.confirm("尚有未儲存的編輯或未完成的照片。確定要離開嗎？");
  const locked = preview || busy || photoBusy || !!retryRead;
  async function save(openPhotos: boolean, previewOnly = false, stay = false) {
    if (locked || saving.current || !form.current || !form.current.reportValidity()) return;
    const data = new FormData(form.current);
    const str = (key: string) => String(data.get(key) ?? "");
    const num = (key: string) => (str(key).trim() === "" ? NaN : Number(str(key)));
    const optional = (key: string) => (str(key).trim() === "" ? null : num(key));
    if (!validExtras(extras)) {
      setStep(1);
      setError(
        "請確認建商、完工年份與資料日期。地標名稱為 2 至 40 字且不含門牌，距離請填 1 至 999999 公尺或留白，管理費請填整數。",
      );
      return;
    }
    const description = composeDetails(str("description"), extras);
    if (description.length > 10000) {
      setStep(1);
      setError("物件介紹及補充合計不可超過 10,000 字。");
      return;
    }
    const parsed = saveDraftInput.safeParse({
      listingId: draftId,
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
        description,
      },
    });
    if (!parsed.success) {
      const unsafe = ["title", "street_label", "description"].find((k) => !safeListingCopy(str(k)));
      const field = parsed.error.issues[0]?.path.at(-1);
      const target =
        unsafe ??
        (field === "exactAddress"
          ? "exact_address"
          : typeof field === "string" && field !== "fields"
            ? field
            : optional("floor") !== null &&
                optional("total_floors") !== null &&
                num("floor") > num("total_floors")
              ? "floor"
              : "title");
      setIssue(target);
      if (!openPhotos) locate(form.current, target);
      setError(
        target === "floor"
          ? "所在樓層不得高於總樓層。"
          : target === "street_label"
            ? "公開路段請勿填寫門牌、樓層或室號。"
            : (parsed.error.issues.find((issue) => issue.message.includes("外站連結"))?.message ??
              "請確認必填欄位、價格、坪數、樓層及地址格式。"),
      );
      return;
    }
    setIssue("");
    if (previewOnly) {
      setStep(2);
      setError("");
      const d = data;
      setSummary(
        ["title", "city", "district", "street_label", "area_ping"]
          .map((k) => d.get(k))
          .join(" · ") +
          " 坪 · " +
          d.get("price_twd") +
          (transaction === "sale" ? " 萬元" : " 元/月") +
          " · " +
          d.get("bedrooms") +
          " 房 " +
          d.get("living_rooms") +
          " 廳 " +
          d.get("bathrooms") +
          " 衛" +
          (d.has("has_parking") ? " · 含車位" : ""),
      );
      return;
    }
    editEpoch.current++;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await saveDraft({ data: parsed.data });
      assertSessionOwner(userId, result.ownerId);
      const saved = readDraftInput.parse({ listingId: result.listingId }).listingId;
      if (draftId && saved !== draftId) throw new Error("草稿不符");
      changed.current = false;
      setDraftId(saved);
      if (stay) {
        setAutoStatus("私人草稿已儲存");
        return;
      }
      if (openPhotos || queue.length) {
        setStep(0);
        setPhotosOpen(true);
      } else {
        leaving.current = true;
        await onSaved(saved);
      }
    } catch {
      leaving.current = false;
      setError("儲存失敗，請確認房仲資格及物件狀態。");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const inputClass = "min-h-11 w-full rounded-lg border border-border bg-background px-3";
  return (
    <form
      ref={form}
      onFocusCapture={() => {
        editEpoch.current++;
      }}
      onChange={(event) => {
        if (
          event.target instanceof HTMLInputElement &&
          event.target.name === "area_ping" &&
          extras.answers?.basis
        ) {
          const evidence = { ...extras.evidence };
          delete evidence["權狀坪數"];
          updateExtras({ ...extras, answers: { ...extras.answers, basis: "待確認" }, evidence });
        }
        if (event.target instanceof HTMLElement && event.target.closest("fieldset"))
          changed.current = true;
        editEpoch.current++;
        if (changed.current) setAutoStatus("有尚未儲存的修改");
        setSummary("");
        if (form.current && step === 1) {
          setMissing(incomplete(form.current));
          refreshFacts(form.current);
        }
        if (issue) {
          setIssue("");
          setError("");
        }
      }}
      onBlur={(e) => {
        if (
          !auto ||
          !changed.current ||
          step !== 1 ||
          preview ||
          e.relatedTarget ||
          !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) ||
          e.target.type === "file"
        )
          return;
        const f = e.currentTarget;
        const epoch = editEpoch.current;
        window.setTimeout(() => {
          if (
            epoch === editEpoch.current &&
            f.isConnected &&
            f === form.current &&
            document.activeElement === document.body &&
            f.checkValidity() &&
            !saving.current
          )
            void save(!draftId, false, !!draftId);
        }, 600);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (step === 1) void save(false, true);
        if (step === 2 && summary) void save(false);
      }}
      className="scroll-mt-20 space-y-4 rounded-xl border p-4"
    >
      {!preview && (
        <>
          <DraftExitGuard hasEdits={hasEdits} confirmLeave={confirmLeave} />
          <nav
            aria-label="刊登步驟"
            className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 grid grid-cols-3 text-sm gap-1 bg-background py-1"
          >
            {["照片", "資料", "預覽"].map((name, i) => (
              <button
                type="button"
                key={name}
                aria-current={step === i ? "step" : undefined}
                disabled={locked || (i === 2 && step === 0)}
                onClick={() => {
                  editEpoch.current++;
                  if (i === 2) void save(false, true);
                  else setStep(i);
                }}
                className={
                  "min-h-11 rounded-xl font-semibold disabled:opacity-60 " +
                  (step === i ? "bg-primary text-primary-foreground" : "bg-secondary")
                }
              >
                {i + 1} · {name}
              </button>
            ))}
          </nav>
          {initial && !listingId && (
            <p role="status">
              已帶入格局、價格等基本資料，請重新核對。地址路段、標題、介紹、照片與原授權不會複製。
            </p>
          )}
        </>
      )}
      <h2 className="text-xl font-bold">{listingId ? "編輯物件" : "新增物件草稿"}</h2>
      {!preview && (
        <section
          hidden={step !== 0}
          id="publish-0"
          style={{ scrollMarginTop: "9rem" }}
          aria-label="物件照片"
          className="rounded-xl bg-secondary p-3 space-y-3"
        >
          <h3 className="font-bold">物件照片</h3>
          <p className="text-sm leading-relaxed" role="status">
            {!draftId
              ? "選擇已授權、已遮蔽個資的照片。填完資料並儲存私人草稿後才會上傳。"
              : "照片會直接存入這筆物件。文字修改請按「儲存物件」。"}
          </p>
          {!draftId && (
            <>
              <div className="flex flex-wrap gap-2">
                {["先選相簿照片", "先拍照"].map((label, i) => (
                  <label
                    key={label}
                    className="relative flex-1 text-center min-h-12 px-1 py-3 rounded-xl font-semibold bg-background focus-within:ring-2"
                  >
                    {label}
                    <input
                      type="file"
                      className="absolute inset-0 h-full w-full opacity-0"
                      accept={MOBILE_PHOTO_ACCEPT}
                      multiple={!i}
                      capture={i ? "environment" : undefined}
                      disabled={locked}
                      onChange={(e) => {
                        const files = Array.from(e.currentTarget.files ?? []);
                        e.currentTarget.value = "";
                        if (queue.length + files.length > 30) {
                          setError("最多 30 張");
                          return;
                        }
                        setError("");
                        setQueue([...queue, ...files]);
                      }}
                    />
                  </label>
                ))}
              </div>
              <p className="text-sm">JPEG、PNG、WebP，最多 30 張。HEIC 請先轉 JPEG。</p>
            </>
          )}
          {queue.length > 0 && (
            <p role="status">
              待上傳 {queue.length} 張 · 第一張為封面
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() => setQueue([])}
              >
                清除選取
              </Button>
            </p>
          )}
          <Button
            type="button"
            className="w-full min-h-12 rounded-xl"
            disabled={locked}
            aria-expanded={draftId ? photosOpen : undefined}
            onClick={() => {
              if (!draftId) setStep(1);
              else setPhotosOpen(!photosOpen);
            }}
          >
            {photosOpen ? "收合照片" : draftId ? "管理照片" : "下一步 · 填寫物件資料"}
          </Button>
          {draftId && (
            <Button type="button" disabled={locked} onClick={() => setStep(1)}>
              下一步 · 填寫物件資料
            </Button>
          )}
          {photosOpen && draftId && (
            <ListingPhotos
              userId={userId}
              listingId={draftId}
              onBusy={setPhotoBusy}
              initialFiles={queue}
              onConsumed={() => setQueue([])}
            />
          )}
        </section>
      )}
      {step !== 0 && (
        <div className="my-4 space-y-2">
          <h3 className="font-semibold">買方看到的補充資訊</h3>
          <ReportBadge
            facts={{ ...facts, description: composeDetails(facts.description ?? "", extras) }}
          />
          <p className="text-xs text-muted-foreground">
            補充資料不影響上架資格。屋況據實填寫即可，未填或待確認不計入。
          </p>
        </div>
      )}
      <p role="status" className="empty:hidden text-sm">
        {autoStatus}
      </p>
      <div hidden={step !== 1} className="space-y-4">
        {" "}
        {!preview && (
          <label className="flex gap-2 items-center min-h-11 text-sm">
            <input
              type="checkbox"
              checked={auto}
              disabled={locked}
              onChange={(e) => setAuto(e.target.checked)}
            />
            {draftId
              ? "收起鍵盤後自動儲存本頁私人草稿"
              : "填妥必填資料並收起鍵盤時，自動建立私人草稿並上傳所選照片"}
          </label>
        )}
        <h3 id="publish-1" className="scroll-mt-36 font-bold">
          基本資訊
        </h3>
        {!preview && (
          <div className="space-y-2 rounded-xl bg-secondary p-3 text-sm">
            <div className="flex justify-between">
              <span>必填欄位</span>
              <span>
                {fieldCount - missing.length} / {fieldCount}
              </span>
            </div>
            <progress
              aria-label="必填欄位進度"
              className="block w-full h-2"
              value={fieldCount - missing.length}
              max={fieldCount}
            />
            {missing.length > 0 && (
              <button
                type="button"
                className="min-h-11 font-semibold underline"
                disabled={locked}
                onClick={() => locate(form.current, missing[0] ?? "title")}
              >
                前往待填欄位 · {requiredFields[missing[0] as keyof typeof requiredFields]}
              </button>
            )}
          </div>
        )}
        {retryRead && (
          <p role="alert">
            連線中斷，輸入暫留在本頁，尚未儲存。
            <Button type="button" onClick={retryRead}>
              重新確認物件與權限
            </Button>
          </p>
        )}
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
                onChange={key === "street_label" ? (e) => setStreet(e.target.value) : undefined}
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
          <ListingArea city={city} district={district} street={street} extras={extras} />
          <ListingExtras value={extras} change={updateExtras} />
          <details className="sm:col-span-2">
            <summary className="py-3 cursor-pointer">車位與物件介紹（選填）</summary>
            <label>
              <input name="has_parking" type="checkbox" defaultChecked={initial?.has_parking} />{" "}
              有車位
            </label>
            <label className="grid gap-1 sm:col-span-2">
              物件介紹（勿填私人地址或聯絡資料）
              <textarea
                name="description"
                maxLength={10000}
                defaultValue={details.text}
                className="min-h-28 rounded-lg border p-3"
              />
            </label>
          </details>
        </fieldset>
      </div>
      {step === 2 && summary && (
        <ListingArea city={city} district={district} street={street} extras={extras} />
      )}
      {!preview && step !== 0 && (
        <div id="publish-2" className="scroll-mt-36 text-sm bg-secondary p-3 rounded-xl">
          {missing.length
            ? "請確認 · " +
              missing.map((k) => requiredFields[k as keyof typeof requiredFields]).join("、")
            : "預覽公開資訊，儲存後回清單確認刊登授權。"}{" "}
          私人地址不會顯示。
        </div>
      )}
      {!preview && (
        <>
          {step === 1 && (
            <Button
              type="button"
              className="w-full min-h-12"
              disabled={locked}
              onClick={() => {
                editEpoch.current++;
                void save(false, true);
              }}
            >
              預覽物件
            </Button>
          )}
          {step === 2 && summary && (
            <p role="status" className="break-words p-4 bg-secondary rounded-xl">
              {summary} · 私人預覽，刊登前須確認授權
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {step === 1 && issue && (
            <button
              type="button"
              className="min-h-11 underline"
              onClick={() => locate(form.current, issue)}
            >
              前往修正
            </button>
          )}
        </p>
      )}
      {draftId && !preview && <ListingReference id={draftId} />}
      {!preview && draftId && step === 1 && (
        <Button
          type="button"
          variant="outline"
          disabled={locked}
          className="w-full min-h-11"
          onClick={() => void save(false, false, true)}
        >
          {busy ? "儲存中…" : "儲存私人草稿 · 留在本頁"}
        </Button>
      )}
      {!preview && !draftId && step === 1 && (
        <Button
          type="button"
          disabled={locked}
          className="w-full min-h-11"
          onClick={() => void save(true)}
        >
          儲存私人草稿並上傳照片
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        {(preview || step === 2) && (
          <Button type="submit" disabled={locked}>
            {preview ? "儲存物件（預覽停用）" : busy ? "儲存中…" : "儲存物件"}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy || photoBusy}
          onClick={() => {
            if (!confirmLeave()) return;
            leaving.current = true;
            onClose();
          }}
        >
          {draftId && !listingId ? "返回草稿清單" : "取消"}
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
