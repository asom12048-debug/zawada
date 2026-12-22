export const AUTO_REFRESH_MS = 15_000;

type RefreshDocument = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Refreshes on an interval, and on return to the tab, only while the page is visible. Returns a stop function. */
export function startAutoRefresh(doc: RefreshDocument, refresh: () => void, intervalMs = AUTO_REFRESH_MS) {
  const tick = () => { if (doc.visibilityState === "visible") refresh(); };
  const timer = setInterval(tick, intervalMs);
  doc.addEventListener("visibilitychange", tick);
  return () => { clearInterval(timer); doc.removeEventListener("visibilitychange", tick); };
}
