"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const links = [
  { href: "/dashboard", label: "Home" },
  { href: "/dashboard/inbox", label: "Inbox" },
  { href: "/dashboard/leads", label: "Leads" },
  { href: "/dashboard/posts", label: "Posts" },
  { href: "/dashboard/calendar", label: "Calendar" },
  { href: "/dashboard/rules", label: "Rules" },
  { href: "/dashboard/activity", label: "Activity" },
  { href: "/dashboard/analytics", label: "Analytics" },
  { href: "/dashboard/faqs", label: "FAQs" },
  { href: "/dashboard/settings", label: "Settings" },
];

/** A column of links on a computer. On a phone it opens with the Menu button. */
export function Sidebar({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="main-menu"
        onClick={() => setOpen(!open)}
        className="order-1 rounded-md border border-line px-4 py-1 text-sm font-medium lg:hidden"
      >
        {open ? "Close" : "Menu"}
      </button>
      <div
        id="main-menu"
        className={`${open ? "flex" : "hidden"} order-last basis-full flex-col gap-4 text-sm lg:order-none lg:flex lg:min-h-0 lg:flex-1 lg:basis-auto lg:overflow-y-auto`}
      >
        <nav aria-label="Main">
          <ul className="grid grid-cols-2 gap-1 lg:grid-cols-1">
            {links.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className="block rounded-md border-l-4 border-transparent px-3 py-2 hover:bg-background aria-[current=page]:border-accent aria-[current=page]:bg-background aria-[current=page]:font-semibold"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="px-4 lg:mt-auto">{children}</div>
      </div>
    </>
  );
}
