import { marketPath, marketReport, marketScope, reportAreas, MARKET_SOURCE } from "./market";
import { OFFICIAL_CHECKS } from "./official-sources";
import { noncePolicy, createCspNonce } from "../security-headers.server";

const ORIGIN = "https://arelvoni.onrender.com";
const PUBLIC_BASE = ["/", "/buy", "/rent"];
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const money = (n: number | null) =>
  n === null ? "資料不足／未涵蓋" : Math.round(n).toLocaleString("zh-TW");

function reply(body: string | null, status: number, type = "application/json", index = false) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": index ? "index, follow" : "noindex, nofollow",
    },
  });
}
const json = (data: unknown, status = 200) => reply(JSON.stringify(data), status);

function html(
  title: string,
  description: string,
  content: string,
  path: string,
  status = 200,
  index = true,
  dataset?: Record<string, unknown>,
) {
  const canonical = ORIGIN + path;
  const nonce = createCspNonce();
  const structured =
    dataset && index
      ? '<script type="application/ld+json" nonce="' +
        nonce +
        '">' +
        JSON.stringify(dataset).replace(/</g, "\\u003c") +
        "</script>"
      : "";
  const meta = index
    ? `<link rel="canonical" href="${escape(canonical)}"><meta property="og:url" content="${escape(canonical)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="website">`
    : "";
  const noindex = index ? "index, follow" : "noindex, nofollow";
  const body = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${noindex}">${meta}${structured}<link rel="icon" href="/favicon.svg"><link rel="manifest" href="/manifest.webmanifest"><style>body{font:system-ui;font-family:system-ui,sans-serif;line-height:1.65;background:#f4f6f8;color:#0b1b32;margin:0}main{max-width:56rem;margin:auto;padding:1.2rem}a{color:#155781}header{border-bottom:1px solid #d4dce5;padding:1rem 0}h1{font-size:clamp(1.45rem,4vw,2.3rem);line-height:1.25}section{background:white;border-radius:1rem;padding:1rem;margin-block:1rem}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #d4dce5;overflow-wrap:anywhere}nav a{display:inline-block;padding:.55rem .8rem .55rem 0}small{display:block}ul{padding-left:1.5rem}@media(max-width:360px){main{padding:.7rem}section{padding:.6rem}th,td{padding:.25rem;font-size:.84rem}} </style></head><body><main><header><a href="/">ARELVONI 寓序里</a><nav><a href="/buy">買屋</a><a href="/rent">租屋</a><a href="/market-report">區域行情</a></nav></header>${content}</main></body></html>`;
  const response = reply(body, status, "text/html", index);
  response.headers.set("Content-Security-Policy", noncePolicy(nonce));
  return response;
}

function noArea() {
  return html(
    "目前沒有可驗證的行情｜ARELVONI",
    "資料不足或區域不適用",
    "<h1>目前沒有可驗證的行情</h1><p>不代表沒有成交。</p><a href='/market-report'>返回區域行情</a>",
    "/market-report",
    404,
    false,
  );
}

let areaPromise: ReturnType<typeof reportAreas> | undefined;
function areas() {
  // Successful immutable snapshot only. Failed reads can be retried.
  return (areaPromise ??= reportAreas().catch((e) => {
    areaPromise = undefined;
    throw e;
  }));
}

export async function handleData5(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!(
    path === "/sitemap.xml" ||
    path === "/market-report" ||
    path.startsWith("/market-report/") ||
    path.startsWith("/api/data5/")
  ))
    return null;
  if (path === "/api/data5/analytics" && !url.search) {
    const { handleAnalytics } = await import("./analytics.server");
    return handleAnalytics(request);
  }
  if (request.method !== "GET" && request.method !== "HEAD")
    return json({ error: "method-not-allowed" }, 405);
  let result: Response;
  try {
    if (path === "/api/data5/health" && !url.search) {
      result = json({
        status: "ok",
        dataset: MARKET_SOURCE.version,
        scope: "process-and-bundled-data-only",
      });
    } else if (path === "/api/data5/readiness" && !url.search) {
      const scope = marketScope("台中市", "西屯區")!;
      const report = await marketReport(scope);
      result = report.years.some((y) => y.status === "available")
        ? json({
            status: "ready",
            dataset: MARKET_SOURCE.version,
            scope: "bundled-market-data-only",
          })
        : json({ status: "unavailable" }, 503);
    } else if (path === "/sitemap.xml" && !url.search) {
      const rows = await areas();
      const paths = [...PUBLIC_BASE, "/market-report", ...rows.map(marketPath)];
      // No listing URL until the main compliance owner supplies a verified, version-bound
      // explicit indexing grant. A public listing or ad approval alone is insufficient.
      result = reply(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          paths.map((p) => "<url><loc>" + escape(ORIGIN + p) + "</loc></url>").join("") +
          "</urlset>",
        200,
        "application/xml",
        true,
      );
    } else if (path === "/market-report" && !url.search) {
      const rows = await areas();
      const cities = rows.filter((s) => s.district === null);
      result = html(
        "全台住宅成交行情｜ARELVONI 寓序里",
        "依縣市閱讀內政部已成交住宅年度行情。",
        "<h1>全台住宅成交行情</h1><p>以內政部實價登錄已成交買賣資料彙整；非目前開價。資料截止 " +
          MARKET_SOURCE.cutoff +
          "。</p><section><h2>縣市</h2><ul>" +
          cities
            .map((s) => `<li><a href="${marketPath(s)}">${escape(s.city)}住宅成交行情</a></li>`)
            .join("") +
          "</ul></section>",
        path,
      );
    } else if (path.startsWith("/market-report/") || path === "/api/data5/market") {
      const api = path.startsWith("/api/");
      const parts = api
        ? []
        : path.slice("/market-report/".length).split("/").map(decodeURIComponent);
      const city = api ? url.searchParams.get("city") : parts[0];
      const district = api ? url.searchParams.get("district") : (parts[1] ?? null);
      const rawType = api ? (url.searchParams.get("type") ?? "0") : "0";
      const invalidQuery = api
        ? [...url.searchParams.keys()].some(
            (k) =>
              !["city", "district", "type"].includes(k) || url.searchParams.getAll(k).length !== 1,
          )
        : !!url.search || parts.length > 2;
      const scope =
        !invalidQuery && city && /^[0-4]$/.test(rawType)
          ? marketScope(city, district, Number(rawType))
          : null;
      if (!scope) result = api ? json({ error: "invalid-scope" }, 400) : noArea();
      else {
        const report = await marketReport(scope);
        if (api) {
          result = json(report);
          result.headers.set("Cache-Control", "public, max-age=300");
        } else if (!report.years.some((y) => y.status === "available")) result = noArea();
        else if (
          parts.join("/") !== [scope.city, ...(scope.district ? [scope.district] : [])].join("/") ||
          path !== marketPath(scope)
        )
          result = new Response(null, {
            status: 308,
            headers: {
              Location: marketPath(scope),
              "Cache-Control": "no-store",
              "X-Robots-Tag": "noindex",
            },
          });
        else {
          const name = scope.city + (scope.district ?? "");
          const title = name + "住宅成交行情｜ARELVONI 寓序里";
          const related =
            scope.district === null
              ? (await areas()).filter((s) => s.city === scope.city && s.district !== null)
              : [{ city: scope.city, district: null, type: 0 }];
          result = html(
            title,
            name + "住宅實價登錄年度成交件數、每坪中位數及加權平均。",
            `<h1>${escape(name)}住宅成交行情</h1><p>四類住宅合計 · 已成交買賣 · 資料截止 ${MARKET_SOURCE.cutoff}</p><section><h2>年度實價統計</h2><table><thead><tr><th>年度</th><th>樣本件數</th><th>每坪中位數（元）</th><th>加權平均（元／坪）</th></tr></thead><tbody>${[
              ...report.years,
            ]
              .reverse()
              .map(
                (y) =>
                  `<tr><th>${y.year}${y.partialYear ? "（未全年）" : ""}</th><td>${money(y.sampleCount)}</td><td>${money(y.medianPerPing)}</td><td>${money(y.weightedMeanPerPing)}</td></tr>`,
              )
              .join(
                "",
              )}</tbody></table><p>少於 ${MARKET_SOURCE.minimum} 件或未涵蓋區域不揭露估計值；年度未滿不得直接與全年比較。不是特定物件估價。</p><p>${escape(MARKET_SOURCE.population)}。來源：<a href="${MARKET_SOURCE.dataset}">內政部實價批次資料</a> · <a href="${MARKET_SOURCE.license}">授權條款</a> · 取得日期 ${MARKET_SOURCE.retrieved}。</p></section><section><h2>相關地區</h2><ul>${related.map((s) => `<li><a href="${marketPath(s)}">${escape(s.district ?? s.city)}</a></li>`).join("") || "<li>目前無可揭露的行政區資料</li>"}</ul><a href="/buy?city=${encodeURIComponent(scope.city)}${scope.district ? "&amp;district=" + encodeURIComponent(scope.district) : ""}">搜尋此地公開房源</a></section><section><h2>官方查詢</h2><p>下列是外部官方入口，不代表平台已查驗任何特定建物。</p><ul>${OFFICIAL_CHECKS.map((s) => `<li><a href="${escape(s.url)}" rel="noreferrer">${escape(s.label)}</a>（${escape(s.provider)}）</li>`).join("")}</ul></section>`,
            path,
            200,
            true,
            {
              "@context": "https://schema.org",
              "@type": "Dataset",
              name: name + "住宅已成交年度行情",
              description: "內政部實價登錄歷史住宅買賣彙整，非目前開價；樣本不足不揭露。",
              url: ORIGIN + path,
              license: MARKET_SOURCE.license,
              isBasedOn: MARKET_SOURCE.dataset,
              dateModified: MARKET_SOURCE.retrieved,
              temporalCoverage: "2012/" + MARKET_SOURCE.cutoff,
              spatialCoverage: { "@type": "Place", name },
            },
          );
        }
      }
    } else if (path === "/api/data5/sources" && !url.search)
      result = json({ market: MARKET_SOURCE, officialChecks: OFFICIAL_CHECKS });
    else result = json({ error: "not-found" }, 404);
  } catch {
    // No upstream response, credentials or request search terms in logs.
    result = json({ error: "data-unavailable" }, 503);
    result.headers.set("Retry-After", "60");
  }
  return request.method === "HEAD"
    ? new Response(null, { status: result.status, headers: result.headers })
    : result;
}
