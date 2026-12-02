import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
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
import { SwadScanLogo } from "../brand/SwadScanLogo";
import { Badge, ThemeToggle } from "../ui/Primitives";
import type { StaffRole } from "../../types";

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles?: StaffRole[];
  group: "Operations" | "Menu & Floor" | "Workspace";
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
      icon: <BarChart3 size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Operations",
    },
    {
      to: "/dashboard/orders",
      label: "Live Orders",
      icon: <ClipboardList size={17} strokeWidth={1.75} />,
      group: "Operations",
    },
    {
      to: "/dashboard/kds",
      label: "Kitchen Display",
      icon: <ChefHat size={17} strokeWidth={1.75} />,
      group: "Operations",
    },
    {
      to: "/dashboard/menu",
      label: "Menu & Addons",
      icon: <UtensilsCrossed size={17} strokeWidth={1.75} />,
      group: "Menu & Floor",
    },
    {
      to: "/dashboard/tables",
      label: "Tables & QR",
      icon: <QrCode size={17} strokeWidth={1.75} />,
      group: "Menu & Floor",
    },
    {
      to: "/dashboard/staff",
      label: "Staff & Roles",
      icon: <Users size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Workspace",
    },
    {
      to: "/dashboard/notifications",
      label: "Notifications",
      icon: <Bell size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Workspace",
    },
    {
      to: "/dashboard/subscription",
      label: "Subscription",
      icon: <CreditCard size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Workspace",
    },
    {
      to: "/dashboard/audit",
      label: "Audit Logs",
      icon: <FileText size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Workspace",
    },
    {
      to: "/dashboard/settings",
      label: "Settings",
      icon: <Settings size={17} strokeWidth={1.75} />,
      group: "Workspace",
    },
  ];

  const allNav = [...baseNav, ...extraNavItems].filter(
    (item) => !item.roles || (role && item.roles.includes(role))
  );

  const groups: Array<"Operations" | "Menu & Floor" | "Workspace"> = [
    "Operations",
    "Menu & Floor",
    "Workspace",
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const initials = (user?.full_name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const sidebarContent = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "18px 14px", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px" }}>
        <SwadScanLogo size="sm" />
        <button
          type="button"
          className="btn btn-ghost btn-sm mobile-only-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          style={{ display: "none", borderRadius: "var(--radius-full)" }}
        >
          <X size={17} />
        </button>
      </div>

      {user && user.memberships.length > 0 && (
        <div
          style={{
            padding: 10,
            borderRadius: 12,
            background: "var(--bg-subtle)",
            border: "1px solid var(--border-color)",
          }}
        >
          <label className="field-label" htmlFor="tenant-switcher" style={{ fontSize: "0.7rem", marginBottom: 4 }}>
            Active Restaurant
          </label>
          <select
            id="tenant-switcher"
            className="select"
            style={{ minHeight: 34, padding: "4px 8px", fontSize: "0.84rem" }}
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

      <nav style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1, overflowY: "auto" }}>
        {groups.map((grp) => {
          const items = allNav.filter((i) => i.group === grp);
          if (!items.length) return null;
          return (
            <div key={grp} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <div
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  color: "var(--text-muted)",
                  padding: "0 10px 4px",
                  letterSpacing: "0.03em",
                }}
              >
                {grp}
              </div>
              {items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  style={({ isActive }) => ({
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 11px",
                    borderRadius: 10,
                    fontSize: "0.875rem",
                    fontWeight: isActive ? 600 : 500,
                    background: isActive ? "var(--accent-soft)" : "transparent",
                    color: isActive ? "var(--accent-text)" : "var(--text-secondary)",
                    transition: "all 0.14s ease",
                  })}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          );
        })}

        {user?.is_platform_admin && (
          <div style={{ paddingTop: 4, borderTop: "1px solid var(--border-color)" }}>
            <NavLink
              to="/admin-console"
              onClick={() => setMobileOpen(false)}
              style={({ isActive }) => ({
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 11px",
                borderRadius: 10,
                fontSize: "0.875rem",
                fontWeight: 600,
                background: isActive ? "var(--info-soft)" : "var(--bg-subtle)",
                color: "var(--info)",
              })}
            >
              <ShieldCheck size={17} strokeWidth={1.75} />
              <span>SaaS Super Admin</span>
            </NavLink>
          </div>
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
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 4px" }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: "var(--radius-full)",
              background: "var(--accent)",
              color: "var(--accent-ink)",
              display: "grid",
              placeItems: "center",
              fontWeight: 700,
              fontSize: "0.78rem",
              flexShrink: 0,
            }}
          >
            {initials}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: "0.85rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {user?.full_name}
            </div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.74rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {user?.email}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
          <LogOut size={14} strokeWidth={1.8} />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", display: "flex", background: "var(--bg-page)" }}>
      {/* macOS Vibrancy Sidebar */}
      <aside
        className="no-print desktop-sidebar"
        style={{
          width: 262,
          flexShrink: 0,
          background: "var(--bg-sidebar)",
          backdropFilter: "blur(24px) saturate(180%)",
          WebkitBackdropFilter: "blur(24px) saturate(180%)",
          borderRight: "1px solid var(--border-color)",
          position: "sticky",
          top: 0,
          height: "100vh",
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Navigation Sheet */}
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
            background: "rgba(15, 15, 16, 0.56)",
            backdropFilter: "blur(8px)",
            display: "flex",
          }}
        >
          <div
            className="animate-in"
            style={{
              width: 280,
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
          className="no-print glass-bar"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            borderBottom: "1px solid var(--border-color)",
            padding: "13px 24px",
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
              <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>{title}</h1>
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
          {activeMembership?.subscription_status &&
            ["EXPIRED", "PAST_DUE", "CANCELLED"].includes(activeMembership.subscription_status) && (
              <div
                className="no-print card"
                role="alert"
                style={{
                  marginBottom: 18,
                  padding: "14px 18px",
                  borderColor: "rgba(239, 68, 68, 0.45)",
                  background: "var(--danger-soft)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <AlertTriangle size={19} style={{ color: "var(--danger)", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "var(--text-primary)" }}>
                      {activeMembership.subscription_status === "EXPIRED"
                        ? "Trial / Billing Period Ended"
                        : `Subscription ${activeMembership.subscription_status}`}
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      Customer QR ordering and adding new items are paused. All menu items, tables, QR codes, and orders stay saved until renewed or deleted by SwadScan Admin.
                    </div>
                  </div>
                </div>
                {role === "OWNER" && (
                  <Link to="/dashboard/subscription" className="btn btn-primary btn-sm">
                    Renew Plan
                  </Link>
                )}
              </div>
            )}
          {children}
        </main>
      </div>

      <style>{`
        .mobile-menu-btn { display: none; }
        @media (max-width: 920px) {
          .desktop-sidebar { display: none !important; }
          .mobile-menu-btn { display: inline-flex !important; }
          .mobile-only-close { display: inline-flex !important; }
        }
      `}</style>
    </div>
  );
}
