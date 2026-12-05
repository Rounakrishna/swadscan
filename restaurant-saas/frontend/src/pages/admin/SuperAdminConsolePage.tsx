import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  DollarSign,
  LogOut,
  Plus,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { SwadScanLogo } from "../../components/brand/SwadScanLogo";
import { Badge, Modal, SegmentedControl, SkeletonList, StatCard, ThemeToggle } from "../../components/ui/Primitives";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { ApiError, apiRequest } from "../../lib/api";
import { formatDateTime, formatMoney, formatPlanPrice } from "../../lib/format";
import type {
  AuditLogEntry,
  NotificationLogEntry,
  PaginatedResponse,
  SubscriptionPlan,
} from "../../types";

interface PlatformOverview {
  total_tenants: number;
  active_tenants: number;
  active_subscriptions: number;
  estimated_mrr: string;
  total_orders: number;
  platform_gmv: string;
  notifications_sent: number;
  notifications_failed: number;
}

interface PlatformTenantRow {
  id: string;
  name: string;
  slug: string;
  cuisine_type: string;
  currency_symbol: string;
  is_active: boolean;
  accepting_orders: boolean;
  current_plan_name: string;
  current_plan_code: string;
  subscription_status: string;
  billing_cycle: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  tables_count: number;
  orders_count: number;
  staff_count: number;
  created_at: string;
}

function subBadgeTone(status: string): "success" | "accent" | "danger" | "neutral" {
  if (status === "ACTIVE") return "success";
  if (status === "TRIALING") return "accent";
  if (status === "NONE") return "neutral";
  return "danger";
}

export default function SuperAdminConsolePage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"TENANTS" | "PLANS" | "NOTIFICATIONS" | "AUDIT">("TENANTS");
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [tenants, setTenants] = useState<PlatformTenantRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("OwnerPass123!");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [selectedCycle, setSelectedCycle] = useState<"TRIAL" | "MONTHLY" | "YEARLY">("TRIAL");

  const [assignTarget, setAssignTarget] = useState<PlatformTenantRow | null>(null);
  const [assignPlanId, setAssignPlanId] = useState("");
  const [assignCycle, setAssignCycle] = useState<"TRIAL" | "MONTHLY" | "YEARLY">("MONTHLY");
  const [assignStatus, setAssignStatus] = useState<"AUTO" | "TRIALING" | "ACTIVE" | "EXPIRED" | "CANCELLED">("AUTO");
  const [assigning, setAssigning] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PlatformTenantRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, tenRes, planRes, notifRes, audRes] = await Promise.all([
        apiRequest<PlatformOverview>("/platform/overview/", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<PlatformTenantRow>>("/platform/tenants/?page_size=100", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<SubscriptionPlan>>("/platform/plans/?page_size=50", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<NotificationLogEntry>>("/platform/notifications/?page_size=50", { skipTenantHeader: true }),
        apiRequest<PaginatedResponse<AuditLogEntry>>("/platform/audit-logs/?page_size=50", { skipTenantHeader: true }),
      ]);
      setOverview(ov);
      setTenants(tenRes.results);
      setPlans(planRes.results);
      setNotifications(notifRes.results);
      setAuditLogs(audRes.results);
      if (planRes.results.length > 0 && !selectedPlanId) {
        const firstPlan = planRes.results[0];
        setSelectedPlanId(firstPlan.id);
        setSelectedCycle(firstPlan.trial_days > 0 ? "TRIAL" : "MONTHLY");
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load Super Admin data.", "error");
    } finally {
      setLoading(false);
    }
  }, [selectedPlanId, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSelectOnboardingPlan = (planId: string) => {
    setSelectedPlanId(planId);
    const matched = plans.find((p) => p.id === planId);
    if (matched?.trial_days && matched.trial_days > 0) {
      setSelectedCycle("TRIAL");
    } else if (selectedCycle === "TRIAL") {
      setSelectedCycle("MONTHLY");
    }
  };

  const handleProvisionTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/platform/tenants/", {
        method: "POST",
        skipTenantHeader: true,
        body: JSON.stringify({
          name,
          slug,
          owner_email: ownerEmail,
          owner_name: ownerName,
          owner_password: ownerPassword,
          plan_id: selectedPlanId,
          billing_cycle: selectedCycle,
        }),
      });
      setCreateOpen(false);
      setName("");
      setSlug("");
      setOwnerEmail("");
      setOwnerName("");
      showToast("Restaurant tenant provisioned", "success");
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not provision tenant.", "error");
    }
  };

  const toggleTenantActive = async (row: PlatformTenantRow) => {
    try {
      await apiRequest(`/platform/tenants/${row.id}/`, {
        method: "PATCH",
        skipTenantHeader: true,
        body: JSON.stringify({ is_active: !row.is_active }),
      });
      showToast(`${row.name} ${row.is_active ? "suspended" : "activated"}`, "info");
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update tenant.", "error");
    }
  };

  const openAssignSubscription = (row: PlatformTenantRow) => {
    const matched = plans.find((p) => p.code === row.current_plan_code) || plans[0];
    setAssignTarget(row);
    setAssignPlanId(matched?.id || "");
    if (matched && matched.trial_days > 0) {
      setAssignCycle("TRIAL");
    } else {
      setAssignCycle(row.billing_cycle === "YEARLY" ? "YEARLY" : "MONTHLY");
    }
    setAssignStatus("AUTO");
  };

  const handleAssignPlanChange = (planId: string) => {
    setAssignPlanId(planId);
    const matched = plans.find((p) => p.id === planId);
    if (matched?.trial_days && matched.trial_days > 0) {
      setAssignCycle("TRIAL");
    } else if (assignCycle === "TRIAL") {
      setAssignCycle("MONTHLY");
    }
  };

  const handleAssignSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !assignPlanId) return;
    setAssigning(true);
    try {
      await apiRequest(`/platform/tenants/${assignTarget.id}/assign-subscription/`, {
        method: "POST",
        skipTenantHeader: true,
        body: JSON.stringify({
          plan_id: assignPlanId,
          billing_cycle: assignCycle,
          ...(assignStatus !== "AUTO" ? { status: assignStatus } : {}),
        }),
      });
      showToast(`Subscription updated for ${assignTarget.name}`, "success");
      setAssignTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update subscription.", "error");
    } finally {
      setAssigning(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const targetName = deleteTarget.name;
      await apiRequest(`/platform/tenants/${deleteTarget.id}/`, {
        method: "DELETE",
        skipTenantHeader: true,
      });
      setDeleteTarget(null);
      showToast(`"${targetName}" and all its QR codes, menus, and orders were permanently deleted.`, "success");
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to delete restaurant.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const onboardingSelectedPlan = plans.find((p) => p.id === selectedPlanId);
  const assignSelectedPlan = plans.find((p) => p.id === assignPlanId);

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-page)" }}>
      <header
        className="glass-bar admin-header"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          borderBottom: "1px solid var(--border-color)",
        }}
      >
        <div
          style={{
            maxWidth: 1360,
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <SwadScanLogo size="sm" />
            <div style={{ width: 1, height: 24, background: "var(--border-color)" }} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={15} style={{ color: "var(--accent)" }} />
                <h1 style={{ fontSize: "1.05rem" }}>SaaS Super Admin</h1>
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>{user?.email}</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {user && user.memberships.length > 0 && (
              <Link to="/dashboard/overview" className="btn btn-secondary btn-sm">
                Restaurant View
              </Link>
            )}
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await logout();
                navigate("/login");
              }}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="admin-main">
        {overview && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 14 }}>
            <StatCard
              label="Restaurants"
              value={overview.total_tenants}
              sublabel={`${overview.active_tenants} active`}
              icon={<Building2 size={18} />}
            />
            <StatCard
              label="Estimated MRR"
              value={formatPlanPrice(overview.estimated_mrr, "₹")}
              sublabel={`${overview.active_subscriptions} active/trial accounts`}
              icon={<DollarSign size={18} />}
            />
            <StatCard
              label="Platform GMV"
              value={formatMoney(overview.platform_gmv, "₹")}
              sublabel={`${overview.total_orders} total orders`}
              icon={<ShoppingBag size={18} />}
            />
            <StatCard
              label="WhatsApp Health"
              value={`${overview.notifications_sent} sent`}
              sublabel={`${overview.notifications_failed} failed`}
              icon={<ShieldCheck size={18} />}
            />
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <SegmentedControl<"TENANTS" | "PLANS" | "NOTIFICATIONS" | "AUDIT">
            value={tab}
            onChange={setTab}
            options={[
              { id: "TENANTS", label: `Tenants (${tenants.length})` },
              { id: "PLANS", label: `Subscription Plans (${plans.length})` },
              { id: "NOTIFICATIONS", label: "Platform Notifications" },
              { id: "AUDIT", label: "Platform Audit Logs" },
            ]}
          />

          {tab === "TENANTS" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
              <Plus size={15} />
              <span>Onboard Restaurant</span>
            </button>
          )}
        </div>

        {loading ? (
          <SkeletonList rows={4} height={70} />
        ) : tab === "TENANTS" ? (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "12px 14px" }}>Restaurant</th>
                  <th style={{ padding: "12px 14px" }}>Plan &amp; Expiry</th>
                  <th style={{ padding: "12px 14px" }}>Tables / Orders / Staff</th>
                  <th style={{ padding: "12px 14px" }}>Account</th>
                  <th style={{ padding: "12px 14px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => {
                  const endsAt = t.trial_ends_at || t.current_period_end;
                  return (
                    <tr key={t.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      <td data-label="Restaurant" style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 700 }}>{t.name}</div>
                        <div className="mono" style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{t.slug}</div>
                      </td>
                      <td data-label="Plan & Expiry" style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <Badge tone="accent">{t.current_plan_name}</Badge>
                          <Badge tone={subBadgeTone(t.subscription_status)}>{t.subscription_status}</Badge>
                        </div>
                        {endsAt && (
                          <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: 4 }}>
                            {t.subscription_status === "EXPIRED" ? "Ended " : "Ends "}
                            {formatDateTime(endsAt)}
                          </div>
                        )}
                      </td>
                      <td data-label="Tables / Orders / Staff" className="mono" style={{ padding: "12px 14px" }}>
                        {t.tables_count} / {t.orders_count} / {t.staff_count}
                      </td>
                      <td data-label="Account" style={{ padding: "12px 14px" }}>
                        <Badge tone={t.is_active ? "success" : "danger"}>
                          {t.is_active ? "Active" : "Suspended"}
                        </Badge>
                      </td>
                      <td data-label="Actions" style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openAssignSubscription(t)}
                          >
                            <SlidersHorizontal size={13} />
                            <span>Plan</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => toggleTenantActive(t)}
                          >
                            {t.is_active ? "Suspend" : "Activate"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteTarget(t)}
                            aria-label={`Delete ${t.name}`}
                          >
                            <Trash2 size={13} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : tab === "PLANS" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 16 }}>
            {plans.map((p) => (
              <div
                key={p.id}
                className="card"
                style={{
                  padding: 18,
                  display: "grid",
                  gap: 10,
                  borderColor: p.is_recommended ? "var(--accent)" : undefined,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong>{p.name}</strong>
                  <Badge tone={p.is_recommended || p.trial_days > 0 ? "accent" : p.is_custom ? "info" : p.is_active ? "success" : "danger"}>
                    {p.badge_text || (p.trial_days > 0 ? `${p.trial_days}d trial` : p.code)}
                  </Badge>
                </div>
                <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>
                  {p.trial_days > 0
                    ? `Free · ${p.trial_days} days`
                    : p.is_custom
                    ? "Custom Quote"
                    : `${formatPlanPrice(p.monthly_price, "₹")}/mo · ${formatPlanPrice(p.yearly_price, "₹")}/yr`}
                </div>
                {p.description && (
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{p.description}</div>
                )}
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                  Limits: {p.max_tables} tables · {p.weekly_scan_limit.toLocaleString("en-IN")} scans/wk · {p.max_menu_items} dishes · {p.max_staff} staff
                </div>
              </div>
            ))}
          </div>
        ) : tab === "NOTIFICATIONS" ? (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "10px 14px" }}>Time</th>
                  <th style={{ padding: "10px 14px" }}>Event</th>
                  <th style={{ padding: "10px 14px" }}>Recipient</th>
                  <th style={{ padding: "10px 14px" }}>Status</th>
                  <th style={{ padding: "10px 14px" }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {notifications.map((n) => (
                  <tr key={n.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td data-label="Time" style={{ padding: "10px 14px" }}>{formatDateTime(n.created_at)}</td>
                    <td data-label="Event" style={{ padding: "10px 14px" }}>{n.event_type}</td>
                    <td data-label="Recipient" className="mono" style={{ padding: "10px 14px" }}>{n.recipient || "—"}</td>
                    <td data-label="Status" style={{ padding: "10px 14px" }}><Badge tone={n.status === "SENT" ? "success" : "warning"}>{n.status}</Badge></td>
                    <td data-label="Details" style={{ padding: "10px 14px", fontSize: "0.78rem" }}>{n.provider_message_id || n.error_message || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="mobile-cards-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color)", textAlign: "left" }}>
                  <th style={{ padding: "10px 14px" }}>Time</th>
                  <th style={{ padding: "10px 14px" }}>Tenant</th>
                  <th style={{ padding: "10px 14px" }}>Action</th>
                  <th style={{ padding: "10px 14px" }}>Actor</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((a) => (
                  <tr key={a.id} style={{ borderBottom: "1px solid var(--border-color)" }}>
                    <td data-label="Time" style={{ padding: "10px 14px" }}>{formatDateTime(a.created_at)}</td>
                    <td data-label="Tenant" style={{ padding: "10px 14px" }}>{a.restaurant_name || "Platform"}</td>
                    <td data-label="Action" style={{ padding: "10px 14px" }}><Badge tone="info">{a.action}</Badge></td>
                    <td data-label="Actor" style={{ padding: "10px 14px" }}>{a.actor_email_snapshot || "System"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Onboard Restaurant Modal */}
      <Modal open={createOpen} title="Onboard Restaurant Tenant" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleProvisionTenant} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="p-name">Restaurant Name</label>
            <input id="p-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-slug">URL Slug</label>
            <input id="p-slug" className="input mono" required placeholder="bistro-verde" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-oname">Owner Name</label>
            <input id="p-oname" className="input" required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-oemail">Owner Email</label>
            <input id="p-oemail" type="email" className="input" required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-opass">Owner Password</label>
            <input id="p-opass" className="input" required minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor="p-plan">Subscription Plan</label>
            <select
              id="p-plan"
              className="select"
              value={selectedPlanId}
              onChange={(e) => handleSelectOnboardingPlan(e.target.value)}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.trial_days > 0
                    ? `${p.name} (Free · ${p.trial_days} days)`
                    : p.is_custom
                    ? `${p.name} (Custom Quote)`
                    : `${p.name} (${formatPlanPrice(p.monthly_price, "₹")}/mo)`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="p-cycle">Billing Cycle</label>
            <select
              id="p-cycle"
              className="select"
              disabled={Boolean(onboardingSelectedPlan && onboardingSelectedPlan.trial_days > 0)}
              value={selectedCycle}
              onChange={(e) => setSelectedCycle(e.target.value as "TRIAL" | "MONTHLY" | "YEARLY")}
            >
              <option value="TRIAL">7-Day Trial</option>
              <option value="MONTHLY">Monthly (30 days)</option>
              <option value="YEARLY">Yearly (365 days)</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary">Provision Restaurant</button>
        </form>
      </Modal>

      {/* Manage Tenant Subscription Modal */}
      <Modal
        open={Boolean(assignTarget)}
        title={`Manage Subscription${assignTarget ? ` — ${assignTarget.name}` : ""}`}
        onClose={() => setAssignTarget(null)}
      >
        <form onSubmit={handleAssignSubscription} style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="a-plan">Plan</label>
            <select
              id="a-plan"
              className="select"
              value={assignPlanId}
              onChange={(e) => handleAssignPlanChange(e.target.value)}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.trial_days > 0
                    ? `${p.name} (Free · ${p.trial_days} days)`
                    : p.is_custom
                    ? `${p.name} (Custom Quote)`
                    : `${p.name} (${formatPlanPrice(p.monthly_price, "₹")}/mo)`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="a-cycle">Billing Cycle</label>
            <select
              id="a-cycle"
              className="select"
              disabled={Boolean(assignSelectedPlan && assignSelectedPlan.trial_days > 0)}
              value={assignCycle}
              onChange={(e) => setAssignCycle(e.target.value as "TRIAL" | "MONTHLY" | "YEARLY")}
            >
              <option value="TRIAL">7-Day Trial (7 days)</option>
              <option value="MONTHLY">Monthly (30 days)</option>
              <option value="YEARLY">Yearly (365 days)</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="a-status">Status</label>
            <select
              id="a-status"
              className="select"
              value={assignStatus}
              onChange={(e) =>
                setAssignStatus(e.target.value as "AUTO" | "TRIALING" | "ACTIVE" | "EXPIRED" | "CANCELLED")
              }
            >
              <option value="AUTO">Automatic (Trialing for trial, Active for paid)</option>
              <option value="TRIALING">Trialing (7 days)</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRED">Expired (Data &amp; QR preserved, ordering paused)</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setAssignTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={assigning}>
              {assigning ? "Saving..." : "Update Subscription"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permanent Delete Restaurant Confirmation Alert Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Restaurant Permanently?"
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div style={{ display: "grid", gap: 14 }}>
            <div
              role="alert"
              style={{
                padding: 14,
                borderRadius: 12,
                background: "var(--danger-soft)",
                border: "1px solid rgba(239, 68, 68, 0.45)",
                display: "flex",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <AlertTriangle size={20} style={{ color: "var(--danger)", flexShrink: 0, marginTop: 2 }} />
              <div style={{ display: "grid", gap: 6, fontSize: "0.86rem" }}>
                <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                  Warning: Permanent SwadScan Deletion
                </div>
                <p style={{ color: "var(--text-secondary)" }}>
                  You are about to permanently delete <strong>{deleteTarget.name}</strong> (
                  <span className="mono">{deleteTarget.slug}</span>). This will irreversibly remove:
                </p>
                <ul style={{ margin: "2px 0 0 16px", padding: 0, color: "var(--text-secondary)", display: "grid", gap: 3 }}>
                  <li>{deleteTarget.tables_count} dining tables &amp; all QR codes/tokens</li>
                  <li>All menu categories, dishes &amp; add-ons</li>
                  <li>{deleteTarget.orders_count} recorded orders &amp; invoices</li>
                  <li>{deleteTarget.staff_count} staff role assignments</li>
                </ul>
                <p style={{ color: "var(--text-muted)", fontSize: "0.78rem", marginTop: 4 }}>
                  Note: If you only want to stop QR ordering temporarily while keeping QR codes and menus intact, cancel/expire the plan or suspend the restaurant instead.
                </p>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting}
                onClick={handleDeleteTenant}
              >
                <Trash2 size={14} />
                <span>{deleting ? "Deleting..." : "Yes, Delete Permanently"}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
