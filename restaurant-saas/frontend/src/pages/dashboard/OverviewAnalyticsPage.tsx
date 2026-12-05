import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  ClipboardList,
  Clock,
  DollarSign,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";
import { Link } from "react-router-dom";
import { DashboardShell } from "../../components/layout/DashboardShell";
import {
  Badge,
  EmptyState,
  LiveStatusPill,
  OrderStatusBadge,
  SegmentedControl,
  SkeletonList,
  StatCard,
} from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { useOrderSocket } from "../../hooks/useOrderSocket";
import { ApiError, apiRequest } from "../../lib/api";
import { formatElapsed, formatMoney } from "../../lib/format";
import type {
  DiningTable,
  Order,
  PaginatedResponse,
  TenantAnalyticsSummary,
} from "../../types";

export default function OverviewAnalyticsPage() {
  const { user, activeRestaurantId, activeMembership, switchRestaurant } = useAuth();
  const { showToast } = useToast();
  const symbol = activeMembership?.currency_symbol || "$";

  const [days, setDays] = useState(30);
  const [periodData, setPeriodData] = useState<TenantAnalyticsSummary | null>(null);
  const [todayData, setTodayData] = useState<TenantAnalyticsSummary | null>(null);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const { status: socketStatus } = useOrderSocket({
    path: activeRestaurantId ? `/orders/?restaurant_id=${encodeURIComponent(activeRestaurantId)}` : null,
    onOrderEvent: (_event, incoming) => {
      setActiveOrders((prev) => {
        const isActive = incoming.status !== "SERVED" && incoming.status !== "CANCELLED";
        if (!isActive) {
          return prev.filter((o) => o.id !== incoming.id);
        }
        const exists = prev.some((o) => o.id === incoming.id);
        return exists
          ? prev.map((o) => (o.id === incoming.id ? incoming : o))
          : [incoming, ...prev];
      });
    },
  });

  const loadDashboard = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const [periodRes, todayRes, orderRes, tableRes] = await Promise.all([
        apiRequest<TenantAnalyticsSummary>(`/analytics/summary/?days=${days}`),
        apiRequest<TenantAnalyticsSummary>("/analytics/summary/?days=1"),
        apiRequest<PaginatedResponse<Order>>("/orders/?active_only=true&page_size=50"),
        apiRequest<PaginatedResponse<DiningTable>>("/tables/?page_size=100"),
      ]);
      setPeriodData(periodRes);
      setTodayData(todayRes);
      setActiveOrders(orderRes.results);
      setTables(tableRes.results);
      setSelectedBarIdx(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load dashboard.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, days, showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const pendingOrders = useMemo(
    () => activeOrders.filter((o) => o.status === "PENDING"),
    [activeOrders]
  );

  const tableActiveOrderMap = useMemo(() => {
    const map = new Map<string, Order>();
    for (const order of activeOrders) {
      if (!map.has(order.table)) {
        map.set(order.table, order);
      }
    }
    return map;
  }, [activeOrders]);

  const enabledTables = useMemo(() => tables.filter((t) => t.is_active), [tables]);
  const occupiedCount = useMemo(
    () => enabledTables.filter((t) => tableActiveOrderMap.has(t.id)).length,
    [enabledTables, tableActiveOrderMap]
  );

  const chartSeries = useMemo(() => periodData?.daily_revenue.slice(-14) || [], [periodData]);
  const maxChartRevenue = useMemo(
    () => Math.max(1, ...chartSeries.map((d) => parseFloat(d.revenue || "0"))),
    [chartSeries]
  );

  const peakHourEntry = useMemo(() => {
    if (!periodData?.peak_hours.length) return null;
    return periodData.peak_hours.reduce((best, cur) =>
      cur.orders > best.orders ? cur : best
    );
  }, [periodData]);

  const activePoint =
    selectedBarIdx !== null && chartSeries[selectedBarIdx]
      ? chartSeries[selectedBarIdx]
      : chartSeries[chartSeries.length - 1] || null;

  const maxTopQty = useMemo(
    () => Math.max(1, ...(periodData?.top_items.map((i) => i.quantity_sold) || [1])),
    [periodData]
  );

  return (
    <DashboardShell
      title="Overview & Analytics"
      subtitle="Live operations, revenue trends, table occupancy, and dish velocity"
      liveIndicator={<LiveStatusPill status={socketStatus} />}
    >
      <div style={{ display: "grid", gap: 20 }}>
        {/* Venue Bar + Window Switcher */}
        <div
          className="card"
          style={{
            padding: "14px 18px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Active Restaurant
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.05rem" }}>
                  {activeMembership?.restaurant_name || "Workspace"}
                </span>
                {activeMembership && (
                  <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {activeMembership.currency}
                  </span>
                )}
              </div>
            </div>

            {user && user.memberships.length > 1 && (
              <select
                aria-label="Switch branch"
                className="select"
                style={{ width: "auto", minWidth: 0, maxWidth: "100%", minHeight: 36, padding: "4px 10px", fontSize: "0.84rem" }}
                value={activeRestaurantId || ""}
                onChange={(e) => switchRestaurant(e.target.value)}
              >
                {user.memberships.map((m) => (
                  <option key={m.restaurant_id} value={m.restaurant_id}>
                    {m.restaurant_name} ({m.role})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <SegmentedControl
              value={String(days)}
              onChange={(val) => setDays(Number(val))}
              options={[
                { id: "7", label: "Last 7 Days" },
                { id: "30", label: "Last 30 Days" },
                { id: "90", label: "Last 90 Days" },
              ]}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadDashboard}
              disabled={loading}
            >
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {loading || !periodData ? (
          <SkeletonList rows={4} height={96} />
        ) : (
          <>
            {/* Top KPI Row */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 14 }}>
              <StatCard
                label="Today's Revenue"
                value={formatMoney(todayData?.gross_revenue ?? "0.00", symbol)}
                sublabel={`${days}d total: ${formatMoney(periodData.gross_revenue, symbol)}`}
                icon={<DollarSign size={19} />}
                tone="accent"
              />
              <StatCard
                label="Today's Orders"
                value={todayData?.total_orders ?? 0}
                sublabel={`${todayData?.completed_orders ?? 0} served today · ${periodData.total_orders} in ${days}d`}
                icon={<ShoppingBag size={19} />}
                tone="success"
              />
              <StatCard
                label="Average Order Value"
                value={formatMoney(periodData.average_order_value, symbol)}
                sublabel={
                  periodData.total_orders > 0
                    ? `${Math.round((periodData.completed_orders / periodData.total_orders) * 100)}% completion (${days}d)`
                    : `No orders in last ${days}d`
                }
                icon={<TrendingUp size={19} />}
                tone="info"
              />
              <StatCard
                label="Pending Orders"
                value={pendingOrders.length}
                sublabel={`${activeOrders.length} active orders across floor & kitchen`}
                icon={<Clock size={19} />}
                tone={pendingOrders.length > 0 ? "warning" : "success"}
              />
            </div>

            {/* Quick Actions Strip */}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <Link to="/dashboard/orders" className="btn btn-primary btn-sm">
                <ClipboardList size={15} />
                <span>Live Orders ({activeOrders.length})</span>
              </Link>
              <Link to="/dashboard/kds" className="btn btn-secondary btn-sm">
                <ChefHat size={15} />
                <span>Kitchen Display</span>
              </Link>
              <Link to="/dashboard/menu" className="btn btn-secondary btn-sm">
                <UtensilsCrossed size={15} />
                <span>Menu &amp; Addons</span>
              </Link>
              <Link to="/dashboard/tables" className="btn btn-secondary btn-sm">
                <QrCode size={15} />
                <span>Tables &amp; QR</span>
              </Link>
              <Link to="/dashboard/settings" className="btn btn-ghost btn-sm">
                <Settings size={15} />
                <span>Settings</span>
              </Link>
            </div>

            {/* Main Dashboard Split */}
            <div className="dashboard-split">
              {/* Left Column: Revenue Chart + Table Occupancy */}
              <div style={{ display: "grid", gap: 18 }}>
                {/* Revenue Overview Chart */}
                <section className="card" style={{ padding: 20, display: "grid", gap: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <h2 style={{ fontSize: "1.08rem" }}>Revenue Overview</h2>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
                        Daily gross revenue &amp; order volume ({days}-day window)
                      </p>
                    </div>
                    {activePoint && (
                      <div
                        style={{
                          padding: "6px 12px",
                          borderRadius: 10,
                          background: "var(--bg-subtle)",
                          border: "1px solid var(--border-color)",
                          textAlign: "right",
                        }}
                      >
                        <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                          {activePoint.date}
                        </div>
                        <div className="mono num" style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                          {formatMoney(activePoint.revenue, symbol)} · {activePoint.orders} orders
                        </div>
                      </div>
                    )}
                  </div>

                  {chartSeries.length === 0 ? (
                    <EmptyState
                      icon={<BarChart3 size={28} />}
                      title="No revenue data yet"
                      description="Orders placed via table QR codes will automatically render your daily revenue chart here."
                    />
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      <svg
                        role="img"
                        aria-label="Daily revenue trend bar chart"
                        viewBox={`0 0 ${Math.max(chartSeries.length * 44, 280)} 150`}
                        style={{ width: "100%", height: 175, display: "block", overflow: "visible" }}
                      >
                        <line
                          x1="0"
                          y1="122"
                          x2={Math.max(chartSeries.length * 44, 280)}
                          y2="122"
                          stroke="var(--border-strong)"
                          strokeWidth="1"
                        />
                        {chartSeries.map((point, idx) => {
                          const totalWidth = Math.max(chartSeries.length * 44, 280);
                          const step = totalWidth / chartSeries.length;
                          const barWidth = Math.min(28, Math.max(12, step * 0.56));
                          const val = parseFloat(point.revenue || "0");
                          const barHeight = Math.max(6, Math.round((val / maxChartRevenue) * 104));
                          const x = idx * step + (step - barWidth) / 2;
                          const y = 122 - barHeight;
                          const isSelected =
                            selectedBarIdx === idx ||
                            (selectedBarIdx === null && idx === chartSeries.length - 1);

                          return (
                            <g
                              key={point.date}
                              style={{ cursor: "pointer" }}
                              onMouseEnter={() => setSelectedBarIdx(idx)}
                              onClick={() => setSelectedBarIdx(idx)}
                            >
                              <rect
                                x={x}
                                y={y}
                                width={barWidth}
                                height={barHeight}
                                rx="5"
                                fill={isSelected ? "var(--accent)" : "rgba(245, 166, 35, 0.36)"}
                              />
                              <text
                                x={x + barWidth / 2}
                                y="140"
                                textAnchor="middle"
                                fontSize="9.5"
                                fill="var(--text-muted)"
                                fontFamily="var(--font-mono)"
                              >
                                {point.date.slice(5)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 100px), 1fr))",
                          gap: 10,
                          paddingTop: 10,
                          borderTop: "1px solid var(--border-color)",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600 }}>Served Orders</div>
                          <div className="mono num" style={{ fontWeight: 700, fontSize: "0.98rem" }}>{periodData.completed_orders}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600 }}>Cancelled</div>
                          <div className="mono num" style={{ fontWeight: 700, fontSize: "0.98rem" }}>{periodData.cancelled_orders}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600 }}>Peak Hour (UTC)</div>
                          <div className="mono num" style={{ fontWeight: 700, fontSize: "0.98rem" }}>
                            {peakHourEntry
                              ? `${String(peakHourEntry.hour).padStart(2, "0")}:00 (${peakHourEntry.orders})`
                              : "—"}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Table Occupancy Overview */}
                <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <h2 style={{ fontSize: "1.08rem" }}>Table Occupancy Overview</h2>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {occupiedCount} of {enabledTables.length} active tables currently serving dine-in orders
                      </p>
                    </div>
                    <Link to="/dashboard/tables" className="btn btn-secondary btn-sm">
                      <span>Manage QR Floor</span>
                      <ArrowRight size={14} />
                    </Link>
                  </div>

                  {tables.length === 0 ? (
                    <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)" }}>
                      No dining tables configured yet.
                    </p>
                  ) : (
                    <>
                      <div style={{ height: 7, borderRadius: 999, background: "var(--bg-subtle)", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${enabledTables.length ? Math.round((occupiedCount / enabledTables.length) * 100) : 0}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: "var(--accent)",
                            transition: "width 0.25s var(--spring)",
                          }}
                        />
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 120px), 1fr))", gap: 10 }}>
                        {tables.slice(0, 12).map((tbl) => {
                          const liveOrder = tableActiveOrderMap.get(tbl.id);
                          const isPaused = !tbl.is_active;
                          return (
                            <div
                              key={tbl.id}
                              style={{
                                padding: "10px 12px",
                                borderRadius: 10,
                                background: liveOrder
                                  ? "var(--accent-soft)"
                                  : isPaused
                                  ? "var(--bg-subtle)"
                                  : "var(--bg-surface)",
                                border: liveOrder
                                  ? "1px solid rgba(245, 166, 35, 0.45)"
                                  : "1px solid var(--border-color)",
                                display: "grid",
                                gap: 4,
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                                <span className="mono" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                                  {tbl.table_number}
                                </span>
                                <span
                                  style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: "50%",
                                    background: isPaused
                                      ? "var(--text-muted)"
                                      : liveOrder
                                      ? "var(--accent)"
                                      : "var(--success)",
                                  }}
                                />
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {tbl.section} · {tbl.capacity}p
                              </div>
                              <div style={{ fontSize: "0.72rem", fontWeight: 600, color: liveOrder ? "var(--accent-text)" : isPaused ? "var(--text-muted)" : "var(--success)" }}>
                                {isPaused ? "Paused" : liveOrder ? liveOrder.order_number : "Available"}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </section>
              </div>

              {/* Right Column: Live Order Activity + Popular Menu Items */}
              <div style={{ display: "grid", gap: 18 }}>
                {/* Live Order Activity */}
                <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <h2 style={{ fontSize: "1.08rem" }}>Live Order Activity</h2>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
                        Real-time active table orders
                      </p>
                    </div>
                    <Link to="/dashboard/orders" className="btn btn-secondary btn-sm">
                      <span>Open Queue</span>
                      <ArrowRight size={14} />
                    </Link>
                  </div>

                  {activeOrders.length === 0 ? (
                    <div
                      style={{
                        padding: "24px 16px",
                        borderRadius: 12,
                        background: "var(--bg-subtle)",
                        textAlign: "center",
                        fontSize: "0.86rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      All caught up — no active orders in the queue right now.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {activeOrders.slice(0, 6).map((order) => (
                        <Link
                          key={order.id}
                          to="/dashboard/orders"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            padding: "11px 12px",
                            borderRadius: 10,
                            background: "var(--bg-subtle)",
                            border: "1px solid var(--border-color)",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                              <span className="mono" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                                {order.order_number}
                              </span>
                              <OrderStatusBadge status={order.status} />
                            </div>
                            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: 3 }}>
                              Table {order.table_number} · {order.items.reduce((s, i) => s + i.quantity, 0)} items ·{" "}
                              {formatElapsed(order.created_at)}
                            </div>
                          </div>
                          <span className="mono num" style={{ fontWeight: 700, fontSize: "0.94rem", flexShrink: 0 }}>
                            {formatMoney(order.total_amount, symbol)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                {/* Popular Menu Items */}
                <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <h2 style={{ fontSize: "1.08rem" }}>Popular Menu Items</h2>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
                        Top dishes over last {days} days
                      </p>
                    </div>
                    <Link to="/dashboard/menu" className="btn btn-ghost btn-sm">
                      <span>View Menu</span>
                    </Link>
                  </div>

                  {periodData.top_items.length === 0 ? (
                    <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem" }}>
                      No dish sales recorded yet in this window.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {periodData.top_items.map((item, idx) => {
                        const sharePct = Math.max(8, Math.round((item.quantity_sold / maxTopQty) * 100));
                        return (
                          <div
                            key={item.item_name}
                            style={{
                              padding: "10px 12px",
                              background: "var(--bg-subtle)",
                              borderRadius: 10,
                              display: "grid",
                              gap: 6,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                <Badge tone="accent">#{idx + 1}</Badge>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, fontSize: "0.88rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {item.item_name}
                                  </div>
                                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                                    {item.quantity_sold} sold
                                  </div>
                                </div>
                              </div>
                              <span className="mono num" style={{ fontWeight: 700, fontSize: "0.9rem", flexShrink: 0 }}>
                                {formatMoney(item.revenue, symbol)}
                              </span>
                            </div>
                            <div style={{ height: 4, borderRadius: 999, background: "var(--border-color)" }}>
                              <div
                                style={{
                                  width: `${sharePct}%`,
                                  height: "100%",
                                  borderRadius: 999,
                                  background: "var(--accent)",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
