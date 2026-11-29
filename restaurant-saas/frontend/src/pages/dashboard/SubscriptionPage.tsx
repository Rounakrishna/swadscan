import { useCallback, useEffect, useState } from "react";
import { Check, CreditCard, Zap } from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime, formatMoney } from "../../lib/format";
import type { RestaurantSubscriptionSummary, SubscriptionPlan } from "../../types";

export default function SubscriptionPage() {
  const { activeRestaurantId, activeMembership } = useAuth();
  const { showToast } = useToast();
  const isOwner = activeMembership?.role === "OWNER";

  const [current, setCurrent] = useState<RestaurantSubscriptionSummary | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [loading, setLoading] = useState(true);
  const [switchingPlanId, setSwitchingPlanId] = useState<string | null>(null);

  const loadSubscription = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoading(true);
    try {
      const [cur, planList] = await Promise.all([
        apiRequest<RestaurantSubscriptionSummary>("/subscriptions/current/"),
        apiRequest<SubscriptionPlan[]>("/subscriptions/plans/"),
      ]);
      setCurrent(cur);
      setPlans(planList);
      setCycle(cur.billing_cycle);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load subscription.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurantId, showToast]);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const handleChangePlan = async (planId: string) => {
    setSwitchingPlanId(planId);
    try {
      const updated = await apiRequest<RestaurantSubscriptionSummary>("/subscriptions/change-plan/", {
        method: "POST",
        body: JSON.stringify({ plan_id: planId, billing_cycle: cycle }),
      });
      setCurrent(updated);
      showToast(`Subscribed to ${updated.plan.name} (${cycle})`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not update subscription.", "error");
    } finally {
      setSwitchingPlanId(null);
    }
  };

  return (
    <DashboardShell title="Subscription & Quotas" subtitle="Manage your SaaS plan limits, billing cycle, and invoice history">
      {loading || !current ? (
        <SkeletonList rows={3} height={110} />
      ) : (
        <div style={{ display: "grid", gap: 22 }}>
          {/* Current Plan & Usage */}
          <div className="card" style={{ padding: 22, display: "grid", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>CURRENT PLAN</div>
                <h2 style={{ fontSize: "1.4rem" }}>{current.plan.name}</h2>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                  Renews {formatDateTime(current.current_period_end)} · {current.billing_cycle}
                </div>
              </div>
              <Badge tone={current.status === "ACTIVE" || current.status === "TRIALING" ? "success" : "danger"}>
                {current.status}
              </Badge>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
              {[
                { label: "Dining Tables", used: current.usage.tables, max: current.plan.max_tables },
                { label: "Menu Dishes", used: current.usage.menu_items, max: current.plan.max_menu_items },
                { label: "Active Staff", used: current.usage.staff, max: current.plan.max_staff },
              ].map((q) => {
                const pct = Math.min(100, Math.round((q.used / Math.max(1, q.max)) * 100));
                return (
                  <div key={q.label} style={{ padding: 12, borderRadius: 10, background: "var(--bg-subtle)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 600 }}>
                      <span>{q.label}</span>
                      <span className="mono">{q.used} / {q.max}</span>
                    </div>
                    <div style={{ height: 7, background: "var(--border-strong)", borderRadius: 999, marginTop: 8 }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: pct >= 90 ? "var(--danger)" : "var(--accent)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Plan Selector */}
          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <h2 style={{ fontSize: "1.15rem" }}>Available SaaS Plans</h2>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${cycle === "MONTHLY" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setCycle("MONTHLY")}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${cycle === "YEARLY" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setCycle("YEARLY")}
                >
                  Yearly Billing
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
              {plans.map((p) => {
                const isCurrent = p.id === current.plan.id && cycle === current.billing_cycle;
                const price = cycle === "YEARLY" ? p.yearly_price : p.monthly_price;
                return (
                  <div
                    key={p.id}
                    className="card"
                    style={{
                      padding: 20,
                      borderColor: isCurrent ? "var(--accent)" : undefined,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h3 style={{ fontSize: "1.1rem" }}>{p.name}</h3>
                      {p.id === current.plan.id && <Badge tone="accent">Current</Badge>}
                    </div>
                    <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800 }}>
                      {formatMoney(price, "$")}
                      <span style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--text-muted)" }}>
                        /{cycle === "YEARLY" ? "yr" : "mo"}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{p.description}</p>
                    <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6, fontSize: "0.84rem" }}>
                      <li style={{ display: "flex", gap: 6, alignItems: "center" }}><Check size={14} style={{ color: "var(--success)" }} /> Up to {p.max_tables} tables</li>
                      <li style={{ display: "flex", gap: 6, alignItems: "center" }}><Check size={14} style={{ color: "var(--success)" }} /> Up to {p.max_menu_items} dishes</li>
                      <li style={{ display: "flex", gap: 6, alignItems: "center" }}><Check size={14} style={{ color: "var(--success)" }} /> Up to {p.max_staff} staff accounts</li>
                      <li style={{ display: "flex", gap: 6, alignItems: "center" }}><Check size={14} style={{ color: "var(--success)" }} /> {p.whatsapp_notifications_enabled ? "WhatsApp Cloud Alerts" : "No WhatsApp Alerts"}</li>
                    </ul>
                    <button
                      type="button"
                      className={`btn ${isCurrent ? "btn-secondary" : "btn-primary"}`}
                      style={{ marginTop: "auto" }}
                      disabled={!isOwner || isCurrent || switchingPlanId === p.id}
                      onClick={() => handleChangePlan(p.id)}
                    >
                      <Zap size={15} />
                      <span>
                        {!isOwner
                          ? "Owner Only"
                          : isCurrent
                          ? "Active Plan"
                          : switchingPlanId === p.id
                          ? "Updating..."
                          : "Select Plan"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invoices */}
          <div className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <CreditCard size={18} style={{ color: "var(--accent)" }} />
              <h2 style={{ fontSize: "1.05rem" }}>Invoice History</h2>
            </div>
            {current.invoices.length === 0 ? (
              <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>No invoices recorded yet.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                      <th style={{ padding: "8px 10px" }}>Invoice #</th>
                      <th style={{ padding: "8px 10px" }}>Plan</th>
                      <th style={{ padding: "8px 10px" }}>Amount</th>
                      <th style={{ padding: "8px 10px" }}>Status</th>
                      <th style={{ padding: "8px 10px" }}>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.invoices.map((inv) => (
                      <tr key={inv.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                        <td className="mono" style={{ padding: "8px 10px" }}>{inv.invoice_number}</td>
                        <td style={{ padding: "8px 10px" }}>{inv.plan_name_snapshot}</td>
                        <td className="mono" style={{ padding: "8px 10px" }}>{formatMoney(inv.amount, "$")}</td>
                        <td style={{ padding: "8px 10px" }}><Badge tone="success">{inv.status}</Badge></td>
                        <td style={{ padding: "8px 10px", color: "var(--text-muted)" }}>{formatDateTime(inv.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
