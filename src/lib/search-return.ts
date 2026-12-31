// Browser-tab memory only: no property ID, keyword, address, or personal data is persisted.
type Snapshot = { key: string; y: number };
let pending: Snapshot | undefined;

function browserEntryKey() {
  if (typeof window === "undefined") return undefined;
  const key = window.history.state?.__TSR_key ?? window.history.state?.key;
  return typeof key === "string" ? key : undefined;
}

export function rememberSearchScroll() {
  const key = browserEntryKey();
  if (key) pending = { key, y: window.scrollY };
}

export function restoreSearchScroll(ready: boolean) {
  if (!ready || !pending || browserEntryKey() !== pending.key) return;
  const snapshot = pending;
  pending = undefined;
  // Async search results must be mounted before the document can scroll to the previous position.
  requestAnimationFrame(() => {
    if (browserEntryKey() === snapshot.key) window.scrollTo(0, snapshot.y);
  });
}
