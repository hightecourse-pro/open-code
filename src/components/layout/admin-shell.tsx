import * as React from "react";
import { AdminSidebar } from "./admin-sidebar";
import { MobileNav } from "./mobile-nav";

/** Admin layout: dark 240px sidebar on the right + main content. */
export function AdminShell({
  children,
  alertsBadge = 0,
  requestsBadge = 0,
  whatsappBadge = 0,
  leadsBadge = 0,
}: {
  children: React.ReactNode;
  alertsBadge?: number;
  requestsBadge?: number;
  /** WhatsApp conversations waiting for a reply (the owner, 25/9). */
  whatsappBadge?: number;
  leadsBadge?: number;
}) {
  return (
    // translate="no": Chrome auto-translate rewraps text nodes and React then
    // crashes on reconciliation (insertBefore NotFoundError - the owner hit it
    // clicking an internal tag, 3/9). The admin screens are Hebrew-only tools.
    <div translate="no" className="notranslate min-h-screen bg-ink-50">
      <MobileNav homeHref="/admin" dark>
        <AdminSidebar alertsBadge={alertsBadge} requestsBadge={requestsBadge} whatsappBadge={whatsappBadge} leadsBadge={leadsBadge} />
      </MobileNav>
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr]">
        <div className="hidden lg:block">
          <AdminSidebar alertsBadge={alertsBadge} requestsBadge={requestsBadge} whatsappBadge={whatsappBadge} leadsBadge={leadsBadge} />
        </div>
        <main className="px-6 py-7 md:px-8 min-w-0">{children}</main>
      </div>
    </div>
  );
}
