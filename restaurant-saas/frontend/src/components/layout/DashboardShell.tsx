import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileText,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShieldCheck,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { Badge, ThemeToggle } from "../ui/Primitives";
import type { StaffRole } from "../../types";

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles?: StaffRole[];
}

export function DashboardShell({
  children,
  title,
  subtitle,
  extraNavItems = [],
  liveIndicator,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  extraNavItems?: NavItem[];
  liveIndicator?: React.ReactNode;
}) {
  const { user, activeMembership, activeRestaurantId, switchRestaurant, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const role = activeMembership?.role;

  const baseNav: NavItem[] = [
    {
      to: "/dashboard/overview",
      label: "Overview",
      icon: <BarChart3 size={18} />,
      roles: ["OWNER", "MANAGER"],
    },
    { to: "/dashboard/orders", label: "Live Orders", icon: <ClipboardList size={18} /> },
    { to: "/dashboard/kds", label: "Kitchen Display", icon: <ChefHat size={18} /> },
    { to: "/dashboard/menu", label: "Menu & Addons", icon: <UtensilsCrossed size={18} /> },
    { to: "/dashboard/tables", label: "Tables & QR", icon: <QrCode size={18} /> },
    {
      to: "/dashboard/staff",
      label: "Staff & Roles",
      icon: <Users size={18} />,
      roles: ["OWNER", "MANAGER"],
    },
    {
      to: "/dashboard/notifications",
      label: "Notifications",
      icon: <Bell size={18} />,
      roles: ["OWNER", "MANAGER"],
    },
    {
      to: "/dashboard/subscription",
      label: "Subscription",
      icon: <CreditCard size={18} />,
      roles: ["OWNER", "MANAGER"],
    },
    {
      to: "/dashboard/audit",
      label: "Audit Logs",
      icon: <FileText size={18} />,
      roles: ["OWNER", "MANAGER"],
    },
    { to: "/dashboard/settings", label: "Settings", icon: <Settings size={18} /> },
  ];

  const allNav = [...baseNav, ...extraNavItems].filter(
    (item) => !item.roles || (role && item.roles.includes(role))
  );

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const sidebarContent = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: 16, gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "var(--accent)",
              color: "#fff",
              display: "grid",
              placeItems: "center",
              fontWeight: 800,
              fontFamily: "var(--font-display)",
            }}
          >
            D
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.95rem", fontFamily: "var(--font-display)" }}>
              DinePulse
            </div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
              Restaurant Suite
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm mobile-only-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          style={{ display: "none" }}
        >
          <X size={18} />
        </button>
      </div>

      {user && user.memberships.length > 0 && (
        <div>
          <label className="field-label" htmlFor="tenant-switcher">
            Active Restaurant
          </label>
          <select
            id="tenant-switcher"
            className="select"
            value={activeRestaurantId || ""}
            onChange={(e) => switchRestaurant(e.target.value)}
          >
            {user.memberships.map((m) => (
              <option key={m.restaurant_id} value={m.restaurant_id}>
                {m.restaurant_name} ({m.role})
              </option>
            ))}
          </select>
        </div>
      )}

      <nav style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
        {allNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setMobileOpen(false)}
            style={({ isActive }) => ({
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 12px",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.875rem",
              fontWeight: isActive ? 600 : 500,
              background: isActive ? "var(--accent-soft)" : "transparent",
              color: isActive ? "var(--accent-text)" : "var(--text-secondary)",
              transition: "all 0.12s ease",
            })}
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}

        {user?.is_platform_admin && (
          <NavLink
            to="/admin-console"
            onClick={() => setMobileOpen(false)}
            style={({ isActive }) => ({
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 12px",
              marginTop: 8,
              borderRadius: "var(--radius-sm)",
              fontSize: "0.875rem",
              fontWeight: 600,
              background: isActive ? "var(--info-soft)" : "var(--bg-subtle)",
              color: "var(--info)",
            })}
          >
            <ShieldCheck size={18} />
            <span>SaaS Super Admin</span>
          </NavLink>
        )}
      </nav>

      <div
        style={{
          borderTop: "1px solid var(--border-color)",
          paddingTop: 12,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ fontSize: "0.8rem" }}>
          <div style={{ fontWeight: 600 }}>{user?.full_name}</div>
          <div style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>{user?.email}</div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
          <LogOut size={14} />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", display: "flex", background: "var(--bg-page)" }}>
      {/* Desktop Sidebar */}
      <aside
        className="no-print desktop-sidebar"
        style={{
          width: 260,
          flexShrink: 0,
          background: "var(--bg-surface)",
          borderRight: "1px solid var(--border-color)",
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 900,
            background: "rgba(2, 6, 23, 0.55)",
            display: "flex",
          }}
        >
          <div
            style={{
              width: 270,
              background: "var(--bg-surface)",
              height: "100%",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header
          className="no-print"
          style={{
            background: "var(--bg-surface)",
            borderBottom: "1px solid var(--border-color)",
            padding: "14px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={16} />
            </button>
            <div>
              <h1 style={{ fontSize: "1.25rem" }}>{title}</h1>
              {subtitle && (
                <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>{subtitle}</p>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {liveIndicator}
            {activeMembership && <Badge tone="accent">{activeMembership.role}</Badge>}
            <ThemeToggle />
          </div>
        </header>

        <main style={{ padding: "24px", flex: 1, maxWidth: 1400, width: "100%", margin: "0 auto" }}>
          {children}
        </main>
      </div>

      <style>{`
        .mobile-menu-btn { display: none; }
        @media (max-width: 900px) {
          .desktop-sidebar { display: none !important; }
          .mobile-menu-btn { display: inline-flex !important; }
          .mobile-only-close { display: inline-flex !important; }
        }
      `}</style>
    </div>
  );
}
