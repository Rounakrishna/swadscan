import { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw, Search } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import type { AuditLogEntry, PaginatedResponse } from "../../types";

export default function AuditLogsPage() {
  const { activeRestaurantId } = useAuth();
  const { showToast } = useToast();

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const fetchLogs = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await apiRequest<PaginatedResponse<AuditLogEntry>>(`/tenant/audit-logs/${qs}`);
      setLogs(res.results);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load audit logs.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, search, showToast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <DashboardShell title="Audit Logs" subtitle="Immutable compliance log of tenant mutations and security events">
      <div style={{ display: "grid", gap: 16 }}>
        <div className="toolbar-row">
          <div className="search-input-wrap">
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Filter by action, user, resource..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={fetchLogs}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <SkeletonList rows={4} height={60} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<FileText size={32} />}
            title="No audit records found"
            description="Actions like order placement, QR rotation, and staff invites appear here."
          />
        ) : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "11px 14px" }}>Timestamp</th>
                  <th style={{ padding: "11px 14px" }}>Action</th>
                  <th style={{ padding: "11px 14px" }}>Actor</th>
                  <th style={{ padding: "11px 14px" }}>Resource</th>
                  <th style={{ padding: "11px 14px" }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td data-label="Timestamp" style={{ padding: "11px 14px", whiteSpace: "nowrap", color: "var(--text-muted)" }}>
                      {formatDateTime(row.created_at)}
                    </td>
                    <td data-label="Action" style={{ padding: "11px 14px" }}>
                      <Badge tone="info">{row.action}</Badge>
                    </td>
                    <td data-label="Actor" style={{ padding: "11px 14px" }}>{row.actor_email_snapshot || "Guest / System"}</td>
                    <td data-label="Resource" className="mono" style={{ padding: "11px 14px", fontSize: "0.78rem" }}>
                      {row.resource_type}
                    </td>
                    <td data-label="Details" className="mono" style={{ padding: "11px 14px", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                      {JSON.stringify(row.metadata)}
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
