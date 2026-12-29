"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";

type Theme = "light" | "dark";

const KEY = "theme";
const deviceIsDark = () => window.matchMedia("(prefers-color-scheme: dark)");
const deviceTheme = (): Theme => (deviceIsDark().matches ? "dark" : "light");

const applySaved = `try{const t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}`;

/** Applies the saved choice before the first paint, so a page never flashes in the other colours. */
export function ThemeScript() {
  return (
    <script
      // React warns about scripts in the browser. There it has already run.
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: applySaved }}
    />
  );
}

const listeners = new Set<() => void>();

const current = () => (document.documentElement.dataset.theme as Theme | undefined) ?? deviceTheme();

function apply(theme: string | null) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  const device = deviceIsDark();
  // Another tab changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) apply(event.newValue);
  };
  listeners.add(listener);
  device.addEventListener("change", listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    device.removeEventListener("change", listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Choosing the same look as the device forgets the choice, so PingBack follows the device again. */
function choose(theme: Theme) {
  const choice = theme === deviceTheme() ? null : theme;
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
  apply(choice);
}

export function ThemeToggle({ className }: { className: string }) {
  const next = useSyncExternalStore(subscribe, current, () => "light") === "dark" ? "light" : "dark";
  return (
    <button type="button" onClick={() => choose(next)} className={className}>
      <Icon name={next === "dark" ? "moon" : "sun"} />
      {next === "dark" ? "Dark mode" : "Light mode"}
    </button>
  );
}
