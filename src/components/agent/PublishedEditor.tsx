import { ReportBadge } from "@/components/property/ListingReport";
import type { Facts } from "@/lib/listing-completeness";
import { composeDetails, splitDetails, validExtras, type Extras } from "@/lib/listing-area";
import { ListingExtras } from "./ListingExtras";

import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useBlocker } from "@tanstack/react-router";
import { deleteSpare, reviseListing, revisionThumb } from "@/lib/listing-revision.functions";
import {
  sameRevision,
  revisionInput,
  type Revision,
  type RevisionState,
  type RevisionAction,
} from "@/lib/listing-revision";
import { listingPriceTwd, priceInput } from "@/lib/listing-price";
import { preparePhoto, photoIssue } from "@/lib/listing-photo";
import { uploadPhoto } from "@/lib/listing-photo.functions";
import { assertSessionOwner } from "@/lib/private-cache";

type Identity = { expectedOwner: string; lid: string };
type Props = Identity & { facts: Facts | undefined; close: (applied: boolean) => void };
function Thumbnail({ identity, id }: { identity: Identity; id: string }) {
  const [url, setUrl] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const { expectedOwner, lid } = identity;
  useEffect(() => {
    let active = true,
      src = "";
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      void revisionThumb({ data: { expectedOwner, lid, id } })
        .then((bytes) => {
          if (active) {
            src = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
            setUrl(src);
          }
        })
        .catch(() => {
          if (active) setUrl("error");
        });
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
      if (src) URL.revokeObjectURL(src);
    };
  }, [id, lid, expectedOwner]);
  return (
    <div
      ref={ref}
      className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-xl bg-muted text-sm"
    >
      {!url ? (
        "讀取縮圖中…"
      ) : url === "error" ? (
        "縮圖暫時無法讀取"
      ) : (
        <img className="size-full object-cover" alt="物件照片" src={url} />
      )}
    </div>
  );
}
export function PublishedEditor({ expectedOwner, lid, close, facts }: Props) {
  const [initial, set] = useState<RevisionState | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    let active = true;
    void reviseListing({
      data: { expectedOwner, lid, token: null, action: "read", payload: null, rights: false },
    })
      .then((r) => {
        if (active) {
          set(r.state);
          fail(!r.state);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [expectedOwner, lid]);
  if (!initial)
    return (
      <div role="status">
        {failed ? "無法開啟編輯，請確認物件仍在架上且有編輯權限。" : "正在讀取上架版本…"}
        <Button variant="outline" onClick={() => close(false)}>
          返回物件清單
        </Button>
      </div>
    );
  return <Editor {...{ initial, expectedOwner, lid, close, facts }} />;
}
function Editor({ expectedOwner, lid, initial, close, facts }: Props & { initial: RevisionState }) {
  const [state, set] = useState(initial);
  const [draft, edit] = useState(initial.draft ?? initial.live);
  const [details, detail] = useState(() => splitDetails(draft.description));
  function updateDetails(text: string, extras: Extras) {
    detail({ text, extras });
    edit({ ...draft, description: composeDetails(text, extras) });
  }
  const [raw, price] = useState(priceInput(draft.price, state.mode));
  const [preview, show] = useState(false);
  const [rights, declare] = useState(false);
  const [busy, lock] = useState(false);
  const [saving, pending] = useState(false);
  const [issue, warn] = useState("");
  const [progress, report] = useState("");
  const mutex = useRef(false);
  const identity = { expectedOwner, lid };
  const unit = state.mode === "sale" ? "萬元" : "元／月";
  const label = state.mode === "sale" ? "售價（萬元）" : "租金（元／月）";
  const amount = (value: number) => priceInput(value, state.mode) + " " + unit;
  const dirty = !sameRevision(draft, state.draft ?? state.live);
  const changed = !sameRevision(draft, state.live);
  const valid =
    validExtras(details.extras) &&
    revisionInput.safeParse({
      ...identity,
      action: "save",
      token: state.token,
      payload: draft,
      rights: false,
    }).success;
  const confirmExit = () => !busy && (!dirty || window.confirm("尚有未儲存的修改，確定離開？"));
  useBlocker({
    enableBeforeUnload: () => dirty || busy,
    shouldBlockFn: ({ next }) => !["/auth", "/login"].includes(next.pathname) && !confirmExit(),
  });
  function replace(d: Revision) {
    edit(d);
    detail(splitDetails(d.description));
    price(priceInput(d.price, state.mode));
    declare(false);
  }
  async function run(action: RevisionAction, files: File[] = []) {
    if (mutex.current) return;
    mutex.current = true;
    const automatic = action === "save" && !files.length;
    if (!automatic) lock(true);
    pending(true);
    warn("");
    let applied = false;
    try {
      const request = async (op: RevisionAction, token: string, payload: Revision | null) => {
        const r = await reviseListing({
          data: {
            ...identity,
            action: op,
            token,
            payload,
            rights: op === "apply" && rights,
            adDeclaration: op === "apply" && rights ? "mandate-signed-ad-v2" : undefined,
          },
        });
        if (!r.state) throw new Error(r.error === "conflict" ? "conflict" : "request");
        return r.state;
      };
      let next = state;
      if (files.length) {
        for (const [i, file] of files.entries()) {
          if (next.pool.length >= 30) {
            warn("已達 30 張上限。請先清理未選用照片或移除後確認更新。");
            break;
          }
          const prefix = "第 " + (i + 1) + " / " + files.length + " 張 · ";
          const blob = await preparePhoto(file, undefined, (phase) => report(prefix + phase));
          const data = new FormData();
          data.set("listingId", lid);
          data.set("expectedOwner", expectedOwner);
          data.set("revision", "private");
          data.set("photo", blob, "photo.jpg");
          report(prefix + "寫入私人儲存空間");
          const r = await uploadPhoto({ data });
          assertSessionOwner(expectedOwner, r.ownerId);
          if (r.problem || !("photoId" in r) || !r.photoId) throw new Error("upload");
          const saved = await request("save", next.token, {
            ...draft,
            photos: [...(i === 0 ? draft : next.draft!).photos, r.photoId],
          });
          next = saved;
          set(next);
          replace(next.draft!);
        }
      } else {
        next = await request(
          action,
          state.token,
          ["save", "apply"].includes(action) ? draft : null,
        );
        set(next);
        if (action === "apply") applied = true;
        else if (!automatic) replace(next.draft ?? next.live);
      }
    } catch (e) {
      warn(
        e instanceof Error && e.message === "conflict"
          ? "其他視窗已更新。請先複製未儲存的文字，再返回清單重新開啟。"
          : files.length
            ? photoIssue(e) + " 已完成的照片可重新開啟查看。"
            : action === "apply"
              ? "無法確認更新結果，請回清單核對後再試。"
              : "未能確認儲存，請檢查連線與權限。更新公開版本前須完成廣告署名與委託期限查核。",
      );
      show(false);
      declare(false);
    } finally {
      report("");
      lock(false);
      pending(false);
      mutex.current = false;
    }
    if (applied) close(true);
  }
  useEffect(() => {
    if (!dirty || !valid || saving || issue || preview) return;
    const timer = setTimeout(() => void run("save"), 750);
    return () => clearTimeout(timer);
  });
  const unavailable = busy || saving;
  async function purge(id: string) {
    if (
      mutex.current ||
      dirty ||
      !window.confirm("永久刪除這張備用照片？若上一版曾使用此照片，將無法再還原上一版。")
    )
      return;
    mutex.current = true;
    lock(true);
    try {
      await deleteSpare({ data: { ...identity, token: state.token, id } });
      const r = await reviseListing({
        data: { ...identity, action: "read", token: null, payload: null, rights: false },
      });
      if (!r.state) throw new Error();
      set(r.state);
      replace(r.state.draft ?? r.state.live);
      warn("");
    } catch {
      warn("無法確認清理結果。請返回清單重新開啟，再檢查備用照片。");
    } finally {
      mutex.current = false;
      lock(false);
    }
  }
  function move(index: number, to: number) {
    const photos = [...draft.photos];
    const [id] = photos.splice(index, 1);
    if (!id) return;
    if (to >= 0) photos.splice(to, 0, id);
    edit({ ...draft, photos });
  }
  const field = "mt-1 w-full rounded-xl border bg-background p-3 text-base";
  return (
    <section className="mx-auto max-w-2xl space-y-5 pb-32">
      <div className="rounded-2xl bg-[#0B1B32] p-5 text-white">
        <p className="text-xs tracking-widest text-[#87CEFA]">ARELVONI · 已上架</p>
        <h2 className="my-2 text-xl font-bold">{preview ? "預覽修改結果" : "編輯上架物件"}</h2>
        <p>目前公開 · {amount(state.live.price)}</p>
        <p className="mt-2 text-sm">
          修改只存私人草稿。待儲存後，回物件清單開啟「廣告署名與送審」，選擇修改稿。核准後再回來確認更新。
        </p>
      </div>
      {facts && <ReportBadge facts={{ ...facts, description: draft.description }} />}
      <p role="status" className="text-sm">
        {progress ||
          (saving
            ? "儲存中…"
            : dirty
              ? valid
                ? "尚未儲存"
                : "請確認價格、標題與補充資料，文案合計限一萬字。勿填外站連結或精確座標。"
              : state.draft
                ? "私人草稿已儲存"
                : "與公開版本一致")}
      </p>
      {issue && (
        <div role="alert">
          {issue}
          <Button
            disabled={unavailable || !valid}
            variant="outline"
            onClick={() => void run("save")}
          >
            重試儲存
          </Button>
        </div>
      )}
      {preview ? (
        <article className="space-y-2 break-words">
          <h3 className="text-xl font-bold">{draft.title}</h3>
          <p className="text-lg">
            {amount(state.live.price)} → {amount(draft.price)}
          </p>
          <p className="whitespace-pre-wrap">{draft.description}</p>
          <p>
            照片 {state.live.photos.length} → {draft.photos.length} 張
          </p>
        </article>
      ) : (
        <fieldset disabled={busy} className="grid gap-4">
          <label>
            {label}
            <input
              className={field}
              inputMode="decimal"
              value={raw}
              onChange={(e) => {
                price(e.target.value);
                edit({ ...draft, price: listingPriceTwd(e.target.value, state.mode) });
              }}
            />
          </label>
          <label>
            物件標題
            <input
              className={field}
              maxLength={120}
              value={draft.title}
              onChange={(e) => edit({ ...draft, title: e.target.value })}
            />
          </label>
          <label>
            物件說明
            <textarea
              className={field}
              rows={6}
              maxLength={10000}
              value={details.text}
              onChange={(e) => updateDetails(e.target.value, details.extras)}
            />
          </label>
          <p className="text-sm">勿公開精確地址或私人聯絡資料。</p>
          <ListingExtras
            value={details.extras}
            change={(extras) => updateDetails(details.text, extras)}
          />
          {!validExtras(details.extras) && (
            <p role="alert">請確認管理費、地標名稱及路程。未完成的地標可移除。</p>
          )}
          <label>
            新增物件照片（含備用 {state.pool.length}/30）
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className={field}
              disabled={unavailable || !valid || state.pool.length >= 30}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) void run("save", files);
              }}
            />
          </label>
          <p className="text-sm">
            限已獲授權的 JPEG、PNG、WebP。HEIC 請先轉成
            JPEG。移除的照片將保留為私人備用，供還原使用。
          </p>
        </fieldset>
      )}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        {draft.photos.map((id, i) => (
          <div key={id}>
            <Thumbnail identity={identity} id={id} />
            <strong>{i === 0 ? "封面" : "第 " + (i + 1) + " 張"}</strong>
            {!preview && (
              <div className="flex flex-wrap gap-1">
                {[
                  ["封面", 0],
                  ["前移", i - 1],
                  ["後移", i + 1],
                  ["移除", -1],
                ].map(([name, to]) => (
                  <Button
                    key={name}
                    variant="outline"
                    className="min-h-11 px-2"
                    disabled={
                      busy ||
                      (name !== "移除" &&
                        (Number(to) < 0 || to === i || Number(to) >= draft.photos.length))
                    }
                    onClick={() => move(i, Number(to))}
                  >
                    {name}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {!preview &&
        state.cleanup.map((id, i) => (
          <Button
            key={id}
            disabled={unavailable || dirty}
            variant="outline"
            onClick={() => void purge(id)}
          >
            清理中斷的上傳 {i + 1}
          </Button>
        ))}
      {!preview && state.pool.some((p) => !draft.photos.includes(p.id)) && (
        <details>
          <summary>未選用照片</summary>
          <div className="grid grid-cols-2 gap-3">
            {state.pool
              .filter((p) => !draft.photos.includes(p.id))
              .map((p) => (
                <div key={p.id}>
                  <Thumbnail identity={identity} id={p.id} />
                  <Button
                    disabled={busy || draft.photos.length >= 30}
                    onClick={() => edit({ ...draft, photos: [...draft.photos, p.id] })}
                  >
                    加入物件
                  </Button>
                  {!p.live && (
                    <Button
                      disabled={unavailable || dirty}
                      variant="outline"
                      onClick={() => void purge(p.id)}
                    >
                      永久刪除
                    </Button>
                  )}
                </div>
              ))}
          </div>
        </details>
      )}
      {preview ? (
        <>
          <label className="block">
            <input
              type="checkbox"
              checked={rights}
              disabled={busy}
              onChange={(e) => declare(e.target.checked)}
            />{" "}
            我已取得本物件刊登委託，確認已簽訂有效委託契約，本版廣告稿已由經紀業指派的不動產經紀人簽章並留存。文案、照片、格局圖與位置資訊均為自有或獲准在本站公開使用，並已保留授權憑證。不得擅自轉載其他網站資料。
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                show(false);
                declare(false);
              }}
            >
              返回修改
            </Button>
            {(!rights || unavailable || dirty) && (
              <p className="w-full text-sm" role="status">
                {dirty
                  ? "請先儲存修改，再預覽最新版本。"
                  : unavailable
                    ? "正在處理或尚未取得操作權限，請確認狀態。"
                    : "請確認有效委託、簽章及刊登授權，再更新本版。"}
              </p>
            )}
            <Button disabled={!rights || unavailable || dirty} onClick={() => void run("apply")}>
              確認更新公開版本
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(!changed || !valid || unavailable || dirty || !!issue) && (
              <p className="w-full text-sm" role="status">
                {dirty
                  ? "尚有未儲存的內容，請先儲存。"
                  : !valid
                    ? "請完成必要欄位再預覽。"
                    : unavailable
                      ? "請先確認權限及處理狀態。"
                      : issue
                        ? "請先排除上方提示的問題。"
                        : "目前尚無修改。"}
              </p>
            )}
            <Button
              disabled={!changed || !valid || unavailable || dirty || !!issue}
              onClick={() => {
                show(true);
                window.scrollTo(0, 0);
              }}
            >
              預覽修改
            </Button>
            <Button
              variant="outline"
              disabled={unavailable}
              onClick={() => {
                if (confirmExit()) close(false);
              }}
            >
              返回物件清單
            </Button>
            {state.canRestore && (
              <Button
                variant="outline"
                disabled={unavailable}
                onClick={() => {
                  if (window.confirm("將上一版載入私人草稿，覆蓋目前修改？")) void run("restore");
                }}
              >
                恢復上一版至草稿
              </Button>
            )}
            {(dirty || state.draft) && (
              <Button
                variant="outline"
                disabled={unavailable}
                onClick={() => {
                  if (window.confirm("放棄這次修改？備用照片會保留。")) void run("reset");
                }}
              >
                放棄修改
              </Button>
            )}
          </div>
          <details>
            <summary>修改紀錄（最近 20 次）</summary>
            {state.history.length === 0
              ? "尚無更新紀錄"
              : state.history.map((h) => (
                  <p className="py-2" key={h.at}>
                    {new Date(h.at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })} ·{" "}
                    {amount(h.old)} → {amount(h.price)} {h.titleChanged && "標題 "}
                    {h.copyChanged && "說明 "}
                    {h.photosChanged && "照片"}
                  </p>
                ))}
          </details>
        </>
      )}
    </section>
  );
}
