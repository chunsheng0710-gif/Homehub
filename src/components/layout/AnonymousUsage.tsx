import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import {
  analyticsConsent,
  enabled,
  recordAnonymous,
  setAnalyticsConsent,
} from "@/lib/data5/analytics-client";
import { ADMINISTRATIVE_CITIES } from "@/data/administrative-areas";
import { normalizeCity } from "@/lib/location";

export function AnonymousUsage() {
  const location = useLocation();
  const [consent, setConsent] = useState(false);
  const last = useRef("");
  useEffect(() => {
    setConsent(analyticsConsent());
  }, []);
  useEffect(() => {
    if (!consent || !enabled) return;
    const path = location.pathname;
    const event =
      path === "/"
        ? "page-home"
        : path === "/buy"
          ? "page-buy"
          : path === "/rent"
            ? "page-rent"
            : null;
    if (!event) {
      last.current = "";
      return;
    }
    // Keep a navigation signature only in local component memory, never transmit the query.
    const signature = path + location.searchStr;
    if (last.current === signature) return;
    last.current = signature;
    const candidate = normalizeCity(new URLSearchParams(location.searchStr).get("city") ?? "");
    recordAnonymous(event, ADMINISTRATIVE_CITIES.includes(candidate) ? candidate : null);
    if (path !== "/" && location.searchStr)
      recordAnonymous("search", ADMINISTRATIVE_CITIES.includes(candidate) ? candidate : null);
  }, [consent, location.pathname, location.searchStr]);
  if (!enabled) return null;
  return (
    <label className="flex items-start gap-2 text-xs text-muted-foreground">
      <input
        type="checkbox"
        className="mt-1 size-4"
        checked={consent}
        onChange={(e) => {
          setAnalyticsConsent(e.target.checked);
          setConsent(analyticsConsent());
          if (!e.target.checked) last.current = "";
        }}
      />
      本次瀏覽自願提供匿名使用統計（不含完整 IP、搜尋文字或會員身分，可隨時取消）。
    </label>
  );
}
