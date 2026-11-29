import { Moon, Sun, X } from "lucide-react";
import { useTheme } from "../../contexts/ThemeContext";
import type { SocketStatus } from "../../hooks/useOrderSocket";
import type { OrderStatus } from "../../types";

export function LiveStatusPill({ status }: { status: SocketStatus }) {
  const label =
    status === "live"
      ? "Live WS"
      : status === "reconnecting"
      ? "Reconnecting"
      : status === "connecting"
      ? "Connecting"
      : "Offline";

  const color =
    status === "live"
      ? "var(--success)"
      : status === "offline"
      ? "var(--text-muted)"
      : "var(--warning)";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 10px",
        borderRadius: "var(--radius-full)",
        fontSize: "0.75rem",
        fontWeight: 600,
        background: "var(--bg-subtle)",
        color,
      }}
    >
      <span
        className={status === "live" ? "pulse-dot" : undefined}
        style={
          status === "live"
            ? undefined
            : {
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: color,
                display: "inline-block",
              }
        }
      />
      <span>{label}</span>
    </span>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="btn btn-secondary btn-sm"
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
    >
      {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
      <span>{theme === "light" ? "Dark" : "Light"}</span>
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger" | "info";
}) {
  const styles: Record<string, { bg: string; color: string }> = {
    neutral: { bg: "var(--bg-subtle)", color: "var(--text-secondary)" },
    accent: { bg: "var(--accent-soft)", color: "var(--accent-text)" },
    success: { bg: "var(--success-soft)", color: "var(--success)" },
    warning: { bg: "var(--warning-soft)", color: "var(--warning)" },
    danger: { bg: "var(--danger-soft)", color: "var(--danger)" },
    info: { bg: "var(--info-soft)", color: "var(--info)" },
  };
  const s = styles[tone] || styles.neutral;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "2px 9px",
        borderRadius: "var(--radius-full)",
        fontSize: "0.75rem",
        fontWeight: 600,
        background: s.bg,
        color: s.color,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, { label: string; tone: "warning" | "info" | "accent" | "success" | "neutral" | "danger" }> = {
    PENDING: { label: "Pending", tone: "warning" },
    CONFIRMED: { label: "Confirmed", tone: "info" },
    PREPARING: { label: "Preparing", tone: "accent" },
    READY: { label: "Ready", tone: "success" },
    SERVED: { label: "Served", tone: "neutral" },
    CANCELLED: { label: "Cancelled", tone: "danger" },
  };
  const cfg = map[status] || { label: status, tone: "neutral" };
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 540,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(2, 6, 23, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        className="card animate-in"
        style={{
          width: "100%",
          maxWidth,
          maxHeight: "90vh",
          overflowY: "auto",
          padding: 24,
          boxShadow: "var(--shadow-lg)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 16,
            gap: 12,
          }}
        >
          <h3 style={{ fontSize: "1.125rem" }}>{title}</h3>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="card"
      style={{
        padding: "48px 24px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div style={{ color: "var(--text-muted)", marginBottom: 4 }}>{icon}</div>
      <h3 style={{ fontSize: "1.05rem" }}>{title}</h3>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", maxWidth: 420 }}>
        {description}
      </p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function SkeletonList({ rows = 4, height = 72 }: { rows?: number; height?: number }) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="skeleton" style={{ height, width: "100%" }} />
      ))}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--text-muted)" }}>
            {label}
          </div>
          <div
            className="mono"
            style={{ fontSize: "1.55rem", fontWeight: 700, marginTop: 6, color: "var(--text-primary)" }}
          >
            {value}
          </div>
          {sublabel && (
            <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: 4 }}>
              {sublabel}
            </div>
          )}
        </div>
        {icon && (
          <div
            style={{
              padding: 10,
              borderRadius: "var(--radius-sm)",
              background: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
