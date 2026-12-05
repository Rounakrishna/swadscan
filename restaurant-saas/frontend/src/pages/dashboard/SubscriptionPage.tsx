import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CreditCard,
  Gift,
  Minus,
  QrCode,
  Sparkles,
  Zap,
} from "lucide-react";
import { DashboardShell } from "../../components/layout/DashboardShell";
import { Badge, Modal, SegmentedControl, SkeletonList } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { currencySymbolFor, formatDateTime, formatMoney, formatPlanPrice } from "../../lib/format";
import type { RestaurantSubscriptionSummary, SubscriptionPlan } from "../../types";

function statusTone(status: RestaurantSubscriptionSummary["status"]): "success" | "accent" | "danger" {
  if (status === "ACTIVE") return "success";
  if (status === "TRIALING") return "accent";
  return "danger";
}

export default function SubscriptionPage() {
  const { activeRestaurantId, activeMembership, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const isOwner = activeMembership?.role === "OWNER";

  const [current, setCurrent] = useState<RestaurantSubscriptionSummary | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [loading, setLoading] = useState(true);
  const [switchingPlanId, setSwitchingPlanId] = useState<string | null>(null);
  const [inquiryOpen, setInquiryOpen] = useState<"CUSTOM" | "STANDEE" | null>(null);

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
      setCycle(cur.billing_cycle === "YEARLY" ? "YEARLY" : "MONTHLY");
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
      await refreshProfile().catch(() => {});
      showToast(`Subscribed to ${updated.plan.name} (${cycle})`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not update subscription.", "error");
    } finally {
      setSwitchingPlanId(null);
    }
  };

  const isEnded = current
    ? ["EXPIRED", "PAST_DUE", "CANCELLED"].includes(current.status)
    : false;

  return (
    <DashboardShell title="Subscription & Quotas" subtitle="Manage your SwadScan plan, scan limits, billing cycle, and invoice history">
      {loading || !current ? (
        <SkeletonList rows={3} height={110} />
      ) : (
        <div style={{ display: "grid", gap: 22 }}>
          {isEnded && (
            <div
              className="card"
              role="alert"
              style={{
                padding: 18,
                borderColor: "rgba(225, 29, 72, 0.45)",
                background: "var(--danger-soft)",
                display: "flex",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <AlertTriangle size={20} style={{ color: "var(--danger)", marginTop: 2, flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.96rem" }}>
                  Your {current.billing_cycle === "TRIAL" ? "7-day free trial" : "subscription billing period"} has ended
                </div>
                <p style={{ fontSize: "0.86rem", color: "var(--text-secondary)", marginTop: 4 }}>
                  All of your tables, QR codes, menu items, and historical orders remain safely stored until removed by SwadScan Admin.
                  Select Essential (₹499/mo) or Growth (₹799/mo) below to resume accepting customer QR orders.
                </p>
              </div>
            </div>
          )}

          {/* Current Plan & Usage */}
          <div className="card" style={{ padding: 22, display: "grid", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>CURRENT PLAN</div>
                <h2 style={{ fontSize: "1.4rem" }}>{current.plan.name}</h2>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                  {current.status === "EXPIRED"
                    ? `Ended on ${formatDateTime(current.trial_ends_at || current.current_period_end)}`
                    : current.status === "TRIALING"
                    ? `7-Day Trial ends ${formatDateTime(current.trial_ends_at || current.current_period_end)}`
                    : `Period ends ${formatDateTime(current.current_period_end)}`}{" "}
                  · {current.billing_cycle}
                </div>
              </div>
              <Badge tone={statusTone(current.status)}>{current.status}</Badge>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 14 }}>
              {[
                { label: "Dining Tables (QR)", used: current.usage.tables, max: current.plan.max_tables },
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

          {/* 4 SwadScan Subscription Plans */}
          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.04em" }}>
                  01 / DIGITAL MENU &amp; GROWTH PLANS
                </div>
                <h2 style={{ fontSize: "1.2rem" }}>SwadScan Subscription Plans</h2>
              </div>
              <SegmentedControl
                value={cycle}
                onChange={setCycle}
                options={[
                  { id: "MONTHLY", label: "Monthly Billing" },
                  { id: "YEARLY", label: "Yearly Billing" },
                ]}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 255px), 1fr))", gap: 16 }}>
              {plans.map((p) => {
                const isTrialPlan = p.trial_days > 0;
                const isCustomPlan = p.is_custom;
                const isCurrentPlan = p.id === current.plan.id;
                const isActivePaidMatch =
                  !isTrialPlan &&
                  !isCustomPlan &&
                  isCurrentPlan &&
                  !isEnded &&
                  cycle === current.billing_cycle;
                const price = cycle === "YEARLY" ? p.yearly_price : p.monthly_price;
                const buttonDisabled =
                  isCustomPlan
                    ? false
                    : !isOwner || isTrialPlan || isActivePaidMatch || switchingPlanId === p.id;

                const featureList =
                  p.features && p.features.length > 0
                    ? p.features
                    : [
                        { label: `QR codes for up to ${p.max_tables} tables`, included: true },
                        { label: `${p.weekly_scan_limit.toLocaleString("en-IN")} customer scans per week`, included: true },
                        { label: `Up to ${p.max_menu_items} dishes · ${p.max_staff} staff`, included: true },
                        {
                          label: p.customer_data_enabled
                            ? "Customer details & data access enabled"
                            : "Customer data access not included",
                          included: p.customer_data_enabled,
                        },
                      ];

                return (
                  <div
                    key={p.id}
                    className="card"
                    style={{
                      padding: 22,
                      borderColor: p.is_recommended || isCurrentPlan ? "var(--accent)" : undefined,
                      borderWidth: p.is_recommended ? 1.5 : 1,
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <h3 style={{ fontSize: "1.15rem" }}>{p.name}</h3>
                        <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: 4 }}>
                          {p.description}
                        </p>
                      </div>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                        {p.is_recommended && (
                          <Badge tone="accent">{p.badge_text || "RECOMMENDED"}</Badge>
                        )}
                        {!p.is_recommended && p.badge_text && (
                          <Badge tone={isCustomPlan ? "info" : "neutral"}>{p.badge_text}</Badge>
                        )}
                        {isCurrentPlan && (
                          <Badge tone={isEnded ? "danger" : "success"}>
                            {isEnded ? "Expired" : "Current"}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="mono num" style={{ fontSize: "1.75rem", fontWeight: 800 }}>
                      {isTrialPlan ? (
                        <>
                          Free
                          <span style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--text-muted)" }}>
                            {" "}/ {p.trial_days} days
                          </span>
                        </>
                      ) : isCustomPlan ? (
                        <>
                          Custom
                          <span style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--text-muted)" }}>
                            {" "}/ tailored quote
                          </span>
                        </>
                      ) : (
                        <>
                          {formatPlanPrice(price, "₹")}
                          <span style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--text-muted)" }}>
                            {" "}/ {cycle === "YEARLY" ? "year" : "month"}
                          </span>
                        </>
                      )}
                    </div>

                    <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: 12, display: "grid", gap: 8 }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.05em" }}>
                        {p.code === "growth" ? "EVERYTHING IN ESSENTIAL, PLUS" : isCustomPlan ? "INCLUDED SERVICES" : "WHAT'S INCLUDED"}
                      </div>
                      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 7, fontSize: "0.83rem" }}>
                        {featureList.map((feat) => (
                          <li
                            key={feat.label}
                            style={{
                              display: "flex",
                              gap: 8,
                              alignItems: "flex-start",
                              color: feat.included ? "var(--text-primary)" : "var(--text-muted)",
                            }}
                          >
                            {feat.included ? (
                              <Check size={14} style={{ color: "var(--accent-text)", marginTop: 3, flexShrink: 0 }} />
                            ) : (
                              <Minus size={14} style={{ color: "var(--text-muted)", marginTop: 3, flexShrink: 0 }} />
                            )}
                            <span>{feat.label}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {isCustomPlan && (
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: 10,
                          background: "var(--accent-soft)",
                          border: "1px solid rgba(245, 166, 35, 0.35)",
                          fontSize: "0.78rem",
                          display: "flex",
                          gap: 8,
                          alignItems: "flex-start",
                        }}
                      >
                        <Gift size={16} style={{ color: "var(--accent-text)", flexShrink: 0, marginTop: 2 }} />
                        <div>
                          <div style={{ fontWeight: 700, color: "var(--accent-text)" }}>
                            BONUS: FREE AI REVIEW STANDEE
                          </div>
                          <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                            Get an AI Google Review Standee worth ₹749 FREE with any custom service.
                          </div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      className={`btn ${
                        isCustomPlan
                          ? "btn-secondary"
                          : isActivePaidMatch || isTrialPlan
                          ? "btn-secondary"
                          : p.is_recommended || isCurrentPlan
                          ? "btn-primary"
                          : "btn-secondary"
                      }`}
                      style={{ marginTop: "auto" }}
                      disabled={buttonDisabled}
                      onClick={() => (isCustomPlan ? setInquiryOpen("CUSTOM") : handleChangePlan(p.id))}
                    >
                      {isCustomPlan ? <Sparkles size={15} /> : <Zap size={15} />}
                      <span>
                        {isCustomPlan
                          ? isCurrentPlan && !isEnded
                            ? "Active Custom Plan"
                            : "Discuss Your Project"
                          : !isOwner
                          ? "Owner Only"
                          : isTrialPlan
                          ? isCurrentPlan && !isEnded
                            ? "Active 7-Day Trial"
                            : "Trial Used"
                          : isActivePaidMatch
                          ? "Active Plan"
                          : isCurrentPlan && isEnded
                          ? "Renew Plan"
                          : switchingPlanId === p.id
                          ? "Updating..."
                          : p.code === "growth"
                          ? "Choose Growth"
                          : "Get Started"}
                      </span>
                      {!isTrialPlan && !isActivePaidMatch && <ArrowRight size={14} />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 02 / Additional One-Time Hardware Solution */}
          <div className="card" style={{ padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: "var(--accent-soft)",
                  color: "var(--accent-text)",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                }}
              >
                <QrCode size={24} />
              </div>
              <div>
                <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--accent-text)", letterSpacing: "0.05em" }}>
                  02 / ADDITIONAL SOLUTION · ONE-TIME PURCHASE
                </div>
                <h3 style={{ fontSize: "1.08rem" }}>AI Google Review Standee — ₹799 / one-time</h3>
                <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", marginTop: 2 }}>
                  Make it easier for customers to discover your Google review page. (Worth ₹749 included FREE with Custom Digital Solutions.)
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setInquiryOpen("STANDEE")}>
              <span>Get Your Standee</span>
              <ArrowRight size={15} />
            </button>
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
                <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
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
                        <td data-label="Invoice #" className="mono" style={{ padding: "8px 10px" }}>{inv.invoice_number}</td>
                        <td data-label="Plan" style={{ padding: "8px 10px" }}>{inv.plan_name_snapshot}</td>
                        <td data-label="Amount" className="mono" style={{ padding: "8px 10px" }}>
                          {formatMoney(inv.amount, currencySymbolFor(inv.currency))}
                        </td>
                        <td data-label="Status" style={{ padding: "8px 10px" }}><Badge tone="success">{inv.status}</Badge></td>
                        <td data-label="Date" style={{ padding: "8px 10px", color: "var(--text-muted)" }}>{formatDateTime(inv.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Digital Solutions / Review Standee Request Modal */}
      <Modal
        open={Boolean(inquiryOpen)}
        title={inquiryOpen === "STANDEE" ? "Order AI Google Review Standee" : "Discuss Custom Digital Solutions"}
        onClose={() => setInquiryOpen(null)}
      >
        <div style={{ display: "grid", gap: 14 }}>
          <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)" }}>
            {inquiryOpen === "STANDEE" ? (
              <>
                Request an <strong>AI Google Review Standee (₹799 one-time)</strong> for{" "}
                <strong>{activeMembership?.restaurant_name}</strong>.
              </>
            ) : (
              <>
                Build a stronger brand for <strong>{activeMembership?.restaurant_name}</strong> with Website Design &amp; Development,
                SEO, Social Media Content, Advertising Campaigns, and Digital Marketing — including a{" "}
                <strong>FREE AI Google Review Standee worth ₹749</strong>.
              </>
            )}
          </p>
          <div style={{ padding: 14, borderRadius: 12, background: "var(--bg-subtle)", fontSize: "0.85rem", display: "grid", gap: 6 }}>
            <div><strong>Restaurant:</strong> {activeMembership?.restaurant_name} ({activeMembership?.restaurant_slug})</div>
            <div><strong>Contact SwadScan Team:</strong> admin@dinepulse.io</div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>
              Your account details, menu, and QR fleet remain untouched while our team configures custom services for your venue.
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setInquiryOpen(null)}>
              Close
            </button>
            <a
              href={`mailto:admin@dinepulse.io?subject=${encodeURIComponent(
                inquiryOpen === "STANDEE"
                  ? `AI Google Review Standee Request — ${activeMembership?.restaurant_name || "SwadScan"}`
                  : `Custom Digital Solutions Inquiry — ${activeMembership?.restaurant_name || "SwadScan"}`
              )}`}
              className="btn btn-primary"
              onClick={() => setInquiryOpen(null)}
            >
              <span>Email SwadScan Team</span>
              <ArrowRight size={15} />
            </a>
          </div>
        </div>
      </Modal>
    </DashboardShell>
  );
}
