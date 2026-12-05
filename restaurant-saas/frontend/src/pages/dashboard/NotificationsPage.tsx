import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, RefreshCw, RotateCcw, AlertTriangle } from "lucide-react";
import { Link } from "react-router-dom";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, SegmentedControl, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import type { NotificationLogEntry, PaginatedResponse } from "../../types";

interface NotificationConfigStatus {
  whatsapp_globally_configured: boolean;
  api_version: string;
  default_template_name: string;
  restaurant_whatsapp_enabled: boolean;
  restaurant_notify_phone: string;
  subscription_allows_whatsapp: boolean;
}

export default function NotificationsPage() {
  const { activeRestaurantId } = useAuth();
  const { showToast } = useToast();

  const [logs, setLogs] = useState<NotificationLogEntry[]>([]);
  const [config, setConfig] = useState<NotificationConfigStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const qs = statusFilter !== "ALL" ? `?status=${statusFilter}` : "";
      const [cfg, logRes] = await Promise.all([
        apiRequest<NotificationConfigStatus>("/notifications/config-status/"),
        apiRequest<PaginatedResponse<NotificationLogEntry>>(`/notifications/logs/${qs}`),
      ]);
      setConfig(cfg);
      setLogs(logRes.results);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load notification logs.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, statusFilter, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRetry = async (entry: NotificationLogEntry) => {
    setRetryingId(entry.id);
    try {
      const updated = await apiRequest<NotificationLogEntry>(`/notifications/logs/${entry.id}/retry/`, {
        method: "POST",
      });
      setLogs((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      showToast(`Retried alert -> ${updated.status}`, updated.status === "SENT" ? "success" : "info");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Retry failed.", "error");
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <DashboardShell
      title="WhatsApp Notifications"
      subtitle="Meta Cloud API transactional outbox delivery logs and manual retries"
    >
      <div style={{ display: "grid", gap: 18 }}>
        {config && (
          <div className="card" style={{ padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {config.whatsapp_globally_configured && config.restaurant_notify_phone ? (
                <CheckCircle2 size={22} style={{ color: "var(--success)" }} />
              ) : (
                <AlertTriangle size={22} style={{ color: "var(--warning)" }} />
              )}
              <div>
                <div style={{ fontWeight: 700 }}>
                  {config.whatsapp_globally_configured
                    ? `Meta Cloud API (${config.api_version}) Active`
                    : "WhatsApp Cloud API Credentials Not Set"}
                </div>
                <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
                  Template: <span className="mono">{config.default_template_name}</span> · Alert Phone:{" "}
                  <span className="mono">{config.restaurant_notify_phone || "Not set"}</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Badge tone={config.restaurant_whatsapp_enabled ? "success" : "danger"}>
                {config.restaurant_whatsapp_enabled ? "Alerts Enabled" : "Alerts Paused"}
              </Badge>
              <Link to="/dashboard/settings" className="btn btn-secondary btn-sm">
                Configure Phone
              </Link>
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: "ALL", label: "All" },
              { id: "SENT", label: "Sent" },
              { id: "PENDING", label: "Pending" },
              { id: "FAILED", label: "Failed" },
              { id: "SKIPPED", label: "Skipped" },
            ]}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <SkeletonList rows={4} height={64} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<Bell size={32} />}
            title="No notification logs yet"
            description="Every order placed through QR menus generates a transactional outbox alert logged here."
          />
        ) : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "11px 14px" }}>Created</th>
                  <th style={{ padding: "11px 14px" }}>Event</th>
                  <th style={{ padding: "11px 14px" }}>Order</th>
                  <th style={{ padding: "11px 14px" }}>Recipient</th>
                  <th style={{ padding: "11px 14px" }}>Status</th>
                  <th style={{ padding: "11px 14px" }}>Details / Error</th>
                  <th style={{ padding: "11px 14px" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td data-label="Created" style={{ padding: "11px 14px", whiteSpace: "nowrap", color: "var(--text-muted)" }}>
                      {formatDateTime(row.created_at)}
                    </td>
                    <td data-label="Event" style={{ padding: "11px 14px" }}>{row.event_type}</td>
                    <td data-label="Order" className="mono" style={{ padding: "11px 14px" }}>{row.order_number || "—"}</td>
                    <td data-label="Recipient" className="mono" style={{ padding: "11px 14px" }}>{row.recipient || "—"}</td>
                    <td data-label="Status" style={{ padding: "11px 14px" }}>
                      <Badge
                        tone={
                          row.status === "SENT" || row.status === "DELIVERED"
                            ? "success"
                            : row.status === "FAILED"
                            ? "danger"
                            : row.status === "SKIPPED"
                            ? "warning"
                            : "info"
                        }
                      >
                        {row.status} ({row.attempt_count})
                      </Badge>
                    </td>
                    <td data-label="Details" style={{ padding: "11px 14px", fontSize: "0.8rem", color: "var(--text-secondary)", maxWidth: 320 }}>
                      {row.provider_message_id
                        ? `ID: ${row.provider_message_id}`
                        : row.error_message || "Queued"}
                    </td>
                    <td data-label="Action" style={{ padding: "11px 14px" }}>
                      {(row.status === "FAILED" || row.status === "SKIPPED") && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={retryingId === row.id}
                          onClick={() => handleRetry(row)}
                        >
                          <RotateCcw size={13} />
                          <span>{retryingId === row.id ? "Retrying..." : "Retry"}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
