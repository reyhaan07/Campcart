import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  BarChart3, Boxes, FileText, Gauge, IndianRupee, LogOut, Megaphone, Menu, MessageSquareWarning, Settings, ShieldCheck,
  ShoppingBag, Store, Tags, Users, X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cx } from "../components/ui";
import NotificationBell from "../components/NotificationBell";

const NAV = [
  { to: "/", label: "Dashboard", icon: Gauge, end: true },
  { to: "/sellers", label: "Sellers", icon: Store },
  { to: "/products", label: "Products", icon: Boxes },
  { to: "/orders", label: "Orders", icon: ShoppingBag },
  { to: "/complaints", label: "Disputes", icon: MessageSquareWarning },
  { to: "/users", label: "Users", icon: Users },
  { to: "/categories", label: "Categories", icon: Tags },
  { to: "/campus", label: "Notices & events", icon: Megaphone },
  { to: "/finance", label: "Finance", icon: IndianRupee },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/activity", label: "Activity log", icon: FileText },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function AdminLayout() {
  const { admin, signOut } = useAuth();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 px-3 py-4" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
          className={({ isActive }) => cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
            isActive ? "bg-brand-700 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
          <Icon className="size-4" /> {label}
        </NavLink>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full w-64 flex-col bg-slate-900">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <img src="/favicon.svg" alt="" className="size-8" />
        <div>
          <div className="font-semibold text-white">CampCart</div>
          <div className="flex items-center gap-1 text-xs text-slate-400"><ShieldCheck className="size-3" /> Admin portal</div>
        </div>
      </div>
      {nav}
      <div className="border-t border-white/10 px-4 py-4">
        <div className="truncate text-sm font-medium text-white">{admin?.full_name || "Administrator"}</div>
        <div className="truncate text-xs text-slate-400">{admin?.email}</div>
        <button onClick={() => void signOut()} className="mt-3 flex items-center gap-2 text-sm text-slate-300 hover:text-white">
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="relative">{sidebar}
            <button className="absolute right-3 top-5 text-slate-300" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
          </div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setOpen(false)} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 lg:px-8">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
          <span className="font-semibold lg:hidden">CampCart Admin</span>
          <div className="ml-auto"><NotificationBell /></div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
