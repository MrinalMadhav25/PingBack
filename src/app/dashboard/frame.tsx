"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { ThemeToggle } from "@/components/theme";
import { Button, Notice } from "@/components/ui";
import { Icon, Logo, type IconName } from "@/components/ui/icon";
import { useBot, UsernameContext } from "@/components/use-bot";

type NavItem = { href: string; label: string; icon: IconName };

const INBOX = "/dashboard/inbox";
const daily: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: INBOX, label: "Inbox", icon: "chat" },
  { href: "/dashboard/leads", label: "Leads", icon: "people" },
];
const posts: NavItem = { href: "/dashboard/posts", label: "Posts", icon: "image" };
const calendar: NavItem = { href: "/dashboard/calendar", label: "Calendar", icon: "calendar" };
const botPages: NavItem[] = [
  { href: "/dashboard/rules", label: "Rules", icon: "bolt" },
  { href: "/dashboard/faqs", label: "FAQs", icon: "help" },
  { href: "/dashboard/activity", label: "Activity", icon: "activity" },
  { href: "/dashboard/analytics", label: "Analytics", icon: "chart" },
  { href: "/dashboard/settings", label: "Settings", icon: "sliders" },
];
const groups = [
  { title: null, items: daily },
  { title: "Publish", items: [posts, calendar] },
  { title: "Bot", items: botPages },
];
const tabs = [...daily, posts];
const menuItems = [calendar, ...botPages];

/** A column of links on a computer. On a phone: a bar on top, and tabs at the bottom. */
export function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const bot = useBot();
  // The inbox fills the window exactly, so that the reply box is always in view.
  const isInbox = pathname === INBOX;
  const current = (href: string) => (pathname === href ? ("page" as const) : undefined);
  const count = bot.waitingChats > 0 && (
    <span className="ml-auto rounded-full bg-warn-soft px-2 text-sm font-bold text-warn">
      {bot.waitingChats}
      <span className="sr-only"> need you</span>
    </span>
  );

  return (
    <div
      className={`group/frame flex min-h-dvh flex-col lg:flex-row ${isInbox ? "is-inbox has-[[data-open-chat]]:h-dvh lg:h-dvh" : ""}`}
    >
      <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col overflow-y-auto bg-surface px-4 py-6 lg:flex">
        <Link href="/dashboard" className="mb-5 flex min-h-11 items-center gap-2.5 px-3">
          <Logo className="size-8" />
          <span className="text-2xl font-bold tracking-tight">PingBack</span>
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {groups.map(({ title, items }) => (
            <div key={title} className="contents">
              {title && <p className="mt-4 mb-1 px-4 text-sm text-muted">{title}</p>}
              {items.map(({ href, label, icon }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={current(href)}
                  className="flex min-h-11 items-center gap-3 rounded-full px-4 font-medium hover:bg-sunk aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent-deep"
                >
                  <Icon name={icon} />
                  {label}
                  {href === INBOX && count}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-8 flex flex-col gap-3">
          {bot.state === "running" && (
            <div className="flex flex-col gap-3 rounded-3xl bg-ok-soft p-4 text-ok">
              <p className="flex items-center gap-2 font-semibold">
                <span className="size-2.5 rounded-full bg-ok" />
                Bot is running
              </p>
              <Button look="danger" icon="pause" onClick={bot.ask}>
                Pause bot
              </Button>
            </div>
          )}
          {bot.state === "asking" && (
            <div className="flex flex-col gap-3 rounded-3xl bg-danger-soft p-4 text-danger-deep">
              <PauseQuestion bot={bot} className="text-sm" />
            </div>
          )}
          <div>
            <ThemeToggle className="flex min-h-11 w-full items-center gap-3 rounded-full px-4 text-muted hover:bg-sunk" />
            <form action={signOut}>
              <button type="submit" className="flex min-h-11 w-full items-center gap-3 rounded-full px-4 text-muted hover:bg-sunk">
                <Icon name="signOut" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 bg-surface px-4 py-2 lg:hidden">
          <Link href="/dashboard" className="flex min-h-11 items-center gap-2">
            <Logo className="size-7" />
            <span className="text-xl font-bold tracking-tight">PingBack</span>
          </Link>
          {bot.state === "running" && (
            <Button look="danger" icon="pause" className="px-4" onClick={bot.ask}>
              Pause bot
            </Button>
          )}
        </header>
        {bot.state === "asking" && (
          <div className="flex shrink-0 flex-col gap-3 bg-danger-soft p-4 text-danger-deep lg:hidden">
            <PauseQuestion bot={bot} />
          </div>
        )}
        {bot.state === "paused" && (
          <div role="status" className="flex shrink-0 items-center justify-between gap-3 bg-danger px-4 py-3 text-surface lg:px-10">
            <p className="flex items-center gap-3 text-lg leading-tight font-semibold">
              <Icon name="pause" />
              Bot completely paused
            </p>
            <button
              type="button"
              disabled={bot.busy}
              onClick={bot.resume}
              className="min-h-11 shrink-0 rounded-full bg-surface px-5 font-semibold text-danger outline-surface"
            >
              End pause
            </button>
          </div>
        )}
        {bot.error && (
          <div className="shrink-0 px-4 pt-3 lg:px-10">
            <Notice tone="error">{bot.error}</Notice>
          </div>
        )}
        <UsernameContext value={bot.username}>{children}</UsernameContext>
        <PhoneTabs current={current} waitingChats={bot.waitingChats} />
      </div>
    </div>
  );
}

function PauseQuestion({ bot, className = "" }: { bot: ReturnType<typeof useBot>; className?: string }) {
  return (
    <>
      <p className={`leading-snug ${className}`}>
        <strong>Pause the whole bot?</strong> It stops all comment replies and DMs. You can still reply yourself.
      </p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        <Button look="confirm" disabled={bot.busy} onClick={bot.pause}>
          Yes, pause
        </Button>
        <Button look="secondary" disabled={bot.busy} onClick={bot.cancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}

const tabClass =
  "group flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm aria-[current=page]:font-semibold aria-[current=page]:text-accent-deep";
const pillClass = "relative rounded-full px-4 py-1 group-aria-[current=page]:bg-accent-soft";

type TabsProps = { current: (href: string) => "page" | undefined; waitingChats: number };

/** Hidden while a chat is open, which then has the whole screen. */
function PhoneTabs({ current, waitingChats }: TabsProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="sticky bottom-0 z-10 shrink-0 group-[.is-inbox]/frame:group-has-[[data-open-chat]]/frame:hidden lg:hidden">
      {open && (
        <div
          id="phone-menu"
          className="absolute inset-x-0 bottom-full grid grid-cols-2 gap-x-2 rounded-t-4xl border-t border-line bg-surface p-4 text-lg shadow-2xl"
        >
          {menuItems.map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={current(href)}
              onClick={close}
              className="flex min-h-12 items-center gap-3 rounded-full px-4 font-medium hover:bg-sunk aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-deep"
            >
              <Icon name={icon} />
              {label}
            </Link>
          ))}
          <ThemeToggle className="flex min-h-12 w-full items-center gap-3 rounded-full px-4 text-muted" />
          <form action={signOut}>
            <button type="submit" className="flex min-h-12 w-full items-center gap-3 rounded-full px-4 text-muted">
              <Icon name="signOut" />
              Sign out
            </button>
          </form>
        </div>
      )}
      <nav aria-label="Main" className="grid grid-cols-5 border-t border-line bg-surface px-1 pt-1 pb-2">
        {tabs.map(({ href, label, icon }) => (
          <Link key={href} href={href} aria-current={current(href)} onClick={close} className={tabClass}>
            <span className={pillClass}>
              <Icon name={icon} />
              {href === INBOX && waitingChats > 0 && (
                <span className="absolute -top-0.5 right-0 rounded-full bg-warn-soft px-1.5 text-xs font-bold text-warn">
                  {waitingChats}
                  <span className="sr-only"> need you</span>
                </span>
              )}
            </span>
            {label}
          </Link>
        ))}
        <button type="button" aria-expanded={open} aria-controls="phone-menu" onClick={() => setOpen(!open)} className={tabClass}>
          <span className={pillClass}>
            <Icon name={open ? "close" : "menu"} />
          </span>
          {open ? "Close" : "Menu"}
        </button>
      </nav>
    </div>
  );
}
