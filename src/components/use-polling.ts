"use client";

import { useEffect, useEffectEvent } from "react";

/** Runs now and then at an interval, but only while this browser tab is visible. */
export function usePolling(run: () => Promise<void> | void, everyMs: number) {
  const onTick = useEffectEvent(() => {
    if (document.visibilityState === "visible") void run();
  });
  useEffect(() => {
    onTick();
    const timer = setInterval(onTick, everyMs);
    document.addEventListener("visibilitychange", onTick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onTick);
    };
  }, [everyMs]);
}
