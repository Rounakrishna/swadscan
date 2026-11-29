import { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckCircle2, DollarSign, ShoppingBag, TrendingUp } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, EmptyState, SkeletonList, StatCard } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatMoney } from "../../lib/format";
import type { TenantAnalyticsSummary } from "../../types";

export default function OverviewAnalyticsPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const symbol = activeMembership?.currency_symbol || "$";

  const [days, setDays] = useState(30);
  const [data, setData] = useState<TenantAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const res = await apiRequest<TenantAnalyticsSummary>(`/analytics/summary/?days=${days}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load analytics.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, days, showToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const maxDailyRev = Math.max(
    1,
    ...(data?.daily_revenue.map((d) => parseFloat(d.revenue || "0")) || [1])
  );

  return (
    <DashboardShell title="Overview & Analytics" subtitle="Revenue performance, dish popularity, and order lifecycle breakdown">
      <div style={{ display: "grid", gap: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                className={`btn btn-sm ${days === d ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setDays(d)}
              >
                Last {d} Days
              </button>
            ))}
          </div>
        </div>

        {loading || !data ? (
          <SkeletonList rows={3} height={100} />
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <StatCard
                label="Gross Revenue"
                value={formatMoney(data.gross_revenue, symbol)}
                sublabel={`Excludes ${data.cancelled_orders} cancelled`}
                icon={<DollarSign size={20} />}
              />
              <StatCard
                label="Total Orders"
                value={data.total_orders}
                sublabel={`${data.completed_orders} served`}
                icon={<ShoppingBag size={20} />}
              />
              <StatCard
                label="Average Order Value"
                value={formatMoney(data.average_order_value, symbol)}
                sublabel={`Last ${data.period_days} days`}
                icon={<TrendingUp size={20} />}
              />
              <StatCard
                label="Completion Rate"
                value={
                  data.total_orders > 0
                    ? `${Math.round((data.completed_orders / data.total_orders) * 100)}%`
                    : "0%"
                }
                sublabel="Served vs placed"
                icon={<CheckCircle2 size={20} />}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 18 }}>
              <div className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
                <h2 style={{ fontSize: "1.05rem" }}>Daily Revenue Trend</h2>
                {data.daily_revenue.length === 0 ? (
                  <EmptyState
                    icon={<BarChart3 size={28} />}
                    title="No revenue data yet"
                    description="Completed or active orders in this period will populate your daily chart."
                  />
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {data.daily_revenue.slice(-10).map((row) => {
                      const val = parseFloat(row.revenue || "0");
                      const pct = Math.max(4, Math.round((val / maxDailyRev) * 100));
                      return (
                        <div key={row.date} style={{ display: "grid", gap: 4 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem" }}>
                            <span className="mono">{row.date}</span>
                            <span className="mono" style={{ fontWeight: 600 }}>
                              {formatMoney(row.revenue, symbol)} ({row.orders} orders)
                            </span>
                          </div>
                          <div style={{ height: 8, background: "var(--bg-subtle)", borderRadius: 999 }}>
                            <div
                              style={{
                                width: `${pct}%`,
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
              </div>

              <div className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
                <h2 style={{ fontSize: "1.05rem" }}>Top-Selling Dishes</h2>
                {data.top_items.length === 0 ? (
                  <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                    No dish sales recorded yet in this window.
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {data.top_items.map((item, idx) => (
                      <div
                        key={item.item_name}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "8px 10px",
                          background: "var(--bg-subtle)",
                          borderRadius: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <Badge tone="accent">#{idx + 1}</Badge>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{item.item_name}</div>
                            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                              {item.quantity_sold} sold
                            </div>
                          </div>
                        </div>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {formatMoney(item.revenue, symbol)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
