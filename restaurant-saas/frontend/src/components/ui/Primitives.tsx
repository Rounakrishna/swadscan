import { useEffect } from "react";
import { Moon, Sun, X } from "lucide-react";
import { useTheme } from "../../contexts/ThemeContext";
import type { SocketStatus } from "../../hooks/useOrderSocket";
import type { OrderStatus } from "../../types";

export function LiveStatusPill({ status }: { status: SocketStatus }) {
  const label =
    status === "live"
      ? "Live Sync"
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
        padding: "5px 11px",
        borderRadius: "var(--radius-full)",
        fontSize: "0.75rem",
        fontWeight: 600,
        background: "var(--bg-subtle)",
        border: "1px solid var(--border-color)",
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
      style={{ borderRadius: "var(--radius-full)" }}
    >
      {theme === "light" ? <Moon size={14} strokeWidth={1.9} /> : <Sun size={14} strokeWidth={1.9} />}
      <span>{theme === "light" ? "Dark" : "Light"}</span>
    </button>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`segmented-item ${active ? "is-active" : ""}`}
            onClick={() => onChange(opt.id)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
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
        padding: "3px 10px",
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
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card modal-panel animate-sheet" style={{ maxWidth }}>
        <div className="sheet-grabber" />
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
            style={{ borderRadius: "var(--radius-full)", width: 32, height: 32, padding: 0 }}
          >
            <X size={17} strokeWidth={2} />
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
        padding: "52px 24px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          background: "var(--bg-subtle)",
          color: "var(--text-muted)",
          display: "grid",
          placeItems: "center",
          marginBottom: 4,
        }}
      >
        {icon}
      </div>
      <h3 style={{ fontSize: "1.08rem" }}>{title}</h3>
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
  tone = "accent",
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: "accent" | "success" | "warning" | "danger" | "info";
}) {
  const iconTone: Record<string, { bg: string; color: string }> = {
    accent: { bg: "var(--accent-soft)", color: "var(--accent-text)" },
    success: { bg: "var(--success-soft)", color: "var(--success)" },
    warning: { bg: "var(--warning-soft)", color: "var(--warning)" },
    danger: { bg: "var(--danger-soft)", color: "var(--danger)" },
    info: { bg: "var(--info-soft)", color: "var(--info)" },
  };
  const ic = iconTone[tone] || iconTone.accent;

  return (
    <div className="card card-interactive" style={{ padding: "18px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", letterSpacing: "0.02em", textTransform: "uppercase" }}>
            {label}
          </div>
          <div
            className="mono num"
            style={{
              fontSize: "1.6rem",
              fontWeight: 700,
              marginTop: 6,
              color: "var(--text-primary)",
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
            }}
          >
            {value}
          </div>
          {sublabel && (
            <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: 6 }}>
              {sublabel}
            </div>
          )}
        </div>
        {icon && (
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: ic.bg,
              color: ic.color,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
