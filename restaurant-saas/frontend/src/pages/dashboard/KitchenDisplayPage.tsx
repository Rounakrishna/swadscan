import { useCallback, useEffect, useState } from "react";
import { ChefHat, Clock, Volume2, VolumeX } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, LiveStatusPill, OrderStatusBadge, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { useOrderSocket } from "../../hooks/useOrderSocket";
import { ApiError, apiRequest } from "../../lib/api";
import { formatElapsed, getElapsedMinutes } from "../../lib/format";
import type { Order, OrderStatus, PaginatedResponse } from "../../types";

export default function KitchenDisplayPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const role = activeMembership?.role;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [eventTick, setEventTick] = useState(0);
  const [, setClockTick] = useState(0);

  const { status: socketStatus } = useOrderSocket({
    path: activeRestaurantId ? `/kds/?restaurant_id=${encodeURIComponent(activeRestaurantId)}` : null,
    onOrderEvent: (event, incoming) => {
      if (event === "order.created") {
        setEventTick((t) => t + 1);
        showToast(`KDS Ticket: ${incoming.order_number} (Table ${incoming.table_number})`, "info");
      }
      setOrders((prev) => {
        const shouldShow =
          incoming.status === "PENDING" ||
          incoming.status === "CONFIRMED" ||
          incoming.status === "PREPARING";
        if (!shouldShow) {
          return prev.filter((o) => o.id !== incoming.id);
        }
        const exists = prev.some((o) => o.id === incoming.id);
        return exists
          ? prev.map((o) => (o.id === incoming.id ? incoming : o))
          : [...prev, incoming];
      });
    },
  });

  const fetchKitchenOrders = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<Order>>("/orders/?active_only=true&page_size=50");
      setOrders(res.results.filter((o) => o.status !== "READY"));
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load KDS tickets.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    fetchKitchenOrders();
  }, [fetchKitchenOrders]);

  // Refresh elapsed ticket counters every 30s
  useEffect(() => {
    const id = setInterval(() => setClockTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  // Optional chime when a WebSocket tick arrives
  useEffect(() => {
    if (!soundEnabled || eventTick === 0) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Ignore browser autoplay restrictions cleanly
    }
  }, [eventTick, soundEnabled]);

  const bumpOrder = async (order: Order, nextStatus: OrderStatus) => {
    try {
      const updated = await apiRequest<Order>(`/orders/${order.id}/transition/`, {
        method: "POST",
        body: JSON.stringify({ status: nextStatus }),
      });
      if (updated.status === "READY") {
        setOrders((prev) => prev.filter((o) => o.id !== updated.id));
      } else {
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      }
      showToast(`${order.order_number} -> ${nextStatus}`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Unable to update ticket.", "error");
    }
  };

  const canKitchenBump = role === "OWNER" || role === "MANAGER" || role === "KITCHEN";

  return (
    <DashboardShell
      title="Kitchen Display System (KDS)"
      subtitle="Real-time kitchen prep queue sorted by ticket urgency"
      liveIndicator={<LiveStatusPill status={socketStatus} />}
    >
      <div style={{ display: "grid", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <Badge tone="accent">{orders.length} Active Tickets</Badge>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSoundEnabled((s) => !s)}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{soundEnabled ? "Chime On" : "Chime Muted"}</span>
          </button>
        </div>

        {loading ? (
          <SkeletonList rows={3} height={150} />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<ChefHat size={36} />}
            title="Kitchen queue is clear"
            description="All active tickets have been prepped and bumped. Incoming QR orders will appear immediately."
          />
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))",
              gap: 16,
            }}
          >
            {orders.map((order) => {
              const mins = getElapsedMinutes(order.created_at);
              const borderAccent =
                mins >= 20
                  ? "var(--danger)"
                  : mins >= 10
                  ? "var(--warning)"
                  : "var(--accent)";
              return (
                <div
                  key={order.id}
                  className="card card-interactive animate-in"
                  style={{
                    padding: 18,
                    borderTop: `5px solid ${borderAccent}`,
                    background: "var(--bg-surface)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div className="mono num" style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
                        {order.order_number}
                      </div>
                      <div style={{ fontWeight: 600, color: "var(--text-secondary)", fontSize: "0.85rem" }}>
                        Table {order.table_number} · {order.table_section}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", display: "grid", gap: 4, justifyItems: "end" }}>
                      <OrderStatusBadge status={order.status} />
                      <span
                        className="mono"
                        style={{
                          fontSize: "0.78rem",
                          color: mins >= 10 ? borderAccent : "var(--text-muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Clock size={12} /> {formatElapsed(order.created_at)}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gap: 10,
                      padding: "10px 0",
                      borderTop: "1px dashed var(--border-strong)",
                      borderBottom: "1px dashed var(--border-strong)",
                    }}
                  >
                    {order.items.map((item) => (
                      <div key={item.id} style={{ display: "grid", gap: 2 }}>
                        <div style={{ fontSize: "1rem", fontWeight: 700 }}>
                          <span className="mono" style={{ color: "var(--accent)", marginRight: 6 }}>
                            {item.quantity}x
                          </span>
                          {item.item_name_snapshot}
                        </div>
                        {item.addons.length > 0 && (
                          <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", paddingLeft: 24 }}>
                            + {item.addons.map((a) => `${a.group_name_snapshot}: ${a.addon_name_snapshot}`).join(" · ")}
                          </div>
                        )}
                        {item.notes && (
                          <div
                            style={{
                              fontSize: "0.82rem",
                              color: "var(--warning)",
                              fontWeight: 600,
                              paddingLeft: 24,
                            }}
                          >
                            * {item.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {order.special_instructions && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "var(--warning-soft)",
                        color: "var(--warning)",
                        fontSize: "0.84rem",
                        fontWeight: 600,
                      }}
                    >
                      ORDER NOTE: {order.special_instructions}
                    </div>
                  )}

                  {canKitchenBump && (
                    <div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
                      {order.status !== "PREPARING" && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1 }}
                          onClick={() => bumpOrder(order, "PREPARING")}
                        >
                          Start Prep
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-success"
                        style={{ flex: 1 }}
                        onClick={() => bumpOrder(order, "READY")}
                      >
                        Bump Ready
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
