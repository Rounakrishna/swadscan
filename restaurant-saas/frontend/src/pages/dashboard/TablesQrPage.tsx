import { useCallback, useEffect, useState } from "react";
import { Copy, Download, ExternalLink, Plus, Printer, QrCode, RefreshCw } from "lucide-react";
import { SwadScanLogo } from "../../components/brand/SwadScanLogo";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, Modal, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import type { DiningTable, PaginatedResponse } from "../../types";

export default function TablesQrPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const canManage = activeMembership?.role === "OWNER" || activeMembership?.role === "MANAGER";

  const [tables, setTables] = useState<DiningTable[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [tableNumber, setTableNumber] = useState("");
  const [section, setSection] = useState("Main Hall");
  const [capacity, setCapacity] = useState(4);

  const [qrModalTable, setQrModalTable] = useState<DiningTable | null>(null);
  const [qrSvgDataUrl, setQrSvgDataUrl] = useState<string>("");

  const loadTables = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<DiningTable>>("/tables/?page_size=100");
      setTables(res.results);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load tables.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const openQrPreview = async (table: DiningTable) => {
    setQrModalTable(table);
    setQrSvgDataUrl("");
    try {
      const svgText = await apiRequest<string>(`/tables/${table.id}/qr-svg/`, { rawResponse: true });
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      setQrSvgDataUrl(encoded);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load QR image.", "error");
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/tables/", {
        method: "POST",
        body: JSON.stringify({ table_number: tableNumber, section, capacity }),
      });
      setAddOpen(false);
      setTableNumber("");
      showToast("Dining table created", "success");
      await loadTables();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not create table.", "error");
    }
  };

  const handleRotateQr = async (table: DiningTable) => {
    try {
      const updated = await apiRequest<DiningTable>(`/tables/${table.id}/rotate-qr/`, {
        method: "POST",
      });
      setTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (qrModalTable?.id === updated.id) {
        await openQrPreview(updated);
      }
      showToast(`Rotated QR code for ${updated.table_number}. Old QR is now invalid.`, "info");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to rotate QR.", "error");
    }
  };

  const toggleTableActive = async (table: DiningTable) => {
    try {
      const updated = await apiRequest<DiningTable>(`/tables/${table.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !table.is_active }),
      });
      setTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      showToast(`Table ${updated.table_number} ${updated.is_active ? "enabled" : "disabled"}`, "info");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update table.", "error");
    }
  };

  const copyLink = async (token: string) => {
    const localUrl = `${window.location.origin}/m/${token}`;
    await navigator.clipboard.writeText(localUrl);
    showToast("Table menu link copied to clipboard", "success");
  };

  return (
    <DashboardShell title="Tables & QR Codes" subtitle="Generate, download, print, and rotate cryptographically secure table QRs">
      <div style={{ display: "grid", gap: 18 }}>
        {canManage && (
          <div>
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={16} />
              <span>Add Dining Table</span>
            </button>
          </div>
        )}

        {loading ? (
          <SkeletonList rows={3} height={110} />
        ) : tables.length === 0 ? (
          <EmptyState
            icon={<QrCode size={34} />}
            title="No dining tables configured"
            description="Add tables to automatically generate unique QR ordering links for each seat."
          />
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: 14 }}>
            {tables.map((table) => (
              <div key={table.id} className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <h3 className="mono" style={{ fontSize: "1.15rem" }}>{table.table_number}</h3>
                    <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      {table.section} · Seats {table.capacity}
                    </div>
                  </div>
                  <Badge tone={table.is_active ? "success" : "danger"}>
                    {table.is_active ? "Active" : "Paused"}
                  </Badge>
                </div>

                <div
                  className="mono"
                  style={{
                    fontSize: "0.75rem",
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "var(--bg-subtle)",
                    color: "var(--text-muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  Token: {table.qr_token}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => openQrPreview(table)}>
                    <QrCode size={14} />
                    <span>View / Print QR</span>
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyLink(table.qr_token)}>
                    <Copy size={14} />
                    <span>Copy Link</span>
                  </button>
                  <a
                    href={`/m/${table.qr_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost btn-sm"
                  >
                    <ExternalLink size={14} />
                    <span>Open Menu</span>
                  </a>
                </div>

                {canManage && (
                  <div style={{ display: "flex", gap: 8, borderTop: "1px solid var(--border-color)", paddingTop: 10 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleTableActive(table)}>
                      {table.is_active ? "Pause Table" : "Activate Table"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleRotateQr(table)}>
                      <RefreshCw size={13} />
                      <span>Rotate QR</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Table Modal */}
      <Modal open={addOpen} title="Add Dining Table" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleCreateTable} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="tbl-num">Table Label</label>
            <input id="tbl-num" className="input" required placeholder="T-01" value={tableNumber} onChange={(e) => setTableNumber(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="tbl-sec">Section / Zone</label>
            <input id="tbl-sec" className="input" value={section} onChange={(e) => setSection(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="tbl-cap">Seat Capacity</label>
            <input id="tbl-cap" type="number" min={1} max={30} className="input" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
          </div>
          <button type="submit" className="btn btn-primary">Create Table &amp; QR</button>
        </form>
      </Modal>

      {/* Printable QR Modal */}
      <Modal
        open={Boolean(qrModalTable)}
        title={qrModalTable ? `QR Code — Table ${qrModalTable.table_number}` : ""}
        onClose={() => setQrModalTable(null)}
        maxWidth={440}
      >
        {qrModalTable && (
          <div style={{ display: "grid", gap: 16, textAlign: "center" }}>
            <div
              style={{
                background: "#FAF8F3",
                color: "#151515",
                padding: "26px 24px 22px",
                borderRadius: 18,
                border: "1px solid rgba(21,21,21,0.12)",
                borderTop: "4px solid #F5A623",
                display: "grid",
                gap: 12,
                justifyItems: "center",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.08)",
              }}
            >
              <SwadScanLogo size="sm" tone="light" />
              <div style={{ fontWeight: 800, fontSize: "1.15rem", fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}>
                {activeMembership?.restaurant_name}
              </div>
              <div style={{ fontSize: "0.84rem", color: "#5C5C5C" }}>
                Your table is now digital — Table <strong style={{ color: "#151515" }}>{qrModalTable.table_number}</strong>
              </div>
              <div
                style={{
                  background: "#ffffff",
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid rgba(21,21,21,0.08)",
                }}
              >
                {qrSvgDataUrl ? (
                  <img
                    src={qrSvgDataUrl}
                    alt={`QR code for table ${qrModalTable.table_number}`}
                    style={{ width: "min(204px, 60vw)", aspectRatio: "1 / 1", height: "auto", display: "block" }}
                  />
                ) : (
                  <div className="skeleton" style={{ width: "min(204px, 60vw)", aspectRatio: "1 / 1" }} />
                )}
              </div>
              <div className="num" style={{ fontSize: "0.78rem", fontWeight: 600, color: "#9E6200", letterSpacing: "0.02em" }}>
                Scan. Order. Enjoy.
              </div>
              <div className="mono" style={{ fontSize: "0.72rem", color: "#71717A" }}>
                {qrModalTable.section} · {qrModalTable.table_number} · powered by SwadScan
              </div>
            </div>

            <div className="no-print" style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              {qrSvgDataUrl && (
                <a
                  href={qrSvgDataUrl}
                  download={`table-${qrModalTable.table_number}-qr.svg`}
                  className="btn btn-primary btn-sm"
                >
                  <Download size={14} />
                  <span>Download SVG</span>
                </a>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
                <Printer size={14} />
                <span>Print Table Tent</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
