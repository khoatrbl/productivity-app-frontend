import { useEffect, useRef, useState } from "react";

const THRESHOLD = 70; // px of (dampened) pull needed to trigger a refresh
const MAX_PULL = 110; // the indicator never goes further than this
const DAMPING = 0.5; // the finger moves 2px for every 1px of pull
const DIRECTION_SLOP = 8; // px before we decide "pull" vs "sideways swipe"
const MIN_SPIN_MS = 600; // keep spinning at least this long, so it doesn't flicker

type Mode = "idle" | "undecided" | "pulling" | "ignored";

export function usePullToRefresh(
  onRefresh: () => Promise<unknown>,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const [pull, setPull] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Refs so the listeners (attached once) always see the latest values
  const onRefreshRef = useRef(onRefresh);
  const enabledRef = useRef(enabled);
  const refreshingRef = useRef(false);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
    enabledRef.current = enabled;
  }, [onRefresh, enabled]);

  useEffect(() => {
    let mode: Mode = "idle";
    let startX = 0;
    let startY = 0;
    let distance = 0;

    function onTouchStart(e: TouchEvent) {
      mode = "idle";
      if (!enabledRef.current || refreshingRef.current) return;
      if (window.scrollY > 0) return; // only from the very top of the page
      if ((e.target as HTMLElement).closest("[data-no-pull]")) return;

      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      distance = 0;
      mode = "undecided";
    }

    function onTouchMove(e: TouchEvent) {
      if (mode === "idle" || mode === "ignored") return;

      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (mode === "undecided") {
        if (Math.abs(dx) < DIRECTION_SLOP && Math.abs(dy) < DIRECTION_SLOP)
          return;
        // Downward and more vertical than horizontal → a pull. Anything else
        // (scrolling up, swiping between pages) is left alone.
        mode = dy > 0 && dy > Math.abs(dx) ? "pulling" : "ignored";
        if (mode === "ignored") return;
      }

      if (window.scrollY > 0 || dy <= 0) {
        distance = 0;
        setPull(0);
        return;
      }

      e.preventDefault(); // stop the browser's own overscroll / refresh
      distance = Math.min(MAX_PULL, dy * DAMPING);
      setPull(distance);
    }

    async function onTouchEnd() {
      if (mode !== "pulling") {
        mode = "idle";
        return;
      }
      mode = "idle";

      if (distance < THRESHOLD) {
        setPull(0);
        return;
      }

      refreshingRef.current = true;
      setIsRefreshing(true);
      setPull(THRESHOLD); // hold the capybara in place while it spins

      const started = Date.now();
      try {
        await onRefreshRef.current();
      } catch (err) {
        console.error("Pull-to-refresh failed:", err);
      } finally {
        const elapsed = Date.now() - started;
        if (elapsed < MIN_SPIN_MS) {
          await new Promise((r) => setTimeout(r, MIN_SPIN_MS - elapsed));
        }
        refreshingRef.current = false;
        setIsRefreshing(false);
        setPull(0);
      }
    }

    // passive: false is required, or preventDefault() is ignored
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("touchcancel", onTouchEnd);
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  return { pull, isRefreshing, threshold: THRESHOLD };
}
