"use client";

import { useEffect, useEffectEvent } from "react";

const REFRESH = "pingback:refresh";

/** Reloads everything on the page now, for example after a change that several parts show. */
export const refreshNow = () => window.dispatchEvent(new Event(REFRESH));

/** Runs now and then at an interval, but only while this browser tab is visible. */
export function usePolling(run: () => Promise<void> | void, everyMs: number) {
  const onTick = useEffectEvent(() => {
    if (document.visibilityState === "visible") void run();
  });
  useEffect(() => {
    onTick();
    const timer = setInterval(onTick, everyMs);
    document.addEventListener("visibilitychange", onTick);
    window.addEventListener(REFRESH, onTick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onTick);
      window.removeEventListener(REFRESH, onTick);
    };
  }, [everyMs]);
}
