"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  BarChart3,
  FlaskConical,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { SiteFooter } from "@/components/layout/site-footer";
import { cn } from "@/lib/utils/cn";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/shipments", label: "Shipments", icon: Package },
  { href: "/dashboard/conversations", label: "Conversations", icon: MessageSquare },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/evaluations", label: "Evaluations", icon: FlaskConical },
  { href: "/dashboard/brands", label: "Brand Settings", icon: Store },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E8F0]">
      <div className="flex h-14 items-center gap-2.5 px-5 border-b border-[#E2E8F0]">
        <div className="flex h-7 w-7 items-center justify-center rounded bg-[#172B4D] text-white font-semibold text-xs">
          D
        </div>
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-[#172B4D] tracking-tight">
            Dellivery
          </span>
          <span className="text-[11px] text-[#475569]">NDR Rescue Console</span>
        </div>
      </div>

      <nav aria-label="Operations navigation" className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, item.exact);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-[#EFF6FF] text-[#1D4ED8]"
                  : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#172B4D]"
              )}
            >
              <Icon className={cn("h-4 w-4", active ? "text-[#2563EB]" : "text-slate-400")} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[#E2E8F0] px-4 py-3 space-y-2 text-[11px] text-[#475569]">
        <div className="flex items-center gap-1.5 text-[#172B4D] font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
          PII Masking &amp; STOP Active
        </div>
        <div className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[#2563EB]" />
          Idempotent TMS Sync
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-60 lg:flex-col z-20">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#172B4D]/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-64 max-w-[80vw] h-full">
            <button
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded p-1 text-[#475569] hover:bg-[#F1F5F9]"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-medium text-[#475569]">
              Operations Workspace (Database Backed, Eval Records Excluded)
            </span>
          </div>
          <Link
            href="/"
            className="text-xs font-medium text-[#475569] hover:text-[#2563EB] transition-colors"
          >
            Home
          </Link>
        </header>
        <main className="flex-1 px-4 py-6 lg:px-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
        <SiteFooter compact />
      </div>
    </div>
  );
}
