"use client";

import { useEffect, useEffectEvent, useState } from "react";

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

/**
 * Data that reloads by itself. When a refresh fails, the last data stays and `error` says why.
 * `at` is the time of the last good load.
 */
export function usePolledData<T>(load: () => Promise<T>, everyMs: number) {
  const [state, setState] = useState<{ data: T | null; at: number; error: string | null }>({ data: null, at: 0, error: null });
  async function reload(run = load) {
    try {
      const data = await run();
      setState({ data, at: Date.now(), error: null });
    } catch (reason) {
      setState((current) => ({ ...current, error: (reason as Error).message }));
    }
  }
  usePolling(() => reload(), everyMs);
  return { ...state, reload };
}
