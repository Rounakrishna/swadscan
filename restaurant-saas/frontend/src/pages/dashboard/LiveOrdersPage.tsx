import { useCallback, useEffect, useState } from "react";
import { ClipboardList, RefreshCw, Search } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import {
  Badge,
  EmptyState,
  LiveStatusPill,
  Modal,
  OrderStatusBadge,
  SkeletonList,
} from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { useOrderSocket } from "../../hooks/useOrderSocket";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime, formatElapsed, formatMoney } from "../../lib/format";
import type { Order, OrderStatus, PaginatedResponse, StaffRole } from "../../types";

const STATUS_TABS: Array<{ id: string; label: string }> = [
  { id: "ACTIVE", label: "Active Queue" },
  { id: "PENDING", label: "Pending" },
  { id: "CONFIRMED", label: "Confirmed" },
  { id: "PREPARING", label: "Preparing" },
  { id: "READY", label: "Ready" },
  { id: "SERVED", label: "Served" },
  { id: "CANCELLED", label: "Cancelled" },
];

export default function LiveOrdersPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const role: StaffRole | undefined = activeMembership?.role;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const { status: socketStatus } = useOrderSocket({
    path: activeRestaurantId ? `/orders/?restaurant_id=${encodeURIComponent(activeRestaurantId)}` : null,
    onOrderEvent: (event, incoming) => {
      if (event === "order.created") {
        showToast(`New order ${incoming.order_number} from Table ${incoming.table_number}`, "info");
      }
      setOrders((prev) => {
        const exists = prev.some((o) => o.id === incoming.id);
        const matchesTab =
          statusFilter === "ACTIVE"
            ? incoming.status !== "SERVED" && incoming.status !== "CANCELLED"
            : incoming.status === statusFilter;
        if (!matchesTab) {
          return prev.filter((o) => o.id !== incoming.id);
        }
        if (exists) {
          return prev.map((o) => (o.id === incoming.id ? incoming : o));
        }
        return [incoming, ...prev];
      });
    },
  });

  const fetchOrders = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter === "ACTIVE") {
        params.set("active_only", "true");
      } else {
        params.set("status", statusFilter);
      }
      if (search.trim()) params.set("search", search.trim());
      const res = await apiRequest<PaginatedResponse<Order>>(`/orders/?${params.toString()}`);
      setOrders(res.results);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load orders.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, statusFilter, search, showToast]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleTransition = async (order: Order, nextStatus: OrderStatus, reason = "") => {
    setBusyId(order.id);
    try {
      const updated = await apiRequest<Order>(`/orders/${order.id}/transition/`, {
        method: "POST",
        body: JSON.stringify({ status: nextStatus, cancellation_reason: reason }),
      });
      setOrders((prev) =>
        statusFilter === "ACTIVE" && (updated.status === "SERVED" || updated.status === "CANCELLED")
          ? prev.filter((o) => o.id !== updated.id)
          : prev.map((o) => (o.id === updated.id ? updated : o))
      );
      showToast(`Order ${order.order_number} marked ${nextStatus}`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update order.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const canConfirmOrServe = role === "OWNER" || role === "MANAGER" || role === "WAITER";
  const canPrepOrReady = role === "OWNER" || role === "MANAGER" || role === "KITCHEN";
  const canCancel = role === "OWNER" || role === "MANAGER";

  return (
    <DashboardShell
      title="Live Orders"
      subtitle="Monitor dine-in QR orders and manage table service lifecycle"
      liveIndicator={<LiveStatusPill status={socketStatus} />}
    >
      <div style={{ display: "grid", gap: 18 }}>
        {/* Filter bar */}
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {STATUS_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`btn btn-sm ${statusFilter === t.id ? "btn-primary" : "btn-secondary"}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ position: "relative", width: 220 }}>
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
                style={{ paddingLeft: 32, paddingTop: 6, paddingBottom: 6 }}
                placeholder="Order # or table..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={fetchOrders}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {loading ? (
          <SkeletonList rows={4} height={110} />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={34} />}
            title="No orders in this view"
            description="New QR table orders will appear here automatically as guests place them."
          />
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
            {orders.map((order) => (
              <div
                key={order.id}
                className="card animate-in"
                style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="mono" style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                        {order.order_number}
                      </span>
                      <Badge tone="neutral">Table {order.table_number}</Badge>
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 2 }}>
                      {formatElapsed(order.created_at)} · {formatDateTime(order.created_at)}
                      {order.customer_name ? ` · ${order.customer_name}` : ""}
                    </div>
                  </div>
                  <OrderStatusBadge status={order.status} />
                </div>

                <div
                  style={{
                    borderTop: "1px solid var(--border-color)",
                    borderBottom: "1px solid var(--border-color)",
                    padding: "10px 0",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  {order.items.map((item) => (
                    <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.88rem" }}>
                      <div>
                        <strong>
                          {item.quantity}x {item.item_name_snapshot}
                        </strong>
                        {item.addons.length > 0 && (
                          <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                            {item.addons.map((a) => a.addon_name_snapshot).join(", ")}
                          </div>
                        )}
                        {item.notes && (
                          <div style={{ fontSize: "0.76rem", color: "var(--warning)" }}>
                            Note: {item.notes}
                          </div>
                        )}
                      </div>
                      <span className="mono">{formatMoney(item.line_total, order.currency_symbol)}</span>
                    </div>
                  ))}
                  {order.special_instructions && (
                    <div
                      style={{
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "var(--warning-soft)",
                        color: "var(--warning)",
                        fontSize: "0.8rem",
                      }}
                    >
                      Kitchen Note: {order.special_instructions}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    Total (incl. tax)
                  </span>
                  <span className="mono" style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                    {formatMoney(order.total_amount, order.currency_symbol)}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
                  {order.status === "PENDING" && canConfirmOrServe && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order, "CONFIRMED")}
                    >
                      Confirm Order
                    </button>
                  )}
                  {(order.status === "PENDING" || order.status === "CONFIRMED") && canPrepOrReady && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order, "PREPARING")}
                    >
                      Start Preparing
                    </button>
                  )}
                  {(order.status === "CONFIRMED" || order.status === "PREPARING") && canPrepOrReady && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order, "READY")}
                    >
                      Mark Ready
                    </button>
                  )}
                  {order.status === "READY" && canConfirmOrServe && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order, "SERVED")}
                    >
                      Mark Served
                    </button>
                  )}
                  {canCancel &&
                    (order.status === "PENDING" ||
                      order.status === "CONFIRMED" ||
                      order.status === "PREPARING") && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: "var(--danger)", marginLeft: "auto" }}
                        disabled={busyId === order.id}
                        onClick={() => {
                          setCancelTarget(order);
                          setCancelReason("");
                        }}
                      >
                        Cancel
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(cancelTarget)}
        title={cancelTarget ? `Cancel ${cancelTarget.order_number}` : ""}
        onClose={() => setCancelTarget(null)}
      >
        {cancelTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleTransition(cancelTarget, "CANCELLED", cancelReason);
              setCancelTarget(null);
            }}
            style={{ display: "grid", gap: 14 }}
          >
            <div>
              <label className="field-label" htmlFor="cancel-reason">
                Cancellation Reason
              </label>
              <input
                id="cancel-reason"
                className="input"
                placeholder="Ingredient unavailable / guest requested..."
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCancelTarget(null)}>
                Keep Order
              </button>
              <button type="submit" className="btn btn-danger">
                Confirm Cancellation
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
