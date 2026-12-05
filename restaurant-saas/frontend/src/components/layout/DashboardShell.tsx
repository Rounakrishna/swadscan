import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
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
  shortLabel?: string;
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
  const location = useLocation();

  const role = activeMembership?.role;
  const isMgmt = role === "OWNER" || role === "MANAGER";

  const baseNav: NavItem[] = [
    {
      to: "/dashboard/overview",
      label: "Overview",
      shortLabel: "Overview",
      icon: <BarChart3 size={17} strokeWidth={1.75} />,
      roles: ["OWNER", "MANAGER"],
      group: "Operations",
    },
    {
      to: "/dashboard/orders",
      label: "Live Orders",
      shortLabel: "Orders",
      icon: <ClipboardList size={17} strokeWidth={1.75} />,
      group: "Operations",
    },
    {
      to: "/dashboard/kds",
      label: "Kitchen Display",
      shortLabel: "KDS",
      icon: <ChefHat size={17} strokeWidth={1.75} />,
      group: "Operations",
    },
    {
      to: "/dashboard/menu",
      label: "Menu & Addons",
      shortLabel: "Menu",
      icon: <UtensilsCrossed size={17} strokeWidth={1.75} />,
      group: "Menu & Floor",
    },
    {
      to: "/dashboard/tables",
      label: "Tables & QR",
      shortLabel: "Tables",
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

  const bottomTabs = allNav.slice(0, 4);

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
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "18px 14px", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "2px 6px" }}>
        <SwadScanLogo size="sm" tone="dark" />
        <span
          title="Workspace Ready"
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "var(--accent)",
            boxShadow: "0 0 10px rgba(245, 166, 35, 0.65)",
          }}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm mobile-only-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          style={{ borderRadius: "var(--radius-full)", color: "#FFFFFF" }}
        >
          <X size={17} />
        </button>
      </div>

      {user && user.memberships.length > 0 && (
        <div
          style={{
            padding: 10,
            borderRadius: 12,
            background: "var(--shell-surface)",
            border: "1px solid var(--shell-border)",
          }}
        >
          <label
            className="field-label"
            htmlFor="tenant-switcher"
            style={{ fontSize: "0.68rem", marginBottom: 5, color: "var(--shell-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}
          >
            Restaurant Branch
          </label>
          <select
            id="tenant-switcher"
            className="select"
            style={{
              minHeight: 34,
              padding: "4px 8px",
              fontSize: "0.83rem",
              background: "#1E1E22",
              color: "#FFFFFF",
              borderColor: "rgba(255,255,255,0.12)",
            }}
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

      <nav
        aria-label="Restaurant Workspace"
        style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1, overflowY: "auto" }}
      >
        {groups.map((grp) => {
          const items = allNav.filter((i) => i.group === grp);
          if (!items.length) return null;
          return (
            <div key={grp} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <div
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  color: "var(--shell-muted)",
                  padding: "0 10px 4px",
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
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
                    fontSize: "0.865rem",
                    fontWeight: isActive ? 600 : 500,
                    background: isActive ? "rgba(245, 166, 35, 0.14)" : "transparent",
                    color: isActive ? "#FFFFFF" : "var(--shell-muted)",
                    borderLeft: isActive ? "3px solid var(--accent)" : "3px solid transparent",
                    transition: "all 0.14s ease",
                  })}
                >
                  <span style={{ display: "inline-flex", color: "inherit" }}>{item.icon}</span>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          );
        })}

        {user?.is_platform_admin && (
          <div style={{ paddingTop: 8, borderTop: "1px solid var(--shell-border)" }}>
            <NavLink
              to="/admin-console"
              onClick={() => setMobileOpen(false)}
              style={({ isActive }) => ({
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 11px",
                borderRadius: 10,
                fontSize: "0.865rem",
                fontWeight: 600,
                background: isActive ? "rgba(90, 200, 250, 0.18)" : "var(--shell-surface)",
                color: "#5AC8FA",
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
          padding: 12,
          borderRadius: 12,
          background: "var(--shell-surface)",
          border: "1px solid var(--shell-border)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
            <div style={{ fontWeight: 600, fontSize: "0.84rem", color: "#FFFFFF", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {user?.full_name}
            </div>
            <div style={{ color: "var(--shell-muted)", fontSize: "0.72rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {activeMembership?.role || user?.email}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={handleLogout}
          style={{
            background: "rgba(255,255,255,0.08)",
            color: "#FFFFFF",
            borderColor: "rgba(255,255,255,0.08)",
          }}
        >
          <LogOut size={14} strokeWidth={1.8} />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="dashboard-shell">
      {/* Architectural Dark Sidebar (Desktop >= 1024px) */}
      <aside className="no-print desktop-sidebar">{sidebarContent}</aside>

      {/* Tablet / Mobile Navigation Drawer */}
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
              maxWidth: "85vw",
              background: "var(--shell-bg)",
              color: "var(--shell-text)",
              height: "100%",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="dashboard-content">
        <header
          className="no-print glass-bar dashboard-topbar"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            borderBottom: "1px solid var(--border-color)",
            padding: "12px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={16} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ fontSize: "1.18rem", fontWeight: 700 }}>{title}</h1>
                {activeMembership && (
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 600,
                      color: "var(--text-muted)",
                      padding: "2px 8px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--bg-subtle)",
                      border: "1px solid var(--border-color)",
                    }}
                  >
                    {activeMembership.restaurant_name}
                  </span>
                )}
              </div>
              {subtitle && (
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: 1 }}>{subtitle}</p>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {liveIndicator}
            {activeMembership && <Badge tone="accent">{activeMembership.role}</Badge>}
            {isMgmt && (
              <Link
                to="/dashboard/notifications"
                aria-label="Notifications"
                title="WhatsApp Notifications"
                className="btn btn-secondary btn-sm"
                style={{ borderRadius: "var(--radius-full)", width: 34, padding: 0 }}
              >
                <Bell size={15} strokeWidth={1.8} />
              </Link>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main className="dashboard-main">
          {activeMembership?.subscription_status &&
            ["EXPIRED", "PAST_DUE", "CANCELLED"].includes(activeMembership.subscription_status) && (
              <div
                className="no-print card"
                role="alert"
                style={{
                  marginBottom: 18,
                  padding: "14px 18px",
                  borderColor: "rgba(225, 29, 72, 0.4)",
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

      {/* Mobile Bottom Navigation Bar (<= 767px) */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="no-print mobile-bottom-nav"
        style={{
          gridTemplateColumns: `repeat(${bottomTabs.length + 1}, minmax(0, 1fr))`,
          gap: 2,
        }}
      >
        {bottomTabs.map((item) => {
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                padding: "6px 4px",
                borderRadius: 10,
                fontSize: "0.68rem",
                fontWeight: active ? 700 : 500,
                color: active ? "var(--accent-text)" : "var(--text-muted)",
                background: active ? "var(--accent-soft)" : "transparent",
                minHeight: 48,
              }}
            >
              {item.icon}
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
                {item.shortLabel || item.label}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 3,
            padding: "6px 4px",
            borderRadius: 10,
            border: "none",
            background: "transparent",
            fontSize: "0.68rem",
            fontWeight: 500,
            color: "var(--text-muted)",
            cursor: "pointer",
            minHeight: 48,
          }}
        >
          <Menu size={17} strokeWidth={1.75} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
