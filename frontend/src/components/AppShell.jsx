import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Files, LayoutDashboard, LogOut, Menu, Settings, Share2, Smartphone, X } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { maskEmail } from "../lib/format.js";
import { cx } from "./ui.jsx";

const NAV = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/app/files", label: "Files", icon: Files },
  { to: "/app/share", label: "Share", icon: Share2 },
  { to: "/app/devices", label: "Devices", icon: Smartphone },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
        <Share2 className="h-4 w-4" aria-hidden />
      </div>
      <span className="text-sm font-semibold text-ink-900">Device Sync Pro</span>
    </div>
  );
}

function NavItems({ onNavigate }) {
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          className={({ isActive }) =>
            cx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
              isActive ? "bg-brand-50 text-brand-700" : "text-ink-600 hover:bg-slate-100 hover:text-ink-900"
            )
          }
        >
          <Icon className="h-4 w-4" aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppShell() {
  const { user, device, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  const footer = (
    <div className="border-t border-line pt-4">
      <p className="truncate text-xs text-ink-500" title={user?.email}>
        {maskEmail(user?.email)}
      </p>
      <p className="mt-0.5 truncate text-xs text-ink-400">{device?.name}</p>
      <button
        onClick={handleSignOut}
        className="mt-3 flex items-center gap-2 text-sm font-medium text-ink-600 transition-colors hover:text-red-700"
      >
        <LogOut className="h-4 w-4" aria-hidden />
        Sign out
      </button>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col justify-between border-r border-line bg-white p-5 lg:flex">
        <div className="space-y-8">
          <Brand />
          <NavItems />
        </div>
        {footer}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="rounded-lg p-2 text-ink-600 hover:bg-slate-100"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>
      {menuOpen && (
        <div className="fixed inset-x-0 top-[57px] z-20 border-b border-line bg-white p-4 shadow-lg lg:hidden">
          <NavItems onNavigate={() => setMenuOpen(false)} />
          <div className="mt-4">{footer}</div>
        </div>
      )}

      <main className="px-4 pb-24 pt-6 sm:px-6 lg:ml-60 lg:px-10 lg:pb-12 lg:pt-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-white lg:hidden" aria-label="Quick navigation">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cx("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium", isActive ? "text-brand-600" : "text-ink-500")
            }
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
