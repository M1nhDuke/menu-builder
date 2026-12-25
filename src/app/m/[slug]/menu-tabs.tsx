"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const subscribeToHash = (onChange: () => void) => {
  addEventListener("hashchange", onChange);
  return () => removeEventListener("hashchange", onChange);
};

// Shows one menu at a time. The page stays fully cached: the starting menu comes from
// the URL hash (#menu-<id>), which QR redirects set, not from a request-time read.
export function MenuTabs({ menus, children }: { menus: { id: string; name: string }[]; children: ReactNode }) {
  const [chosen, setActive] = useState<string | null>(null);
  const fromHash = useSyncExternalStore(subscribeToHash, () => location.hash.replace("#menu-", ""), () => "");
  const active = chosen ?? (menus.some((m) => m.id === fromHash) ? fromHash : menus[0]?.id);
  const panels = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panels.current?.querySelectorAll<HTMLElement>("[data-menu]").forEach((el) => {
      el.hidden = menus.length > 1 && el.dataset.menu !== active;
    });
  }, [active, menus.length]);

  return (
    <>
      {menus.length > 1 && (
        <nav className="sticky top-0 -mx-5 flex gap-2 overflow-x-auto bg-white/95 px-5 py-2 backdrop-blur" role="tablist">
          {menus.map((m) => (
            <a
              key={m.id}
              href={`#menu-${m.id}`}
              role="tab"
              aria-selected={m.id === active}
              onClick={(e) => {
                e.preventDefault();
                setActive(m.id);
                history.replaceState(null, "", `#menu-${m.id}`);
              }}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ${m.id === active ? "bg-[var(--accent,#18181b)] text-[var(--accent-text,#fff)]" : "bg-zinc-100"}`}
            >
              {m.name}
            </a>
          ))}
        </nav>
      )}
      <div ref={panels} className="flex flex-col gap-8">
        {children}
      </div>
    </>
  );
}
