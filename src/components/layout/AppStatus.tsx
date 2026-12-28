import { useEffect, useState } from "react";
import { toast } from "sonner";
export function AppStatus() {
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => document.documentElement.classList.toggle("dark", theme.matches);
    sync();
    const lost = () => setOffline(true);
    const restored = () => {
      setOffline(false);
      toast.success("網路已恢復");
    };
    theme.addEventListener("change", sync);
    if (!navigator.onLine) lost();
    window.addEventListener("online", restored);
    window.addEventListener("offline", lost);
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    function check() {
      if (!disposed && registration?.waiting && navigator.serviceWorker.controller)
        setWaiting(registration.waiting);
    }
    function updating() {
      registration?.installing?.addEventListener("statechange", check);
    }
    if (import.meta.env.PROD && window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          if (disposed) return;
          registration = reg;
          check();
          updating();
          reg.addEventListener("updatefound", updating);
        })
        .catch(() => {
          /* Normal online navigation remains available. */
        });
    }
    return () => {
      disposed = true;
      theme.removeEventListener("change", sync);
      window.removeEventListener("online", restored);
      window.removeEventListener("offline", lost);
      registration?.removeEventListener("updatefound", updating);
      registration?.installing?.removeEventListener("statechange", check);
    };
  }, []);
  if (!offline && !waiting) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-2 bg-primary px-5 py-2 text-sm text-primary-foreground"
    >
      {offline ? "網路中斷，請連線後再送出資料。" : "新版已準備好，請先儲存編輯內容。"}
      {waiting && !offline && (
        <button
          className="min-h-11 underline"
          onClick={() => {
            navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), {
              once: true,
            });
            waiting.postMessage("ACTIVATE_UPDATE");
          }}
        >
          更新並重新載入
        </button>
      )}
    </div>
  );
}
