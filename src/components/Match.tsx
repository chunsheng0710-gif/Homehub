import { useState, useRef, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ADMINISTRATIVE_CITIES, districtsForCity } from "@/data/administrative-areas";
import { type Action, describe, timeframes, needInput } from "@/lib/buyer-match";
import { runMatch } from "@/lib/buyer-match.functions";
import { formatArea } from "@/lib/format";

const field = "block w-full rounded-xl bg-background border p-3 text-base mt-1";
export function Match({ userId, lid }: { userId: string; lid?: string }) {
  const [open, toggle] = useState(false);
  const [city, setCity] = useState("");
  const [view, set] = useState<Awaited<ReturnType<typeof runMatch>>>();
  const [note, say] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  async function act(action: Action) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say("");
    try {
      const next = await runMatch({ data: { expectedOwner: userId, action } });
      set(next);
      if (action.op === "send") say("已送出推薦");
      if (action.op === "close") say("已刪除需求及推薦");
      if (action.op === "review")
        say(action.accept ? "已接受，請自行決定是否聯絡房仲。" : "已略過推薦");
    } catch {
      say("無法完成，請重新整理媒合結果。需求可能已結束，或物件狀態、權限已變更。");
      if (action.op !== "open") set(undefined);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function refresh() {
    void act(lid ? { op: "discover", lid } : { op: "read" });
  }
  const req = view?.kind === "buyer" ? view.request : null;
  useEffect(() => {
    if (!req) return;
    const timer = setTimeout(
      () => {
        set(undefined);
        say("需求已到期，請重新整理。");
      },
      Math.max(0, req.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [req]);
  return (
    <section className={lid ? "py-2" : "my-5 rounded-2xl bg-secondary px-4 py-2"}>
      <button
        type="button"
        className="flex w-full items-center justify-between min-h-12 text-left font-semibold"
        disabled={busy}
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          if (!open) refresh();
          else set(undefined);
        }}
      >
        {lid ? "Match · 找合適買方" : "Match · 反向找房"}
        <span aria-hidden>{open ? "−" : "＋"}</span>
      </button>
      {open && (
        <div className="space-y-4 pb-4 text-sm [&_button]:min-h-11" aria-busy={busy}>
          <p>
            {lid
              ? "只顯示符合這間物件的匿名需求。每位房仲對同筆需求限推薦一間。"
              : "匿名徵求已上架的出售物件。每人一筆，最長 24 小時，伺服器重啟時會提前清除。"}
          </p>
          {view?.kind === "buyer" && !req && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const need = needInput.safeParse({
                  city,
                  district: f.get("district"),
                  budget: Number(f.get("budget")),
                  rooms: Number(f.get("rooms")),
                  age: f.get("age") === "" ? null : Number(f.get("age")),
                  parking: f.has("parking"),
                  light: f.has("light"),
                  high: f.has("high"),
                  when: f.get("when"),
                });
                if (!need.success || !f.has("consent")) return say("請確認需求及分享同意");
                void act({ op: "open", need: need.data, consent: true });
              }}
            >
              <div className="grid grid-cols-2 gap-3">
                <label>
                  目標縣市
                  <select
                    required
                    className={field}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  >
                    <option value="">請選擇</option>
                    {ADMINISTRATIVE_CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  目標行政區
                  <select key={city} required name="district" className={field}>
                    <option value="">請選擇</option>
                    {districtsForCity(city).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  預算上限（萬元）
                  <input
                    required
                    className={field}
                    type="number"
                    inputMode="numeric"
                    name="budget"
                    min="1"
                    max="1000000"
                  />
                </label>
                <label>
                  至少幾房
                  <input
                    className={field}
                    type="number"
                    placeholder="不限"
                    name="rooms"
                    min="0"
                    max="10"
                  />
                </label>
                <label>
                  屋齡上限（年）
                  <input
                    className={field}
                    type="number"
                    placeholder="不限"
                    name="age"
                    min="0"
                    max="100"
                  />
                </label>
                <label>
                  希望購屋時間
                  <select className={field} name="when">
                    {timeframes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-x-3">
                {[
                  ["parking", "需車位"],
                  ["high", "偏好高樓層"],
                  ["light", "重視採光"],
                ].map(([name, text]) => (
                  <label key={name} className="flex min-h-11 items-center gap-1">
                    <input type="checkbox" name={name} />
                    {text}
                  </label>
                ))}
              </div>
              <p>樓層、採光和時間供房仲參考，不作硬性篩選。</p>
              <label className="flex items-start gap-2">
                <input className="size-5 shrink-0" type="checkbox" name="consent" required />
                我同意向有符合物件的已審核房仲分享上述需求，不提供姓名及聯絡方式。
              </label>
              <Button className="w-full" disabled={busy}>
                發布匿名需求
              </Button>
            </form>
          )}
          {view?.kind === "buyer" && req && (
            <>
              <p className="font-semibold">{describe(req.need)}</p>
              <p>
                最晚於 {new Date(req.expires).toLocaleString("zh-TW")} 結束。接受後仍由你主動聯絡。
              </p>
              <h3 className="font-semibold">推薦比較 · {view.offers.length} 件</h3>
              {!view.offers.length && <p>尚無符合且公開的推薦。可稍後回來查看。</p>}
              <div className="flex snap-x gap-3 overflow-x-auto">
                {view.offers.map(({ home: h, accepted }) => (
                  <div
                    className="w-64 shrink-0 snap-start space-y-3 rounded-xl bg-background p-4"
                    key={h.id}
                  >
                    <strong className="block break-all">{h.title}</strong>
                    <p>
                      NT$ {h.price_twd.toLocaleString("zh-TW")} · {formatArea(h.area_ping)}
                    </p>
                    <p>
                      {h.bedrooms ?? "—"} 房 · 屋齡 {h.building_age_years ?? "—"} 年 ·{" "}
                      {h.has_parking == null ? "車位未註明" : h.has_parking ? "有車位" : "無車位"}
                    </p>
                    <Link to="/property/$id" params={{ id: h.id }} className="block underline py-2">
                      {accepted ? "聯絡房仲或預約看房" : "查看物件"}
                    </Link>
                    <div className="flex gap-2">
                      {!accepted && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            act({ op: "review", rid: req.id, lid: h.id, accept: true })
                          }
                        >
                          接受推薦
                        </Button>
                      )}
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() => act({ op: "review", rid: req.id, lid: h.id, accept: false })}
                      >
                        略過
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("立即刪除這筆需求與全部推薦？"))
                    void act({ op: "close", rid: req.id });
                }}
              >
                結束並刪除需求
              </Button>
            </>
          )}
          {lid &&
            view?.kind === "agent" &&
            (!view.requests.length ? (
              <p>目前沒有可推薦的新需求。</p>
            ) : (
              view.requests.map((r) => (
                <div key={r.id} className="space-y-2 rounded-xl bg-background p-3">
                  <p>{describe(r.need)}</p>
                  <Button disabled={busy} onClick={() => act({ op: "send", rid: r.id, lid })}>
                    推薦這間物件
                  </Button>
                </div>
              ))
            ))}
          <p role="status">{busy ? "確認中…" : note}</p>
          {(view?.kind !== "buyer" || req || note) && (
            <Button variant="outline" disabled={busy} onClick={refresh}>
              重新整理媒合結果
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
